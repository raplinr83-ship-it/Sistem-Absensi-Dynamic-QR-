import React, { useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  Play,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { GAS_CODE_GS } from '../data/gasScript';
import type { AuthSession, SecurityTestCaseResult } from '../types/attendance';

interface GasDocsAndTestsProps {
  session: AuthSession | null;
}

type DocTab = 'PENGUJIAN' | 'GAS_CODE' | 'PANDUAN';

export const GasDocsAndTests: React.FC<GasDocsAndTestsProps> = ({ session }) => {
  const [tab, setTab] = useState<DocTab>('PENGUJIAN');
  const [testResults, setTestResults] = useState<SecurityTestCaseResult[] | null>(null);
  const [runningTests, setRunningTests] = useState<boolean>(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const canRunTests = session && (session.user.role === 'OPERATOR' || session.user.role === 'KEPALA_SEKOLAH');

  const handleRunTests = async () => {
    if (!session) return;
    setRunningTests(true);
    setTestError(null);
    try {
      const res = await fetch('/api/admin/tests/run', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}` },
      });
      const json = (await res.json()) as { ok: boolean; results?: SecurityTestCaseResult[]; error?: string };
      if (!res.ok || !json.ok || !json.results) {
        setTestError(json.error || 'Gagal menjalankan pengujian.');
        return;
      }
      setTestResults(json.results);
    } catch {
      setTestError('Gagal menghubungi server pengujian.');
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
          Verifikasi Keamanan & Dokumentasi Deployment · SDIT Al Izzah Pohuwato
        </div>
        <h1 className="text-2xl font-bold text-slate-900 mt-1">
          Pengujian 12 Skenario Wajib, Kode Google Apps Script & Panduan
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Uji seluruh mekanisme keamanan Dynamic QR Code dan salin skrip backend siap pakai untuk Google Sheets & Google Drive.
        </p>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl mt-6 w-fit">
        <button
          type="button"
          onClick={() => setTab('PENGUJIAN')}
          className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 ${
            tab === 'PENGUJIAN' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          12 Pengujian Wajib
        </button>
        <button
          type="button"
          onClick={() => setTab('GAS_CODE')}
          className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 ${
            tab === 'GAS_CODE' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Code2 className="w-4 h-4" />
          Kode Google Apps Script (Code.gs)
        </button>
        <button
          type="button"
          onClick={() => setTab('PANDUAN')}
          className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 ${
            tab === 'PANDUAN' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          Panduan Instalasi & Deployment
        </button>
      </div>

      {/* TAB 1: 12 SECURITY TESTS */}
      {tab === 'PENGUJIAN' && (
        <div className="mt-6 bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Rangkaian Pengujian Keamanan & Integritas</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Menjalankan verifikasi langsung terhadap fungsi HMAC-SHA256, kedaluwarsa, token palsu, radius GPS, multi-pegawai, dan pencatatan log audit.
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
                Login sebagai <strong>Operator</strong> atau <strong>Kepala Sekolah</strong> untuk menjalankan rangkaian pengujian server.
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
                '1. QR Code berubah otomatis setiap 30 detik dengan token unik.',
                '2. QR lama ditolak setelah kedaluwarsa.',
                '3. Token palsu atau dimodifikasi ditolak.',
                '4. Token yang sudah digunakan pegawai sama ditolak.',
                '5. Pegawai tidak dapat absen dua kali untuk jenis absensi sama.',
                '6. Pegawai di luar radius sekolah ditolak.',
                '7. Pegawai yang belum login tidak dapat melakukan absensi.',
                '8. Jam absensi menggunakan waktu server zona Gorontalo (Asia/Makassar / WITA).',
                '9. Dua pegawai dapat memindai QR aktif sama tanpa saling mengganggu.',
                '10. Koneksi terputus tidak menyebabkan QR lama diterima.',
                '11. Check-out hanya dapat dilakukan setelah check-in.',
                '12. Sistem tetap mencatat log percobaan yang gagal.',
              ].map((item) => (
                <div key={item} className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                  {item}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CODE.GS */}
      {tab === 'GAS_CODE' && (
        <div className="mt-6 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Kode Backend Google Apps Script (Code.gs)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Mencakup seluruh 13 fungsi modular, HMAC-SHA256, CacheService, LockService, dan penyimpanan selfie otomatis ke folder Drive <code className="font-mono">Foto_Absensi_SDIT_Al_Izzah</code>.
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

      {/* TAB 3: PANDUAN INSTALASI & DEPLOYMENT */}
      {tab === 'PANDUAN' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <h2 className="text-lg font-bold text-slate-900">
              Panduan Instalasi Google Sheets & Google Apps Script
            </h2>
            <ol className="space-y-4 text-sm text-slate-700">
              <li>
                <strong className="text-slate-900">1. Siapkan Google Sheets Sekolah</strong>
                <p className="text-xs text-slate-600 mt-1">
                  Buat Spreadsheet baru di Google Drive sekolah dengan nama <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">DB_ABSENSI_SDIT_AL_IZZAH_POHUWATO</code>.
                </p>
              </li>
              <li>
                <strong className="text-slate-900">2. Pasang Backend Google Apps Script</strong>
                <p className="text-xs text-slate-600 mt-1">
                  Buka menu <strong>Ekstensi → Apps Script</strong>, hapus kode bawaan, lalu tempel seluruh isi <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">Code.gs</code> dari tab sebelah.
                </p>
              </li>
              <li>
                <strong className="text-slate-900">3. Jalankan Inisialisasi Otomatis</strong>
                <p className="text-xs text-slate-600 mt-1">
                  Pilih fungsi <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">setupInitialSystem</code> di toolbar Apps Script lalu klik <strong>Run</strong>. Berikan izin akses Spreadsheet & Google Drive. Skrip otomatis membuat 5 sheet (<code className="font-mono">QR_SESSIONS</code>, <code className="font-mono">QR_SCAN_LOG</code>, <code className="font-mono">ABSENSI</code>, <code className="font-mono">PEGAWAI</code>, <code className="font-mono">PENGATURAN_SISTEM</code>), menghasilkan <code className="font-mono">QR_HMAC_SECRET</code> di Script Properties, serta membuat folder Drive <code className="font-mono">Foto_Absensi_SDIT_Al_Izzah</code>.
                </p>
              </li>
              <li>
                <strong className="text-slate-900">4. Deploy Web App</strong>
                <p className="text-xs text-slate-600 mt-1">
                  Klik <strong>Deploy → New deployment → Web app</strong>. Pilih <em>Execute as: Me</em> dan <em>Who has access: Anyone</em>. Salin URL Web App (<code className="font-mono">https://script.google.com/macros/s/.../exec</code>).
                </p>
              </li>
              <li>
                <strong className="text-slate-900">5. Hubungkan ke Portal Web Ini</strong>
                <p className="text-xs text-slate-600 mt-1">
                  Masuk sebagai <strong>Operator</strong> → buka menu <strong>Dashboard → Pengaturan QR Code</strong> → tempel URL Web App GAS, klik <strong>Uji Koneksi GAS</strong>, ubah mode menjadi <strong>Mode Live Google Apps Script</strong>, lalu simpan.
                </p>
              </li>
            </ol>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4 h-fit">
            <h3 className="text-base font-bold text-slate-900">Struktur Kolom Google Sheets</h3>
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-mono font-bold text-emerald-900">A. QR_SESSIONS</div>
                <div className="font-mono text-slate-600 mt-1">
                  session_id · token_id · issued_at · expires_at · status · created_at
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-mono font-bold text-emerald-900">B. QR_SCAN_LOG</div>
                <div className="font-mono text-slate-600 mt-1">
                  scan_id · token_id · employee_id · scan_time · attendance_type · validation_status · gps_status · failure_reason · device_id
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-mono font-bold text-emerald-900">C. ABSENSI</div>
                <div className="font-mono text-slate-600 mt-1">
                  attendance_id · employee_id · tanggal · jam_masuk · jam_pulang · status_masuk · status_pulang · latitude · longitude · foto (Link Drive) · qr_token_id · device_id
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-mono font-bold text-emerald-900">D. PEGAWAI & PENGATURAN_SISTEM</div>
                <div className="font-mono text-slate-600 mt-1">
                  Data NIP, jabatan, peran (Operator/Kepala Sekolah/Pegawai), ID perangkat terdaftar, koordinat sekolah, dan interval QR.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
