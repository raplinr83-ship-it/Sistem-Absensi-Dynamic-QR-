import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  authenticateUser,
  createEmployee,
  getActiveQRSession,
  getBootstrapStatus,
  getDashboardData,
  getEmployeeTodayStatus,
  getSafeEmployeeById,
  initializeSystemAccounts,
  issueAuthToken,
  processAttendanceScan,
  resetEmployeeDevice,
  resetQRSession,
  runMandatory12SecurityTests,
  SELFIES_DIR,
  updateSystemSettings,
  verifyAuthToken,
} from './server/attendanceEngine.ts';
import type { AttendanceType, EmployeeUser, UserRole } from './src/types/attendance.ts';

interface AuthenticatedRequest extends Request {
  authUser?: EmployeeUser;
}

const ALLOWED_GAS_HOSTS = new Set(['script.google.com', 'script.googleusercontent.com']);

function validateGasUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('URL Google Apps Script wajib menggunakan HTTPS.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URL tidak boleh mengandung kredensial.');
  }
  if (!ALLOWED_GAS_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error('Host URL tidak diizinkan. Gunakan domain resmi script.google.com.');
  }
  return parsed;
}

async function safeFetchGas(rawUrl: string, payload: Record<string, unknown>): Promise<unknown> {
  let currentUrl = validateGasUrl(rawUrl).toString();
  let method: 'POST' | 'GET' = 'POST';
  let body: string | undefined = JSON.stringify(payload);

  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(currentUrl, {
      method,
      headers: method === 'POST' ? { 'Content-Type': 'text/plain;charset=utf-8' } : undefined,
      body,
      redirect: 'manual',
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) throw new Error('Redirect Google Apps Script tanpa lokasi tujuan.');
      const nextParsed = validateGasUrl(new URL(location, currentUrl).toString());
      currentUrl = nextParsed.toString();
      // GAS 302 redirects after POST should be followed with GET
      method = 'GET';
      body = undefined;
      continue;
    }

    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`Respons Google Apps Script bukan JSON valid (HTTP ${res.status}).`);
    }
  }
  throw new Error('Terlalu banyak pengalihan (redirect) saat menghubungi Google Apps Script.');
}

function requireAuth(roles?: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const decoded = verifyAuthToken(token);
    if (!decoded) {
      res.status(401).json({ ok: false, error: 'Sesi login tidak valid atau telah berakhir. Silakan login kembali.' });
      return;
    }
    const user = getSafeEmployeeById(decoded.employee_id);
    if (!user || !user.status_aktif) {
      res.status(401).json({ ok: false, error: 'Akun pengguna tidak ditemukan atau tidak aktif.' });
      return;
    }
    if (roles && !roles.includes(user.role)) {
      res.status(403).json({ ok: false, error: 'Anda tidak memiliki hak akses untuk tindakan ini.' });
      return;
    }
    req.authUser = user;
    next();
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'SDIT Al Izzah Pohuwato Dynamic QR Attendance' });
  });

  // Bootstrap & Auth
  app.get('/api/auth/bootstrap-status', (_req, res) => {
    res.json(getBootstrapStatus());
  });

  app.post('/api/auth/bootstrap', async (req, res) => {
    const { operator_password, employee_default_pin } = req.body as {
      operator_password?: string;
      employee_default_pin?: string;
    };
    const result = await initializeSystemAccounts(operator_password || '', employee_default_pin || '');
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/auth/login', async (req, res) => {
    const { nip, password, device_id } = req.body as {
      nip?: string;
      password?: string;
      device_id?: string;
    };
    const authRes = await authenticateUser(nip || '', password || '', device_id);
    if (!authRes.ok || !authRes.user) {
      res.status(401).json({ ok: false, error: authRes.error });
      return;
    }
    const issued = issueAuthToken(authRes.user);
    res.json({
      ok: true,
      token: issued.token,
      expires_at: issued.expires_at,
      user: authRes.user,
    });
  });

  app.get('/api/auth/me', requireAuth(), (req: AuthenticatedRequest, res) => {
    res.json({ ok: true, user: req.authUser });
  });

  // Monitor QR Active Endpoint (public kiosk screen, server-authoritative token)
  app.get('/api/qr/active', async (_req, res) => {
    try {
      const dash = getDashboardData();
      if (dash.settings.backend_mode === 'LIVE_GAS' && dash.settings.gas_web_app_url) {
        const gasRes = await safeFetchGas(dash.settings.gas_web_app_url, {
          action: 'getActiveQRSession',
        });
        res.json(gasRes);
        return;
      }
      const qr = await getActiveQRSession();
      res.json(qr);
    } catch (err) {
      res.status(502).json({
        active: false,
        reason: err instanceof Error ? err.message : 'Gagal terhubung ke backend QR.',
        interval_seconds: 30,
        server_time_iso: new Date().toISOString(),
        server_time_epoch: Math.floor(Date.now() / 1000),
        jakarta_date: '',
        jakarta_time: '',
      });
    }
  });

  // Reset QR Session (Operator only)
  app.post('/api/qr/reset', requireAuth(['OPERATOR']), async (_req, res) => {
    try {
      const dash = getDashboardData();
      if (dash.settings.backend_mode === 'LIVE_GAS' && dash.settings.gas_web_app_url) {
        const gasRes = await safeFetchGas(dash.settings.gas_web_app_url, {
          action: 'resetQRSession',
        });
        res.json({ ok: true, qr: gasRes });
        return;
      }
      const qr = await resetQRSession();
      res.json({ ok: true, qr });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal reset sesi QR.' });
    }
  });

  // Employee Scan & Submit Attendance
  app.post('/api/attendance/scan', requireAuth(), async (req: AuthenticatedRequest, res) => {
    try {
      const { qr_token, attendance_type, latitude, longitude, device_id, selfie_data_url } = req.body as {
        qr_token?: string;
        attendance_type?: AttendanceType;
        latitude?: number | null;
        longitude?: number | null;
        device_id?: string;
        selfie_data_url?: string;
      };

      if (attendance_type !== 'MASUK' && attendance_type !== 'PULANG') {
        res.status(400).json({ ok: false, error: 'Jenis absensi harus MASUK atau PULANG.' });
        return;
      }

      const dash = getDashboardData();
      if (dash.settings.backend_mode === 'LIVE_GAS' && dash.settings.gas_web_app_url) {
        const gasRes = await safeFetchGas(dash.settings.gas_web_app_url, {
          action: attendance_type === 'MASUK' ? 'processCheckIn' : 'processCheckOut',
          employee_id: req.authUser!.employee_id,
          nip: req.authUser!.nip,
          employee_name: req.authUser!.nama,
          qr_token: qr_token || '',
          attendance_type,
          latitude: typeof latitude === 'number' ? latitude : null,
          longitude: typeof longitude === 'number' ? longitude : null,
          device_id: device_id || '',
          selfie_data_url: selfie_data_url || '',
        });
        res.json(gasRes);
        return;
      }

      const result = await processAttendanceScan({
        employee_id: req.authUser!.employee_id,
        qr_token: qr_token || '',
        attendance_type,
        latitude: typeof latitude === 'number' ? latitude : null,
        longitude: typeof longitude === 'number' ? longitude : null,
        device_id: device_id || '',
        selfie_data_url,
      });

      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Terjadi kesalahan server.' });
    }
  });

  app.get('/api/attendance/my-today', requireAuth(), (req: AuthenticatedRequest, res) => {
    const status = getEmployeeTodayStatus(req.authUser!.employee_id);
    const dash = getDashboardData();
    res.json({
      ok: true,
      ...status,
      school_location: {
        school_name: dash.settings.school_name,
        school_lat: dash.settings.school_lat,
        school_lng: dash.settings.school_lng,
        school_radius_meters: dash.settings.school_radius_meters,
        require_selfie: dash.settings.require_selfie,
      },
    });
  });

  // Admin Dashboard (Operator & Kepala Sekolah)
  app.get('/api/admin/dashboard', requireAuth(['OPERATOR', 'KEPALA_SEKOLAH']), async (_req, res) => {
    const data = getDashboardData();
    res.json({ ok: true, ...data });
  });

  // Update QR Settings (Operator ONLY)
  app.put('/api/admin/settings', requireAuth(['OPERATOR']), async (req, res) => {
    const body = req.body as Record<string, unknown>;
    if (typeof body.gas_web_app_url === 'string' && body.gas_web_app_url.trim().length > 0) {
      try {
        validateGasUrl(body.gas_web_app_url.trim());
      } catch (err) {
        res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'URL GAS tidak valid.' });
        return;
      }
    }
    const updated = await updateSystemSettings(body);
    res.json({ ok: true, settings: updated });
  });

  // Test GAS Connection (Operator ONLY)
  app.post('/api/admin/gas-test', requireAuth(['OPERATOR']), async (req, res) => {
    try {
      const { gas_web_app_url } = req.body as { gas_web_app_url?: string };
      if (!gas_web_app_url) {
        res.status(400).json({ ok: false, error: 'Masukkan URL Web App Google Apps Script terlebih dahulu.' });
        return;
      }
      validateGasUrl(gas_web_app_url.trim());
      const result = await safeFetchGas(gas_web_app_url.trim(), { action: 'ping' });
      res.json({ ok: true, result });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menghubungi GAS.' });
    }
  });

  // Manage Employees (Operator ONLY)
  app.post('/api/admin/employees', requireAuth(['OPERATOR']), async (req, res) => {
    const { nip, nama, jabatan, role, password } = req.body as {
      nip?: string;
      nama?: string;
      jabatan?: string;
      role?: UserRole;
      password?: string;
    };
    const allowedRole: UserRole = role === 'OPERATOR' || role === 'KEPALA_SEKOLAH' ? role : 'PEGAWAI';
    const result = await createEmployee({
      nip: nip || '',
      nama: nama || '',
      jabatan: jabatan || 'Pegawai',
      role: allowedRole,
      password: password || '',
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/admin/employees/:id/reset-device', requireAuth(['OPERATOR']), async (req, res) => {
    const result = await resetEmployeeDevice(String(req.params.id));
    res.status(result.ok ? 200 : 404).json(result);
  });

  // Run 12 Mandatory Security Tests (Operator & Kepala Sekolah)
  app.post('/api/admin/tests/run', requireAuth(['OPERATOR', 'KEPALA_SEKOLAH']), async (_req, res) => {
    const results = await runMandatory12SecurityTests();
    res.json({ ok: true, results });
  });

  // Protected Selfie File Retrieval (Path-Traversal Safe)
  app.get('/api/selfies/:filename', requireAuth(['OPERATOR', 'KEPALA_SEKOLAH', 'PEGAWAI']), (req, res) => {
    const filename = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.jpg$/.test(filename)) {
      res.status(400).json({ ok: false, error: 'Nama file tidak valid.' });
      return;
    }
    const resolved = path.resolve(SELFIES_DIR, filename);
    if (!resolved.startsWith(SELFIES_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ ok: false, error: 'Foto tidak ditemukan.' });
      return;
    }
    res.sendFile(resolved);
  });

  // Mount Vite middleware in dev or serve built assets in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server SDIT Al Izzah Pohuwato berjalan di http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});
