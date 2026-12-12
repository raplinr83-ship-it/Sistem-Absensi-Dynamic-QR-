# Security Specification: SDIT Al Izzah Pohuwato Attendance Firestore Rules

## 1. Data Invariants
1. Global configuration lives exclusively at `/settings/global` and contains no PII or secrets; only an Operator or verified bootstrapped admin may create or modify it.
2. Employees are keyed by their Firebase Auth UID (`/employees/{employeeId}`); self-elevation of `role` or `status_aktif` is blocked, and non-leadership users cannot list or read other employees' profiles (`auth_email`, `registered_device_id`).
3. An active employee can bind `registered_device_id` exactly once when currently empty (`""`), and cannot overwrite or clear an existing bound device ID without Operator intervention.
4. Daily attendance records (`/absensi/{attendanceId}`) are keyed deterministically as `{uid}_{YYYY-MM-DD}`, preventing duplicate check-in (`create`) and enforcing check-out (`update`) only when `jam_masuk` already exists and `jam_pulang == ""`.
5. Used QR token locks (`/used_tokens/{usageId}`) are keyed as `{token_id}_{uid}_{MASUK|PULANG}` and are immutable after creation, blocking token replay by the same employee.
6. Scan audit logs (`/qr_scan_log/{scanId}`) are immutable after creation and scoped so employees can only create and read their own logs while leadership (`OPERATOR` / `KEPALA_SEKOLAH`) can audit all logs.

## 2. The Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Employee Read**: Unauthenticated client runs `get` or `list` on `/employees`.
2. **Self-Assigned Operator Role**: Regular employee creates `/employees/{uid}` with `role: "OPERATOR"` without admin authorization.
3. **Privilege Escalation Update**: Regular employee updates their own `/employees/{uid}` changing `role` from `"PEGAWAI"` to `"OPERATOR"`.
4. **Device Lock Bypass**: Employee with `registered_device_id: "DEV-111"` attempts to update `registered_device_id` to `"DEV-222"`.
5. **Shadow Field Injection**: Employee creates `/absensi/{uid}_2026-12-12` including an undeclared ghost field `adminOverride: true`.
6. **Spoofed Attendance Owner**: Employee A creates `/absensi/{uidB}_2026-12-12` with `employee_id: uidB`.
7. **Duplicate Check-In**: Employee attempts `create` on existing `/absensi/{uid}_2026-12-12` or attempts `update` modifying `jam_masuk`.
8. **Check-Out Without Check-In**: Employee attempts `create` on `/absensi/{uid}_2026-12-12` with `jam_masuk: ""` and `jam_pulang: "15:00:00"`.
9. **Double Check-Out**: Employee attempts `update` on `/absensi/{uid}_2026-12-12` when `jam_pulang` is already non-empty.
10. **Token Replay Mutation**: Employee attempts `update` or `delete` on `/used_tokens/{token}_{uid}_MASUK`.
11. **Backdated Timestamp Tampering**: Employee creates `/qr_scan_log/{scanId}` with `createdAt` set to a past client timestamp instead of `request.time`.
12. **Email Spoofing Admin Bypass**: Attacker authenticates with matching admin email where `email_verified == false` and attempts to update `/settings/global`.
