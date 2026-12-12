import React, { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  AlertTriangle,
  ExternalLink,
  LogOut,
  Monitor,
  QrCode,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { EmployeeScanner } from './components/EmployeeScanner';
import { GasDocsAndTests } from './components/GasDocsAndTests';
import { MonitorScreen } from './components/MonitorScreen';
import { TutorialAndPoster } from './components/TutorialAndPoster';
import { auth, FIREBASE_CONSOLE_AUTH_URL } from './firebase';
import {
  loginWithGoogleOperator,
  loginWithNameAndPassword,
  logoutFirebaseUser,
  resolveAuthenticatedEmployee,
} from './services/firestoreAttendance';
import type { AuthSession } from './types/attendance';

type AppView = 'MONITOR' | 'ABSENSI' | 'ADMIN' | 'PANDUAN' | 'DOKUMENTASI';

function getOrCreateDeviceId(): string {
  const key = 'sdit_al_izzah_device_id';
  try {
    const existing = window.localStorage.getItem(key);
    if (existing && existing.length >= 8) return existing;
    const created = `DEV-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
    window.localStorage.setItem(key, created);
    return created;
  } catch {
    return `DEV-${Math.random().toString(36).slice(2, 12).toUpperCase()}`;
  }
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kesalahan saat berkomunikasi dengan Firebase.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-red-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-red-700">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="text-base font-bold">Gangguan Akses Data Cloud</h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppContent() {
  const [view, setView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'monitor' ? 'MONITOR' : 'ABSENSI';
  });

  const [session, setSession] = useState<AuthSession | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());

  // Login form state (Nama Lengkap + Kata Sandi)
  const [nama, setNama] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [needsProviderSetup, setNeedsProviderSetup] = useState<boolean>(false);
  const [loginLoading, setLoginLoading] = useState<boolean>(false);
  const [googleLoading, setGoogleLoading] = useState<boolean>(false);

  // Sync Firebase Auth state on load / reload
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setSession(null);
        setAuthReady(true);
        return;
      }

      try {
        const resolved = await resolveAuthenticatedEmployee(fbUser, deviceId);
        if (resolved.ok && resolved.user) {
          setSession({ user: resolved.user });
          setLoginError(null);
        } else {
          setSession(null);
          if (resolved.error) setLoginError(resolved.error);
        }
      } catch (err) {
        setSession(null);
        setLoginError(err instanceof Error ? err.message : 'Gagal memverifikasi akun.');
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, [deviceId]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError(null);
    setNeedsProviderSetup(false);
    try {
      const res = await loginWithNameAndPassword(nama, password, deviceId);
      if (!res.ok || !res.user) {
        setLoginError(res.error || 'Login gagal.');
        setNeedsProviderSetup(Boolean(res.needsProviderSetup));
        return;
      }
      setSession({ user: res.user });
      setPassword('');
      if (res.user.role === 'OPERATOR' || res.user.role === 'KEPALA_SEKOLAH') {
        setView('ADMIN');
      } else {
        setView('ABSENSI');
      }
    } catch {
      setLoginError('Gagal terhubung ke layanan otentikasi Firebase.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleGoogleOperatorLogin = async () => {
    setGoogleLoading(true);
    setLoginError(null);
    setNeedsProviderSetup(false);
    try {
      const res = await loginWithGoogleOperator(deviceId);
      if (!res.ok || !res.user) {
        setLoginError(res.error || 'Login Google gagal.');
        return;
      }
      setSession({ user: res.user });
      if (res.user.role === 'OPERATOR' || res.user.role === 'KEPALA_SEKOLAH') {
        setView('ADMIN');
      } else {
        setView('ABSENSI');
      }
    } catch {
      setLoginError('Gagal membuka jendela login Google.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleLogout = async () => {
    await logoutFirebaseUser();
    setSession(null);
    setView('ABSENSI');
  };

  // Dedicated Fullscreen Kiosk Monitor View
  if (view === 'MONITOR') {
    return (
      <MonitorScreen
        onExitMonitor={() =>
          setView(session?.user.role === 'PEGAWAI' ? 'ABSENSI' : session ? 'ADMIN' : 'ABSENSI')
        }
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 print:hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#portal"
            onClick={(e) => {
              e.preventDefault();
              setView('ABSENSI');
            }}
            className="text-base sm:text-lg font-bold tracking-tight text-emerald-950 whitespace-nowrap shrink-0"
          >
            ADMIN ABSEN SDIT AL IZZAH
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setView('MONITOR')}
              className="hover:text-emerald-800 transition-colors whitespace-nowrap shrink-0"
            >
              Monitor QR
            </button>
            <button
              type="button"
              onClick={() => setView('ABSENSI')}
              className={`hover:text-emerald-800 transition-colors whitespace-nowrap shrink-0 ${
                view === 'ABSENSI' ? 'text-emerald-800 font-semibold underline underline-offset-8' : ''
              }`}
            >
              Absensi Pegawai
            </button>
            <button
              type="button"
              onClick={() => setView('ADMIN')}
              className={`hover:text-emerald-800 transition-colors whitespace-nowrap shrink-0 ${
                view === 'ADMIN' ? 'text-emerald-800 font-semibold underline underline-offset-8' : ''
              }`}
            >
              Dashboard Admin
            </button>
            <button
              type="button"
              onClick={() => setView('PANDUAN')}
              className={`hover:text-emerald-800 transition-colors whitespace-nowrap shrink-0 ${
                view === 'PANDUAN' ? 'text-emerald-800 font-semibold underline underline-offset-8' : ''
              }`}
            >
              Panduan &amp; Poster
            </button>
            <button
              type="button"
              onClick={() => setView('DOKUMENTASI')}
              className={`hover:text-emerald-800 transition-colors whitespace-nowrap shrink-0 ${
                view === 'DOKUMENTASI' ? 'text-emerald-800 font-semibold underline underline-offset-8' : ''
              }`}
            >
              Pengujian &amp; Deploy
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            {session ? (
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setView('MONITOR')}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <Monitor className="w-3.5 h-3.5" />
                Layar Monitor
              </button>
            )}
          </div>
        </div>

        {/* Mobile Secondary Nav Row */}
        <div className="md:hidden border-t border-slate-100 px-3 py-2 flex items-center justify-around gap-1 text-xs font-medium text-slate-600 bg-white">
          <button
            type="button"
            onClick={() => setView('MONITOR')}
            className="min-h-[40px] px-2.5 py-1.5 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            Monitor QR
          </button>
          <button
            type="button"
            onClick={() => setView('ABSENSI')}
            className={`min-h-[40px] px-2.5 py-1.5 rounded-lg whitespace-nowrap ${
              view === 'ABSENSI' ? 'bg-emerald-50 text-emerald-800 font-semibold' : ''
            }`}
          >
            Absensi
          </button>
          <button
            type="button"
            onClick={() => setView('ADMIN')}
            className={`min-h-[40px] px-2.5 py-1.5 rounded-lg whitespace-nowrap ${
              view === 'ADMIN' ? 'bg-emerald-50 text-emerald-800 font-semibold' : ''
            }`}
          >
            Admin
          </button>
          <button
            type="button"
            onClick={() => setView('PANDUAN')}
            className={`min-h-[40px] px-2.5 py-1.5 rounded-lg whitespace-nowrap ${
              view === 'PANDUAN' ? 'bg-emerald-50 text-emerald-800 font-semibold' : ''
            }`}
          >
            Panduan
          </button>
          <button
            type="button"
            onClick={() => setView('DOKUMENTASI')}
            className={`min-h-[40px] px-2.5 py-1.5 rounded-lg whitespace-nowrap ${
              view === 'DOKUMENTASI' ? 'bg-emerald-50 text-emerald-800 font-semibold' : ''
            }`}
          >
            Uji &amp; Deploy
          </button>
        </div>
      </header>

      <main className="flex-1">
        {view === 'DOKUMENTASI' ? (
          <GasDocsAndTests session={session} />
        ) : view === 'PANDUAN' ? (
          <TutorialAndPoster
            onNavigateAbsensi={() => setView('ABSENSI')}
            onNavigateMonitor={() => setView('MONITOR')}
          />
        ) : !authReady ? (
          <div className="max-w-xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
            Memeriksa sesi akun Firebase...
          </div>
        ) : !session ? (
          /* Unauthenticated Portal: Nama + Password & Google Operator Sign-In */
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              {/* Left Institutional Hero */}
              <div className="lg:col-span-6 bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 text-white rounded-3xl p-8 flex flex-col justify-between">
                <div>
                  <div className="w-20 h-20 rounded-2xl bg-white/95 p-2 shadow-md flex items-center justify-center mb-6">
                    <img
                      src="/assets/aistudio/LOGO_SD_957a9b6e.png"
                      alt="Logo SDIT Al Izzah Pohuwato"
                      className="w-full h-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <p className="text-xs font-medium text-amber-300">
                    SDIT AL IZZAH POHUWATO · ZONA WAKTU GORONTALO (WITA)
                  </p>
                  <h1 className="text-3xl font-bold tracking-tight mt-2 text-balance">
                    Sistem Absensi Pegawai Berbasis Dynamic QR Code
                  </h1>
                  <p className="text-sm text-emerald-100/90 mt-3 leading-relaxed">
                    Absensi terenkripsi dengan rotasi QR otomatis setiap 30 detik, tanda tangan kriptografis HMAC-SHA256, validasi lokasi GPS radius sekolah, dan penyimpanan cloud Firebase Firestore.
                  </p>
                </div>

                <div className="mt-8 pt-6 border-t border-emerald-700/60 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-emerald-100">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
                      <span>Token Bertanda Tangan Server</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-amber-300 shrink-0" />
                      <span>Anti Titip Absen &amp; Device Lock</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setView('MONITOR')}
                    className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-white text-emerald-950 hover:bg-emerald-50 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <QrCode className="w-4 h-4" />
                    Buka Layar Monitor QR Sekolah
                  </button>
                </div>
              </div>

              {/* Right Auth Card */}
              <div className="lg:col-span-6 bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 flex flex-col justify-center space-y-6">
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">Masuk ke Portal Absensi</h2>
                    <p className="text-xs text-slate-600 mt-1">
                      Gunakan <strong>Nama Lengkap</strong> dan <strong>Kata Sandi</strong> akun SDIT Al Izzah Pohuwato Anda (tanpa NIP).
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
                    <input
                      type="text"
                      required
                      value={nama}
                      onChange={(e) => setNama(e.target.value)}
                      placeholder="Contoh: Ustadzah Siti Nurhaliza, S.Pd"
                      className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Kata Sandi</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi (min. 6 karakter)"
                      className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>

                  {loginError && (
                    <div className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl p-3 space-y-2">
                      <p>{loginError}</p>
                      {needsProviderSetup && (
                        <a
                          href={FIREBASE_CONSOLE_AUTH_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 font-semibold underline text-red-900"
                        >
                          Aktifkan Email/Password di Firebase Console
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loginLoading}
                    className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                  >
                    {loginLoading ? 'Memverifikasi Akun...' : 'Masuk dengan Nama & Kata Sandi'}
                  </button>
                </form>

                {/* Google Sign-In specifically for Initial Operator Setup / Admin Access */}
                <div className="pt-5 border-t border-slate-200 space-y-3">
                  <div className="text-xs text-slate-500 text-center">
                    Atau aktivasi &amp; masuk sebagai Operator Sekolah
                  </div>
                  <button
                    type="button"
                    disabled={googleLoading}
                    onClick={() => void handleGoogleOperatorLogin()}
                    className="w-full min-h-[46px] px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    {googleLoading ? 'Membuka Google Sign-In...' : 'Masuk dengan Google (Operator)'}
                  </button>
                  <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                    Khusus akun Operator awal (<span className="font-mono">raplin.r83@admin.sd.belajar.id</span>) untuk menginisialisasi database &amp; menambahkan akun guru/kepala sekolah.
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : view === 'ADMIN' ? (
          session.user.role === 'OPERATOR' || session.user.role === 'KEPALA_SEKOLAH' ? (
            <AdminDashboard session={session} onOpenMonitor={() => setView('MONITOR')} />
          ) : (
            <div className="max-w-xl mx-auto px-4 py-12">
              <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
                <h2 className="text-lg font-bold text-slate-900">Akses Terbatas</h2>
                <p className="text-sm text-slate-600">
                  Halaman Dashboard Admin hanya dapat diakses oleh akun Operator atau Kepala Sekolah.
                </p>
                <button
                  type="button"
                  onClick={() => setView('ABSENSI')}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-700 text-white text-sm font-semibold"
                >
                  Ke Halaman Absensi Pegawai
                </button>
              </div>
            </div>
          )
        ) : (
          <EmployeeScanner
            session={session}
            deviceId={deviceId}
            onOpenMonitor={() => setView('MONITOR')}
          />
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppContent />
    </AppErrorBoundary>
  );
}
