import crypto from 'crypto';

// Private server-only HMAC secret (use process.env.QR_HMAC_SECRET on Vercel/production)
const IN_MEMORY_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getHmacSecret(): string {
  const envSecret = process.env.QR_HMAC_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : IN_MEMORY_FALLBACK_SECRET;
}

export interface WitaDateTimeParts {
  date: string;
  time: string;
  hm: string;
  iso: string;
  epochSec: number;
}

export function getWitaDateTimeParts(epochMs = Date.now()): WitaDateTimeParts {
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

export interface QRTokenPayload {
  token_id: string;
  session_id: string;
  issued_at: number;
  expires_at: number;
  purpose: 'ATTENDANCE';
}

export function issueSignedQrToken(options?: {
  sessionId?: string;
  intervalSeconds?: number;
}): {
  active: boolean;
  qr_token: string;
  token_id: string;
  session_id: string;
  issued_at: number;
  expires_at: number;
  interval_seconds: 30 | 45 | 60;
  server_time_iso: string;
  server_time_epoch: number;
  jakarta_date: string;
  jakarta_time: string;
} {
  const nowParts = getWitaDateTimeParts();
  const nowSec = nowParts.epochSec;

  const rawInterval = Number(options?.intervalSeconds || 30);
  const intervalSeconds: 30 | 45 | 60 = rawInterval === 45 ? 45 : rawInterval === 60 ? 60 : 30;

  const rawSession = (options?.sessionId || '').trim();
  const sessionId =
    /^[a-zA-Z0-9_-]{4,64}$/.test(rawSession)
      ? rawSession
      : `SES-${nowParts.date.replace(/-/g, '')}-01`;

  const tokenId = `TOK-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  const issuedAt = nowSec;
  const expiresAt = nowSec + intervalSeconds;

  const payload: QRTokenPayload = {
    token_id: tokenId,
    session_id: sessionId,
    issued_at: issuedAt,
    expires_at: expiresAt,
    purpose: 'ATTENDANCE',
  };

  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', getHmacSecret()).update(encoded).digest('hex');

  return {
    active: true,
    qr_token: `${encoded}.${sig}`,
    token_id: tokenId,
    session_id: sessionId,
    issued_at: issuedAt,
    expires_at: expiresAt,
    interval_seconds: intervalSeconds,
    server_time_iso: nowParts.iso,
    server_time_epoch: nowSec,
    jakarta_date: nowParts.date,
    jakarta_time: nowParts.time,
  };
}

export function verifySignedQrToken(
  qrToken: string,
  expectedSessionId?: string
): {
  valid: boolean;
  validation_status: 'BERHASIL' | 'DITOLAK' | 'KEDALUWARSA';
  reason?: string;
  payload?: QRTokenPayload;
  server_parts: WitaDateTimeParts;
} {
  const nowParts = getWitaDateTimeParts();
  const nowSec = nowParts.epochSec;

  if (!qrToken || typeof qrToken !== 'string') {
    return {
      valid: false,
      validation_status: 'DITOLAK',
      reason: 'QR Code tidak valid atau kosong.',
      server_parts: nowParts,
    };
  }

  const parts = qrToken.trim().split('.');
  if (parts.length !== 2) {
    return {
      valid: false,
      validation_status: 'DITOLAK',
      reason: 'Format tanda tangan QR Code tidak valid (indikasi QR palsu).',
      server_parts: nowParts,
    };
  }

  const [encodedPayload, signatureHex] = parts;
  const expectedSig = crypto.createHmac('sha256', getHmacSecret()).update(encodedPayload).digest('hex');

  const actualBuf = Buffer.from(signatureHex, 'utf-8');
  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return {
      valid: false,
      validation_status: 'DITOLAK',
      reason: 'Signature QR Code tidak cocok (QR Code palsu atau dimodifikasi).',
      server_parts: nowParts,
    };
  }

  let parsed: QRTokenPayload;
  try {
    parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf-8')) as QRTokenPayload;
  } catch {
    return {
      valid: false,
      validation_status: 'DITOLAK',
      reason: 'Data QR Code rusak dan tidak dapat dibaca.',
      server_parts: nowParts,
    };
  }

  if (!parsed.token_id || !parsed.session_id || !parsed.issued_at || !parsed.expires_at) {
    return {
      valid: false,
      validation_status: 'DITOLAK',
      reason: 'Payload QR Code tidak lengkap.',
      payload: parsed,
      server_parts: nowParts,
    };
  }

  if (parsed.purpose !== 'ATTENDANCE') {
    return {
      valid: false,
      validation_status: 'DITOLAK',
      reason: 'QR Code bukan untuk tujuan absensi.',
      payload: parsed,
      server_parts: nowParts,
    };
  }

  if (expectedSessionId && parsed.session_id !== expectedSessionId.trim()) {
    return {
      valid: false,
      validation_status: 'DITOLAK',
      reason: 'Sesi QR Code telah direset oleh Operator. Silakan pindai QR terbaru.',
      payload: parsed,
      server_parts: nowParts,
    };
  }

  if (nowSec > parsed.expires_at) {
    return {
      valid: false,
      validation_status: 'KEDALUWARSA',
      reason: 'QR Code sudah kedaluwarsa. Silakan pindai QR terbaru pada monitor.',
      payload: parsed,
      server_parts: nowParts,
    };
  }

  return {
    valid: true,
    validation_status: 'BERHASIL',
    payload: parsed,
    server_parts: nowParts,
  };
}
