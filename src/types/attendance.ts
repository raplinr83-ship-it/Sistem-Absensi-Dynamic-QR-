export type UserRole = 'OPERATOR' | 'KEPALA_SEKOLAH' | 'PEGAWAI';

export type AttendanceType = 'MASUK' | 'PULANG';

export type ValidationStatus = 'BERHASIL' | 'DITOLAK' | 'KEDALUWARSA' | 'DIPROSES';

export type GpsStatus = 'VALID' | 'DI_LUAR_RADIUS' | 'TIDAK_TERSEDIA';

export interface EmployeeUser {
  employee_id: string;
  nip: string;
  nama: string;
  jabatan: string;
  role: UserRole;
  registered_device_id: string | null;
  status_aktif: boolean;
}

export interface AuthSession {
  token: string;
  user: EmployeeUser;
  expires_at: number;
}

export interface ActiveQRResponse {
  active: boolean;
  reason?: string;
  qr_token?: string;
  token_id?: string;
  session_id?: string;
  issued_at?: number;
  expires_at?: number;
  interval_seconds: number;
  server_time_iso: string;
  server_time_epoch: number;
  jakarta_date: string;
  jakarta_time: string;
  schedule_window?: string;
}

export interface QRSessionRecord {
  session_id: string;
  token_id: string;
  issued_at: number;
  expires_at: number;
  status: 'AKTIF' | 'KEDALUWARSA' | 'DIRESET';
  created_at: string;
}

export interface QRScanLogRecord {
  scan_id: string;
  token_id: string;
  employee_id: string;
  employee_name: string;
  nip: string;
  scan_time: string;
  attendance_type: AttendanceType;
  validation_status: ValidationStatus;
  gps_status: GpsStatus;
  failure_reason: string;
  device_id: string;
}

export interface AttendanceRecord {
  attendance_id: string;
  employee_id: string;
  employee_name: string;
  nip: string;
  tanggal: string;
  jam_masuk: string;
  jam_pulang: string;
  status_masuk: string;
  status_pulang: string;
  latitude: number;
  longitude: number;
  distance_meters: number;
  foto: string;
  qr_token_id: string;
  device_id: string;
}

export interface SystemSettings {
  qr_enabled: boolean;
  qr_interval_seconds: 30 | 45 | 60;
  token_validity_seconds: 30 | 45 | 60;
  checkin_start: string;
  checkin_end: string;
  checkin_on_time_limit: string;
  checkout_start: string;
  checkout_end: string;
  enforce_schedule: boolean;
  school_name: string;
  school_lat: number;
  school_lng: number;
  school_radius_meters: number;
  require_selfie: boolean;
  require_device_binding: boolean;
  current_session_id: string;
  gas_web_app_url: string;
  backend_mode: 'HYBRID_LOCAL' | 'LIVE_GAS';
}

export interface DashboardStatistics {
  qr_issued_today: number;
  scans_success: number;
  scans_failed: number;
  tokens_expired: number;
  reuse_attempts: number;
  employees_checked_in: number;
  employees_not_checked_in: number;
  total_active_employees: number;
}

export interface SuspiciousActivityItem {
  id: string;
  time: string;
  employee_name: string;
  nip: string;
  category: string;
  detail: string;
  severity: 'TINGGI' | 'SEDANG';
}

export interface DashboardPayload {
  statistics: DashboardStatistics;
  scan_logs: QRScanLogRecord[];
  attendance_records: AttendanceRecord[];
  qr_sessions: QRSessionRecord[];
  suspicious_activities: SuspiciousActivityItem[];
  employees: EmployeeUser[];
  settings: SystemSettings;
  server_time_jakarta: string;
}

export interface AttendanceReceipt {
  attendance_id: string;
  employee_name: string;
  nip: string;
  tanggal: string;
  jam_absensi: string;
  attendance_type: AttendanceType;
  status_kehadiran: string;
  lokasi_absensi: string;
  distance_meters: number;
  foto_url: string;
}

export interface SecurityTestCaseResult {
  id: number;
  name: string;
  passed: boolean;
  detail: string;
  duration_ms: number;
}
