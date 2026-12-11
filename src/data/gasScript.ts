export const GAS_CODE_GS = `/**
 * ============================================================================
 * BACKEND GOOGLE APPS SCRIPT - ADMIN ABSEN SDIT AL IZZAH POHUWATO
 * Sistem Absensi Pegawai Berbasis Dynamic QR Code + Google Sheets + Drive
 * ============================================================================
 *
 * CARA KONFIGURASI AWAL:
 * 1. Buka Google Sheets sekolah -> Ekstensi -> Apps Script.
 * 2. Salin seluruh kode ini ke file Code.gs.
 * 3. Jalankan fungsi setupInitialSystem() sekali untuk membuat 5 sheet wajib
 *    dan mengisi Script Properties (QR_HMAC_SECRET).
 * 4. Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Salin URL Web App ke menu Pengaturan QR -> Integrasi Google Apps Script.
 */

var DRIVE_FOLDER_NAME = 'Foto_Absensi_SDIT_Al_Izzah';
var TIMEZONE = 'Asia/Makassar'; // Zona waktu Gorontalo (WITA, UTC+8)

function setupInitialSystem() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('QR_HMAC_SECRET')) {
    props.setProperty('QR_HMAC_SECRET', Utilities.getUuid() + '-' + Utilities.getUuid());
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheetWithHeaders_(ss, 'QR_SESSIONS', [
    'session_id', 'token_id', 'issued_at', 'expires_at', 'status', 'created_at'
  ]);
  ensureSheetWithHeaders_(ss, 'QR_SCAN_LOG', [
    'scan_id', 'token_id', 'employee_id', 'scan_time', 'attendance_type',
    'validation_status', 'gps_status', 'failure_reason', 'device_id'
  ]);
  ensureSheetWithHeaders_(ss, 'ABSENSI', [
    'attendance_id', 'employee_id', 'tanggal', 'jam_masuk', 'jam_pulang',
    'status_masuk', 'status_pulang', 'latitude', 'longitude', 'foto',
    'qr_token_id', 'device_id'
  ]);
  ensureSheetWithHeaders_(ss, 'PEGAWAI', [
    'employee_id', 'nip', 'nama', 'jabatan', 'role',
    'registered_device_id', 'status_aktif'
  ]);
  var settingsSheet = ensureSheetWithHeaders_(ss, 'PENGATURAN_SISTEM', [
    'key', 'value'
  ]);

  if (settingsSheet.getLastRow() < 2) {
    settingsSheet.getRange(2, 1, 9, 2).setValues([
      ['qr_enabled', 'TRUE'],
      ['qr_interval_seconds', '30'],
      ['token_validity_seconds', '30'],
      ['school_lat', '0.4638'],
      ['school_lng', '121.9502'],
      ['school_radius_meters', '150'],
      ['checkin_on_time_limit', '07:15'],
      ['current_session_id', 'SES-' + getJakartaDate_() + '-01'],
      ['require_selfie', 'TRUE']
    ]);
  }

  getOrCreateSelfieFolder_();
  return { ok: true, message: 'Inisialisasi Google Sheets & Drive SDIT Al Izzah berhasil.' };
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'getActiveQRSession';
  return handleRequest_(action, e ? e.parameter : {});
}

function doPost(e) {
  var body = {};
  try {
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    }
  } catch (err) {
    return jsonOutput_({ ok: false, error: 'Payload JSON tidak valid.' });
  }
  return handleRequest_(body.action || '', body);
}

function handleRequest_(action, payload) {
  switch (action) {
    case 'ping':
      return jsonOutput_({
        ok: true,
        service: 'GAS SDIT Al Izzah Pohuwato',
        server_time: getJakartaDateTime_(),
        drive_folder: DRIVE_FOLDER_NAME
      });
    case 'getActiveQRSession':
      return jsonOutput_(getActiveQRSession());
    case 'generateDynamicQR':
      return jsonOutput_(generateDynamicQR(true));
    case 'resetQRSession':
      return jsonOutput_(resetQRSession());
    case 'processCheckIn':
      return jsonOutput_(processCheckIn(payload));
    case 'processCheckOut':
      return jsonOutput_(processCheckOut(payload));
    case 'getQRStatistics':
      return jsonOutput_(getQRStatistics());
    default:
      return jsonOutput_({ ok: false, error: 'Aksi tidak dikenali: ' + action });
  }
}

// ----------------------------------------------------------------------------
// 1. generateDynamicQR()
// ----------------------------------------------------------------------------
function generateDynamicQR(forceNew) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var settings = readSettingsMap_();
    var nowSec = Math.floor(Date.now() / 1000);
    var intervalSec = Number(settings.qr_interval_seconds || 30);
    var validitySec = Number(settings.token_validity_seconds || intervalSec);

    if (String(settings.qr_enabled).toUpperCase() !== 'TRUE') {
      return {
        active: false,
        reason: 'Sesi QR Code sedang dinonaktifkan oleh Operator.',
        interval_seconds: intervalSec,
        server_time_epoch: nowSec,
        server_time_iso: getJakartaDateTime_(),
        jakarta_date: getJakartaDate_(),
        jakarta_time: getJakartaTime_()
      };
    }

    invalidateExpiredTokens();

    var cache = CacheService.getScriptCache();
    var cachedRaw = !forceNew ? cache.get('ACTIVE_QR_TOKEN_OBJ') : null;
    if (cachedRaw) {
      var cached = JSON.parse(cachedRaw);
      if (cached.expires_at > nowSec + 1 && cached.session_id === settings.current_session_id) {
        cached.server_time_epoch = nowSec;
        cached.server_time_iso = getJakartaDateTime_();
        cached.jakarta_date = getJakartaDate_();
        cached.jakarta_time = getJakartaTime_();
        return cached;
      }
    }

    var tokenId = 'TOK-' + Utilities.getUuid().slice(0, 12).toUpperCase();
    var issuedAt = nowSec;
    var expiresAt = nowSec + validitySec;
    var sessionId = settings.current_session_id || ('SES-' + getJakartaDate_() + '-01');

    var tokenPayload = {
      token_id: tokenId,
      session_id: sessionId,
      issued_at: issuedAt,
      expires_at: expiresAt,
      purpose: 'ATTENDANCE'
    };

    var encodedPayload = Utilities.base64EncodeWebSafe(JSON.stringify(tokenPayload)).replace(/=+$/, '');
    var secret = PropertiesService.getScriptProperties().getProperty('QR_HMAC_SECRET');
    var sigBytes = Utilities.computeHmacSha256Signature(encodedPayload, secret);
    var signatureHex = bytesToHex_(sigBytes);
    var signedToken = encodedPayload + '.' + signatureHex;

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('QR_SESSIONS');
    sheet.appendRow([sessionId, tokenId, issuedAt, expiresAt, 'AKTIF', getJakartaDateTime_()]);

    var responseObj = {
      active: true,
      qr_token: signedToken,
      token_id: tokenId,
      session_id: sessionId,
      issued_at: issuedAt,
      expires_at: expiresAt,
      interval_seconds: intervalSec,
      server_time_epoch: nowSec,
      server_time_iso: getJakartaDateTime_(),
      jakarta_date: getJakartaDate_(),
      jakarta_time: getJakartaTime_()
    };

    cache.put('ACTIVE_QR_TOKEN_OBJ', JSON.stringify(responseObj), validitySec);
    cache.put('VALID_TOKEN_' + tokenId, JSON.stringify(tokenPayload), validitySec + 120);

    return responseObj;
  } finally {
    lock.releaseLock();
  }
}

// ----------------------------------------------------------------------------
// 2. getActiveQRSession()
// ----------------------------------------------------------------------------
function getActiveQRSession() {
  return generateDynamicQR(false);
}

// ----------------------------------------------------------------------------
// 3. verifyQRSignature(qrToken)
// ----------------------------------------------------------------------------
function verifyQRSignature(qrToken) {
  if (!qrToken || typeof qrToken !== 'string') {
    return { valid: false, reason: 'QR Code kosong atau tidak valid.' };
  }
  var parts = qrToken.trim().split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'Format tanda tangan QR Code tidak valid.' };
  }
  var encodedPayload = parts[0];
  var providedSig = parts[1];
  var secret = PropertiesService.getScriptProperties().getProperty('QR_HMAC_SECRET');
  var expectedSig = bytesToHex_(Utilities.computeHmacSha256Signature(encodedPayload, secret));

  if (!constantTimeEquals_(providedSig, expectedSig)) {
    return { valid: false, reason: 'Signature QR Code palsu atau dimodifikasi.' };
  }

  var jsonStr = Utilities.newBlob(Utilities.base64DecodeWebSafe(encodedPayload)).getDataAsString('UTF-8');
  var payload = JSON.parse(jsonStr);
  if (payload.purpose !== 'ATTENDANCE') {
    return { valid: false, reason: 'Token QR bukan untuk tujuan absensi.' };
  }
  return { valid: true, payload: payload };
}

// ----------------------------------------------------------------------------
// 4. validateQRToken(qrToken, employeeId, attendanceType)
// ----------------------------------------------------------------------------
function validateQRToken(qrToken, employeeId, attendanceType) {
  var settings = readSettingsMap_();
  if (String(settings.qr_enabled).toUpperCase() !== 'TRUE') {
    return { valid: false, status: 'DITOLAK', reason: 'QR Code sedang dinonaktifkan Operator.' };
  }

  var sigRes = verifyQRSignature(qrToken);
  if (!sigRes.valid) {
    return { valid: false, status: 'DITOLAK', reason: sigRes.reason };
  }

  var payload = sigRes.payload;
  var nowSec = Math.floor(Date.now() / 1000);

  if (payload.session_id !== settings.current_session_id) {
    return { valid: false, payload: payload, status: 'DITOLAK', reason: 'Sesi QR telah direset oleh Operator.' };
  }

  if (nowSec > Number(payload.expires_at)) {
    return { valid: false, payload: payload, status: 'KEDALUWARSA', reason: 'QR Code sudah kedaluwarsa.' };
  }

  var cache = CacheService.getScriptCache();
  var usedKey = 'USED_' + payload.token_id + '_' + employeeId + '_' + attendanceType;
  if (cache.get(usedKey)) {
    return { valid: false, payload: payload, status: 'DITOLAK', reason: 'QR Code sudah digunakan oleh akun Anda.' };
  }

  return { valid: true, payload: payload, status: 'BERHASIL' };
}

// ----------------------------------------------------------------------------
// 5. invalidateExpiredTokens() - menjaga kapasitas sheet QR_SESSIONS
// ----------------------------------------------------------------------------
function invalidateExpiredTokens() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('QR_SESSIONS');
  if (!sheet || sheet.getLastRow() < 2) return;

  var nowSec = Math.floor(Date.now() / 1000);
  var lastRow = sheet.getLastRow();
  var values = sheet.getRange(2, 1, lastRow - 1, 6).getValues();
  var changed = false;

  for (var i = 0; i < values.length; i++) {
    if (values[i][4] === 'AKTIF' && nowSec >= Number(values[i][3])) {
      values[i][4] = 'KEDALUWARSA';
      changed = true;
    }
  }
  if (changed) {
    sheet.getRange(2, 1, values.length, 6).setValues(values);
  }
  // Bersihkan baris sesi lama bila melebihi 300 baris agar tetap ringan
  if (lastRow > 301) {
    sheet.deleteRows(2, lastRow - 301);
  }
}

// ----------------------------------------------------------------------------
// 6. validateEmployee()
// ----------------------------------------------------------------------------
function validateEmployee(employeeId, deviceId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('PEGAWAI');
  if (!sheet || sheet.getLastRow() < 2) {
    return { valid: true, employee: { employee_id: employeeId } };
  }
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 7).getValues();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]) === String(employeeId)) {
      if (String(rows[i][6]).toUpperCase() === 'FALSE') {
        return { valid: false, reason: 'Akun pegawai nonaktif.' };
      }
      var registeredDevice = String(rows[i][5] || '');
      if (!registeredDevice && deviceId) {
        sheet.getRange(i + 2, 6).setValue(deviceId);
      } else if (registeredDevice && registeredDevice !== deviceId) {
        return { valid: false, reason: 'Perangkat HP tidak sesuai dengan perangkat terdaftar.' };
      }
      return { valid: true, employee: { employee_id: rows[i][0], nip: rows[i][1], nama: rows[i][2] } };
    }
  }
  return { valid: false, reason: 'Pegawai tidak ditemukan di sheet PEGAWAI.' };
}

// ----------------------------------------------------------------------------
// 7. validateSchoolLocation() - Haversine Distance
// ----------------------------------------------------------------------------
function validateSchoolLocation(lat, lng) {
  if (lat === null || lng === null || isNaN(Number(lat)) || isNaN(Number(lng))) {
    return { valid: false, gpsStatus: 'TIDAK_TERSEDIA', distanceMeters: -1, reason: 'GPS tidak tersedia.' };
  }
  var settings = readSettingsMap_();
  var schoolLat = Number(settings.school_lat);
  var schoolLng = Number(settings.school_lng);
  var maxRadius = Number(settings.school_radius_meters || 150);

  var R = 6371000;
  var dLat = (Number(lat) - schoolLat) * Math.PI / 180;
  var dLon = (Number(lng) - schoolLng) * Math.PI / 180;
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(schoolLat * Math.PI / 180) * Math.cos(Number(lat) * Math.PI / 180) *
          Math.sin(dLon / 2) * Math.sin(dLon / 2);
  var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  var dist = Math.round(R * c);

  if (dist > maxRadius) {
    return {
      valid: false,
      gpsStatus: 'DI_LUAR_RADIUS',
      distanceMeters: dist,
      reason: 'Lokasi di luar radius sekolah (' + dist + ' m, maksimal ' + maxRadius + ' m).'
    };
  }
  return { valid: true, gpsStatus: 'VALID', distanceMeters: dist };
}

// ----------------------------------------------------------------------------
// 8. checkDuplicateAttendance()
// ----------------------------------------------------------------------------
function checkDuplicateAttendance(employeeId, tanggal, attendanceType) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('ABSENSI');
  if (!sheet || sheet.getLastRow() < 2) {
    if (attendanceType === 'PULANG') {
      return { allowed: false, reason: 'Anda belum melakukan absen masuk hari ini.' };
    }
    return { allowed: true };
  }
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 12).getValues();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][1]) === String(employeeId) && String(rows[i][2]) === String(tanggal)) {
      if (attendanceType === 'MASUK' && rows[i][3]) {
        return { allowed: false, reason: 'Anda sudah melakukan absen masuk hari ini.' };
      }
      if (attendanceType === 'PULANG') {
        if (!rows[i][3]) return { allowed: false, reason: 'Anda belum melakukan absen masuk hari ini.' };
        if (rows[i][4]) return { allowed: false, reason: 'Anda sudah melakukan absen pulang hari ini.' };
        return { allowed: true, rowIndex: i + 2, attendanceId: rows[i][0] };
      }
    }
  }
  if (attendanceType === 'PULANG') {
    return { allowed: false, reason: 'Anda belum melakukan absen masuk hari ini.' };
  }
  return { allowed: true };
}

// ----------------------------------------------------------------------------
// 9. processCheckIn() & 10. processCheckOut()
// ----------------------------------------------------------------------------
function processCheckIn(payload) {
  return handleAttendanceTransaction_(payload, 'MASUK');
}

function processCheckOut(payload) {
  return handleAttendanceTransaction_(payload, 'PULANG');
}

function handleAttendanceTransaction_(payload, attendanceType) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var employeeId = payload.employee_id;
    var deviceId = payload.device_id || '';
    var today = getJakartaDate_();
    var nowTime = getJakartaTime_();

    var empRes = validateEmployee(employeeId, deviceId);
    if (!empRes.valid) {
      recordQRScanLog('-', employeeId, attendanceType, 'DITOLAK', 'TIDAK_TERSEDIA', empRes.reason, deviceId);
      return { ok: false, error: empRes.reason, validation_status: 'DITOLAK', gps_status: 'TIDAK_TERSEDIA' };
    }

    var qrRes = validateQRToken(payload.qr_token, employeeId, attendanceType);
    if (!qrRes.valid) {
      var tokIdFail = qrRes.payload ? qrRes.payload.token_id : 'INVALID';
      recordQRScanLog(tokIdFail, employeeId, attendanceType, qrRes.status, 'TIDAK_TERSEDIA', qrRes.reason, deviceId);
      return { ok: false, error: qrRes.reason, validation_status: qrRes.status, gps_status: 'TIDAK_TERSEDIA' };
    }

    var tokenId = qrRes.payload.token_id;
    var gpsRes = validateSchoolLocation(payload.latitude, payload.longitude);
    if (!gpsRes.valid) {
      recordQRScanLog(tokenId, employeeId, attendanceType, 'DITOLAK', gpsRes.gpsStatus, gpsRes.reason, deviceId);
      return { ok: false, error: gpsRes.reason, validation_status: 'DITOLAK', gps_status: gpsRes.gpsStatus };
    }

    var dupRes = checkDuplicateAttendance(employeeId, today, attendanceType);
    if (!dupRes.allowed) {
      recordQRScanLog(tokenId, employeeId, attendanceType, 'DITOLAK', gpsRes.gpsStatus, dupRes.reason, deviceId);
      return { ok: false, error: dupRes.reason, validation_status: 'DITOLAK', gps_status: gpsRes.gpsStatus };
    }

    // Simpan foto selfie terkompresi ke Google Drive folder Foto_Absensi_SDIT_Al_Izzah
    var fotoDriveUrl = saveSelfieToDrive_(employeeId, attendanceType, payload.selfie_data_url);

    // Tandai token telah dipakai pegawai ini
    CacheService.getScriptCache().put('USED_' + tokenId + '_' + employeeId + '_' + attendanceType, '1', 3600);

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var absensiSheet = ss.getSheetByName('ABSENSI');
    var settings = readSettingsMap_();
    var attendanceId = dupRes.attendanceId || ('ABS-' + today.replace(/-/g, '') + '-' + Utilities.getUuid().slice(0, 6).toUpperCase());
    var statusKehadiran = 'PULANG TERCATAT';

    if (attendanceType === 'MASUK') {
      var onTimeLimit = settings.checkin_on_time_limit || '07:15';
      statusKehadiran = nowTime.slice(0, 5) > onTimeLimit ? 'TERLAMBAT' : 'TEPAT WAKTU';
      absensiSheet.appendRow([
        attendanceId, employeeId, today, nowTime, '', statusKehadiran, '',
        payload.latitude, payload.longitude, fotoDriveUrl, tokenId, deviceId
      ]);
    } else {
      absensiSheet.getRange(dupRes.rowIndex, 5).setValue(nowTime);
      absensiSheet.getRange(dupRes.rowIndex, 7).setValue(statusKehadiran);
      absensiSheet.getRange(dupRes.rowIndex, 10).setValue(fotoDriveUrl);
      absensiSheet.getRange(dupRes.rowIndex, 11).setValue(tokenId);
    }

    recordQRScanLog(tokenId, employeeId, attendanceType, 'BERHASIL', 'VALID', '-', deviceId);

    return {
      ok: true,
      validation_status: 'BERHASIL',
      gps_status: 'VALID',
      distance_meters: gpsRes.distanceMeters,
      receipt: {
        attendance_id: attendanceId,
        employee_name: payload.employee_name || employeeId,
        nip: payload.nip || '-',
        tanggal: today,
        jam_absensi: nowTime + ' WITA',
        attendance_type: attendanceType,
        status_kehadiran: statusKehadiran,
        lokasi_absensi: 'SDIT Al Izzah Pohuwato (' + gpsRes.distanceMeters + ' m)',
        distance_meters: gpsRes.distanceMeters,
        foto_url: fotoDriveUrl
      }
    };
  } finally {
    lock.releaseLock();
  }
}

// ----------------------------------------------------------------------------
// 11. recordQRScanLog()
// ----------------------------------------------------------------------------
function recordQRScanLog(tokenId, employeeId, attendanceType, validationStatus, gpsStatus, failureReason, deviceId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('QR_SCAN_LOG');
  var scanId = 'SCN-' + Utilities.getUuid().slice(0, 8).toUpperCase();
  sheet.appendRow([
    scanId, tokenId, employeeId, getJakartaDateTime_(),
    attendanceType, validationStatus, gpsStatus, failureReason || '-', deviceId || '-'
  ]);
}

// ----------------------------------------------------------------------------
// 12. getQRStatistics()
// ----------------------------------------------------------------------------
function getQRStatistics() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var today = getJakartaDate_();
  var sessions = ss.getSheetByName('QR_SESSIONS').getDataRange().getValues();
  var logs = ss.getSheetByName('QR_SCAN_LOG').getDataRange().getValues();

  var issuedToday = 0, expiredToday = 0, successToday = 0, failedToday = 0;
  for (var i = 1; i < sessions.length; i++) {
    if (String(sessions[i][5]).indexOf(today) === 0) {
      issuedToday++;
      if (sessions[i][4] === 'KEDALUWARSA') expiredToday++;
    }
  }
  for (var j = 1; j < logs.length; j++) {
    if (String(logs[j][3]).indexOf(today) === 0) {
      if (logs[j][5] === 'BERHASIL') successToday++;
      else failedToday++;
    }
  }
  return {
    ok: true,
    qr_issued_today: issuedToday,
    tokens_expired: expiredToday,
    scans_success: successToday,
    scans_failed: failedToday
  };
}

// ----------------------------------------------------------------------------
// 13. resetQRSession()
// ----------------------------------------------------------------------------
function resetQRSession() {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var settingsSheet = ss.getSheetByName('PENGATURAN_SISTEM');
    var newSessionId = 'SES-' + getJakartaDate_() + '-' + Utilities.getUuid().slice(0, 4).toUpperCase();
    var rows = settingsSheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][0] === 'current_session_id') {
        settingsSheet.getRange(i + 1, 2).setValue(newSessionId);
      }
    }
    CacheService.getScriptCache().remove('ACTIVE_QR_TOKEN_OBJ');
    return generateDynamicQR(true);
  } finally {
    lock.releaseLock();
  }
}

// ----------------------------------------------------------------------------
// Helper Simpan Foto Selfie ke Google Drive
// ----------------------------------------------------------------------------
function saveSelfieToDrive_(employeeId, attendanceType, dataUrl) {
  if (!dataUrl || dataUrl.indexOf('data:image/') !== 0) return '';
  var parts = dataUrl.split(',');
  if (parts.length !== 2) return '';
  var bytes = Utilities.base64Decode(parts[1]);
  var blob = Utilities.newBlob(bytes, 'image/jpeg', employeeId + '_' + attendanceType + '_' + Date.now() + '.jpg');
  var folder = getOrCreateSelfieFolder_();
  var file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return file.getUrl();
}

function getOrCreateSelfieFolder_() {
  var folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(DRIVE_FOLDER_NAME);
}

function ensureSheetWithHeaders_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readSettingsMap_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('PENGATURAN_SISTEM');
  var map = {};
  if (!sheet || sheet.getLastRow() < 2) return map;
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
  for (var i = 0; i < rows.length; i++) {
    map[String(rows[i][0])] = rows[i][1];
  }
  return map;
}

function getJakartaDate_() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
}

function getJakartaTime_() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'HH:mm:ss');
}

function getJakartaDateTime_() {
  return Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd'T'HH:mm:ss'+08:00'");
}

function bytesToHex_(bytes) {
  return bytes.map(function(b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function constantTimeEquals_(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonOutput_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
`;
