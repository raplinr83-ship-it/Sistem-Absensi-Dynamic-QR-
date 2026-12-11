import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  LocateFixed,
  LogIn,
  LogOut,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import type {
  AttendanceRecord,
  AttendanceReceipt,
  AttendanceType,
  AuthSession,
  QRScanLogRecord,
} from '../types/attendance';

interface EmployeeScannerProps {
  session: AuthSession;
  deviceId: string;
  onOpenMonitor: () => void;
}

type ProcessStep =
  | 'IDLE'
  | 'MENUNGGU_QR'
  | 'QR_TERPINDAI'
  | 'VALIDASI_TOKEN'
  | 'PERIKSA_LOKASI'
  | 'MENYIMPAN'
  | 'BERHASIL'
  | 'GAGAL';

interface TodayStatusResponse {
  today: string;
  record: AttendanceRecord | null;
  recent_logs: QRScanLogRecord[];
  school_location: {
    school_name: string;
    school_lat: number;
    school_lng: number;
    school_radius_meters: number;
    require_selfie: boolean;
  };
}

function calcDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export const EmployeeScanner: React.FC<EmployeeScannerProps> = ({
  session,
  deviceId,
  onOpenMonitor,
}) => {
  const [todayData, setTodayData] = useState<TodayStatusResponse | null>(null);
  const [attendanceType, setAttendanceType] = useState<AttendanceType>('MASUK');
  const [step, setStep] = useState<ProcessStep>('IDLE');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<AttendanceReceipt | null>(null);

  // GPS state
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState<boolean>(false);

  // Selfie state
  const [selfieDataUrl, setSelfieDataUrl] = useState<string>('');
  const [selfieCameraActive, setSelfieCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // QR Scanner state
  const [qrCameraActive, setQrCameraActive] = useState<boolean>(false);
  const [manualTokenInput, setManualTokenInput] = useState<string>('');
  const [showManualInput, setShowManualInput] = useState<boolean>(false);

  const selfieVideoRef = useRef<HTMLVideoElement | null>(null);
  const selfieStreamRef = useRef<MediaStream | null>(null);

  const qrVideoRef = useRef<HTMLVideoElement | null>(null);
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const qrStreamRef = useRef<MediaStream | null>(null);
  const scanRafRef = useRef<number | null>(null);
  const submittingRef = useRef<boolean>(false);

  const stopStreams = useCallback(() => {
    if (scanRafRef.current !== null) {
      cancelAnimationFrame(scanRafRef.current);
      scanRafRef.current = null;
    }
    if (qrStreamRef.current) {
      qrStreamRef.current.getTracks().forEach((t) => t.stop());
      qrStreamRef.current = null;
    }
    if (selfieStreamRef.current) {
      selfieStreamRef.current.getTracks().forEach((t) => t.stop());
      selfieStreamRef.current = null;
    }
    setQrCameraActive(false);
    setSelfieCameraActive(false);
  }, []);

  const loadTodayStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/attendance/my-today', {
        headers: { Authorization: `Bearer ${session.token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as TodayStatusResponse;
        setTodayData(data);
        if (data.record?.jam_masuk && !data.record?.jam_pulang) {
          setAttendanceType('PULANG');
        }
      }
    } catch {
      // Ignore transient network error
    }
  }, [session.token]);

  const requestGpsLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsError('GPS tidak tersedia pada perangkat atau browser ini.');
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setGpsLoading(false);
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('Izin akses GPS ditolak. Aktifkan lokasi di browser Anda untuk melakukan absensi.');
        } else {
          setGpsError('GPS tidak tersedia atau sinyal lokasi lemah. Silakan coba muat ulang lokasi.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
    );
  }, []);

  useEffect(() => {
    void loadTodayStatus();
    requestGpsLocation();
    return () => stopStreams();
  }, [loadTodayStatus, requestGpsLocation, stopStreams]);

  // Selfie camera controls
  const startSelfieCamera = async () => {
    stopStreams();
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      selfieStreamRef.current = stream;
      setSelfieCameraActive(true);
      requestAnimationFrame(() => {
        if (selfieVideoRef.current) {
          selfieVideoRef.current.srcObject = stream;
          void selfieVideoRef.current.play();
        }
      });
    } catch {
      setCameraError('Kamera belum mendapatkan izin. Mohon izinkan akses kamera di browser HP Anda.');
    }
  };

  const captureSelfie = () => {
    const video = selfieVideoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    const targetW = 320;
    const targetH = Math.round((video.videoHeight / video.videoWidth) * targetW);
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, targetW, targetH);
    const compressed = canvas.toDataURL('image/jpeg', 0.65);
    setSelfieDataUrl(compressed);
    stopStreams();
  };

  // Submit scanned QR token to backend
  const submitAttendance = useCallback(
    async (qrToken: string) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      stopStreams();
      setErrorMessage(null);
      setStep('QR_TERPINDAI');

      try {
        await new Promise((r) => setTimeout(r, 180));
        setStep('VALIDASI_TOKEN');

        await new Promise((r) => setTimeout(r, 180));
        setStep('PERIKSA_LOKASI');

        // Refresh GPS if not yet acquired
        let latToSend = coords?.lat ?? null;
        let lngToSend = coords?.lng ?? null;

        if (latToSend === null || lngToSend === null) {
          await new Promise<void>((resolve) => {
            if (!navigator.geolocation) {
              resolve();
              return;
            }
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                latToSend = Number(pos.coords.latitude.toFixed(6));
                lngToSend = Number(pos.coords.longitude.toFixed(6));
                setCoords({ lat: latToSend, lng: lngToSend });
                resolve();
              },
              () => resolve(),
              { enableHighAccuracy: true, timeout: 6000 }
            );
          });
        }

        setStep('MENYIMPAN');
        const res = await fetch('/api/attendance/scan', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.token}`,
          },
          body: JSON.stringify({
            qr_token: qrToken.trim(),
            attendance_type: attendanceType,
            latitude: latToSend,
            longitude: lngToSend,
            device_id: deviceId,
            selfie_data_url: selfieDataUrl,
          }),
        });

        const data = (await res.json()) as {
          ok: boolean;
          error?: string;
          receipt?: AttendanceReceipt;
        };

        if (!res.ok || !data.ok || !data.receipt) {
          setStep('GAGAL');
          setErrorMessage(data.error || 'Absensi gagal diproses oleh server.');
          return;
        }

        setStep('BERHASIL');
        setReceipt(data.receipt);
        void loadTodayStatus();
      } catch {
        setStep('GAGAL');
        setErrorMessage('Koneksi terputus saat mengirim data absensi. Periksa jaringan Anda.');
      } finally {
        submittingRef.current = false;
      }
    },
    [attendanceType, coords, deviceId, loadTodayStatus, selfieDataUrl, session.token, stopStreams]
  );

  // Live QR Scanner Loop
  const startQrScanner = async () => {
    if (todayData?.school_location.require_selfie && !selfieDataUrl) {
      setErrorMessage('Ambil foto selfie verifikasi terlebih dahulu sebelum memindai QR Code.');
      return;
    }
    stopStreams();
    setErrorMessage(null);
    setCameraError(null);
    setStep('MENUNGGU_QR');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      qrStreamRef.current = stream;
      setQrCameraActive(true);

      requestAnimationFrame(() => {
        const video = qrVideoRef.current;
        if (!video) return;
        video.srcObject = stream;
        void video.play();

        const scanFrame = () => {
          if (!qrStreamRef.current || !qrVideoRef.current) return;
          const vid = qrVideoRef.current;
          const canvas = qrCanvasRef.current;
          if (vid.readyState === vid.HAVE_ENOUGH_DATA && canvas) {
            canvas.width = vid.videoWidth;
            canvas.height = vid.videoHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (code && code.data) {
                void submitAttendance(code.data);
                return;
              }
            }
          }
          scanRafRef.current = requestAnimationFrame(scanFrame);
        };
        scanRafRef.current = requestAnimationFrame(scanFrame);
      });
    } catch {
      setStep('GAGAL');
      setCameraError('Kamera belum mendapatkan izin atau perangkat tidak memiliki kamera belakang.');
    }
  };

  const resetAttendanceFlow = () => {
    setReceipt(null);
    setStep('IDLE');
    setErrorMessage(null);
    setManualTokenInput('');
  };

  // Section 11: Confirmation Receipt Screen
  if (receipt) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-6 sm:py-10">
        <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col items-center text-center border-b border-slate-100 pb-6">
            <img
              src="/assets/aistudio/LOGO_SD_957a9b6e.png"
              alt="Logo SDIT Al Izzah Pohuwato"
              className="w-20 h-20 object-contain mb-3"
              referrerPolicy="no-referrer"
            />
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mb-3">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-emerald-900">
              ALHAMDULILLAH, ABSENSI BERHASIL!
            </h1>
            <p className="text-sm text-slate-600 mt-1.5 max-w-md">
              Data kehadiran Anda telah tercatat di sistem SDIT Al Izzah Pohuwato.
            </p>
          </div>

          <dl className="divide-y divide-slate-100 text-sm my-5">
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-slate-500">Nomor Transaksi</dt>
              <dd className="font-mono font-semibold text-slate-900 tabular-nums">{receipt.attendance_id}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-slate-500">Nama Pegawai</dt>
              <dd className="font-semibold text-slate-900 text-right">{receipt.employee_name}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-slate-500">NIP</dt>
              <dd className="font-mono text-slate-900 tabular-nums">{receipt.nip}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-slate-500">Tanggal</dt>
              <dd className="font-mono text-slate-900 tabular-nums">{receipt.tanggal}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-slate-500">Jam Absensi</dt>
              <dd className="font-mono font-semibold text-emerald-700 tabular-nums">{receipt.jam_absensi}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-slate-500">Jenis Absensi</dt>
              <dd className="font-semibold text-slate-900">
                {receipt.attendance_type === 'MASUK' ? 'Absen Masuk' : 'Absen Pulang'}
              </dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-slate-500">Status Kehadiran</dt>
              <dd className="font-semibold text-emerald-700">{receipt.status_kehadiran}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-slate-500">Lokasi Absensi</dt>
              <dd className="text-slate-900 text-right">{receipt.lokasi_absensi}</dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={resetAttendanceFlow}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Dashboard Pegawai
          </button>
        </div>
      </div>
    );
  }

  const schoolLoc = todayData?.school_location;
  const distanceMeters =
    coords && schoolLoc
      ? calcDistanceMeters(coords.lat, coords.lng, schoolLoc.school_lat, schoolLoc.school_lng)
      : null;
  const withinRadius =
    distanceMeters !== null && schoolLoc ? distanceMeters <= schoolLoc.school_radius_meters : null;

  const stepLabels: { key: ProcessStep; label: string }[] = [
    { key: 'MENUNGGU_QR', label: 'Menunggu pemindaian QR' },
    { key: 'QR_TERPINDAI', label: 'QR Code berhasil dipindai' },
    { key: 'VALIDASI_TOKEN', label: 'Memvalidasi token' },
    { key: 'PERIKSA_LOKASI', label: 'Memeriksa lokasi' },
    { key: 'MENYIMPAN', label: 'Menyimpan absensi' },
    { key: 'BERHASIL', label: 'Absensi berhasil' },
  ];

  const activeIdx = stepLabels.findIndex((s) => s.key === step);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Top Employee Summary */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-emerald-700">Absensi Pegawai · SDIT Al Izzah Pohuwato</p>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">{session.user.nama}</h1>
          <p className="text-sm text-slate-500 font-mono tabular-nums mt-0.5">
            NIP {session.user.nip} · {session.user.jabatan} · Perangkat {deviceId.slice(0, 12)}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenMonitor}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <QrCode className="w-4 h-4 text-emerald-700" />
          Lihat Layar Monitor QR
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6">
        {/* Main Attendance Action Column */}
        <div className="lg:col-span-7 space-y-5">
          {/* 1. Attendance Type Selector */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <h2 className="text-base font-bold text-slate-900 mb-3">1. Pilih Jenis Absensi</h2>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setAttendanceType('MASUK')}
                className={`min-h-[52px] px-4 py-3 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                  attendanceType === 'MASUK'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <LogIn className="w-4 h-4" />
                Absen Masuk
              </button>
              <button
                type="button"
                onClick={() => setAttendanceType('PULANG')}
                className={`min-h-[52px] px-4 py-3 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                  attendanceType === 'PULANG'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <LogOut className="w-4 h-4" />
                Absen Pulang
              </button>
            </div>
          </div>

          {/* 2. Selfie Verification */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">2. Foto Selfie Kehadiran</h2>
                <p className="text-xs text-slate-500">
                  Foto dikompresi otomatis dan diarsipkan untuk mencegah titip absen.
                </p>
              </div>
              {selfieDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setSelfieDataUrl('');
                    void startSelfieCamera();
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  Ulangi Foto
                </button>
              )}
            </div>

            {selfieDataUrl ? (
              <div className="flex items-center gap-4">
                <img
                  src={selfieDataUrl}
                  alt="Selfie Verifikasi Pegawai"
                  className="w-24 h-24 rounded-xl object-cover border border-emerald-200"
                />
                <div className="text-sm">
                  <div className="font-semibold text-emerald-700 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Foto selfie siap dikirim
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Lanjutkan ke langkah pemindaian QR Code di bawah.
                  </p>
                </div>
              </div>
            ) : selfieCameraActive ? (
              <div className="space-y-3">
                <video
                  ref={selfieVideoRef}
                  playsInline
                  muted
                  className="w-full max-h-64 rounded-xl bg-slate-950 object-cover"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={captureSelfie}
                    className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center justify-center gap-2"
                  >
                    <Camera className="w-4 h-4" />
                    Ambil Foto Selfie
                  </button>
                  <button
                    type="button"
                    onClick={stopStreams}
                    className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium"
                  >
                    Batal
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={startSelfieCamera}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-emerald-700/30 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Camera className="w-4 h-4" />
                Aktifkan Kamera Selfie
              </button>
            )}
          </div>

          {/* 3. Live QR Camera Scanner */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">3. Pindai QR Code Monitor</h2>
                <p className="text-xs text-slate-500">
                  Arahkan kamera ke Layar Absensi SDIT Al Izzah Pohuwato.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowManualInput((p) => !p)}
                className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap"
              >
                {showManualInput ? 'Tutup Input Uji' : 'Uji Token Manual'}
              </button>
            </div>

            {qrCameraActive ? (
              <div className="space-y-3">
                <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-800">
                  <video ref={qrVideoRef} playsInline muted className="w-full max-h-72 object-cover" />
                  <canvas ref={qrCanvasRef} className="hidden" />
                  <div className="absolute inset-0 border-2 border-amber-400/70 m-8 rounded-xl pointer-events-none" />
                </div>
                <button
                  type="button"
                  onClick={stopStreams}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium"
                >
                  Hentikan Kamera Scanner
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={startQrScanner}
                className="w-full min-h-[52px] px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <QrCode className="w-5 h-5" />
                Buka Kamera & Pindai QR Code
              </button>
            )}

            {showManualInput && (
              <div className="mt-4 pt-4 border-t border-slate-100 space-y-2.5">
                <label className="block text-xs font-medium text-slate-600">
                  Tempel String Token QR (untuk pengujian token palsu / kedaluwarsa / dari monitor):
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={manualTokenInput}
                    onChange={(e) => setManualTokenInput(e.target.value)}
                    placeholder="Contoh: eyJ0b2tlbl9pZCI6... atau token palsu"
                    className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <button
                    type="button"
                    disabled={!manualTokenInput.trim()}
                    onClick={() => void submitAttendance(manualTokenInput)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    Kirim Token Uji
                  </button>
                </div>
              </div>
            )}

            {/* Process Status Progression */}
            {step !== 'IDLE' && (
              <div className="mt-5 pt-4 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-700 mb-2.5">Status Proses Absensi:</div>
                <div className="space-y-2">
                  {stepLabels.map((item, idx) => {
                    const isDone = activeIdx > idx || step === 'BERHASIL';
                    const isCurrent = item.key === step;
                    return (
                      <div key={item.key} className="flex items-center gap-2.5 text-xs">
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center font-mono text-[11px] font-bold shrink-0 ${
                            isDone
                              ? 'bg-emerald-600 text-white'
                              : isCurrent
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          {isDone ? '✓' : idx + 1}
                        </span>
                        <span
                          className={
                            isDone
                              ? 'text-emerald-800 font-medium'
                              : isCurrent
                              ? 'text-blue-700 font-semibold'
                              : 'text-slate-400'
                          }
                        >
                          {item.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Clear Failure / Camera / Permission Alert */}
            {(errorMessage || cameraError) && (
              <div className="mt-4 p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Absensi Tidak Dapat Diproses</div>
                  <p className="text-xs text-red-800 mt-1">{errorMessage || cameraError}</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Info Column: GPS Status, Today's Attendance, Recent Attempts */}
        <div className="lg:col-span-5 space-y-5">
          {/* GPS Status Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <LocateFixed className="w-5 h-5 text-emerald-700" />
                <h2 className="text-base font-bold text-slate-900">Validasi Lokasi GPS</h2>
              </div>
              <button
                type="button"
                onClick={requestGpsLocation}
                disabled={gpsLoading}
                className="min-h-[36px] px-3 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
                Perbarui GPS
              </button>
            </div>

            {gpsError ? (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">{gpsError}</p>
            ) : coords ? (
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Koordinat Anda</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {coords.lat}, {coords.lng}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Jarak ke Sekolah</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {distanceMeters !== null ? `${distanceMeters} meter` : '-'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-slate-500">Status Radius</span>
                  <span
                    className={`font-semibold ${
                      withinRadius ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {withinRadius === null
                      ? 'Menghitung...'
                      : withinRadius
                      ? `Di dalam radius (maks ${schoolLoc?.school_radius_meters} m)`
                      : `Di luar radius (maks ${schoolLoc?.school_radius_meters} m)`}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Mengambil titik koordinat GPS perangkat...</p>
            )}
          </div>

          {/* Today's Record */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <div className="flex items-center gap-2 mb-3">
              <UserCheck className="w-5 h-5 text-emerald-700" />
              <h2 className="text-base font-bold text-slate-900">Kehadiran Hari Ini</h2>
            </div>
            {todayData?.record ? (
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-xs text-slate-500">Absen Masuk</div>
                  <div className="font-mono font-bold tabular-nums text-slate-900 mt-1">
                    {todayData.record.jam_masuk || '-'}
                  </div>
                  <div className="text-xs text-emerald-700 font-medium mt-0.5">
                    {todayData.record.status_masuk || '-'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-xs text-slate-500">Absen Pulang</div>
                  <div className="font-mono font-bold tabular-nums text-slate-900 mt-1">
                    {todayData.record.jam_pulang || '-'}
                  </div>
                  <div className="text-xs text-slate-600 font-medium mt-0.5">
                    {todayData.record.status_pulang || 'Belum Pulang'}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Belum ada catatan absensi hari ini ({todayData?.today || '-'}).
              </p>
            )}
          </div>

          {/* Device & Security Info */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <div className="flex items-center gap-2 mb-3">
              <Smartphone className="w-5 h-5 text-emerald-700" />
              <h2 className="text-base font-bold text-slate-900">Riwayat Pemindaian Anda</h2>
            </div>
            {todayData?.recent_logs && todayData.recent_logs.length > 0 ? (
              <div className="divide-y divide-slate-100 text-xs">
                {todayData.recent_logs.slice(0, 5).map((log) => (
                  <div key={log.scan_id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-medium text-slate-900">
                        {log.attendance_type} · {log.validation_status}
                      </div>
                      <div className="text-slate-500 font-mono tabular-nums">
                        {log.scan_time.slice(11, 19)} WITA
                      </div>
                      {log.failure_reason !== '-' && (
                        <div className="text-red-700 mt-0.5">{log.failure_reason}</div>
                      )}
                    </div>
                    <span
                      className={`font-semibold whitespace-nowrap ${
                        log.validation_status === 'BERHASIL'
                          ? 'text-emerald-700'
                          : log.validation_status === 'KEDALUWARSA'
                          ? 'text-amber-700'
                          : 'text-red-700'
                      }`}
                    >
                      {log.validation_status}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-500 flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-400" />
                Belum ada riwayat pemindaian QR.
              </div>
            )}

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>Dilindungi validasi token HMAC-SHA256, GPS radius, selfie & pengikatan perangkat.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
