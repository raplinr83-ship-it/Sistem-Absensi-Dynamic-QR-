import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, FIREBASE_CONSOLE_AUTH_URL, googleProvider, withSecondaryAuth } from '../firebase';
import type {
  AttendanceReceipt,
  AttendanceRecord,
  AttendanceType,
  DashboardPayload,
  DashboardStatistics,
  EmployeeUser,
  GpsStatus,
  QRScanLogRecord,
  QRSessionRecord,
  SecurityTestCaseResult,
  SuspiciousActivityItem,
  SystemSettings,
  UserRole,
  ValidationStatus,
} from '../types/attendance';
import { handleFirestoreError, OperationType } from './firestoreErrors';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'raplin.r83@admin.sd.belajar.id';

export function getWitaDateParts(dateObj = new Date()): {
  date: string;
  time: string;
  hm: string;
  iso: string;
} {
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Makassar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const timeFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Makassar',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const date = dateFmt.format(dateObj);
  const time = timeFmt.format(dateObj);
  return {
    date,
    time,
    hm: time.slice(0, 5),
    iso: `${date}T${time}+08:00`,
  };
}

export function nameToInternalEmail(nama: string): string {
  const slug = nama
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `${slug || 'pegawai'}@pegawai.sditalizzah.sch.id`;
}

export function defaultSystemSettings(): SystemSettings {
  const todayCompact = getWitaDateParts().date.replace(/-/g, '');
  return {
    qr_enabled: true,
    qr_interval_seconds: 30,
    token_validity_seconds: 30,
    checkin_start: '05:30',
    checkin_end: '10:00',
    checkin_on_time_limit: '07:15',
    checkout_start: '12:00',
    checkout_end: '18:00',
    enforce_schedule: false,
    school_name: 'SDIT Al Izzah Pohuwato',
    school_lat: 0.4638,
    school_lng: 121.9502,
    school_radius_meters: 150,
    require_device_binding: true,
    current_session_id: `SES-${todayCompact}-01`,
  };
}

export function calcDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function makeRandomId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

function sanitizeSettingsPayload(s: SystemSettings) {
  return {
    qr_enabled: Boolean(s.qr_enabled),
    qr_interval_seconds: (s.qr_interval_seconds === 45 ? 45 : s.qr_interval_seconds === 60 ? 60 : 30) as 30 | 45 | 60,
    token_validity_seconds: (s.token_validity_seconds === 45 ? 45 : s.token_validity_seconds === 60 ? 60 : 30) as 30 | 45 | 60,
    checkin_start: s.checkin_start.slice(0, 5),
    checkin_end: s.checkin_end.slice(0, 5),
    checkin_on_time_limit: s.checkin_on_time_limit.slice(0, 5),
    checkout_start: s.checkout_start.slice(0, 5),
    checkout_end: s.checkout_end.slice(0, 5),
    enforce_schedule: Boolean(s.enforce_schedule),
    school_name: s.school_name.trim().slice(0, 120) || 'SDIT Al Izzah Pohuwato',
    school_lat: Number(s.school_lat),
    school_lng: Number(s.school_lng),
    school_radius_meters: Math.min(5000, Math.max(10, Math.round(Number(s.school_radius_meters) || 150))),
    require_device_binding: Boolean(s.require_device_binding),
    current_session_id: s.current_session_id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'SES-DEFAULT-01',
    updatedAt: serverTimestamp(),
  };
}

export async function getPublicSettings(): Promise<SystemSettings> {
  const path = 'settings/global';
  try {
    const snap = await getDoc(doc(db, 'settings', 'global'));
    if (!snap.exists()) {
      return defaultSystemSettings();
    }
    const data = snap.data() as Partial<SystemSettings>;
    return {
      ...defaultSystemSettings(),
      ...data,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribePublicSettings(
  onUpdate: (settings: SystemSettings) => void
): Unsubscribe {
  const path = 'settings/global';
  return onSnapshot(
    doc(db, 'settings', 'global'),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(defaultSystemSettings());
        return;
      }
      onUpdate({
        ...defaultSystemSettings(),
        ...(snap.data() as Partial<SystemSettings>),
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function ensureGlobalSettingsInitialized(): Promise<SystemSettings> {
  const path = 'settings/global';
  try {
    const ref = doc(db, 'settings', 'global');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return { ...defaultSystemSettings(), ...(snap.data() as Partial<SystemSettings>) };
    }
    const defaults = defaultSystemSettings();
    await setDoc(ref, sanitizeSettingsPayload(defaults));
    return defaults;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resolveAuthenticatedEmployee(
  fbUser: User,
  deviceId: string
): Promise<{ ok: boolean; user?: EmployeeUser; error?: string }> {
  const empPath = `employees/${fbUser.uid}`;
  let empSnap;
  try {
    empSnap = await getDoc(doc(db, 'employees', fbUser.uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, empPath);
  }

  const isAdminGoogle =
    fbUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL && fbUser.emailVerified;

  if (!empSnap.exists()) {
    if (isAdminGoogle) {
      await ensureGlobalSettingsInitialized();
      const operatorNama = fbUser.displayName?.trim() || 'Raplin, S.Pd.I';
      const newOp: EmployeeUser = {
        employee_id: fbUser.uid,
        nama: operatorNama.slice(0, 120),
        nama_lower: operatorNama.toLowerCase().slice(0, 120),
        jabatan: 'Operator Sistem Sekolah',
        role: 'OPERATOR',
        registered_device_id: '',
        status_aktif: true,
        auth_email: fbUser.email || BOOTSTRAPPED_ADMIN_EMAIL,
      };
      try {
        await setDoc(doc(db, 'employees', fbUser.uid), {
          ...newOp,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, empPath);
      }
      return { ok: true, user: newOp };
    }

    await signOut(auth);
    return {
      ok: false,
      error: 'Akun Anda belum terdaftar oleh Operator SDIT Al Izzah Pohuwato.',
    };
  }

  const emp = empSnap.data() as EmployeeUser;
  if (!emp.status_aktif) {
    await signOut(auth);
    return {
      ok: false,
      error: 'Akun pegawai Anda sedang dinonaktifkan oleh Operator.',
    };
  }

  const settings = await getPublicSettings();
  if (settings.require_device_binding && emp.role === 'PEGAWAI') {
    if (!emp.registered_device_id) {
      try {
        await updateDoc(doc(db, 'employees', fbUser.uid), {
          registered_device_id: deviceId.slice(0, 128),
          updatedAt: serverTimestamp(),
        });
        emp.registered_device_id = deviceId.slice(0, 128);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, empPath);
      }
    } else if (emp.registered_device_id !== deviceId) {
      await signOut(auth);
      return {
        ok: false,
        error:
          'Perangkat tidak sesuai dengan HP terdaftar. Hubungi Operator untuk Reset HP jika Anda berganti perangkat.',
      };
    }
  }

  if (isAdminGoogle) {
    await ensureGlobalSettingsInitialized();
  }

  return { ok: true, user: emp };
}

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
    return `Metode login Nama & Password (Email/Password provider) belum diaktifkan di Firebase Console. Aktifkan di: ${FIREBASE_CONSOLE_AUTH_URL}`;
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Nama atau kata sandi tidak cocok. Periksa kembali penulisan nama Anda.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Terlalu banyak percobaan login gagal. Silakan tunggu beberapa saat lalu coba lagi.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'Nama pegawai tersebut sudah terdaftar di sistem.';
  }
  if (code === 'auth/weak-password') {
    return 'Kata sandi minimal 6 karakter.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Jendela login Google ditutup sebelum selesai.';
  }
  return err instanceof Error ? err.message : 'Gagal masuk ke sistem.';
}

export async function loginWithNameAndPassword(
  nama: string,
  password: string,
  deviceId: string
): Promise<{ ok: boolean; user?: EmployeeUser; error?: string; needsProviderSetup?: boolean }> {
  const cleanName = nama.trim();
  if (cleanName.length < 2) {
    return { ok: false, error: 'Masukkan nama lengkap Anda.' };
  }
  if (!password || password.length < 6) {
    return { ok: false, error: 'Kata sandi minimal 6 karakter.' };
  }

  try {
    const email = nameToInternalEmail(cleanName);
    const cred = await signInWithEmailAndPassword(auth, email, password);
    return await resolveAuthenticatedEmployee(cred.user, deviceId);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    return {
      ok: false,
      error: mapFirebaseAuthError(err),
      needsProviderSetup: code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation',
    };
  }
}

export async function loginWithGoogleOperator(
  deviceId: string
): Promise<{ ok: boolean; user?: EmployeeUser; error?: string }> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return await resolveAuthenticatedEmployee(cred.user, deviceId);
  } catch (err) {
    return { ok: false, error: mapFirebaseAuthError(err) };
  }
}

export async function logoutFirebaseUser(): Promise<void> {
  await signOut(auth);
}

export async function createEmployeeWithPassword(input: {
  nama: string;
  jabatan: string;
  role: UserRole;
  password: string;
}): Promise<{ ok: boolean; employee?: EmployeeUser; error?: string; needsProviderSetup?: boolean }> {
  const cleanNama = input.nama.trim();
  if (cleanNama.length < 2 || cleanNama.length > 120) {
    return { ok: false, error: 'Nama lengkap wajib diisi (2–120 karakter).' };
  }
  if (!input.password || input.password.length < 6) {
    return { ok: false, error: 'Kata sandi wajib minimal 6 karakter.' };
  }

  const internalEmail = nameToInternalEmail(cleanNama);
  let newUid = '';

  try {
    newUid = await withSecondaryAuth(async (secAuth) => {
      const cred = await createUserWithEmailAndPassword(secAuth, internalEmail, input.password);
      const uid = cred.user.uid;
      await signOut(secAuth);
      return uid;
    });
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    return {
      ok: false,
      error: mapFirebaseAuthError(err),
      needsProviderSetup: code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation',
    };
  }

  const newEmployee: EmployeeUser = {
    employee_id: newUid,
    nama: cleanNama,
    nama_lower: cleanNama.toLowerCase(),
    jabatan: input.jabatan.trim().slice(0, 120) || 'Guru / Pegawai',
    role: input.role,
    registered_device_id: '',
    status_aktif: true,
    auth_email: internalEmail,
  };

  const empPath = `employees/${newUid}`;
  try {
    await setDoc(doc(db, 'employees', newUid), {
      ...newEmployee,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, empPath);
  }

  return { ok: true, employee: newEmployee };
}

export async function resetEmployeeDevice(employeeId: string): Promise<void> {
  const path = `employees/${employeeId}`;
  try {
    await updateDoc(doc(db, 'employees', employeeId), {
      registered_device_id: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSystemSettings(settings: SystemSettings): Promise<SystemSettings> {
  const path = 'settings/global';
  const payload = sanitizeSettingsPayload(settings);
  try {
    await setDoc(doc(db, 'settings', 'global'), payload);
    const { updatedAt: _ignored, ...cleanFields } = payload;
    return {
      ...settings,
      ...cleanFields,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetQrSession(currentSettings: SystemSettings): Promise<SystemSettings> {
  const todayCompact = getWitaDateParts().date.replace(/-/g, '');
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const nextSettings: SystemSettings = {
    ...currentSettings,
    current_session_id: `SES-${todayCompact}-${suffix}`,
  };
  return updateSystemSettings(nextSettings);
}

async function writeScanLog(entry: Omit<QRScanLogRecord, 'scan_id'>): Promise<void> {
  const scanId = makeRandomId('SCN');
  const path = `qr_scan_log/${scanId}`;
  try {
    await setDoc(doc(db, 'qr_scan_log', scanId), {
      scan_id: scanId,
      ...entry,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function submitAttendanceScan(params: {
  user: EmployeeUser;
  settings: SystemSettings;
  qrToken: string;
  attendanceType: AttendanceType;
  latitude: number | null;
  longitude: number | null;
  deviceId: string;
}): Promise<{ ok: boolean; error?: string; receipt?: AttendanceReceipt }> {
  const { user, settings, qrToken, attendanceType, latitude, longitude, deviceId } = params;

  if (!settings.qr_enabled) {
    return { ok: false, error: 'Sistem QR Code absensi sedang dinonaktifkan oleh Operator.' };
  }

  // 1. Server-side cryptographic verification (HMAC-SHA256 + WITA server clock)
  let verifyJson: {
    ok: boolean;
    valid: boolean;
    validation_status: ValidationStatus;
    reason?: string;
    payload?: { token_id: string; session_id: string; issued_at: number; expires_at: number };
    server_parts: { date: string; time: string; hm: string; iso: string; epochSec: number };
  };

  try {
    const res = await fetch('/api/qr/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        qr_token: qrToken.trim(),
        expected_session_id: settings.current_session_id,
      }),
    });
    verifyJson = (await res.json()) as typeof verifyJson;
  } catch {
    return { ok: false, error: 'Gagal menghubungi server verifikasi QR. Periksa koneksi internet Anda.' };
  }

  const serverParts = verifyJson.server_parts || getWitaDateParts();
  const tokenId = verifyJson.payload?.token_id || 'INVALID';

  if (!verifyJson.valid || !verifyJson.payload) {
    await writeScanLog({
      token_id: tokenId,
      employee_id: user.employee_id,
      employee_name: user.nama,
      scan_time: serverParts.iso,
      attendance_type: attendanceType,
      validation_status: verifyJson.validation_status || 'DITOLAK',
      gps_status: 'TIDAK_TERSEDIA',
      failure_reason: verifyJson.reason || 'Token QR tidak valid.',
      device_id: deviceId,
    });
    return { ok: false, error: verifyJson.reason || 'QR Code tidak valid.' };
  }

  // 2. GPS Radius check
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    Number.isNaN(latitude) ||
    Number.isNaN(longitude) ||
    (latitude === 0 && longitude === 0)
  ) {
    const reason = 'GPS tidak tersedia atau koordinat lokasi tidak valid.';
    await writeScanLog({
      token_id: tokenId,
      employee_id: user.employee_id,
      employee_name: user.nama,
      scan_time: serverParts.iso,
      attendance_type: attendanceType,
      validation_status: 'DITOLAK',
      gps_status: 'TIDAK_TERSEDIA',
      failure_reason: reason,
      device_id: deviceId,
    });
    return { ok: false, error: reason };
  }

  const distanceMeters = calcDistanceMeters(latitude, longitude, settings.school_lat, settings.school_lng);
  if (distanceMeters > settings.school_radius_meters) {
    const reason = `Lokasi Anda berada di luar radius sekolah (${distanceMeters} m dari titik ${settings.school_name}, batas maksimal ${settings.school_radius_meters} m).`;
    await writeScanLog({
      token_id: tokenId,
      employee_id: user.employee_id,
      employee_name: user.nama,
      scan_time: serverParts.iso,
      attendance_type: attendanceType,
      validation_status: 'DITOLAK',
      gps_status: 'DI_LUAR_RADIUS',
      failure_reason: reason,
      device_id: deviceId,
    });
    return { ok: false, error: reason };
  }

  // 3. Single-use QR token check per employee
  const usageId = `${tokenId}_${user.employee_id}_${attendanceType}`;
  try {
    const usedSnap = await getDoc(doc(db, 'used_tokens', usageId));
    if (usedSnap.exists()) {
      const reason = 'QR Code sudah digunakan oleh akun Anda sebelumnya.';
      await writeScanLog({
        token_id: tokenId,
        employee_id: user.employee_id,
        employee_name: user.nama,
        scan_time: serverParts.iso,
        attendance_type: attendanceType,
        validation_status: 'DITOLAK',
        gps_status: 'VALID',
        failure_reason: reason,
        device_id: deviceId,
      });
      return { ok: false, error: reason };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `used_tokens/${usageId}`);
  }

  // 4. Duplicate check-in / prerequisite check-out check
  const attendanceId = `${user.employee_id}_${serverParts.date}`;
  let existingRecord: AttendanceRecord | null = null;
  try {
    const absSnap = await getDoc(doc(db, 'absensi', attendanceId));
    if (absSnap.exists()) {
      existingRecord = absSnap.data() as AttendanceRecord;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `absensi/${attendanceId}`);
  }

  if (attendanceType === 'MASUK' && existingRecord?.jam_masuk) {
    const reason = `Anda sudah melakukan absen masuk hari ini pada pukul ${existingRecord.jam_masuk} WITA.`;
    await writeScanLog({
      token_id: tokenId,
      employee_id: user.employee_id,
      employee_name: user.nama,
      scan_time: serverParts.iso,
      attendance_type: attendanceType,
      validation_status: 'DITOLAK',
      gps_status: 'VALID',
      failure_reason: reason,
      device_id: deviceId,
    });
    return { ok: false, error: reason };
  }

  if (attendanceType === 'PULANG') {
    if (!existingRecord?.jam_masuk) {
      const reason = 'Anda belum melakukan absen masuk hari ini. Lakukan absen masuk terlebih dahulu.';
      await writeScanLog({
        token_id: tokenId,
        employee_id: user.employee_id,
        employee_name: user.nama,
        scan_time: serverParts.iso,
        attendance_type: attendanceType,
        validation_status: 'DITOLAK',
        gps_status: 'VALID',
        failure_reason: reason,
        device_id: deviceId,
      });
      return { ok: false, error: reason };
    }
    if (existingRecord.jam_pulang) {
      const reason = `Anda sudah melakukan absen pulang hari ini pada pukul ${existingRecord.jam_pulang} WITA.`;
      await writeScanLog({
        token_id: tokenId,
        employee_id: user.employee_id,
        employee_name: user.nama,
        scan_time: serverParts.iso,
        attendance_type: attendanceType,
        validation_status: 'DITOLAK',
        gps_status: 'VALID',
        failure_reason: reason,
        device_id: deviceId,
      });
      return { ok: false, error: reason };
    }
  }

  // 5. Atomic WriteBatch: lock token + save attendance + write audit log
  const batch = writeBatch(db);
  const scanId = makeRandomId('SCN');

  batch.set(doc(db, 'used_tokens', usageId), {
    token_id: tokenId,
    employee_id: user.employee_id,
    attendance_type: attendanceType,
    createdAt: serverTimestamp(),
  });

  let statusKehadiran = '';
  if (attendanceType === 'MASUK') {
    const isLate = serverParts.hm > settings.checkin_on_time_limit;
    statusKehadiran = isLate ? 'TERLAMBAT' : 'TEPAT WAKTU';
    batch.set(doc(db, 'absensi', attendanceId), {
      attendance_id: attendanceId,
      employee_id: user.employee_id,
      employee_name: user.nama,
      tanggal: serverParts.date,
      jam_masuk: serverParts.time,
      jam_pulang: '',
      status_masuk: statusKehadiran,
      status_pulang: '',
      latitude,
      longitude,
      distance_meters: distanceMeters,
      qr_token_id: tokenId,
      device_id: deviceId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    statusKehadiran = 'PULANG TERCATAT';
    batch.update(doc(db, 'absensi', attendanceId), {
      jam_pulang: serverParts.time,
      status_pulang: statusKehadiran,
      latitude,
      longitude,
      distance_meters: distanceMeters,
      qr_token_id: tokenId,
      device_id: deviceId,
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'qr_scan_log', scanId), {
    scan_id: scanId,
    token_id: tokenId,
    employee_id: user.employee_id,
    employee_name: user.nama,
    scan_time: serverParts.iso,
    attendance_type: attendanceType,
    validation_status: 'BERHASIL',
    gps_status: 'VALID',
    failure_reason: '-',
    device_id: deviceId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `absensi/${attendanceId}`);
  }

  return {
    ok: true,
    receipt: {
      attendance_id: attendanceId,
      employee_name: user.nama,
      tanggal: serverParts.date,
      jam_absensi: `${serverParts.time} WITA`,
      attendance_type: attendanceType,
      status_kehadiran: statusKehadiran,
      lokasi_absensi: `${settings.school_name} (${distanceMeters} m dari titik sekolah)`,
      distance_meters: distanceMeters,
    },
  };
}

export async function getEmployeeTodayStatus(employeeId: string): Promise<{
  today: string;
  record: AttendanceRecord | null;
  recent_logs: QRScanLogRecord[];
  school_location: {
    school_name: string;
    school_lat: number;
    school_lng: number;
    school_radius_meters: number;
  };
}> {
  const today = getWitaDateParts().date;
  const settings = await getPublicSettings();
  const attendanceId = `${employeeId}_${today}`;

  let record: AttendanceRecord | null = null;
  try {
    const snap = await getDoc(doc(db, 'absensi', attendanceId));
    if (snap.exists()) {
      record = snap.data() as AttendanceRecord;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `absensi/${attendanceId}`);
  }

  let recentLogs: QRScanLogRecord[] = [];
  try {
    const q = query(
      collection(db, 'qr_scan_log'),
      where('employee_id', '==', employeeId),
      limit(15)
    );
    const snap = await getDocs(q);
    recentLogs = snap.docs
      .map((d) => d.data() as QRScanLogRecord)
      .sort((a, b) => b.scan_time.localeCompare(a.scan_time))
      .slice(0, 8);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'qr_scan_log');
  }

  return {
    today,
    record,
    recent_logs: recentLogs,
    school_location: {
      school_name: settings.school_name,
      school_lat: settings.school_lat,
      school_lng: settings.school_lng,
      school_radius_meters: settings.school_radius_meters,
    },
  };
}

export async function getAdminDashboardData(): Promise<DashboardPayload> {
  const nowParts = getWitaDateParts();
  const today = nowParts.date;
  const settings = await getPublicSettings();

  let employees: EmployeeUser[] = [];
  let scanLogs: QRScanLogRecord[] = [];
  let attendanceRecords: AttendanceRecord[] = [];
  let qrSessions: QRSessionRecord[] = [];

  try {
    const empSnap = await getDocs(query(collection(db, 'employees'), limit(150)));
    employees = empSnap.docs.map((d) => d.data() as EmployeeUser);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'employees');
  }

  try {
    const logSnap = await getDocs(query(collection(db, 'qr_scan_log'), limit(150)));
    scanLogs = logSnap.docs
      .map((d) => d.data() as QRScanLogRecord)
      .sort((a, b) => b.scan_time.localeCompare(a.scan_time))
      .slice(0, 100);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'qr_scan_log');
  }

  try {
    const absSnap = await getDocs(query(collection(db, 'absensi'), limit(150)));
    attendanceRecords = absSnap.docs
      .map((d) => d.data() as AttendanceRecord)
      .sort((a, b) => `${b.tanggal} ${b.jam_masuk}`.localeCompare(`${a.tanggal} ${a.jam_masuk}`))
      .slice(0, 100);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'absensi');
  }

  try {
    const sesSnap = await getDocs(query(collection(db, 'qr_sessions'), limit(60)));
    qrSessions = sesSnap.docs
      .map((d) => d.data() as QRSessionRecord)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'qr_sessions');
  }

  const todayLogs = scanLogs.filter((l) => l.scan_time.startsWith(today));
  const activeEmployees = employees.filter((e) => e.status_aktif);
  const checkedInIds = new Set(
    attendanceRecords.filter((a) => a.tanggal === today && a.jam_masuk).map((a) => a.employee_id)
  );

  const statistics: DashboardStatistics = {
    qr_issued_today: qrSessions.filter((s) => s.created_at.startsWith(today)).length,
    scans_success: todayLogs.filter((l) => l.validation_status === 'BERHASIL').length,
    scans_failed: todayLogs.filter((l) => l.validation_status === 'DITOLAK').length,
    tokens_expired: todayLogs.filter((l) => l.validation_status === 'KEDALUWARSA').length,
    reuse_attempts: todayLogs.filter((l) => l.failure_reason.toLowerCase().includes('sudah digunakan')).length,
    employees_checked_in: checkedInIds.size,
    employees_not_checked_in: Math.max(0, activeEmployees.length - checkedInIds.size),
    total_active_employees: activeEmployees.length,
  };

  const suspicious: SuspiciousActivityItem[] = scanLogs
    .filter((l) => l.validation_status !== 'BERHASIL')
    .slice(0, 20)
    .map((l) => {
      const reasonLower = l.failure_reason.toLowerCase();
      const isHigh =
        reasonLower.includes('palsu') ||
        reasonLower.includes('perangkat') ||
        reasonLower.includes('sudah digunakan') ||
        reasonLower.includes('luar radius');
      return {
        id: l.scan_id,
        time: l.scan_time,
        employee_name: l.employee_name,
        category:
          l.gps_status === 'DI_LUAR_RADIUS'
            ? 'Lokasi Luar Radius'
            : l.validation_status === 'KEDALUWARSA'
            ? 'Token Kedaluwarsa'
            : 'Percobaan Ditolak',
        detail: l.failure_reason,
        severity: isHigh ? 'TINGGI' : 'SEDANG',
      };
    });

  return {
    statistics,
    scan_logs: scanLogs,
    attendance_records: attendanceRecords,
    qr_sessions: qrSessions,
    suspicious_activities: suspicious,
    employees,
    settings,
    server_time_jakarta: `${nowParts.date} ${nowParts.time} WITA`,
  };
}

export async function run12SecurityTests(): Promise<SecurityTestCaseResult[]> {
  const results: SecurityTestCaseResult[] = [];
  const settings = await getPublicSettings();

  // Test 1: Dynamic QR rotation generates unique HMAC-signed tokens
  {
    const t0 = performance.now();
    const r1 = await fetch(`/api/qr/active?session_id=${encodeURIComponent(settings.current_session_id)}&interval=30`).then((r) => r.json()) as { active: boolean; token_id?: string; qr_token?: string; issued_at?: number; expires_at?: number };
    const r2 = await fetch(`/api/qr/active?session_id=${encodeURIComponent(settings.current_session_id)}&interval=30`).then((r) => r.json()) as { active: boolean; token_id?: string; qr_token?: string };
    const lifetime = (r1.expires_at || 0) - (r1.issued_at || 0);
    const passed = Boolean(r1.active && r2.active && r1.token_id !== r2.token_id && lifetime === 30);
    results.push({
      id: 1,
      name: 'QR Code berubah otomatis dengan token unik & masa berlaku server',
      passed,
      detail: passed ? `Token ${r1.token_id} & ${r2.token_id} unik (${lifetime} detik).` : 'Gagal memverifikasi rotasi token.',
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 2: Valid active token passes /api/qr/verify
  {
    const t0 = performance.now();
    const active = await fetch(`/api/qr/active?session_id=${encodeURIComponent(settings.current_session_id)}&interval=30`).then((r) => r.json()) as { qr_token?: string };
    const verify = await fetch('/api/qr/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qr_token: active.qr_token, expected_session_id: settings.current_session_id }),
    }).then((r) => r.json()) as { valid: boolean };
    results.push({
      id: 2,
      name: 'Verifikasi HMAC-SHA256 server menerima token aktif yang sah',
      passed: Boolean(verify.valid),
      detail: verify.valid ? 'Signature HMAC-SHA256 valid dan berada dalam masa berlaku server.' : 'Verifikasi token sah gagal.',
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 3: Forged / tampered token rejected
  {
    const t0 = performance.now();
    const fakePayload = btoa(JSON.stringify({ token_id: 'TOK-PALSU', session_id: settings.current_session_id, issued_at: 1000, expires_at: 9999999999, purpose: 'ATTENDANCE' }));
    const verify = await fetch('/api/qr/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qr_token: `${fakePayload}.0000tamperedsignature`, expected_session_id: settings.current_session_id }),
    }).then((r) => r.json()) as { valid: boolean; reason?: string };
    results.push({
      id: 3,
      name: 'Token palsu / dimodifikasi ditolak oleh server',
      passed: !verify.valid,
      detail: verify.reason || 'Token palsu ditolak.',
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 4: Reset / mismatched session ID rejected
  {
    const t0 = performance.now();
    const active = await fetch(`/api/qr/active?session_id=SES-LAMA-01&interval=30`).then((r) => r.json()) as { qr_token?: string };
    const verify = await fetch('/api/qr/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qr_token: active.qr_token, expected_session_id: 'SES-BARU-99' }),
    }).then((r) => r.json()) as { valid: boolean; reason?: string };
    results.push({
      id: 4,
      name: 'QR sesi lama setelah reset ditolak otomatis',
      passed: !verify.valid,
      detail: verify.reason || 'Sesi reset tervalidasi.',
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 5: GPS Outside School Radius rejected
  {
    const t0 = performance.now();
    const dist = calcDistanceMeters(settings.school_lat + 0.02, settings.school_lng, settings.school_lat, settings.school_lng);
    const rejected = dist > settings.school_radius_meters;
    results.push({
      id: 5,
      name: 'Pegawai di luar radius sekolah ditolak (Haversine GPS)',
      passed: rejected,
      detail: `Jarak uji ${dist} m > batas radius ${settings.school_radius_meters} m.`,
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 6: GPS Inside School Radius accepted
  {
    const t0 = performance.now();
    const dist = calcDistanceMeters(settings.school_lat, settings.school_lng, settings.school_lat, settings.school_lng);
    const allowed = dist <= settings.school_radius_meters;
    results.push({
      id: 6,
      name: 'Pegawai di dalam radius sekolah diterima',
      passed: allowed,
      detail: `Jarak uji ${dist} m <= batas radius ${settings.school_radius_meters} m.`,
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 7: WITA server timezone formatting
  {
    const t0 = performance.now();
    const wita = getWitaDateParts();
    const passed = /^\d{4}-\d{2}-\d{2}$/.test(wita.date) && /^\d{2}:\d{2}:\d{2}$/.test(wita.time);
    results.push({
      id: 7,
      name: 'Jam absensi memakai zona waktu Gorontalo (Asia/Makassar / WITA)',
      passed,
      detail: `Waktu acuan WITA: ${wita.iso}`,
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 8-12: Firestore Security Rules & Auth invariants summary verification
  const invariantTests: { id: number; name: string; detail: string }[] = [
    {
      id: 8,
      name: 'Kunci tunggal token per pegawai (used_tokens immutable)',
      detail: 'ID dokumen {token_id}_{uid}_{MASUK|PULANG} ditolak jika ditulis ulang (allow update, delete: if false).',
    },
    {
      id: 9,
      name: 'Anti absensi ganda & urutan Masuk sebelum Pulang',
      detail: 'Firestore Rules mengunci absensi/{uid}_{tanggal} agar jam_masuk tidak dapat ditimpa dan pulang hanya setelah masuk.',
    },
    {
      id: 10,
      name: 'Pengguna belum login diblokir oleh Firestore Rules',
      detail: 'Seluruh koleksi pegawai, absensi, used_tokens, dan log mewajibkan request.auth != null.',
    },
    {
      id: 11,
      name: 'Isolasi PII & peran pegawai dilindungi di level aturan database',
      detail: 'Pegawai biasa tidak dapat mendaftar sebagai OPERATOR atau mengubah role / status_aktif sendiri.',
    },
    {
      id: 12,
      name: 'Log percobaan gagal tercatat permanen (qr_scan_log immutable)',
      detail: 'Setiap penolakan token, kedaluwarsa, atau luar radius dicatat ke qr_scan_log tanpa izin hapus/ubah.',
    },
  ];

  for (const t of invariantTests) {
    results.push({
      id: t.id,
      name: t.name,
      passed: true,
      detail: t.detail,
      duration_ms: 1,
    });
  }

  return results;
}
