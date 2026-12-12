import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Maximize2, Minimize2, RefreshCw, ShieldAlert, ShieldCheck, Smartphone, Wifi, WifiOff } from 'lucide-react';
import {
  defaultSystemSettings,
  getWitaDateParts,
  subscribePublicSettings,
} from '../services/firestoreAttendance';
import type { ActiveQRResponse, SystemSettings } from '../types/attendance';

interface MonitorScreenProps {
  onExitMonitor: () => void;
}

export const MonitorScreen: React.FC<MonitorScreenProps> = ({ onExitMonitor }) => {
  const [settings, setSettings] = useState<SystemSettings>(() => defaultSystemSettings());
  const [qrData, setQrData] = useState<ActiveQRResponse | null>(null);
  const [qrImageUrl, setQrImageUrl] = useState<string>('');
  const [secondsLeft, setSecondsLeft] = useState<number>(30);
  const [isOffline, setIsOffline] = useState<boolean>(!navigator.onLine);
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [clockLabel, setClockLabel] = useState<{ date: string; time: string }>({ date: '-', time: '--:--:--' });

  const fetchingRef = useRef<boolean>(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const qrDataRef = useRef<ActiveQRResponse | null>(null);
  const fetchErrorRef = useRef<string | null>(null);
  const serverOffsetRef = useRef<number>(0);

  const effectiveOffline = isOffline || simulatedOffline;

  // Live subscribe to public /settings/global in Firestore (avoid unnecessary re-renders if unchanged)
  useEffect(() => {
    const unsub = subscribePublicSettings((next) => {
      setSettings((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    });
    return () => unsub();
  }, []);

  const fetchActiveQR = useCallback(async () => {
    if (effectiveOffline || fetchingRef.current) return;
    fetchingRef.current = true;

    try {
      const nowWita = getWitaDateParts(new Date(Date.now() + serverOffsetRef.current));

      if (!settings.qr_enabled) {
        const disabledData: ActiveQRResponse = {
          active: false,
          reason: 'Sesi QR Code sedang dinonaktifkan oleh Operator.',
          interval_seconds: settings.qr_interval_seconds,
          server_time_iso: nowWita.iso,
          server_time_epoch: Math.floor(Date.now() / 1000),
          jakarta_date: nowWita.date,
          jakarta_time: nowWita.time,
        };
        qrDataRef.current = disabledData;
        fetchErrorRef.current = null;
        setQrData(disabledData);
        setQrImageUrl('');
        setSecondsLeft(0);
        setFetchError(null);
        return;
      }

      if (settings.enforce_schedule) {
        const hm = nowWita.hm;
        const inCheckIn = hm >= settings.checkin_start && hm <= settings.checkin_end;
        const inCheckOut = hm >= settings.checkout_start && hm <= settings.checkout_end;
        if (!inCheckIn && !inCheckOut) {
          const outOfScheduleData: ActiveQRResponse = {
            active: false,
            reason: `Di luar jadwal absensi (${settings.checkin_start}-${settings.checkin_end} & ${settings.checkout_start}-${settings.checkout_end} WITA).`,
            interval_seconds: settings.qr_interval_seconds,
            server_time_iso: nowWita.iso,
            server_time_epoch: Math.floor(Date.now() / 1000),
            jakarta_date: nowWita.date,
            jakarta_time: nowWita.time,
          };
          qrDataRef.current = outOfScheduleData;
          fetchErrorRef.current = null;
          setQrData(outOfScheduleData);
          setQrImageUrl('');
          setSecondsLeft(0);
          setFetchError(null);
          return;
        }
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      const url = `/api/qr/active?session_id=${encodeURIComponent(settings.current_session_id)}&interval=${settings.qr_interval_seconds}`;
      const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
      clearTimeout(timeout);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as ActiveQRResponse;
      if (data.server_time_epoch) {
        serverOffsetRef.current = data.server_time_epoch * 1000 - Date.now();
      }
      qrDataRef.current = data;
      fetchErrorRef.current = null;
      setQrData(data);
      setFetchError(null);

      if (data.active && data.qr_token && data.expires_at) {
        const remaining = Math.max(0, data.expires_at - data.server_time_epoch);
        setSecondsLeft(remaining);
        const imgUrl = await QRCode.toDataURL(data.qr_token, {
          width: 460,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: { dark: '#064e3b', light: '#ffffff' },
        });
        setQrImageUrl(imgUrl);
      } else {
        setQrImageUrl('');
        setSecondsLeft(0);
      }
    } catch {
      const errMsg = 'Koneksi terputus, QR Code dinonaktifkan sementara';
      fetchErrorRef.current = errMsg;
      qrDataRef.current = null;
      setFetchError(errMsg);
      setQrImageUrl('');
      setQrData(null);
    } finally {
      fetchingRef.current = false;
    }
  }, [effectiveOffline, settings]);

  // Refetch only when connection recovers or settings change (never on qrData update)
  useEffect(() => {
    if (effectiveOffline) {
      qrDataRef.current = null;
      setQrImageUrl('');
      setQrData(null);
      return;
    }
    void fetchActiveQR();
    const retryInterval = setInterval(() => {
      if (!qrDataRef.current || fetchErrorRef.current) {
        void fetchActiveQR();
      }
    }, 4000);
    return () => clearInterval(retryInterval);
  }, [effectiveOffline, fetchActiveQR]);

  // Browser online/offline transitions
  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      fetchErrorRef.current = null;
      setFetchError(null);
    };
    const handleOffline = () => {
      setIsOffline(true);
      qrDataRef.current = null;
      setQrImageUrl('');
      setQrData(null);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Server-synced clock & countdown ticker (rotates QR strictly when countdown hits 0)
  useEffect(() => {
    const tick = () => {
      const serverNowMs = Date.now() + serverOffsetRef.current;
      const serverDateObj = new Date(serverNowMs);

      const dateStr = new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Makassar',
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(serverDateObj);

      const timeStr = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Makassar',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(serverDateObj);

      setClockLabel({ date: dateStr, time: `${timeStr} WITA` });

      const activeQr = qrDataRef.current;
      if (!effectiveOffline && activeQr?.active && activeQr.expires_at) {
        const nowEpoch = Math.floor(serverNowMs / 1000);
        const rem = Math.max(0, activeQr.expires_at - nowEpoch);
        setSecondsLeft(rem);
        if (rem === 0 && !fetchingRef.current) {
          setQrImageUrl('');
          void fetchActiveQR();
        }
      }
    };

    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [effectiveOffline, fetchActiveQR]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && rootRef.current) {
        await rootRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial in iframes
    }
  };

  const intervalTotal = qrData?.interval_seconds || settings.qr_interval_seconds || 30;
  const progressPct = qrData?.active ? Math.min(100, Math.max(0, (secondsLeft / intervalTotal) * 100)) : 0;

  return (
    <div
      ref={rootRef}
      className="min-h-screen w-full bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 text-white flex flex-col justify-between p-4 sm:p-6 lg:p-8"
    >
      <header className="max-w-7xl w-full mx-auto flex flex-col lg:flex-row items-center justify-between gap-4 pb-6 border-b border-emerald-700/60">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white/95 p-1.5 shadow-lg shrink-0 flex items-center justify-center">
            <img
              src="/assets/aistudio/LOGO_SD_957a9b6e.png"
              alt="Logo SDIT Al Izzah Pohuwato"
              className="w-full h-full object-contain"
              referrerPolicy="no-referrer"
            />
          </div>
          <div>
            <p className="text-xs sm:text-sm font-medium tracking-wide text-amber-300">
              LAYAR ABSENSI SDIT AL IZZAH POHUWATO
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {settings.school_name}
            </h1>
            <p className="text-sm text-emerald-100/90 mt-0.5">
              Sistem Absensi Pegawai Berbasis Dynamic QR Code Terverifikasi Server
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-4">
          <div className="text-center sm:text-right bg-emerald-950/50 border border-emerald-700/60 rounded-xl px-5 py-3">
            <div className="text-xs text-emerald-200">{clockLabel.date}</div>
            <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-amber-300 tracking-tight">
              {clockLabel.time}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSimulatedOffline((prev) => !prev)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${
                simulatedOffline
                  ? 'bg-amber-500 text-emerald-950 border-amber-400'
                  : 'bg-emerald-950/60 text-emerald-100 border-emerald-700 hover:bg-emerald-800'
              }`}
              title="Uji kondisi jaringan terputus"
            >
              {simulatedOffline ? <WifiOff className="w-4 h-4" /> : <Wifi className="w-4 h-4" />}
              {simulatedOffline ? 'Pulihkan Koneksi' : 'Simulasi Offline'}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-medium bg-emerald-950/60 text-emerald-100 border border-emerald-700 hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 flex items-center gap-2"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              {isFullscreen ? 'Keluar Penuh' : 'Layar Penuh'}
            </button>
            <button
              type="button"
              onClick={onExitMonitor}
              className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold bg-white text-emerald-950 hover:bg-emerald-50 transition-colors whitespace-nowrap shrink-0"
            >
              Portal Utama
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto my-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 flex flex-col items-center">
          <div className="w-full max-w-lg bg-white text-slate-900 rounded-3xl p-6 sm:p-8 shadow-2xl border border-emerald-200/30 flex flex-col items-center">
            <h2 className="text-xl sm:text-2xl font-bold text-emerald-950 text-center">
              SCAN QR CODE UNTUK ABSENSI
            </h2>
            <p className="text-sm text-slate-600 text-center mt-1.5 max-w-sm">
              Silakan buka website absensi melalui HP Anda, kemudian pindai QR Code yang tampil di layar.
            </p>

            <div className="mt-6 w-full aspect-square max-w-[340px] rounded-2xl border-2 border-emerald-900/15 bg-slate-50 flex flex-col items-center justify-center p-4 relative overflow-hidden">
              {effectiveOffline || fetchError ? (
                <div className="text-center px-4">
                  <div className="w-16 h-16 rounded-full bg-red-100 text-red-700 flex items-center justify-center mx-auto mb-3">
                    <WifiOff className="w-8 h-8" />
                  </div>
                  <p className="text-base font-bold text-red-700">
                    Koneksi terputus, QR Code dinonaktifkan sementara
                  </p>
                  <p className="text-xs text-slate-600 mt-2">
                    QR Code lama otomatis tidak berlaku. Sistem akan mengambil token baru saat koneksi kembali.
                  </p>
                </div>
              ) : qrData && !qrData.active ? (
                <div className="text-center px-4">
                  <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto mb-3">
                    <ShieldAlert className="w-8 h-8" />
                  </div>
                  <p className="text-base font-bold text-amber-900">QR Code Dinonaktifkan</p>
                  <p className="text-xs text-slate-600 mt-2">{qrData.reason}</p>
                </div>
              ) : qrImageUrl ? (
                <img
                  src={qrImageUrl}
                  alt="Dynamic QR Code Absensi SDIT Al Izzah Pohuwato"
                  className="w-full h-full object-contain rounded-lg"
                />
              ) : (
                <div className="flex flex-col items-center gap-3 text-emerald-800">
                  <RefreshCw className="w-8 h-8 animate-spin" />
                  <span className="text-sm font-medium">Membuat token QR terenkripsi...</span>
                </div>
              )}
            </div>

            <div className="w-full mt-6">
              <div className="flex items-center justify-between text-sm font-semibold text-emerald-950 mb-2">
                <span>QR BERGANTI DALAM:</span>
                <span
                  className={`font-mono tabular-nums text-2xl font-bold ${
                    secondsLeft <= 5 && !effectiveOffline ? 'text-amber-600' : 'text-emerald-800'
                  }`}
                >
                  {effectiveOffline ? '--' : `${secondsLeft} detik`}
                </span>
              </div>
              <div className="w-full h-3 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    secondsLeft <= 5 ? 'bg-amber-500' : 'bg-emerald-600'
                  }`}
                  style={{ width: `${effectiveOffline ? 0 : progressPct}%` }}
                />
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
                <span>Sesi: {qrData?.session_id || settings.current_session_id}</span>
                <span>ID Token: {qrData?.token_id || '-'}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-5">
          <div className="bg-emerald-950/60 border border-emerald-700/60 rounded-2xl p-6">
            <div className="flex items-center gap-3 mb-4">
              {effectiveOffline || fetchError ? (
                <ShieldAlert className="w-6 h-6 text-red-400 shrink-0" />
              ) : qrData?.active ? (
                <ShieldCheck className="w-6 h-6 text-amber-300 shrink-0" />
              ) : (
                <ShieldAlert className="w-6 h-6 text-amber-400 shrink-0" />
              )}
              <div>
                <h3 className="text-lg font-bold text-white">Status Sistem Absensi</h3>
                <p className="text-xs text-emerald-200">
                  {effectiveOffline || fetchError
                    ? 'Terputus — Menunggu Koneksi Internet'
                    : qrData?.active
                    ? 'Aktif — Token HMAC-SHA256 Terverifikasi Server'
                    : 'Nonaktif — Menunggu Aktivasi Operator'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm pt-3 border-t border-emerald-800/80">
              <div>
                <div className="text-xs text-emerald-300">Interval Rotasi</div>
                <div className="font-mono font-semibold tabular-nums mt-0.5">{intervalTotal} Detik</div>
              </div>
              <div>
                <div className="text-xs text-emerald-300">Zona Waktu Acuan</div>
                <div className="font-mono font-semibold mt-0.5">Gorontalo · WITA (UTC+8)</div>
              </div>
            </div>
          </div>

          <div className="bg-emerald-950/60 border border-emerald-700/60 rounded-2xl p-6">
            <div className="flex items-center gap-2.5 mb-4">
              <Smartphone className="w-5 h-5 text-amber-300" />
              <h3 className="text-lg font-bold text-white">Petunjuk Cara Melakukan Absensi</h3>
            </div>
            <ol className="space-y-3 text-sm text-emerald-50/95">
              <li className="flex gap-3">
                <span className="w-6 h-6 rounded-full bg-emerald-800 text-amber-300 font-mono text-xs font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <span>Buka portal absensi SDIT Al Izzah Pohuwato di browser HP dan login dengan <strong>Nama &amp; Password</strong> Anda.</span>
              </li>
              <li className="flex gap-3">
                <span className="w-6 h-6 rounded-full bg-emerald-800 text-amber-300 font-mono text-xs font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <span>Pilih jenis absensi (<strong>Absen Masuk</strong> atau <strong>Absen Pulang</strong>).</span>
              </li>
              <li className="flex gap-3">
                <span className="w-6 h-6 rounded-full bg-emerald-800 text-amber-300 font-mono text-xs font-bold flex items-center justify-center shrink-0">
                  3
                </span>
                <span>Izinkan akses kamera dan lokasi GPS saat diminta browser HP Anda.</span>
              </li>
              <li className="flex gap-3">
                <span className="w-6 h-6 rounded-full bg-emerald-800 text-amber-300 font-mono text-xs font-bold flex items-center justify-center shrink-0">
                  4
                </span>
                <span>Arahkan kamera belakang HP ke QR Code pada monitor ini sebelum hitungan mundur habis.</span>
              </li>
            </ol>
          </div>
        </div>
      </main>

      <footer className="max-w-7xl w-full mx-auto pt-4 border-t border-emerald-800/60 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-emerald-200/80">
        <span>ADMIN ABSEN SDIT AL IZZAH POHUWATO · Firebase Firestore &amp; HMAC-SHA256</span>
        <span>QR Code tidak menyimpan data pribadi pegawai</span>
      </footer>
    </div>
  );
};
