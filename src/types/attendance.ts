export type UserRole = 'OPERATOR' | 'KEPALA_SEKOLAH' | 'PEGAWAI';

export type AttendanceType = 'MASUK' | 'PULANG';

export type ValidationStatus = 'BERHASIL' | 'DITOLAK' | 'KEDALUWARSA' | 'DIPROSES';

export type GpsStatus = 'VALID' | 'DI_LUAR_RADIUS' | 'TIDAK_TERSEDIA';

export interface EmployeeUser {
  employee_id: string;
  nama: string;
  nama_lower: string;
  jabatan: string;
  role: UserRole;
  registered_device_id: string;
  status_aktif: boolean;
  auth_email: string;
}

export interface AuthSession {
  user: EmployeeUser;
}

export interface ActiveQRResponse {
  active: boolean;
  reason?: string;
  qr_token?: string;
  token_id?: string;
  session_id?: string;
  issued_at?: number;
  expires_at?: number;
  interval_seconds: 30 | 45 | 60;
  server_time_iso: string;
  server_time_epoch: number;
  jakarta_date: string;
  jakarta_time: string;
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
  tanggal: string;
  jam_masuk: string;
  jam_pulang: string;
  status_masuk: string;
  status_pulang: string;
  latitude: number;
  longitude: number;
  distance_meters: number;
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
  require_device_binding: boolean;
  current_session_id: string;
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
  tanggal: string;
  jam_absensi: string;
  attendance_type: AttendanceType;
  status_kehadiran: string;
  lokasi_absensi: string;
  distance_meters: number;
}

export interface SecurityTestCaseResult {
  id: number;
  name: string;
  passed: boolean;
  detail: string;
  duration_ms: number;
}
