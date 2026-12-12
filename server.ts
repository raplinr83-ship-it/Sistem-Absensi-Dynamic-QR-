import 'dotenv/config';
import express from 'express';
import path from 'path';
import { issueSignedQrToken, verifySignedQrToken } from './api/_lib/qrCrypto.ts';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'SDIT Al Izzah Pohuwato Dynamic QR Attendance (Firebase + Serverless)',
    });
  });

  // Stateless HMAC-SHA256 Dynamic QR Issuance (matches Vercel /api/qr/active)
  app.get('/api/qr/active', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    const sessionId = typeof req.query.session_id === 'string' ? req.query.session_id : undefined;
    const interval = typeof req.query.interval === 'string' ? Number(req.query.interval) : 30;
    const qr = issueSignedQrToken({ sessionId, intervalSeconds: interval });
    res.json(qr);
  });

  // Stateless HMAC-SHA256 Token & WITA Server-Time Verification (matches Vercel /api/qr/verify)
  app.post('/api/qr/verify', (req, res) => {
    const body = (req.body || {}) as { qr_token?: unknown; expected_session_id?: unknown };
    const qrToken = typeof body.qr_token === 'string' ? body.qr_token : '';
    const expectedSessionId =
      typeof body.expected_session_id === 'string' ? body.expected_session_id : undefined;

    const result = verifySignedQrToken(qrToken, expectedSessionId);
    res.status(result.valid ? 200 : 400).json({
      ok: result.valid,
      ...result,
    });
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
