import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Database,
  LocateFixed,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  Smartphone,
  Users,
} from 'lucide-react';
import type {
  AuthSession,
  DashboardPayload,
  SystemSettings,
  UserRole,
} from '../types/attendance';

interface AdminDashboardProps {
  session: AuthSession;
  onOpenMonitor: () => void;
}

type AdminTab = 'PEMANTAUAN' | 'PENGATURAN_QR' | 'RIWAYAT_SESI' | 'PEGAWAI';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  session,
  onOpenMonitor,
}) => {
  const [tab, setTab] = useState<AdminTab>('PEMANTAUAN');
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Settings Form State
  const [draftSettings, setDraftSettings] = useState<SystemSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState<boolean>(false);
  const [settingsFeedback, setSettingsFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [gasTestFeedback, setGasTestFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Add Employee Form
  const [newNip, setNewNip] = useState('');
  const [newNama, setNewNama] = useState('');
  const [newJabatan, setNewJabatan] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('PEGAWAI');
  const [newPassword, setNewPassword] = useState('');
  const [empFeedback, setEmpFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const isOperator = session.user.role === 'OPERATOR';

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/dashboard', {
        headers: { Authorization: `Bearer ${session.token}` },
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || 'Gagal memuat dashboard.');
      }
      const payload = (await res.json()) as DashboardPayload & { ok: boolean };
      setData(payload);
      setDraftSettings((prev) => prev || payload.settings);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }, [session.token]);

  useEffect(() => {
    void fetchDashboard();
    const timer = setInterval(() => void fetchDashboard(), 15000);
    return () => clearInterval(timer);
  }, [fetchDashboard]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOperator || !draftSettings) return;
    setSavingSettings(true);
    setSettingsFeedback(null);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify(draftSettings),
      });
      const json = (await res.json()) as { ok: boolean; settings?: SystemSettings; error?: string };
      if (!res.ok || !json.ok || !json.settings) {
        setSettingsFeedback({ ok: false, text: json.error || 'Gagal menyimpan pengaturan.' });
        return;
      }
      setDraftSettings(json.settings);
      setSettingsFeedback({ ok: true, text: 'Pengaturan QR Code & lokasi sekolah berhasil disimpan.' });
      void fetchDashboard();
    } catch {
      setSettingsFeedback({ ok: false, text: 'Kesalahan jaringan saat menyimpan pengaturan.' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleResetQrSession = async () => {
    if (!isOperator) return;
    setSettingsFeedback(null);
    try {
      const res = await fetch('/api/qr/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}` },
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setSettingsFeedback({ ok: false, text: json.error || 'Gagal mereset sesi QR.' });
        return;
      }
      setSettingsFeedback({ ok: true, text: 'Sesi QR berhasil direset. Token baru langsung aktif di monitor.' });
      void fetchDashboard();
    } catch {
      setSettingsFeedback({ ok: false, text: 'Gagal menghubungi server untuk reset sesi.' });
    }
  };

  const handleTestGasConnection = async () => {
    if (!isOperator || !draftSettings) return;
    setGasTestFeedback(null);
    try {
      const res = await fetch('/api/admin/gas-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ gas_web_app_url: draftSettings.gas_web_app_url }),
      });
      const json = (await res.json()) as { ok: boolean; result?: unknown; error?: string };
      if (!res.ok || !json.ok) {
        setGasTestFeedback({ ok: false, text: json.error || 'Koneksi GAS gagal.' });
        return;
      }
      setGasTestFeedback({ ok: true, text: 'Koneksi Google Apps Script berhasil terverifikasi!' });
    } catch {
      setGasTestFeedback({ ok: false, text: 'Gagal melakukan uji koneksi ke Google Apps Script.' });
    }
  };

  const handleUseCurrentGpsForSchool = () => {
    if (!isOperator || !draftSettings || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setDraftSettings({
        ...draftSettings,
        school_lat: Number(pos.coords.latitude.toFixed(6)),
        school_lng: Number(pos.coords.longitude.toFixed(6)),
      });
      setSettingsFeedback({
        ok: true,
        text: 'Koordinat lokasi Anda saat ini disalin ke kolom titik sekolah. Klik Simpan Pengaturan untuk menerapkan.',
      });
    });
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOperator) return;
    setEmpFeedback(null);
    try {
      const res = await fetch('/api/admin/employees', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({
          nip: newNip,
          nama: newNama,
          jabatan: newJabatan,
          role: newRole,
          password: newPassword,
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setEmpFeedback({ ok: false, text: json.error || 'Gagal menambah pegawai.' });
        return;
      }
      setNewNip('');
      setNewNama('');
      setNewJabatan('');
      setNewPassword('');
      setEmpFeedback({ ok: true, text: 'Pegawai baru berhasil ditambahkan.' });
      void fetchDashboard();
    } catch {
      setEmpFeedback({ ok: false, text: 'Kesalahan jaringan.' });
    }
  };

  const handleResetDevice = async (employeeId: string) => {
    if (!isOperator) return;
    try {
      await fetch(`/api/admin/employees/${encodeURIComponent(employeeId)}/reset-device`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}` },
      });
      void fetchDashboard();
    } catch {
      // Ignore transient error
    }
  };

  if (loading && !data) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="h-8 w-64 bg-slate-200 rounded animate-pulse mb-6" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 7 }).map((_, idx) => (
            <div key={idx} className="h-24 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-red-900">
          <h2 className="font-bold text-lg">Gagal Memuat Dashboard</h2>
          <p className="text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const stats = data!.statistics;
  const filteredLogs = data!.scan_logs.filter((log) => {
    const matchStatus = statusFilter === 'ALL' || log.validation_status === statusFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchQuery =
      !q ||
      log.employee_name.toLowerCase().includes(q) ||
      log.nip.toLowerCase().includes(q) ||
      log.failure_reason.toLowerCase().includes(q);
    return matchStatus && matchQuery;
  });

  const failedLogs = data!.scan_logs.filter((l) => l.validation_status !== 'BERHASIL');

  const statusStyle = (status: string) => {
    switch (status) {
      case 'BERHASIL':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'DITOLAK':
        return 'bg-red-50 text-red-800 border-red-200';
      case 'KEDALUWARSA':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      default:
        return 'bg-blue-50 text-blue-800 border-blue-200';
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="text-xs font-medium text-emerald-700">
            ADMIN ABSEN SDIT AL IZZAH POHUWATO · Waktu Server {data!.server_time_jakarta}
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">
            Dashboard Pemantauan & Pengaturan QR Code
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Masuk sebagai <strong>{session.user.nama}</strong> ({isOperator ? 'Operator — Akses Penuh' : 'Kepala Sekolah — Mode Lihat'})
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void fetchDashboard()}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 flex items-center gap-2 whitespace-nowrap"
          >
            <RefreshCw className="w-4 h-4" />
            Muat Ulang
          </button>
          <button
            type="button"
            onClick={onOpenMonitor}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold whitespace-nowrap"
          >
            Buka Layar Monitor QR
          </button>
        </div>
      </div>

      {/* Role Notice for Kepala Sekolah */}
      {!isOperator && (
        <div className="mt-5 p-4 rounded-2xl bg-slate-100 border border-slate-200 flex items-center gap-3 text-sm text-slate-700">
          <Lock className="w-5 h-5 text-slate-600 shrink-0" />
          <span>
            Anda login sebagai <strong>Kepala Sekolah</strong>. Anda dapat memantau statistik, aktivitas pemindaian, dan konfigurasi QR secara penuh (perubahan pengaturan hanya dapat dilakukan oleh Operator).
          </span>
        </div>
      )}

      {/* Segmented Sub-Navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl mt-6 w-fit">
        <button
          type="button"
          onClick={() => setTab('PEMANTAUAN')}
          className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap flex items-center gap-2 ${
            tab === 'PEMANTAUAN' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ClipboardCheck className="w-4 h-4" />
          Pemantauan QR & Absensi
        </button>
        <button
          type="button"
          onClick={() => setTab('PENGATURAN_QR')}
          className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap flex items-center gap-2 ${
            tab === 'PENGATURAN_QR' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Settings className="w-4 h-4" />
          Pengaturan QR Code
        </button>
        <button
          type="button"
          onClick={() => setTab('RIWAYAT_SESI')}
          className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap flex items-center gap-2 ${
            tab === 'RIWAYAT_SESI' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Database className="w-4 h-4" />
          Riwayat Token & Anomali
        </button>
        <button
          type="button"
          onClick={() => setTab('PEGAWAI')}
          className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap flex items-center gap-2 ${
            tab === 'PEGAWAI' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-4 h-4" />
          Pegawai & Perangkat
        </button>
      </div>

      {/* TAB 1: PEMANTAUAN QR & LOG */}
      {tab === 'PEMANTAUAN' && (
        <div className="mt-6 space-y-8">
          {/* 7 Required KPI Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: 'QR Terbit Hari Ini', value: stats.qr_issued_today, tone: 'text-slate-900' },
              { label: 'Pemindaian Berhasil', value: stats.scans_success, tone: 'text-emerald-700' },
              { label: 'Pemindaian Gagal', value: stats.scans_failed, tone: 'text-red-700' },
              { label: 'Token Kedaluwarsa', value: stats.tokens_expired, tone: 'text-amber-700' },
              { label: 'Percobaan Ulang', value: stats.reuse_attempts, tone: 'text-red-700' },
              { label: 'Pegawai Sudah Absen', value: stats.employees_checked_in, tone: 'text-emerald-700' },
              { label: 'Belum Absen', value: stats.employees_not_checked_in, tone: 'text-slate-700' },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs text-slate-500 leading-snug">{kpi.label}</div>
                <div className={`text-2xl font-bold font-mono tabular-nums mt-2 ${kpi.tone}`}>
                  {kpi.value}
                </div>
              </div>
            ))}
          </div>

          {/* Scan Activity Table (QR_SCAN_LOG) */}
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Aktivitas Pemindaian QR (QR_SCAN_LOG)</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Seluruh percobaan pemindaian valid maupun ditolak tercatat beserta status GPS dan alasannya.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama, NIP, alasan..."
                    className="min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs w-full sm:w-56 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                  {[
                    { id: 'ALL', label: 'Semua' },
                    { id: 'BERHASIL', label: 'Berhasil' },
                    { id: 'DITOLAK', label: 'Ditolak' },
                    { id: 'KEDALUWARSA', label: 'Kedaluwarsa' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        statusFilter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 font-semibold">Waktu</th>
                    <th className="py-3 px-4 font-semibold">Nama Pegawai</th>
                    <th className="py-3 px-4 font-semibold">NIP</th>
                    <th className="py-3 px-4 font-semibold">Jenis Absensi</th>
                    <th className="py-3 px-4 font-semibold">Status Pemindaian</th>
                    <th className="py-3 px-4 font-semibold">Status GPS</th>
                    <th className="py-3 px-4 font-semibold">Keterangan Kegagalan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        Belum ada aktivitas pemindaian QR yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((log) => (
                      <tr key={log.scan_id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {log.scan_time.replace('T', ' ').slice(0, 19)}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">{log.employee_name}</td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600">{log.nip}</td>
                        <td className="py-3 px-4 font-medium text-slate-800">{log.attendance_type}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-md border font-semibold ${statusStyle(
                              log.validation_status
                            )}`}
                          >
                            {log.validation_status}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700">{log.gps_status}</td>
                        <td className="py-3 px-4 text-slate-600 max-w-xs">{log.failure_reason}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Daily Attendance Table (ABSENSI) */}
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-900">Rekap Kehadiran Pegawai (ABSENSI)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Data kehadiran terverifikasi beserta jam masuk, jam pulang, jarak GPS, dan arsip foto selfie.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 font-semibold">ID Transaksi</th>
                    <th className="py-3 px-4 font-semibold">Pegawai</th>
                    <th className="py-3 px-4 font-semibold">Tanggal</th>
                    <th className="py-3 px-4 font-semibold">Masuk</th>
                    <th className="py-3 px-4 font-semibold">Pulang</th>
                    <th className="py-3 px-4 font-semibold">Jarak Sekolah</th>
                    <th className="py-3 px-4 font-semibold">Token QR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data!.attendance_records.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        Belum ada data absensi tercatat hari ini.
                      </td>
                    </tr>
                  ) : (
                    data!.attendance_records.map((rec) => (
                      <tr key={rec.attendance_id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700">{rec.attendance_id}</td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{rec.employee_name}</div>
                          <div className="font-mono text-slate-500 tabular-nums">{rec.nip}</div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700">{rec.tanggal}</td>
                        <td className="py-3 px-4">
                          <div className="font-mono font-semibold tabular-nums text-slate-900">{rec.jam_masuk || '-'}</div>
                          <div className="text-emerald-700">{rec.status_masuk || '-'}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-mono font-semibold tabular-nums text-slate-900">{rec.jam_pulang || '-'}</div>
                          <div className="text-slate-600">{rec.status_pulang || '-'}</div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                          {rec.distance_meters >= 0 ? `${rec.distance_meters} m` : '-'}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600">{rec.qr_token_id}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: PENGATURAN QR CODE */}
      {tab === 'PENGATURAN_QR' && draftSettings && (
        <form onSubmit={handleSaveSettings} className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
              <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">PENGATURAN QR CODE</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Sesi Aktif: <span className="font-mono font-semibold text-slate-800">{data!.settings.current_session_id}</span>
                  </p>
                </div>
                {isOperator && (
                  <button
                    type="button"
                    onClick={handleResetQrSession}
                    className="min-h-[42px] px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold flex items-center gap-2 whitespace-nowrap"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Reset Sesi QR
                  </button>
                )}
              </div>

              {/* Active Toggle & Interval */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex items-center justify-between p-4 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Status QR Code Absensi</div>
                    <div className="text-xs text-slate-500">Aktifkan atau nonaktifkan layar QR monitor</div>
                  </div>
                  <input
                    type="checkbox"
                    disabled={!isOperator}
                    checked={draftSettings.qr_enabled}
                    onChange={(e) => setDraftSettings({ ...draftSettings, qr_enabled: e.target.checked })}
                    className="w-5 h-5 accent-emerald-700"
                  />
                </label>

                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
                  <label className="block text-sm font-semibold text-slate-900 mb-2">
                    Interval Pergantian & Masa Berlaku Token
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {([30, 45, 60] as const).map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        disabled={!isOperator}
                        onClick={() =>
                          setDraftSettings({
                            ...draftSettings,
                            qr_interval_seconds: sec,
                            token_validity_seconds: sec,
                          })
                        }
                        className={`min-h-[40px] rounded-lg text-xs font-mono font-semibold border transition-colors ${
                          draftSettings.qr_interval_seconds === sec
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {sec} Detik
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Schedule Window */}
              <div className="pt-2 border-t border-slate-100 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Jadwal QR Masuk & Pulang (WITA)</h3>
                    <p className="text-xs text-slate-500">Atur jam operasional QR serta batas keterlambatan masuk.</p>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      disabled={!isOperator}
                      checked={draftSettings.enforce_schedule}
                      onChange={(e) => setDraftSettings({ ...draftSettings, enforce_schedule: e.target.checked })}
                      className="w-4 h-4 accent-emerald-700"
                    />
                    Batasi QR hanya saat jam jadwal
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-600 mb-1">Masuk Mulai</label>
                    <input
                      type="time"
                      disabled={!isOperator}
                      value={draftSettings.checkin_start}
                      onChange={(e) => setDraftSettings({ ...draftSettings, checkin_start: e.target.value })}
                      className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Masuk Selesai</label>
                    <input
                      type="time"
                      disabled={!isOperator}
                      value={draftSettings.checkin_end}
                      onChange={(e) => setDraftSettings({ ...draftSettings, checkin_end: e.target.value })}
                      className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Batas Tepat Waktu</label>
                    <input
                      type="time"
                      disabled={!isOperator}
                      value={draftSettings.checkin_on_time_limit}
                      onChange={(e) => setDraftSettings({ ...draftSettings, checkin_on_time_limit: e.target.value })}
                      className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Pulang Mulai</label>
                    <input
                      type="time"
                      disabled={!isOperator}
                      value={draftSettings.checkout_start}
                      onChange={(e) => setDraftSettings({ ...draftSettings, checkout_start: e.target.value })}
                      className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Pulang Selesai</label>
                    <input
                      type="time"
                      disabled={!isOperator}
                      value={draftSettings.checkout_end}
                      onChange={(e) => setDraftSettings({ ...draftSettings, checkout_end: e.target.value })}
                      className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* GPS & Security Controls */}
              <div className="pt-4 border-t border-slate-100 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Koordinat GPS & Radius Sekolah</h3>
                    <p className="text-xs text-slate-500">Pegawai di luar radius akan otomatis ditolak sistem.</p>
                  </div>
                  {isOperator && (
                    <button
                      type="button"
                      onClick={handleUseCurrentGpsForSchool}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <LocateFixed className="w-3.5 h-3.5 text-emerald-700" />
                      Gunakan Koordinat Saya Sekarang
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-600 mb-1">Latitude Sekolah</label>
                    <input
                      type="number"
                      step="0.000001"
                      disabled={!isOperator}
                      value={draftSettings.school_lat}
                      onChange={(e) => setDraftSettings({ ...draftSettings, school_lat: Number(e.target.value) })}
                      className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Longitude Sekolah</label>
                    <input
                      type="number"
                      step="0.000001"
                      disabled={!isOperator}
                      value={draftSettings.school_lng}
                      onChange={(e) => setDraftSettings({ ...draftSettings, school_lng: Number(e.target.value) })}
                      className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Radius Maksimal (Meter)</label>
                    <input
                      type="number"
                      min={10}
                      max={5000}
                      disabled={!isOperator}
                      value={draftSettings.school_radius_meters}
                      onChange={(e) =>
                        setDraftSettings({ ...draftSettings, school_radius_meters: Number(e.target.value) })
                      }
                      className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 bg-slate-50">
                    <span className="font-medium text-slate-800">Wajib Foto Selfie Kehadiran</span>
                    <input
                      type="checkbox"
                      disabled={!isOperator}
                      checked={draftSettings.require_selfie}
                      onChange={(e) => setDraftSettings({ ...draftSettings, require_selfie: e.target.checked })}
                      className="w-4 h-4 accent-emerald-700"
                    />
                  </label>
                  <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 bg-slate-50">
                    <span className="font-medium text-slate-800">Kunci Identitas Perangkat HP</span>
                    <input
                      type="checkbox"
                      disabled={!isOperator}
                      checked={draftSettings.require_device_binding}
                      onChange={(e) =>
                        setDraftSettings({ ...draftSettings, require_device_binding: e.target.checked })
                      }
                      className="w-4 h-4 accent-emerald-700"
                    />
                  </label>
                </div>
              </div>

              {/* Google Apps Script Hybrid Mode Integration */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Integrasi Google Apps Script & Google Sheets (Opsi B)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <button
                    type="button"
                    disabled={!isOperator}
                    onClick={() => setDraftSettings({ ...draftSettings, backend_mode: 'HYBRID_LOCAL' })}
                    className={`p-3.5 rounded-xl border text-left ${
                      draftSettings.backend_mode === 'HYBRID_LOCAL'
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <div className="font-semibold">Mode Lokal Hybrid (Siap Uji)</div>
                    <div className="text-slate-500 mt-0.5">
                      Menjalankan token HMAC-SHA256 & penyimpanan lokal server secara langsung.
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={!isOperator}
                    onClick={() => setDraftSettings({ ...draftSettings, backend_mode: 'LIVE_GAS' })}
                    className={`p-3.5 rounded-xl border text-left ${
                      draftSettings.backend_mode === 'LIVE_GAS'
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <div className="font-semibold">Mode Live Google Apps Script</div>
                    <div className="text-slate-500 mt-0.5">
                      Meneruskan QR & transaksi absensi langsung ke Web App GAS & Google Sheets sekolah.
                    </div>
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    disabled={!isOperator}
                    value={draftSettings.gas_web_app_url}
                    onChange={(e) => setDraftSettings({ ...draftSettings, gas_web_app_url: e.target.value })}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs font-mono"
                  />
                  {isOperator && (
                    <button
                      type="button"
                      onClick={handleTestGasConnection}
                      className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap"
                    >
                      Uji Koneksi GAS
                    </button>
                  )}
                </div>

                {gasTestFeedback && (
                  <p className={`text-xs ${gasTestFeedback.ok ? 'text-emerald-700' : 'text-red-700'}`}>
                    {gasTestFeedback.text}
                  </p>
                )}
              </div>

              {settingsFeedback && (
                <div
                  className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
                    settingsFeedback.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {settingsFeedback.text}
                </div>
              )}

              {isOperator && (
                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="min-h-[46px] px-6 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center gap-2"
                  >
                    <Save className="w-4 h-4" />
                    {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan QR'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right Summary Column: Failed QR & Suspicious Info */}
          <div className="lg:col-span-4 space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center gap-2 mb-3">
                <ShieldAlert className="w-5 h-5 text-red-600" />
                <h3 className="text-base font-bold text-slate-900">Aktivitas Mencurigakan</h3>
              </div>
              {data!.suspicious_activities.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada aktivitas mencurigakan terdeteksi.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {data!.suspicious_activities.slice(0, 6).map((item) => (
                    <div key={item.id} className="py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">{item.employee_name}</span>
                        <span
                          className={`font-mono text-[11px] font-semibold ${
                            item.severity === 'TINGGI' ? 'text-red-700' : 'text-amber-700'
                          }`}
                        >
                          {item.category}
                        </span>
                      </div>
                      <p className="text-slate-600 mt-1">{item.detail}</p>
                      <div className="text-slate-400 font-mono tabular-nums mt-0.5">
                        {item.time.replace('T', ' ').slice(0, 19)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center gap-2 mb-3">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
                <h3 className="text-base font-bold text-slate-900">Ringkasan QR Gagal Terbaru</h3>
              </div>
              {failedLogs.length === 0 ? (
                <p className="text-xs text-slate-500">Tidak ada pemindaian QR gagal.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {failedLogs.slice(0, 5).map((l) => (
                    <div key={l.scan_id} className="py-2.5">
                      <div className="font-medium text-slate-900">
                        {l.employee_name} · <span className="text-red-700">{l.validation_status}</span>
                      </div>
                      <div className="text-slate-600 mt-0.5">{l.failure_reason}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </form>
      )}

      {/* TAB 3: RIWAYAT TOKEN & SESI QR */}
      {tab === 'RIWAYAT_SESI' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">Riwayat Token Diterbitkan (QR_SESSIONS)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Audit sesi token terbit beserta waktu kedaluwarsa (tanpa menyimpan secret key).
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 font-semibold">ID Token</th>
                    <th className="py-3 px-4 font-semibold">Sesi QR</th>
                    <th className="py-3 px-4 font-semibold">Terbit</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data!.qr_sessions.map((s) => (
                    <tr key={s.token_id}>
                      <td className="py-2.5 px-4 font-mono text-slate-900">{s.token_id}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">{s.session_id}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                        {s.created_at.replace('T', ' ').slice(0, 19)}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-800">{s.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5">
            <h2 className="text-base font-bold text-slate-900 mb-3">Log Percobaan Gagal & Kedaluwarsa</h2>
            {failedLogs.length === 0 ? (
              <p className="text-xs text-slate-500">Belum ada catatan kegagalan.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs max-h-[480px] overflow-y-auto">
                {failedLogs.map((l) => (
                  <div key={l.scan_id} className="py-3">
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold text-slate-900">{l.employee_name}</span>
                      <span className="font-mono text-red-700 font-semibold">{l.validation_status}</span>
                    </div>
                    <p className="text-slate-600 mt-1">{l.failure_reason}</p>
                    <p className="text-slate-400 font-mono tabular-nums mt-0.5">
                      {l.scan_time.replace('T', ' ').slice(0, 19)} · GPS: {l.gps_status}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: DATA PEGAWAI & PERANGKAT */}
      {tab === 'PEGAWAI' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">Daftar Pegawai & Perangkat Terdaftar</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Operator dapat mereset pengikatan perangkat jika pegawai mengganti HP.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 font-semibold">Nama & Jabatan</th>
                    <th className="py-3 px-4 font-semibold">NIP</th>
                    <th className="py-3 px-4 font-semibold">Peran</th>
                    <th className="py-3 px-4 font-semibold">ID Perangkat</th>
                    {isOperator && <th className="py-3 px-4 font-semibold text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data!.employees.map((emp) => (
                    <tr key={emp.employee_id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{emp.nama}</div>
                        <div className="text-slate-500">{emp.jabatan}</div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700">{emp.nip}</td>
                      <td className="py-3 px-4 font-medium text-slate-700">{emp.role}</td>
                      <td className="py-3 px-4 font-mono text-slate-600">
                        {emp.registered_device_id ? (
                          <span className="inline-flex items-center gap-1">
                            <Smartphone className="w-3.5 h-3.5 text-emerald-700" />
                            {emp.registered_device_id.slice(0, 14)}
                          </span>
                        ) : (
                          'Belum Terikat'
                        )}
                      </td>
                      {isOperator && (
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            disabled={!emp.registered_device_id}
                            onClick={() => void handleResetDevice(emp.employee_id)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 text-xs font-medium text-slate-700"
                          >
                            Reset HP
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {isOperator && (
            <form onSubmit={handleCreateEmployee} className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5 h-fit">
              <div className="flex items-center gap-2">
                <Plus className="w-5 h-5 text-emerald-700" />
                <h3 className="text-base font-bold text-slate-900">Tambah Pegawai Baru</h3>
              </div>
              <div className="text-xs space-y-3">
                <div>
                  <label className="block text-slate-600 mb-1">NIP</label>
                  <input
                    required
                    type="text"
                    value={newNip}
                    onChange={(e) => setNewNip(e.target.value)}
                    placeholder="Contoh: 199501012023011005"
                    className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Nama Lengkap</label>
                  <input
                    required
                    type="text"
                    value={newNama}
                    onChange={(e) => setNewNama(e.target.value)}
                    placeholder="Nama beserta gelar"
                    className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Jabatan</label>
                  <input
                    type="text"
                    value={newJabatan}
                    onChange={(e) => setNewJabatan(e.target.value)}
                    placeholder="Guru Kelas / Staf"
                    className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Peran Sistem</label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="PEGAWAI">Pegawai</option>
                    <option value="KEPALA_SEKOLAH">Kepala Sekolah</option>
                    <option value="OPERATOR">Operator</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Kata Sandi / PIN Awal</label>
                  <input
                    required
                    minLength={4}
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 4 karakter"
                    className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              {empFeedback && (
                <p className={`text-xs ${empFeedback.ok ? 'text-emerald-700' : 'text-red-700'}`}>
                  {empFeedback.text}
                </p>
              )}

              <button
                type="submit"
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
              >
                Simpan Pegawai
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
