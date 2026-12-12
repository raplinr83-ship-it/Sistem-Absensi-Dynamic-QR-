import { verifySignedQrToken } from '../_lib/qrCrypto.js';

interface ServerlessReq {
  method?: string;
  body?: unknown;
}

interface ServerlessRes {
  status: (code: number) => ServerlessRes;
  json: (data: unknown) => void;
}

export default function handler(req: ServerlessReq, res: ServerlessRes) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  let parsedBody: Record<string, unknown> = {};
  if (typeof req.body === 'string') {
    try {
      parsedBody = JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      res.status(400).json({ ok: false, error: 'Invalid JSON payload' });
      return;
    }
  } else if (req.body && typeof req.body === 'object') {
    parsedBody = req.body as Record<string, unknown>;
  }

  const qrToken = typeof parsedBody.qr_token === 'string' ? parsedBody.qr_token : '';
  const expectedSessionId =
    typeof parsedBody.expected_session_id === 'string' ? parsedBody.expected_session_id : undefined;

  const result = verifySignedQrToken(qrToken, expectedSessionId);
  res.status(result.valid ? 200 : 400).json({
    ok: result.valid,
    ...result,
  });
}
