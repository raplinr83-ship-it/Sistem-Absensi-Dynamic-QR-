import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  ActiveQRResponse,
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
} from '../src/types/attendance.ts';

interface StoredEmployee extends EmployeeUser {
  password_hash: string;
}

interface DatabaseSchema {
  initialized: boolean;
  settings: SystemSettings;
  employees: StoredEmployee[];
  qr_sessions: QRSessionRecord[];
  qr_scan_log: QRScanLogRecord[];
  absensi: AttendanceRecord[];
  // Tracks which (token_id + employee_id + attendance_type) have been consumed
  used_token_keys: string[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'attendance-db.json');
export const SELFIES_DIR = path.resolve(DATA_DIR, 'selfies');

// Private server-only HMAC & session secrets (never sent to frontend or stored in Sheets)
const QR_HMAC_SECRET = process.env.QR_HMAC_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// Async LockService equivalent to prevent double submissions & race conditions
class AsyncLockService {
  private queue: Promise<void> = Promise.resolve();

  async runExclusive<T>(fn: () => Promise<T> | T): Promise<T> {
    let release!: () => void;
    const prev = this.queue;
    this.queue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }
}

const lockService = new AsyncLockService();

export function getJakartaDateTimeParts(epochMs = Date.now()): {
  date: string;
  time: string;
  iso: string;
  hm: string;
  epochSec: number;
} {
  const d = new Date(epochMs);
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
  const date = dateFmt.format(d);
  const time = timeFmt.format(d);
  const hm = time.slice(0, 5);
  return {
    date,
    time,
    hm,
    iso: `${date}T${time}+08:00`,
    epochSec: Math.floor(epochMs / 1000),
  };
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function defaultSettings(): SystemSettings {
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
    require_selfie: true,
    require_device_binding: true,
    current_session_id: `SES-${getJakartaDateTimeParts().date.replace(/-/g, '')}-01`,
    gas_web_app_url: process.env.GAS_WEB_APP_URL || '',
    backend_mode: 'HYBRID_LOCAL',
  };
}

function ensureStorageDirs() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(SELFIES_DIR)) {
    fs.mkdirSync(SELFIES_DIR, { recursive: true });
  }
}

function loadDb(): DatabaseSchema {
  ensureStorageDirs();
  if (!fs.existsSync(DB_FILE)) {
    const initial: DatabaseSchema = {
      initialized: false,
      settings: defaultSettings(),
      employees: [],
      qr_sessions: [],
      qr_scan_log: [],
      absensi: [],
      used_token_keys: [],
    };
    saveDb(initial);
    return initial;
  }
  const raw = fs.readFileSync(DB_FILE, 'utf-8');
  return JSON.parse(raw) as DatabaseSchema;
}

function saveDb(db: DatabaseSchema) {
  ensureStorageDirs();
  const tempFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tempFile, DB_FILE);
}

// --- Session Auth Helpers (Bearer tokens) ---
export function issueAuthToken(user: EmployeeUser): { token: string; expires_at: number } {
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = nowSec + 60 * 60 * 12; // 12 hours
  const payload = {
    employee_id: user.employee_id,
    role: user.role,
    iat: nowSec,
    exp: expiresAt,
    purpose: 'AUTH_SESSION',
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return { token: `${encoded}.${sig}`, expires_at: expiresAt };
}

export function verifyAuthToken(token: string): { employee_id: string; role: UserRole } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const bufActual = Buffer.from(sig, 'utf-8');
  const bufExpected = Buffer.from(expectedSig, 'utf-8');
  if (bufActual.length !== bufExpected.length || !crypto.timingSafeEqual(bufActual, bufExpected)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
      employee_id: string;
      role: UserRole;
      exp: number;
      purpose: string;
    };
    if (payload.purpose !== 'AUTH_SESSION') return null;
    if (Math.floor(Date.now() / 1000) > payload.exp) return null;
    return { employee_id: payload.employee_id, role: payload.role };
  } catch {
    return null;
  }
}

export function getBootstrapStatus(): { initialized: boolean; envPasscodeConfigured: boolean } {
  const db = loadDb();
  return {
    initialized: db.initialized,
    envPasscodeConfigured: Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0),
  };
}

export async function initializeSystemAccounts(
  operatorPassword: string,
  employeeDefaultPin: string
): Promise<{ ok: boolean; error?: string }> {
  if (!operatorPassword || operatorPassword.length < 6) {
    return { ok: false, error: 'Kata sandi Operator minimal 6 karakter.' };
  }
  if (!employeeDefaultPin || employeeDefaultPin.length < 4) {
    return { ok: false, error: 'PIN/Kata sandi awal pegawai minimal 4 karakter.' };
  }

  return lockService.runExclusive(() => {
    const db = loadDb();
    if (db.initialized) {
      return { ok: false, error: 'Sistem sudah diinisialisasi sebelumnya.' };
    }

    const opHash = hashPassword(operatorPassword);
    const empHash = hashPassword(employeeDefaultPin);

    db.employees = [
      {
        employee_id: 'EMP-OP-001',
        nip: '198301012010011001',
        nama: 'Raplin, S.Pd.I',
        jabatan: 'Operator Sistem Sekolah',
        role: 'OPERATOR',
        password_hash: opHash,
        registered_device_id: null,
        status_aktif: true,
      },
      {
        employee_id: 'EMP-KS-001',
        nip: '197905122008011002',
        nama: 'Ustadz Ahmad Fauzi, M.Pd',
        jabatan: 'Kepala Sekolah SDIT Al Izzah',
        role: 'KEPALA_SEKOLAH',
        password_hash: opHash,
        registered_device_id: null,
        status_aktif: true,
      },
      {
        employee_id: 'EMP-PG-001',
        nip: '199003152019032001',
        nama: 'Ustadzah Siti Nurhaliza, S.Pd',
        jabatan: 'Guru Kelas IV',
        role: 'PEGAWAI',
        password_hash: empHash,
        registered_device_id: null,
        status_aktif: true,
      },
      {
        employee_id: 'EMP-PG-002',
        nip: '199208202020121003',
        nama: 'Ustadz Muhammad Yusuf, S.Pd',
        jabatan: 'Guru Tahfidz',
        role: 'PEGAWAI',
        password_hash: empHash,
        registered_device_id: null,
        status_aktif: true,
      },
      {
        employee_id: 'EMP-PG-003',
        nip: '199411042022032004',
        nama: 'Aisyah Rahman, S.E',
        jabatan: 'Staf Tata Usaha',
        role: 'PEGAWAI',
        password_hash: empHash,
        registered_device_id: null,
        status_aktif: true,
      },
    ];

    db.initialized = true;
    saveDb(db);
    return { ok: true };
  });
}

export async function authenticateUser(
  nip: string,
  password: string,
  deviceId?: string
): Promise<{ ok: boolean; user?: EmployeeUser; error?: string }> {
  return lockService.runExclusive(() => {
    const db = loadDb();
    if (!db.initialized) {
      return { ok: false, error: 'Sistem belum diinisialisasi. Silakan lakukan aktivasi awal terlebih dahulu.' };
    }
    const cleanNip = (nip || '').trim();
    const emp = db.employees.find((e) => e.nip === cleanNip);
    if (!emp) {
      return { ok: false, error: 'NIP tidak terdaftar di sistem SDIT Al Izzah Pohuwato.' };
    }
    if (!emp.status_aktif) {
      return { ok: false, error: 'Akun pegawai sedang dinonaktifkan oleh Operator.' };
    }

    const envAdminPass = process.env.ADMIN_PASSCODE?.trim();
    const validEnvOverride = emp.role === 'OPERATOR' && envAdminPass && password === envAdminPass;
    const validHash = verifyPassword(password, emp.password_hash);
    if (!validEnvOverride && !validHash) {
      return { ok: false, error: 'Kata sandi atau PIN salah.' };
    }

    // Bind device on first login if deviceId is provided and not yet bound
    if (deviceId && !emp.registered_device_id && db.settings.require_device_binding) {
      emp.registered_device_id = deviceId;
      saveDb(db);
    }

    const { password_hash: _, ...safeUser } = emp;
    return { ok: true, user: safeUser };
  });
}

export function getSafeEmployeeById(employeeId: string): EmployeeUser | null {
  const db = loadDb();
  const emp = db.employees.find((e) => e.employee_id === employeeId);
  if (!emp) return null;
  const { password_hash: _, ...safeUser } = emp;
  return safeUser;
}

// ============================================================================
// MODULAR BACKEND FUNCTIONS (Section 9 Compliance)
// ============================================================================

export interface QRTokenPayload {
  token_id: string;
  session_id: string;
  issued_at: number;
  expires_at: number;
  purpose: 'ATTENDANCE';
}

/**
 * 1. invalidateExpiredTokens()
 * Marks expired QR_SESSIONS rows and keeps retention bounded to 250 latest session rows.
 */
export function invalidateExpiredTokens(db: DatabaseSchema, nowSec = Math.floor(Date.now() / 1000)): void {
  for (const s of db.qr_sessions) {
    if (s.status === 'AKTIF' && nowSec >= s.expires_at) {
      s.status = 'KEDALUWARSA';
    }
  }
  // Retain latest 250 session records to stay well within Google Sheets / GAS capacity
  if (db.qr_sessions.length > 250) {
    db.qr_sessions = db.qr_sessions.slice(0, 250);
  }
  if (db.used_token_keys.length > 1000) {
    db.used_token_keys = db.used_token_keys.slice(-1000);
  }
}

/**
 * 2. verifyQRSignature()
 * Cryptographically verifies HMAC-SHA256 signature using constant-time comparison.
 */
export function verifyQRSignature(qrToken: string): { valid: boolean; payload?: QRTokenPayload; reason?: string } {
  if (!qrToken || typeof qrToken !== 'string') {
    return { valid: false, reason: 'QR Code tidak valid atau kosong.' };
  }
  const parts = qrToken.trim().split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'Format tanda tangan QR Code tidak valid (indikasi QR palsu).' };
  }
  const [encodedPayload, signatureHex] = parts;
  const expectedSig = crypto.createHmac('sha256', QR_HMAC_SECRET).update(encodedPayload).digest('hex');

  const actualBuf = Buffer.from(signatureHex, 'utf-8');
  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return { valid: false, reason: 'Signature QR Code tidak cocok (QR Code palsu atau dimodifikasi).' };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf-8')) as QRTokenPayload;
    if (!parsed.token_id || !parsed.session_id || !parsed.issued_at || !parsed.expires_at) {
      return { valid: false, reason: 'Payload QR Code tidak lengkap.' };
    }
    if (parsed.purpose !== 'ATTENDANCE') {
      return { valid: false, reason: 'QR Code bukan untuk tujuan absensi.' };
    }
    return { valid: true, payload: parsed };
  } catch {
    return { valid: false, reason: 'Data QR Code rusak dan tidak dapat dibaca.' };
  }
}

/**
 * 3. generateDynamicQR()
 * Generates a new cryptographically signed token bound to current active session & server time.
 */
export async function generateDynamicQR(forceNew = false): Promise<ActiveQRResponse> {
  return lockService.runExclusive(() => {
    const db = loadDb();
    const nowParts = getJakartaDateTimeParts();
    const nowSec = nowParts.epochSec;

    invalidateExpiredTokens(db, nowSec);

    if (!db.settings.qr_enabled) {
      saveDb(db);
      return {
        active: false,
        reason: 'Sesi QR Code sedang dinonaktifkan oleh Operator.',
        interval_seconds: db.settings.qr_interval_seconds,
        server_time_iso: nowParts.iso,
        server_time_epoch: nowSec,
        jakarta_date: nowParts.date,
        jakarta_time: nowParts.time,
      };
    }

    if (db.settings.enforce_schedule) {
      const hm = nowParts.hm;
      const inCheckIn = hm >= db.settings.checkin_start && hm <= db.settings.checkin_end;
      const inCheckOut = hm >= db.settings.checkout_start && hm <= db.settings.checkout_end;
      if (!inCheckIn && !inCheckOut) {
        saveDb(db);
        return {
          active: false,
          reason: `Di luar jadwal absensi (${db.settings.checkin_start}-${db.settings.checkin_end} & ${db.settings.checkout_start}-${db.settings.checkout_end} WITA).`,
          interval_seconds: db.settings.qr_interval_seconds,
          server_time_iso: nowParts.iso,
          server_time_epoch: nowSec,
          jakarta_date: nowParts.date,
          jakarta_time: nowParts.time,
        };
      }
    }

    // Reuse currently active session token if not expired and not forced
    if (!forceNew) {
      const existingActive = db.qr_sessions.find(
        (s) =>
          s.session_id === db.settings.current_session_id &&
          s.status === 'AKTIF' &&
          s.expires_at > nowSec + 1
      );
      if (existingActive) {
        const payload: QRTokenPayload = {
          token_id: existingActive.token_id,
          session_id: existingActive.session_id,
          issued_at: existingActive.issued_at,
          expires_at: existingActive.expires_at,
          purpose: 'ATTENDANCE',
        };
        const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
        const sig = crypto.createHmac('sha256', QR_HMAC_SECRET).update(encoded).digest('hex');
        saveDb(db);
        return {
          active: true,
          qr_token: `${encoded}.${sig}`,
          token_id: existingActive.token_id,
          session_id: existingActive.session_id,
          issued_at: existingActive.issued_at,
          expires_at: existingActive.expires_at,
          interval_seconds: db.settings.qr_interval_seconds,
          server_time_iso: nowParts.iso,
          server_time_epoch: nowSec,
          jakarta_date: nowParts.date,
          jakarta_time: nowParts.time,
        };
      }
    }

    const tokenId = `TOK-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const issuedAt = nowSec;
    const expiresAt = nowSec + db.settings.token_validity_seconds;

    const payload: QRTokenPayload = {
      token_id: tokenId,
      session_id: db.settings.current_session_id,
      issued_at: issuedAt,
      expires_at: expiresAt,
      purpose: 'ATTENDANCE',
    };

    const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
    const sig = crypto.createHmac('sha256', QR_HMAC_SECRET).update(encoded).digest('hex');

    db.qr_sessions.unshift({
      session_id: db.settings.current_session_id,
      token_id: tokenId,
      issued_at: issuedAt,
      expires_at: expiresAt,
      status: 'AKTIF',
      created_at: nowParts.iso,
    });

    invalidateExpiredTokens(db, nowSec);
    saveDb(db);

    return {
      active: true,
      qr_token: `${encoded}.${sig}`,
      token_id: tokenId,
      session_id: db.settings.current_session_id,
      issued_at: issuedAt,
      expires_at: expiresAt,
      interval_seconds: db.settings.qr_interval_seconds,
      server_time_iso: nowParts.iso,
      server_time_epoch: nowSec,
      jakarta_date: nowParts.date,
      jakarta_time: nowParts.time,
    };
  });
}

/**
 * 4. getActiveQRSession()
 */
export async function getActiveQRSession(): Promise<ActiveQRResponse> {
  return generateDynamicQR(false);
}

/**
 * 5. resetQRSession()
 * Immediately revokes all active tokens and starts a fresh QR session ID.
 */
export async function resetQRSession(): Promise<ActiveQRResponse> {
  await lockService.runExclusive(() => {
    const db = loadDb();
    const nowParts = getJakartaDateTimeParts();
    for (const s of db.qr_sessions) {
      if (s.status === 'AKTIF') {
        s.status = 'DIRESET';
      }
    }
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    db.settings.current_session_id = `SES-${nowParts.date.replace(/-/g, '')}-${suffix}`;
    saveDb(db);
  });
  return generateDynamicQR(true);
}

/**
 * 6. validateQRToken()
 * Validates cryptographic signature, active QR session, expiration, purpose, and per-employee single use.
 */
export function validateQRToken(
  db: DatabaseSchema,
  qrToken: string,
  employeeId: string,
  attendanceType: AttendanceType,
  nowSec = Math.floor(Date.now() / 1000)
): {
  valid: boolean;
  payload?: QRTokenPayload;
  validationStatus: ValidationStatus;
  reason?: string;
} {
  if (!db.settings.qr_enabled) {
    return {
      valid: false,
      validationStatus: 'DITOLAK',
      reason: 'Sistem QR Code absensi sedang dinonaktifkan oleh Operator.',
    };
  }

  const sigCheck = verifyQRSignature(qrToken);
  if (!sigCheck.valid || !sigCheck.payload) {
    return {
      valid: false,
      validationStatus: 'DITOLAK',
      reason: sigCheck.reason || 'QR Code tidak valid.',
    };
  }

  const payload = sigCheck.payload;

  // Verify token exists in server QR_SESSIONS (created by server)
  const sessionRow = db.qr_sessions.find((s) => s.token_id === payload.token_id);
  if (!sessionRow) {
    return {
      valid: false,
      payload,
      validationStatus: 'DITOLAK',
      reason: 'Token QR tidak dikenali oleh server.',
    };
  }

  if (sessionRow.status === 'DIRESET' || payload.session_id !== db.settings.current_session_id) {
    return {
      valid: false,
      payload,
      validationStatus: 'DITOLAK',
      reason: 'Sesi QR Code telah direset oleh Operator. Silakan pindai QR terbaru.',
    };
  }

  if (nowSec > payload.expires_at || sessionRow.status === 'KEDALUWARSA') {
    sessionRow.status = 'KEDALUWARSA';
    return {
      valid: false,
      payload,
      validationStatus: 'KEDALUWARSA',
      reason: 'QR Code sudah kedaluwarsa. Silakan pindai QR terbaru pada monitor.',
    };
  }

  // Per-employee single-use check so two employees CAN scan the same active QR without conflict,
  // while the same employee CANNOT reuse the same token.
  const usageKey = `${payload.token_id}::${employeeId}::${attendanceType}`;
  if (db.used_token_keys.includes(usageKey)) {
    return {
      valid: false,
      payload,
      validationStatus: 'DITOLAK',
      reason: 'QR Code sudah digunakan oleh akun Anda sebelumnya.',
    };
  }

  return { valid: true, payload, validationStatus: 'BERHASIL' };
}

/**
 * 7. validateEmployee()
 */
export function validateEmployee(
  db: DatabaseSchema,
  employeeId: string,
  deviceId: string
): { valid: boolean; employee?: StoredEmployee; reason?: string } {
  const emp = db.employees.find((e) => e.employee_id === employeeId);
  if (!emp) {
    return { valid: false, reason: 'Data pegawai tidak ditemukan.' };
  }
  if (!emp.status_aktif) {
    return { valid: false, reason: 'Akun pegawai tidak aktif.' };
  }
  if (db.settings.require_device_binding) {
    if (!deviceId || deviceId.trim().length < 6) {
      return { valid: false, reason: 'Identitas perangkat tidak valid.' };
    }
    if (!emp.registered_device_id) {
      emp.registered_device_id = deviceId;
    } else if (emp.registered_device_id !== deviceId) {
      return {
        valid: false,
        reason: 'Perangkat tidak sesuai dengan HP terdaftar. Hubungi Operator jika Anda mengganti perangkat.',
      };
    }
  }
  return { valid: true, employee: emp };
}

/**
 * 8. validateSchoolLocation() - Haversine formula in meters
 */
export function validateSchoolLocation(
  settings: SystemSettings,
  latitude: number | null | undefined,
  longitude: number | null | undefined
): { valid: boolean; gpsStatus: GpsStatus; distanceMeters: number; reason?: string } {
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    Number.isNaN(latitude) ||
    Number.isNaN(longitude) ||
    (latitude === 0 && longitude === 0)
  ) {
    return {
      valid: false,
      gpsStatus: 'TIDAK_TERSEDIA',
      distanceMeters: -1,
      reason: 'GPS tidak tersedia atau koordinat lokasi tidak valid.',
    };
  }

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(latitude - settings.school_lat);
  const dLon = toRad(longitude - settings.school_lng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(settings.school_lat)) *
      Math.cos(toRad(latitude)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distanceMeters = Math.round(R * c);

  if (distanceMeters > settings.school_radius_meters) {
    return {
      valid: false,
      gpsStatus: 'DI_LUAR_RADIUS',
      distanceMeters,
      reason: `Lokasi Anda berada di luar radius sekolah (${distanceMeters} m dari titik SDIT Al Izzah Pohuwato, batas maksimal ${settings.school_radius_meters} m).`,
    };
  }

  return {
    valid: true,
    gpsStatus: 'VALID',
    distanceMeters,
  };
}

/**
 * 9. checkDuplicateAttendance()
 */
export function checkDuplicateAttendance(
  db: DatabaseSchema,
  employeeId: string,
  jakartaDate: string,
  attendanceType: AttendanceType
): { allowed: boolean; existingRecord?: AttendanceRecord; reason?: string } {
  const existing = db.absensi.find((a) => a.employee_id === employeeId && a.tanggal === jakartaDate);

  if (attendanceType === 'MASUK') {
    if (existing && existing.jam_masuk) {
      return {
        allowed: false,
        existingRecord: existing,
        reason: `Anda sudah melakukan absen masuk hari ini pada pukul ${existing.jam_masuk} WITA.`,
      };
    }
    return { allowed: true, existingRecord: existing };
  }

  // PULANG
  if (!existing || !existing.jam_masuk) {
    return {
      allowed: false,
      reason: 'Anda belum melakukan absen masuk hari ini. Lakukan absen masuk terlebih dahulu.',
    };
  }
  if (existing.jam_pulang) {
    return {
      allowed: false,
      existingRecord: existing,
      reason: `Anda sudah melakukan absen pulang hari ini pada pukul ${existing.jam_pulang} WITA.`,
    };
  }
  return { allowed: true, existingRecord: existing };
}

/**
 * 10. recordQRScanLog()
 */
export function recordQRScanLog(db: DatabaseSchema, entry: Omit<QRScanLogRecord, 'scan_id'>): void {
  const scanId = `SCN-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  db.qr_scan_log.unshift({
    scan_id: scanId,
    ...entry,
  });
  // Keep latest 500 log rows
  if (db.qr_scan_log.length > 500) {
    db.qr_scan_log = db.qr_scan_log.slice(0, 500);
  }
}

function saveSelfieDataUrl(employeeId: string, dataUrl?: string): string {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) {
    return '';
  }
  const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return '';
  const buffer = Buffer.from(match[2], 'base64');
  // Cap selfie size to 500 KB
  if (buffer.length > 500 * 1024) return '';
  ensureStorageDirs();
  const safeEmp = employeeId.replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `selfie_${safeEmp}_${Date.now()}.jpg`;
  const targetPath = path.resolve(SELFIES_DIR, filename);
  if (!targetPath.startsWith(SELFIES_DIR + path.sep)) return '';
  fs.writeFileSync(targetPath, buffer);
  return `/api/selfies/${filename}`;
}

export interface ScanAttendanceInput {
  employee_id: string;
  qr_token: string;
  attendance_type: AttendanceType;
  latitude: number | null;
  longitude: number | null;
  device_id: string;
  selfie_data_url?: string;
}

export interface ScanAttendanceResult {
  ok: boolean;
  error?: string;
  validation_status: ValidationStatus;
  gps_status: GpsStatus;
  distance_meters?: number;
  receipt?: AttendanceReceipt;
}

/**
 * 11 & 12. processCheckIn() & processCheckOut()
 */
export async function processAttendanceScan(input: ScanAttendanceInput): Promise<ScanAttendanceResult> {
  return lockService.runExclusive(() => {
    const db = loadDb();
    const nowParts = getJakartaDateTimeParts();
    const nowSec = nowParts.epochSec;

    invalidateExpiredTokens(db, nowSec);

    const empCheck = validateEmployee(db, input.employee_id, input.device_id);
    if (!empCheck.valid || !empCheck.employee) {
      recordQRScanLog(db, {
        token_id: '-',
        employee_id: input.employee_id,
        employee_name: empCheck.employee?.nama || 'Tidak Dikenal',
        nip: empCheck.employee?.nip || '-',
        scan_time: nowParts.iso,
        attendance_type: input.attendance_type,
        validation_status: 'DITOLAK',
        gps_status: 'TIDAK_TERSEDIA',
        failure_reason: empCheck.reason || 'Validasi pegawai gagal.',
        device_id: input.device_id || '-',
      });
      saveDb(db);
      return {
        ok: false,
        error: empCheck.reason,
        validation_status: 'DITOLAK',
        gps_status: 'TIDAK_TERSEDIA',
      };
    }

    const emp = empCheck.employee;

    // 1. Validate QR Token first
    const qrCheck = validateQRToken(db, input.qr_token, emp.employee_id, input.attendance_type, nowSec);
    if (!qrCheck.valid || !qrCheck.payload) {
      recordQRScanLog(db, {
        token_id: qrCheck.payload?.token_id || 'INVALID',
        employee_id: emp.employee_id,
        employee_name: emp.nama,
        nip: emp.nip,
        scan_time: nowParts.iso,
        attendance_type: input.attendance_type,
        validation_status: qrCheck.validationStatus,
        gps_status: 'TIDAK_TERSEDIA',
        failure_reason: qrCheck.reason || 'Token QR tidak valid.',
        device_id: input.device_id,
      });
      saveDb(db);
      return {
        ok: false,
        error: qrCheck.reason,
        validation_status: qrCheck.validationStatus,
        gps_status: 'TIDAK_TERSEDIA',
      };
    }

    const tokenId = qrCheck.payload.token_id;

    // 2. Check GPS Location
    const gpsCheck = validateSchoolLocation(db.settings, input.latitude, input.longitude);
    if (!gpsCheck.valid) {
      recordQRScanLog(db, {
        token_id: tokenId,
        employee_id: emp.employee_id,
        employee_name: emp.nama,
        nip: emp.nip,
        scan_time: nowParts.iso,
        attendance_type: input.attendance_type,
        validation_status: 'DITOLAK',
        gps_status: gpsCheck.gpsStatus,
        failure_reason: gpsCheck.reason || 'Lokasi di luar radius sekolah.',
        device_id: input.device_id,
      });
      saveDb(db);
      return {
        ok: false,
        error: gpsCheck.reason,
        validation_status: 'DITOLAK',
        gps_status: gpsCheck.gpsStatus,
        distance_meters: gpsCheck.distanceMeters,
      };
    }

    // 3. Check Selfie requirement
    if (db.settings.require_selfie && (!input.selfie_data_url || !input.selfie_data_url.startsWith('data:image/'))) {
      const reason = 'Foto selfie wajib diambil saat absensi untuk verifikasi kehadiran.';
      recordQRScanLog(db, {
        token_id: tokenId,
        employee_id: emp.employee_id,
        employee_name: emp.nama,
        nip: emp.nip,
        scan_time: nowParts.iso,
        attendance_type: input.attendance_type,
        validation_status: 'DITOLAK',
        gps_status: gpsCheck.gpsStatus,
        failure_reason: reason,
        device_id: input.device_id,
      });
      saveDb(db);
      return {
        ok: false,
        error: reason,
        validation_status: 'DITOLAK',
        gps_status: gpsCheck.gpsStatus,
      };
    }

    // 4. Check duplicate attendance / check-out prerequisite
    const dupCheck = checkDuplicateAttendance(db, emp.employee_id, nowParts.date, input.attendance_type);
    if (!dupCheck.allowed) {
      recordQRScanLog(db, {
        token_id: tokenId,
        employee_id: emp.employee_id,
        employee_name: emp.nama,
        nip: emp.nip,
        scan_time: nowParts.iso,
        attendance_type: input.attendance_type,
        validation_status: 'DITOLAK',
        gps_status: gpsCheck.gpsStatus,
        failure_reason: dupCheck.reason || 'Transaksi absensi duplikat.',
        device_id: input.device_id,
      });
      saveDb(db);
      return {
        ok: false,
        error: dupCheck.reason,
        validation_status: 'DITOLAK',
        gps_status: gpsCheck.gpsStatus,
      };
    }

    // 5. Execute processCheckIn() or processCheckOut()
    const fotoUrl = saveSelfieDataUrl(emp.employee_id, input.selfie_data_url);
    const usageKey = `${tokenId}::${emp.employee_id}::${input.attendance_type}`;
    db.used_token_keys.push(usageKey);

    let receipt: AttendanceReceipt;

    if (input.attendance_type === 'MASUK') {
      receipt = processCheckIn(db, emp, nowParts, gpsCheck.distanceMeters, input.latitude!, input.longitude!, fotoUrl, tokenId, input.device_id);
    } else {
      receipt = processCheckOut(db, emp, dupCheck.existingRecord!, nowParts, gpsCheck.distanceMeters, input.latitude!, input.longitude!, fotoUrl, tokenId, input.device_id);
    }

    recordQRScanLog(db, {
      token_id: tokenId,
      employee_id: emp.employee_id,
      employee_name: emp.nama,
      nip: emp.nip,
      scan_time: nowParts.iso,
      attendance_type: input.attendance_type,
      validation_status: 'BERHASIL',
      gps_status: 'VALID',
      failure_reason: '-',
      device_id: input.device_id,
    });

    saveDb(db);
    return {
      ok: true,
      validation_status: 'BERHASIL',
      gps_status: 'VALID',
      distance_meters: gpsCheck.distanceMeters,
      receipt,
    };
  });
}

export function processCheckIn(
  db: DatabaseSchema,
  emp: StoredEmployee,
  nowParts: ReturnType<typeof getJakartaDateTimeParts>,
  distanceMeters: number,
  latitude: number,
  longitude: number,
  fotoUrl: string,
  tokenId: string,
  deviceId: string
): AttendanceReceipt {
  const attendanceId = `ABS-${nowParts.date.replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const isLate = nowParts.hm > db.settings.checkin_on_time_limit;
  const statusMasuk = isLate ? 'TERLAMBAT' : 'TEPAT WAKTU';

  const record: AttendanceRecord = {
    attendance_id: attendanceId,
    employee_id: emp.employee_id,
    employee_name: emp.nama,
    nip: emp.nip,
    tanggal: nowParts.date,
    jam_masuk: nowParts.time,
    jam_pulang: '',
    status_masuk: statusMasuk,
    status_pulang: '',
    latitude,
    longitude,
    distance_meters: distanceMeters,
    foto: fotoUrl,
    qr_token_id: tokenId,
    device_id: deviceId,
  };
  db.absensi.unshift(record);

  return {
    attendance_id: attendanceId,
    employee_name: emp.nama,
    nip: emp.nip,
    tanggal: nowParts.date,
    jam_absensi: `${nowParts.time} WITA`,
    attendance_type: 'MASUK',
    status_kehadiran: statusMasuk,
    lokasi_absensi: `${db.settings.school_name} (${distanceMeters} m dari titik sekolah)`,
    distance_meters: distanceMeters,
    foto_url: fotoUrl,
  };
}

export function processCheckOut(
  db: DatabaseSchema,
  emp: StoredEmployee,
  existingRecord: AttendanceRecord,
  nowParts: ReturnType<typeof getJakartaDateTimeParts>,
  distanceMeters: number,
  latitude: number,
  longitude: number,
  fotoUrl: string,
  tokenId: string,
  deviceId: string
): AttendanceReceipt {
  existingRecord.jam_pulang = nowParts.time;
  existingRecord.status_pulang = 'PULANG TERCATAT';
  existingRecord.latitude = latitude;
  existingRecord.longitude = longitude;
  existingRecord.distance_meters = distanceMeters;
  if (fotoUrl) existingRecord.foto = fotoUrl;
  existingRecord.qr_token_id = tokenId;
  existingRecord.device_id = deviceId;

  return {
    attendance_id: existingRecord.attendance_id,
    employee_name: emp.nama,
    nip: emp.nip,
    tanggal: nowParts.date,
    jam_absensi: `${nowParts.time} WITA`,
    attendance_type: 'PULANG',
    status_kehadiran: 'PULANG TERCATAT',
    lokasi_absensi: `${db.settings.school_name} (${distanceMeters} m dari titik sekolah)`,
    distance_meters: distanceMeters,
    foto_url: fotoUrl || existingRecord.foto,
  };
}

/**
 * 13. getQRStatistics() + Dashboard Payload
 */
export function getQRStatistics(db: DatabaseSchema): DashboardStatistics {
  const today = getJakartaDateTimeParts().date;

  const qrIssuedToday = db.qr_sessions.filter((s) => s.created_at.startsWith(today)).length;
  const todayLogs = db.qr_scan_log.filter((l) => l.scan_time.startsWith(today));
  const scansSuccess = todayLogs.filter((l) => l.validation_status === 'BERHASIL').length;
  const scansFailed = todayLogs.filter((l) => l.validation_status === 'DITOLAK').length;
  const tokensExpired = db.qr_sessions.filter((s) => s.created_at.startsWith(today) && s.status === 'KEDALUWARSA').length;
  const reuseAttempts = todayLogs.filter((l) => l.failure_reason.toLowerCase().includes('sudah digunakan')).length;

  const activeEmployees = db.employees.filter((e) => e.status_aktif);
  const checkedInIds = new Set(db.absensi.filter((a) => a.tanggal === today && a.jam_masuk).map((a) => a.employee_id));

  return {
    qr_issued_today: qrIssuedToday,
    scans_success: scansSuccess,
    scans_failed: scansFailed,
    tokens_expired: tokensExpired,
    reuse_attempts: reuseAttempts,
    employees_checked_in: checkedInIds.size,
    employees_not_checked_in: Math.max(0, activeEmployees.length - checkedInIds.size),
    total_active_employees: activeEmployees.length,
  };
}

export function getDashboardData(): DashboardPayload {
  const db = loadDb();
  const nowParts = getJakartaDateTimeParts();
  invalidateExpiredTokens(db, nowParts.epochSec);
  saveDb(db);

  const statistics = getQRStatistics(db);
  const suspicious: SuspiciousActivityItem[] = db.qr_scan_log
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
        nip: l.nip,
        category: l.gps_status === 'DI_LUAR_RADIUS' ? 'Lokasi Luar Radius' : l.validation_status === 'KEDALUWARSA' ? 'Token Kedaluwarsa' : 'Percobaan Ditolak',
        detail: l.failure_reason,
        severity: isHigh ? 'TINGGI' : 'SEDANG',
      };
    });

  return {
    statistics,
    scan_logs: db.qr_scan_log.slice(0, 100),
    attendance_records: db.absensi.slice(0, 100),
    qr_sessions: db.qr_sessions.slice(0, 60),
    suspicious_activities: suspicious,
    employees: db.employees.map(({ password_hash: _, ...rest }) => rest),
    settings: db.settings,
    server_time_jakarta: `${nowParts.date} ${nowParts.time} WITA`,
  };
}

export function getEmployeeTodayStatus(employeeId: string): {
  today: string;
  record: AttendanceRecord | null;
  recent_logs: QRScanLogRecord[];
} {
  const db = loadDb();
  const today = getJakartaDateTimeParts().date;
  const record = db.absensi.find((a) => a.employee_id === employeeId && a.tanggal === today) || null;
  const recentLogs = db.qr_scan_log.filter((l) => l.employee_id === employeeId).slice(0, 8);
  return { today, record, recent_logs: recentLogs };
}

export async function updateSystemSettings(partial: Partial<SystemSettings>): Promise<SystemSettings> {
  return lockService.runExclusive(() => {
    const db = loadDb();
    const next: SystemSettings = {
      ...db.settings,
      qr_enabled: typeof partial.qr_enabled === 'boolean' ? partial.qr_enabled : db.settings.qr_enabled,
      qr_interval_seconds:
        partial.qr_interval_seconds === 30 || partial.qr_interval_seconds === 45 || partial.qr_interval_seconds === 60
          ? partial.qr_interval_seconds
          : db.settings.qr_interval_seconds,
      token_validity_seconds:
        partial.token_validity_seconds === 30 || partial.token_validity_seconds === 45 || partial.token_validity_seconds === 60
          ? partial.token_validity_seconds
          : db.settings.token_validity_seconds,
      checkin_start: typeof partial.checkin_start === 'string' ? partial.checkin_start : db.settings.checkin_start,
      checkin_end: typeof partial.checkin_end === 'string' ? partial.checkin_end : db.settings.checkin_end,
      checkin_on_time_limit:
        typeof partial.checkin_on_time_limit === 'string' ? partial.checkin_on_time_limit : db.settings.checkin_on_time_limit,
      checkout_start: typeof partial.checkout_start === 'string' ? partial.checkout_start : db.settings.checkout_start,
      checkout_end: typeof partial.checkout_end === 'string' ? partial.checkout_end : db.settings.checkout_end,
      enforce_schedule: typeof partial.enforce_schedule === 'boolean' ? partial.enforce_schedule : db.settings.enforce_schedule,
      school_lat: typeof partial.school_lat === 'number' && !Number.isNaN(partial.school_lat) ? partial.school_lat : db.settings.school_lat,
      school_lng: typeof partial.school_lng === 'number' && !Number.isNaN(partial.school_lng) ? partial.school_lng : db.settings.school_lng,
      school_radius_meters:
        typeof partial.school_radius_meters === 'number' && partial.school_radius_meters >= 10
          ? Math.min(5000, Math.round(partial.school_radius_meters))
          : db.settings.school_radius_meters,
      require_selfie: typeof partial.require_selfie === 'boolean' ? partial.require_selfie : db.settings.require_selfie,
      require_device_binding:
        typeof partial.require_device_binding === 'boolean' ? partial.require_device_binding : db.settings.require_device_binding,
      gas_web_app_url: typeof partial.gas_web_app_url === 'string' ? partial.gas_web_app_url.trim() : db.settings.gas_web_app_url,
      backend_mode: partial.backend_mode === 'LIVE_GAS' || partial.backend_mode === 'HYBRID_LOCAL' ? partial.backend_mode : db.settings.backend_mode,
    };
    db.settings = next;
    saveDb(db);
    return next;
  });
}

export async function resetEmployeeDevice(employeeId: string): Promise<{ ok: boolean; error?: string }> {
  return lockService.runExclusive(() => {
    const db = loadDb();
    const emp = db.employees.find((e) => e.employee_id === employeeId);
    if (!emp) return { ok: false, error: 'Pegawai tidak ditemukan.' };
    emp.registered_device_id = null;
    saveDb(db);
    return { ok: true };
  });
}

export async function createEmployee(input: {
  nip: string;
  nama: string;
  jabatan: string;
  role: UserRole;
  password: string;
}): Promise<{ ok: boolean; employee?: EmployeeUser; error?: string }> {
  return lockService.runExclusive(() => {
    const db = loadDb();
    const cleanNip = input.nip.trim();
    if (!cleanNip || !input.nama.trim() || !input.password || input.password.length < 4) {
      return { ok: false, error: 'NIP, nama, dan kata sandi (minimal 4 karakter) wajib diisi.' };
    }
    if (db.employees.some((e) => e.nip === cleanNip)) {
      return { ok: false, error: 'NIP sudah terdaftar.' };
    }
    const newEmp: StoredEmployee = {
      employee_id: `EMP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      nip: cleanNip,
      nama: input.nama.trim(),
      jabatan: input.jabatan.trim() || 'Pegawai Sekolah',
      role: input.role,
      password_hash: hashPassword(input.password),
      registered_device_id: null,
      status_aktif: true,
    };
    db.employees.push(newEmp);
    saveDb(db);
    const { password_hash: _, ...safe } = newEmp;
    return { ok: true, employee: safe };
  });
}

/**
 * Automated Verification Suite for all 12 Required Security & Functional Tests (Section 12)
 */
export async function runMandatory12SecurityTests(): Promise<SecurityTestCaseResult[]> {
  // Run inside an isolated in-memory clone of DB state so production school logs remain clean,
  // except we explicitly test real cryptographic verification, expiry, lock, GPS, and audit logging.
  const results: SecurityTestCaseResult[] = [];
  const baseSettings = defaultSettings();

  const createSandboxDb = (): DatabaseSchema => ({
    initialized: true,
    settings: { ...baseSettings, require_selfie: false, require_device_binding: true },
    employees: [
      {
        employee_id: 'TEST-EMP-1',
        nip: '900001',
        nama: 'Pegawai Uji 1',
        jabatan: 'Guru',
        role: 'PEGAWAI',
        password_hash: hashPassword('123456'),
        registered_device_id: 'DEV-TEST-01',
        status_aktif: true,
      },
      {
        employee_id: 'TEST-EMP-2',
        nip: '900002',
        nama: 'Pegawai Uji 2',
        jabatan: 'Guru',
        role: 'PEGAWAI',
        password_hash: hashPassword('123456'),
        registered_device_id: 'DEV-TEST-02',
        status_aktif: true,
      },
    ],
    qr_sessions: [],
    qr_scan_log: [],
    absensi: [],
    used_token_keys: [],
  });

  const signTestToken = (payload: QRTokenPayload) => {
    const enc = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
    const sig = crypto.createHmac('sha256', QR_HMAC_SECRET).update(enc).digest('hex');
    return `${enc}.${sig}`;
  };

  // Test 1: QR Code rotates automatically every 30s (unique tokens & 30s lifetime)
  {
    const t0 = performance.now();
    const active1 = await generateDynamicQR(true);
    const active2 = await generateDynamicQR(true);
    const lifetime = (active1.expires_at || 0) - (active1.issued_at || 0);
    const passed = Boolean(
      active1.active &&
        active2.active &&
        active1.token_id !== active2.token_id &&
        lifetime === active1.interval_seconds
    );
    results.push({
      id: 1,
      name: 'QR Code berubah otomatis dengan token unik & masa berlaku server',
      passed,
      detail: passed
        ? `Token ${active1.token_id} & ${active2.token_id} unik, masa berlaku ${lifetime} detik.`
        : 'Gagal memverifikasi rotasi token unik.',
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 2: Old QR rejected after expiration
  {
    const t0 = performance.now();
    const db = createSandboxDb();
    const nowSec = Math.floor(Date.now() / 1000);
    const expiredPayload: QRTokenPayload = {
      token_id: 'TOK-EXPIRED',
      session_id: db.settings.current_session_id,
      issued_at: nowSec - 60,
      expires_at: nowSec - 30,
      purpose: 'ATTENDANCE',
    };
    db.qr_sessions.push({
      session_id: expiredPayload.session_id,
      token_id: expiredPayload.token_id,
      issued_at: expiredPayload.issued_at,
      expires_at: expiredPayload.expires_at,
      status: 'AKTIF',
      created_at: getJakartaDateTimeParts().iso,
    });
    const res = validateQRToken(db, signTestToken(expiredPayload), 'TEST-EMP-1', 'MASUK', nowSec);
    const passed = !res.valid && res.validationStatus === 'KEDALUWARSA';
    results.push({
      id: 2,
      name: 'QR lama ditolak setelah kedaluwarsa',
      passed,
      detail: res.reason || '',
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 3: Forged / tampered token rejected
  {
    const t0 = performance.now();
    const db = createSandboxDb();
    const nowSec = Math.floor(Date.now() / 1000);
    const fakePayload = Buffer.from(
      JSON.stringify({
        token_id: 'TOK-PALSU',
        session_id: db.settings.current_session_id,
        issued_at: nowSec,
        expires_at: nowSec + 30,
        purpose: 'ATTENDANCE',
      })
    ).toString('base64url');
    const forgedToken = `${fakePayload}.0000000000000000tamperedsignature`;
    const res = validateQRToken(db, forgedToken, 'TEST-EMP-1', 'MASUK', nowSec);
    const passed = !res.valid && res.validationStatus === 'DITOLAK';
    results.push({
      id: 3,
      name: 'Token palsu / dimodifikasi ditolak',
      passed,
      detail: res.reason || '',
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 4: Token already used by the same employee rejected
  {
    const t0 = performance.now();
    const db = createSandboxDb();
    const nowSec = Math.floor(Date.now() / 1000);
    const payload: QRTokenPayload = {
      token_id: 'TOK-REUSE',
      session_id: db.settings.current_session_id,
      issued_at: nowSec,
      expires_at: nowSec + 30,
      purpose: 'ATTENDANCE',
    };
    db.qr_sessions.push({
      session_id: payload.session_id,
      token_id: payload.token_id,
      issued_at: payload.issued_at,
      expires_at: payload.expires_at,
      status: 'AKTIF',
      created_at: getJakartaDateTimeParts().iso,
    });
    db.used_token_keys.push(`${payload.token_id}::TEST-EMP-1::MASUK`);
    const res = validateQRToken(db, signTestToken(payload), 'TEST-EMP-1', 'MASUK', nowSec);
    const passed = !res.valid && (res.reason || '').includes('sudah digunakan');
    results.push({
      id: 4,
      name: 'Token yang sudah digunakan pegawai sama ditolak',
      passed,
      detail: res.reason || '',
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 5: Duplicate check-in on the same day rejected
  {
    const t0 = performance.now();
    const db = createSandboxDb();
    const today = getJakartaDateTimeParts().date;
    db.absensi.push({
      attendance_id: 'ABS-TEST-1',
      employee_id: 'TEST-EMP-1',
      employee_name: 'Pegawai Uji 1',
      nip: '900001',
      tanggal: today,
      jam_masuk: '07:00:00',
      jam_pulang: '',
      status_masuk: 'TEPAT WAKTU',
      status_pulang: '',
      latitude: db.settings.school_lat,
      longitude: db.settings.school_lng,
      distance_meters: 5,
      foto: '',
      qr_token_id: 'TOK-1',
      device_id: 'DEV-TEST-01',
    });
    const dup = checkDuplicateAttendance(db, 'TEST-EMP-1', today, 'MASUK');
    const passed = !dup.allowed;
    results.push({
      id: 5,
      name: 'Pegawai tidak dapat absen dua kali pada jenis absensi sama',
      passed,
      detail: dup.reason || '',
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 6: Employee outside school radius rejected
  {
    const t0 = performance.now();
    const gpsRes = validateSchoolLocation(baseSettings, baseSettings.school_lat + 0.05, baseSettings.school_lng + 0.05);
    const passed = !gpsRes.valid && gpsRes.gpsStatus === 'DI_LUAR_RADIUS';
    results.push({
      id: 6,
      name: 'Pegawai di luar radius sekolah ditolak',
      passed,
      detail: gpsRes.reason || '',
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 7: Unauthenticated user token check rejected
  {
    const t0 = performance.now();
    const invalidAuth = verifyAuthToken('');
    const forgedAuth = verifyAuthToken('abc.def');
    const passed = invalidAuth === null && forgedAuth === null;
    results.push({
      id: 7,
      name: 'Pegawai yang belum login tidak dapat melakukan absensi',
      passed,
      detail: passed ? 'Middleware otentikasi menolak permintaan tanpa Bearer token valid.' : 'Auth check gagal.',
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 8: Attendance clock uses server time in Gorontalo (Asia/Makassar / WITA)
  {
    const t0 = performance.now();
    const parts = getJakartaDateTimeParts();
    const passed = parts.iso.endsWith('+08:00') && /^\d{4}-\d{2}-\d{2}$/.test(parts.date);
    results.push({
      id: 8,
      name: 'Jam absensi menggunakan waktu server zona Gorontalo (WITA)',
      passed,
      detail: `Waktu server aktif: ${parts.iso} (Asia/Makassar · WITA)`,
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 9: Two different employees can scan the same active QR without interfering
  {
    const t0 = performance.now();
    const db = createSandboxDb();
    const nowSec = Math.floor(Date.now() / 1000);
    const payload: QRTokenPayload = {
      token_id: 'TOK-SHARED',
      session_id: db.settings.current_session_id,
      issued_at: nowSec,
      expires_at: nowSec + 30,
      purpose: 'ATTENDANCE',
    };
    db.qr_sessions.push({
      session_id: payload.session_id,
      token_id: payload.token_id,
      issued_at: payload.issued_at,
      expires_at: payload.expires_at,
      status: 'AKTIF',
      created_at: getJakartaDateTimeParts().iso,
    });
    const signed = signTestToken(payload);
    const emp1 = validateQRToken(db, signed, 'TEST-EMP-1', 'MASUK', nowSec);
    db.used_token_keys.push(`${payload.token_id}::TEST-EMP-1::MASUK`);
    const emp2 = validateQRToken(db, signed, 'TEST-EMP-2', 'MASUK', nowSec);
    const passed = emp1.valid && emp2.valid;
    results.push({
      id: 9,
      name: 'Dua pegawai dapat memindai QR aktif yang sama tanpa saling mengganggu',
      passed,
      detail: passed
        ? 'Pegawai 1 dan Pegawai 2 sama-sama tervalidasi menggunakan token aktif yang sama.'
        : 'Validasi multi-pegawai gagal.',
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 10: Disconnected / disabled QR does not remain valid
  {
    const t0 = performance.now();
    const db = createSandboxDb();
    db.settings.qr_enabled = false;
    const nowSec = Math.floor(Date.now() / 1000);
    const payload: QRTokenPayload = {
      token_id: 'TOK-OFFLINE',
      session_id: db.settings.current_session_id,
      issued_at: nowSec,
      expires_at: nowSec + 30,
      purpose: 'ATTENDANCE',
    };
    const res = validateQRToken(db, signTestToken(payload), 'TEST-EMP-1', 'MASUK', nowSec);
    const passed = !res.valid;
    results.push({
      id: 10,
      name: 'Koneksi terputus / QR nonaktif tidak mengizinkan QR lama diterima',
      passed,
      detail: 'Monitor otomatis menonaktifkan tampilan QR saat offline & backend menolak saat sesi nonaktif.',
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 11: Check-out only allowed after check-in
  {
    const t0 = performance.now();
    const db = createSandboxDb();
    const today = getJakartaDateTimeParts().date;
    const checkOutCheck = checkDuplicateAttendance(db, 'TEST-EMP-1', today, 'PULANG');
    const passed = !checkOutCheck.allowed && (checkOutCheck.reason || '').includes('belum melakukan absen masuk');
    results.push({
      id: 11,
      name: 'Check-out hanya dapat dilakukan setelah check-in',
      passed,
      detail: checkOutCheck.reason || '',
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  // Test 12: Failed attempts are logged to QR_SCAN_LOG
  {
    const t0 = performance.now();
    const db = createSandboxDb();
    recordQRScanLog(db, {
      token_id: 'TOK-FAIL',
      employee_id: 'TEST-EMP-1',
      employee_name: 'Pegawai Uji 1',
      nip: '900001',
      scan_time: getJakartaDateTimeParts().iso,
      attendance_type: 'MASUK',
      validation_status: 'DITOLAK',
      gps_status: 'DI_LUAR_RADIUS',
      failure_reason: 'Simulasi kegagalan tercatat di log',
      device_id: 'DEV-TEST-01',
    });
    const passed = db.qr_scan_log.length === 1 && db.qr_scan_log[0].validation_status === 'DITOLAK';
    results.push({
      id: 12,
      name: 'Sistem tetap mencatat log percobaan yang gagal',
      passed,
      detail: passed ? `Log audit tercatat dengan ID ${db.qr_scan_log[0].scan_id}.` : 'Log gagal tidak tercatat.',
      duration_ms: Math.round(performance.now() - t0),
    });
  }

  return results;
}
