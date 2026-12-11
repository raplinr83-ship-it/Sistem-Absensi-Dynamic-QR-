import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, LogOut, Monitor, QrCode, ShieldCheck, Smartphone } from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { EmployeeScanner } from './components/EmployeeScanner';
import { GasDocsAndTests } from './components/GasDocsAndTests';
import { MonitorScreen } from './components/MonitorScreen';
import { TutorialAndPoster } from './components/TutorialAndPoster';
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

const SAMPLE_ACCOUNTS = [
  { label: 'Operator', nip: '198301012010011001', nama: 'Raplin, S.Pd.I' },
  { label: 'Kepala Sekolah', nip: '197905122008011002', nama: 'Ustadz Ahmad Fauzi, M.Pd' },
  { label: 'Pegawai 1', nip: '199003152019032001', nama: 'Ustadzah Siti Nurhaliza, S.Pd' },
  { label: 'Pegawai 2', nip: '199208202020121003', nama: 'Ustadz Muhammad Yusuf, S.Pd' },
];

export default function App() {
  const [view, setView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'monitor' ? 'MONITOR' : 'ABSENSI';
  });

  // Auth Bearer token stored strictly in React memory (never localStorage)
  const [session, setSession] = useState<AuthSession | null>(null);
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());

  // Bootstrap / First-run setup state
  const [bootChecked, setBootChecked] = useState<boolean>(false);
  const [initialized, setInitialized] = useState<boolean>(true);
  const [operatorPassInput, setOperatorPassInput] = useState<string>('');
  const [employeePinInput, setEmployeePinInput] = useState<string>('');
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootLoading, setBootLoading] = useState<boolean>(false);

  // Login form state
  const [nip, setNip] = useState<string>('198301012010011001');
  const [password, setPassword] = useState<string>('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState<boolean>(false);

  const checkBootstrap = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/bootstrap-status');
      if (res.ok) {
        const data = (await res.json()) as { initialized: boolean };
        setInitialized(data.initialized);
      }
    } catch {
      // Ignore transient network error
    } finally {
      setBootChecked(true);
    }
  }, []);

  useEffect(() => {
    void checkBootstrap();
  }, [checkBootstrap]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setBootLoading(true);
    setBootError(null);
    try {
      const res = await fetch('/api/auth/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operator_password: operatorPassInput,
          employee_default_pin: employeePinInput,
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setBootError(json.error || 'Gagal menginisialisasi sistem.');
        return;
      }
      setInitialized(true);
      setPassword(operatorPassInput);
    } catch {
      setBootError('Gagal menghubungi server.');
    } finally {
      setBootLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nip, password, device_id: deviceId }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        token?: string;
        expires_at?: number;
        user?: AuthSession['user'];
        error?: string;
      };
      if (!res.ok || !json.ok || !json.token || !json.user) {
        setLoginError(json.error || 'Login gagal.');
        return;
      }
      const nextSession: AuthSession = {
        token: json.token,
        expires_at: json.expires_at || 0,
        user: json.user,
      };
      setSession(nextSession);
      setPassword('');
      if (json.user.role === 'OPERATOR' || json.user.role === 'KEPALA_SEKOLAH') {
        setView('ADMIN');
      } else {
        setView('ABSENSI');
      }
    } catch {
      setLoginError('Gagal terhubung ke server otentikasi.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = () => {
    setSession(null);
    setView('ABSENSI');
  };

  // Dedicated Fullscreen Kiosk Monitor View
  if (view === 'MONITOR') {
    return <MonitorScreen onExitMonitor={() => setView(session?.user.role === 'PEGAWAI' ? 'ABSENSI' : session ? 'ADMIN' : 'ABSENSI')} />;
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
              Pengujian & GAS
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            {session ? (
              <button
                type="button"
                onClick={handleLogout}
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
            Uji & GAS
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
        ) : !session ? (
          /* Unauthenticated Portal: First-Run Setup or NIP Login */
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
                    Absensi terenkripsi dengan rotasi QR otomatis setiap 30 detik, tanda tangan kriptografis HMAC-SHA256, validasi lokasi GPS radius sekolah, dan foto selfie verifikasi.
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
                      <span>Anti Titip Absen & Device Lock</span>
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

              {/* Right Auth / Bootstrap Card */}
              <div className="lg:col-span-6 bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 flex flex-col justify-center">
                {!bootChecked ? (
                  <div className="text-sm text-slate-500">Memeriksa status sistem...</div>
                ) : !initialized ? (
                  <form onSubmit={handleBootstrap} className="space-y-4">
                    <div>
                      <div className="flex items-center gap-2 text-emerald-800 text-xs font-semibold mb-1">
                        <KeyRound className="w-4 h-4" />
                        Aktivasi Awal Sistem Sekolah
                      </div>
                      <h2 className="text-xl font-bold text-slate-900">
                        Atur Kata Sandi Operator & PIN Awal Pegawai
                      </h2>
                      <p className="text-xs text-slate-600 mt-1">
                        Langkah satu kali untuk mengaktifkan akun Operator, Kepala Sekolah, dan daftar pegawai awal dengan enkripsi scrypt di server.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Kata Sandi Operator & Kepala Sekolah (min. 6 karakter)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={operatorPassInput}
                        onChange={(e) => setOperatorPassInput(e.target.value)}
                        placeholder="Masukkan kata sandi Operator"
                        className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        PIN / Kata Sandi Awal Pegawai (min. 4 karakter)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={4}
                        value={employeePinInput}
                        onChange={(e) => setEmployeePinInput(e.target.value)}
                        placeholder="Masukkan PIN awal pegawai"
                        className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>

                    {bootError && (
                      <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
                        {bootError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={bootLoading}
                      className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors"
                    >
                      {bootLoading ? 'Mengaktifkan Akun...' : 'Aktifkan Sistem & Lanjut Login'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleLogin} className="space-y-4">
                    <div>
                      <h2 className="text-xl font-bold text-slate-900">Masuk ke Portal Absensi</h2>
                      <p className="text-xs text-slate-600 mt-1">
                        Gunakan NIP dan kata sandi akun SDIT Al Izzah Pohuwato Anda.
                      </p>
                    </div>

                    {/* Quick NIP Picker for Convenient Testing */}
                    <div>
                      <span className="block text-xs text-slate-500 mb-1.5">Pilih cepat akun uji coba:</span>
                      <div className="grid grid-cols-2 gap-2">
                        {SAMPLE_ACCOUNTS.map((acc) => (
                          <button
                            key={acc.nip}
                            type="button"
                            onClick={() => setNip(acc.nip)}
                            className={`px-3 py-2 rounded-xl border text-left text-xs transition-colors ${
                              nip === acc.nip
                                ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <div className="font-semibold">{acc.label}</div>
                            <div className="font-mono text-[11px] text-slate-500 truncate">{acc.nip}</div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">NIP Pegawai / Admin</label>
                      <input
                        type="text"
                        required
                        value={nip}
                        onChange={(e) => setNip(e.target.value)}
                        placeholder="Masukkan NIP"
                        className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Kata Sandi / PIN</label>
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Masukkan kata sandi"
                        className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>

                    {loginError && (
                      <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
                        {loginError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={loginLoading}
                      className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors"
                    >
                      {loginLoading ? 'Memverifikasi...' : 'Masuk Sekarang'}
                    </button>
                  </form>
                )}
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
