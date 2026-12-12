import { issueSignedQrToken } from '../_lib/qrCrypto.js';

interface ServerlessReq {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}

interface ServerlessRes {
  status: (code: number) => ServerlessRes;
  setHeader?: (name: string, value: string) => void;
  json: (data: unknown) => void;
}

export default function handler(_req: ServerlessReq, res: ServerlessRes) {
  if (res.setHeader) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
  }
  const sessionParam = Array.isArray(_req.query?.session_id)
    ? _req.query?.session_id[0]
    : _req.query?.session_id;
  const intervalParam = Array.isArray(_req.query?.interval)
    ? _req.query?.interval[0]
    : _req.query?.interval;

  const qr = issueSignedQrToken({
    sessionId: sessionParam,
    intervalSeconds: intervalParam ? Number(intervalParam) : 30,
  });

  res.status(200).json(qr);
}
