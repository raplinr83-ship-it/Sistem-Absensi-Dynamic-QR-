import React, { useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Cloud,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Play,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { GAS_CODE_GS } from '../data/gasScript';
import { FIREBASE_CONSOLE_AUTH_URL, FIREBASE_PROJECT_ID } from '../firebase';
import { run12SecurityTests } from '../services/firestoreAttendance';
import type { AuthSession, SecurityTestCaseResult } from '../types/attendance';

interface GasDocsAndTestsProps {
  session: AuthSession | null;
}

type DocTab = 'PENGUJIAN' | 'VERCEL_FIREBASE' | 'GAS_CODE';

export const GasDocsAndTests: React.FC<GasDocsAndTestsProps> = ({ session }) => {
  const [tab, setTab] = useState<DocTab>('PENGUJIAN');
  const [testResults, setTestResults] = useState<SecurityTestCaseResult[] | null>(null);
  const [runningTests, setRunningTests] = useState<boolean>(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const canRunTests =
    session && (session.user.role === 'OPERATOR' || session.user.role === 'KEPALA_SEKOLAH');

  const handleRunTests = async () => {
    setRunningTests(true);
    setTestError(null);
    try {
      const results = await run12SecurityTests();
      setTestResults(results);
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Gagal menjalankan pengujian.');
    } finally {
      setRunningTests(false);
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(GAS_CODE_GS);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadCode = () => {
    const blob = new Blob([GAS_CODE_GS], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Code.gs';
    a.click();
    URL.revokeObjectURL(url);
  };

  const passedCount = testResults ? testResults.filter((r) => r.passed).length : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <div className="pb-6 border-b border-slate-200">
        <div className="text-xs font-medium text-emerald-700">
          Verifikasi Keamanan &amp; Deployment Vercel + Firebase · SDIT Al Izzah Pohuwato
        </div>
        <h1 className="text-2xl font-bold text-slate-900 mt-1">
          Pengujian 12 Skenario Wajib &amp; Panduan Vercel + Firebase
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Uji mekanisme HMAC-SHA256, zona waktu WITA, jarak GPS, dan aturan keamanan Firestore sebelum rilis ke Vercel.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl mt-6 w-fit">
        <button
          type="button"
          onClick={() => setTab('PENGUJIAN')}
          className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 whitespace-nowrap ${
            tab === 'PENGUJIAN' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          12 Pengujian Wajib
        </button>
        <button
          type="button"
          onClick={() => setTab('VERCEL_FIREBASE')}
          className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 whitespace-nowrap ${
            tab === 'VERCEL_FIREBASE' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Cloud className="w-4 h-4" />
          Panduan Vercel &amp; Firebase
        </button>
        <button
          type="button"
          onClick={() => setTab('GAS_CODE')}
          className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 whitespace-nowrap ${
            tab === 'GAS_CODE' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Code2 className="w-4 h-4" />
          Arsip Skrip GAS (Opsional)
        </button>
      </div>

      {tab === 'PENGUJIAN' && (
        <div className="mt-6 bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Rangkaian Pengujian Keamanan &amp; Integritas</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Menjalankan verifikasi langsung terhadap endpoint serverless HMAC-SHA256, Haversine GPS, waktu WITA, dan invariansi Firestore Rules.
              </p>
            </div>
            {canRunTests ? (
              <button
                type="button"
                disabled={runningTests}
                onClick={handleRunTests}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4" />
                {runningTests ? 'Menjalankan Pengujian...' : 'Jalankan Semua 12 Pengujian'}
              </button>
            ) : (
              <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5">
                Login sebagai <strong>Operator</strong> atau <strong>Kepala Sekolah</strong> untuk menjalankan rangkaian pengujian.
              </div>
            )}
          </div>

          {testError && (
            <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
              {testError}
            </div>
          )}

          {testResults ? (
            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
                <span>Hasil Verifikasi Sistem</span>
                <span className="font-mono tabular-nums text-emerald-700">
                  {passedCount} / {testResults.length} Lulus
                </span>
              </div>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {testResults.map((t) => (
                  <div key={t.id} className="p-4 flex items-start justify-between gap-4 bg-white">
                    <div className="flex items-start gap-3">
                      {t.passed ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="text-sm font-semibold text-slate-900">
                          {t.id}. {t.name}
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5">{t.detail}</p>
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {t.duration_ms} ms
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-600">
              {[
                '1. QR Code berubah otomatis dengan token unik HMAC-SHA256.',
                '2. Verifikasi HMAC server menerima token aktif yang sah.',
                '3. Token palsu atau dimodifikasi ditolak oleh server.',
                '4. QR sesi lama setelah reset ditolak otomatis.',
                '5. Pegawai di luar radius sekolah ditolak (Haversine GPS).',
                '6. Pegawai di dalam radius sekolah diterima.',
                '7. Jam absensi memakai zona waktu Gorontalo (Asia/Makassar / WITA).',
                '8. Kunci tunggal token per pegawai (used_tokens immutable).',
                '9. Anti absensi ganda & urutan Masuk sebelum Pulang.',
                '10. Pengguna belum login diblokir oleh Firestore Rules.',
                '11. Isolasi PII & peran pegawai dilindungi Firestore Rules.',
                '12. Log percobaan gagal tercatat permanen (qr_scan_log immutable).',
              ].map((item) => (
                <div key={item} className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                  {item}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'VERCEL_FIREBASE' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-emerald-700" />
              <h2 className="text-lg font-bold text-slate-900">
                Langkah Deploy ke Vercel &amp; Konfigurasi Firebase
              </h2>
            </div>

            <ol className="space-y-4 text-sm text-slate-700">
              <li>
                <strong className="text-slate-900">1. Aktifkan Provider Email/Password di Firebase Console</strong>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Agar guru bisa login memakai <strong>Nama Lengkap &amp; Password</strong>, buka Firebase Console project{' '}
                  <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">{FIREBASE_PROJECT_ID}</code> →{' '}
                  <strong>Authentication → Sign-in method</strong> → aktifkan <strong>Email/Password</strong>.
                </p>
                <a
                  href={FIREBASE_CONSOLE_AUTH_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline mt-1.5"
                >
                  Buka Pengaturan Authentication Firebase <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </li>
              <li>
                <strong className="text-slate-900">2. Tambahkan Domain Vercel ke Authorized Domains</strong>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Di Firebase Console → <strong>Authentication → Settings → Authorized domains</strong>, tambahkan domain{' '}
                  <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">*.vercel.app</code> milik Bapak agar login Google Operator juga bekerja di Vercel.
                </p>
              </li>
              <li>
                <strong className="text-slate-900">3. Isi Environment Variable di Vercel</strong>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Pada dashboard project Vercel → <strong>Settings → Environment Variables</strong>, tambahkan variabel{' '}
                  <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">QR_HMAC_SECRET</code> berisi rangkaian karakter acak minimal 32 karakter agar fungsi serverless{' '}
                  <code className="font-mono">/api/qr/active</code> dan <code className="font-mono">/api/qr/verify</code> selalu memakai kunci tanda tangan yang sama.
                </p>
              </li>
              <li>
                <strong className="text-slate-900">4. Login Pertama Kali Sebagai Operator</strong>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Klik <strong>Masuk dengan Google (Operator)</strong> menggunakan email admin{' '}
                  <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">raplin.r83@admin.sd.belajar.id</code>. Sistem otomatis membuat pengaturan sekolah di Firestore, lalu Anda bisa menambah akun guru (Nama &amp; Password) di tab <strong>Pegawai &amp; Perangkat</strong>.
                </p>
              </li>
            </ol>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4 h-fit">
            <h3 className="text-base font-bold text-slate-900">Arsitektur Koleksi Firestore</h3>
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-mono font-bold text-emerald-900">/settings/global</div>
                <div className="text-slate-600 mt-1">
                  Status QR aktif, interval rotasi (30/45/60 dtk), jadwal masuk/pulang WITA, koordinat sekolah, dan radius meter.
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-mono font-bold text-emerald-900">/employees/{'{uid}'}</div>
                <div className="text-slate-600 mt-1">
                  Nama lengkap pegawai, jabatan, peran (OPERATOR / KEPALA_SEKOLAH / PEGAWAI), status aktif, dan ID perangkat HP terdaftar.
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-mono font-bold text-emerald-900">/absensi/{'{uid}_{YYYY-MM-DD}'}</div>
                <div className="text-slate-600 mt-1">
                  Catatan jam masuk, jam pulang, status tepat waktu/terlambat, dan jarak GPS (tanpa penyimpanan foto selfie).
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-mono font-bold text-emerald-900">/used_tokens &amp; /qr_scan_log</div>
                <div className="text-slate-600 mt-1">
                  Kunci tunggal anti pakai ulang token serta log audit permanen setiap percobaan absensi berhasil maupun ditolak.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'GAS_CODE' && (
        <div className="mt-6 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Arsip Kode Google Apps Script (Code.gs)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Saat ini sistem menggunakan Firebase Firestore untuk performa cepat &amp; kompatibilitas penuh Vercel. Skrip ini tersedia sebagai arsip referensi.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyCode}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center gap-1.5"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Tersalin' : 'Salin Kode'}
              </button>
              <button
                type="button"
                onClick={handleDownloadCode}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                Unduh Code.gs
              </button>
            </div>
          </div>
          <pre className="p-5 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto max-h-[600px] leading-relaxed">
            <code>{GAS_CODE_GS}</code>
          </pre>
        </div>
      )}
    </div>
  );
};
