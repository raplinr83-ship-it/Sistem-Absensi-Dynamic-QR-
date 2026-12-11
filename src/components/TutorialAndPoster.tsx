import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  LocateFixed,
  LogIn,
  MessageSquareText,
  Monitor,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  UserCheck,
  Users,
} from 'lucide-react';

type ModuleTab = 'SIMULASI' | 'POSTER' | 'WHATSAPP';
type RoleGuide = 'PEGAWAI' | 'KEPALA_SEKOLAH' | 'OPERATOR';
type WaTemplateType = 'GURU' | 'KEPALA_SEKOLAH' | 'HARI_PERTAMA';

interface TutorialStep {
  number: string;
  title: string;
  summary: string;
  instruction: string;
  tip: string;
  screenTitle: string;
}

const ROLE_STEPS: Record<RoleGuide, TutorialStep[]> = {
  PEGAWAI: [
    {
      number: '01',
      title: 'Buka Portal & Login dengan NIP',
      summary: 'Akses website dari browser Chrome atau Safari di HP pribadi tanpa instal aplikasi.',
      instruction:
        'Masukkan NIP/NIY serta PIN awal dari Operator. Pastikan tidak memakai mode penyamaran (Incognito) agar perangkat HP dikenali secara konsisten.',
      tip: 'Perangkat pertama yang digunakan untuk login otomatis terikat dengan akun Anda untuk mencegah titip absen.',
      screenTitle: 'Portal Login Pegawai',
    },
    {
      number: '02',
      title: 'Izinkan Akses Lokasi GPS & Kamera',
      summary: 'Sistem memeriksa keberadaan pegawai di dalam radius area SDIT Al Izzah Pohuwato.',
      instruction:
        'Saat browser menampilkan permintaan izin Lokasi dan Kamera, ketuk Izinkan (Allow). Periksa kartu Validasi Lokasi GPS hingga berstatus Di dalam radius.',
      tip: 'Jika status GPS masih tertahan atau tidak akurat, aktifkan GPS presisi tinggi di HP lalu ketuk Perbarui GPS.',
      screenTitle: 'Verifikasi Izin & Radius GPS',
    },
    {
      number: '03',
      title: 'Pilih Jenis Absensi (Masuk / Pulang)',
      summary: 'Tentukan transaksi absensi sesuai jadwal kehadiran harian.',
      instruction:
        'Ketuk Absen Masuk saat tiba di sekolah atau Absen Pulang saat jam kerja selesai. Sistem mencatat waktu otomatis sesuai zona Gorontalo (WITA).',
      tip: 'Absen Pulang hanya bisa diproses setelah Anda tercatat melakukan Absen Masuk pada hari yang sama.',
      screenTitle: 'Pemilihan Jenis Absensi',
    },
    {
      number: '04',
      title: 'Ambil Foto Selfie Verifikasi',
      summary: 'Bukti kehadiran visual yang dikompresi ringan dan diarsipkan aman oleh server.',
      instruction:
        'Ketuk Aktifkan Kamera Selfie, posisikan wajah dengan pencahayaan cukup, lalu ketuk Ambil Foto Selfie sebelum memindai QR Code.',
      tip: 'Jika foto kurang jelas, ketuk Ulangi Foto sebelum melanjutkan ke tahap pemindaian.',
      screenTitle: 'Kamera Selfie Kehadiran',
    },
    {
      number: '05',
      title: 'Pindai QR Dinamis di Layar Monitor',
      summary: 'QR Code di monitor sekolah berganti otomatis setiap 30 detik dengan token unik.',
      instruction:
        'Ketuk Buka Kamera & Pindai QR Code lalu arahkan kamera belakang ke Layar Monitor QR Sekolah sebelum hitungan mundur mencapai 0 detik.',
      tip: 'QR Code yang sudah kedaluwarsa atau difoto dari jarak jauh akan otomatis ditolak oleh server.',
      screenTitle: 'Pemindai Dynamic QR Code',
    },
    {
      number: '06',
      title: 'Terima Bukti Kehadiran Tercatat',
      summary: 'Nomor transaksi, jam WITA, status ketepatan waktu, dan jarak GPS langsung tampil.',
      instruction:
        'Pastikan layar menampilkan pesan ALHAMDULILLAH, ABSENSI BERHASIL! beserta jam masuk atau pulang Anda.',
      tip: 'Riwayat pemindaian Anda juga dapat dicek kapan saja di kolom Kehadiran Hari Ini.',
      screenTitle: 'Bukti Konfirmasi Absensi',
    },
  ],
  KEPALA_SEKOLAH: [
    {
      number: '01',
      title: 'Login dengan NIP Kepala Sekolah',
      summary: 'Akses khusus mode pemantauan pimpinan tanpa risiko mengubah konfigurasi teknis.',
      instruction:
        'Masuk menggunakan NIP Kepala Sekolah dan kata sandi yang diberikan Operator untuk langsung diarahkan ke Dashboard Admin.',
      tip: 'Akun Kepala Sekolah memiliki akses baca penuh terhadap statistik, rekap kehadiran, dan log anomali.',
      screenTitle: 'Login Pimpinan Sekolah',
    },
    {
      number: '02',
      title: 'Pantau 7 Indikator Kehadiran Harian',
      summary: 'Ringkasan pegawai yang sudah absen, belum absen, dan upaya pemindaian hari ini.',
      instruction:
        'Buka tab Pemantauan QR & Absensi untuk melihat jumlah Pegawai Sudah Absen, Belum Absen, serta Pemindaian Berhasil secara langsung.',
      tip: 'Data diperbarui otomatis setiap 15 detik atau dapat disegarkan manual lewat tombol Muat Ulang.',
      screenTitle: 'Ringkasan Statistik Harian',
    },
    {
      number: '03',
      title: 'Periksa Rekap Kehadiran & Ketepatan Waktu',
      summary: 'Pantau jam masuk, status Tepat Waktu/Terlambat, jam pulang, dan jarak lokasi.',
      instruction:
        'Gunakan kolom pencarian nama/NIP dan filter status (Semua, Berhasil, Ditolak, Kedaluwarsa) untuk meninjau kedisiplinan harian.',
      tip: 'Batas waktu Tepat Waktu (default 07:15 WITA) ditetapkan oleh Operator pada Pengaturan QR Code.',
      screenTitle: 'Tabel Rekap Kehadiran',
    },
    {
      number: '04',
      title: 'Tinjau Anomali & Jalankan Uji Keamanan',
      summary: 'Transparansi penuh terhadap upaya QR kedaluwarsa, luar radius, atau beda perangkat.',
      instruction:
        'Buka tab Riwayat Token & Anomali untuk audit percobaan ditolak, serta menu Pengujian & GAS untuk memverifikasi 12 skenario keamanan sistem.',
      tip: 'Semua percobaan yang gagal tetap tercatat di log server sehingga mudah diaudit.',
      screenTitle: 'Audit Keamanan & Anomali',
    },
  ],
  OPERATOR: [
    {
      number: '01',
      title: 'Aktivasi Sistem & Input Data Guru',
      summary: 'Siapkan akun Operator, Kepala Sekolah, dan seluruh daftar guru/staf.',
      instruction:
        'Lakukan aktivasi awal kata sandi, lalu buka Dashboard Admin tab Pegawai & Perangkat untuk menambahkan seluruh NIP, nama, dan PIN awal pegawai.',
      tip: 'Gunakan PIN awal yang seragam saat sosialisasi hari pertama agar mudah diingat guru.',
      screenTitle: 'Manajemen Akun Pegawai',
    },
    {
      number: '02',
      title: 'Kalibrasi Titik GPS & Jam Operasional',
      summary: 'Pastikan koordinat sekolah akurat di lokasi SDIT Al Izzah Pohuwato.',
      instruction:
        'Saat berada di area sekolah, buka tab Pengaturan QR Code, klik Gunakan Koordinat Saya Sekarang, atur radius maksimal (mis. 150 m), lalu klik Simpan Pengaturan QR.',
      tip: 'Aktifkan opsi Batasi QR hanya saat jam jadwal apabila QR hanya boleh tampil saat jam masuk dan pulang.',
      screenTitle: 'Kalibrasi GPS & Jadwal',
    },
    {
      number: '03',
      title: 'Tampilkan Layar Monitor QR di Lobi',
      summary: 'Sediakan satu layar khusus (TV/Laptop/Tablet) di titik presensi sekolah.',
      instruction:
        'Klik Layar Monitor atau akses alamat URL dengan akhiran ?mode=monitor, lalu aktifkan mode Layar Penuh.',
      tip: 'Jika koneksi internet monitor terputus, QR Code otomatis dinonaktifkan agar QR lama tidak bisa disalahgunakan.',
      screenTitle: 'Kiosk Monitor QR Sekolah',
    },
    {
      number: '04',
      title: 'Kelola Reset Perangkat & Sesi QR',
      summary: 'Tangani guru yang berganti HP atau butuh reset sesi darurat.',
      instruction:
        'Jika guru mengganti HP atau terlanjur memakai browser berbeda, buka tab Pegawai & Perangkat lalu klik Reset HP pada baris pegawai tersebut.',
      tip: 'Tombol Reset Sesi QR di Pengaturan QR Code langsung membatalkan seluruh token aktif dan menerbitkan sesi baru.',
      screenTitle: 'Reset HP & Kontrol Sesi',
    },
    {
      number: '05',
      title: 'Hubungkan ke Google Sheets (Opsional Live)',
      summary: 'Arsipkan log absensi dan foto selfie langsung ke Google Drive sekolah.',
      instruction:
        'Salin Code.gs dari menu Pengujian & GAS, deploy sebagai Web App Google Apps Script, lalu tempel URL-nya pada Pengaturan QR Code.',
      tip: 'Gunakan tombol Uji Koneksi GAS sebelum beralih ke Mode Live Google Apps Script.',
      screenTitle: 'Integrasi Google Sheets',
    },
  ],
};

interface TutorialAndPosterProps {
  onNavigateAbsensi: () => void;
  onNavigateMonitor: () => void;
}

export const TutorialAndPoster: React.FC<TutorialAndPosterProps> = ({
  onNavigateAbsensi,
  onNavigateMonitor,
}) => {
  const [activeTab, setActiveTab] = useState<ModuleTab>('SIMULASI');

  // Interactive tutorial sandbox state
  const [roleGuide, setRoleGuide] = useState<RoleGuide>('PEGAWAI');
  const [stepIdx, setStepIdx] = useState<number>(0);

  // Interactive simulator internal states (for hands-on practice)
  const [simPermissionAllowed, setSimPermissionAllowed] = useState<boolean>(true);
  const [simAttendanceType, setSimAttendanceType] = useState<'MASUK' | 'PULANG'>('MASUK');
  const [simSelfieTaken, setSimSelfieTaken] = useState<boolean>(false);
  const [simQrCountdown, setSimQrCountdown] = useState<number>(30);
  const [simScanResult, setSimScanResult] = useState<'IDLE' | 'BERHASIL' | 'KEDALUWARSA'>('IDLE');
  const [simQrDataUrl, setSimQrDataUrl] = useState<string>('');

  // Poster & WA Broadcast customization state
  const [portalUrl, setPortalUrl] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return window.location.origin;
    }
    return 'https://absensi.sditalizzah.sch.id';
  });
  const [defaultPin, setDefaultPin] = useState<string>('123456');
  const [startDateLabel, setStartDateLabel] = useState<string>('Senin, 14 Desember 2026');
  const [onTimeLimit, setOnTimeLimit] = useState<string>('07:15');
  const [operatorContact, setOperatorContact] = useState<string>('Raplin, S.Pd.I (Operator)');
  const [posterQrUrl, setPosterQrUrl] = useState<string>('');

  // WhatsApp tab state
  const [waTemplate, setWaTemplate] = useState<WaTemplateType>('GURU');
  const [waCopied, setWaCopied] = useState<boolean>(false);

  const steps = ROLE_STEPS[roleGuide];
  const currentStep = steps[stepIdx] || steps[0];

  const handleChangeRole = (nextRole: RoleGuide) => {
    setRoleGuide(nextRole);
    setStepIdx(0);
    setSimScanResult('IDLE');
  };

  // Generate sample QR for interactive simulator step 5
  useEffect(() => {
    let mounted = true;
    const tokenPreview = `SIMULASI-SDIT-AL-IZZAH-T${simQrCountdown > 0 ? 'AKTIF' : 'EXPIRED'}`;
    void QRCode.toDataURL(tokenPreview, {
      width: 180,
      margin: 1,
      color: { dark: '#064e3b', light: '#ffffff' },
    }).then((url) => {
      if (mounted) setSimQrDataUrl(url);
    });
    return () => {
      mounted = false;
    };
  }, [simQrCountdown > 0]);

  // Countdown tick when on employee step 5 (index 4)
  useEffect(() => {
    if (activeTab !== 'SIMULASI' || roleGuide !== 'PEGAWAI' || stepIdx !== 4) return;
    const timer = setInterval(() => {
      setSimQrCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [activeTab, roleGuide, stepIdx]);

  // Generate scannable portal QR for the printable poster
  useEffect(() => {
    let mounted = true;
    const cleanUrl = portalUrl.trim() || 'https://sditalizzah.sch.id';
    void QRCode.toDataURL(cleanUrl, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#064e3b', light: '#ffffff' },
    }).then((url) => {
      if (mounted) setPosterQrUrl(url);
    });
    return () => {
      mounted = false;
    };
  }, [portalUrl]);

  const waMessage = useMemo(() => {
    const cleanUrl = portalUrl.trim() || '[Link Portal Absensi]';
    if (waTemplate === 'KEPALA_SEKOLAH') {
      return `Assalamu'alaikum Warahmatullahi Wabarakatuh.
Yth. Bapak Kepala Sekolah SDIT Al Izzah Pohuwato.

Izin menyampaikan bahwa Sistem Absensi Pegawai Berbasis Dynamic QR Code sudah siap diujicobakan mulai ${startDateLabel}.

Link Portal Pemantauan:
${cleanUrl}

Akun Kepala Sekolah:
- NIP: 197905122008011002
- Kata Sandi: [Sesuai kata sandi yang telah disepakati]

Melalui menu Dashboard Admin, Bapak dapat memantau secara langsung:
1. Jumlah guru yang sudah & belum absen hari ini.
2. Jam masuk, status Tepat Waktu (batas ${onTimeLimit} WITA) / Terlambat, dan jam pulang.
3. Log audit pemindaian dan validasi radius GPS sekolah.

Mohon arahan dan pendampingan Bapak saat sosialisasi kepada dewan guru. Terima kasih.
Wassalamu'alaikum Warahmatullahi Wabarakatuh.
(${operatorContact})`;
    }

    if (waTemplate === 'HARI_PERTAMA') {
      return `PENGINGAT HARI PERTAMA UJI COBA ABSENSI QR
SDIT Al Izzah Pohuwato

Assalamu'alaikum Bapak/Ibu Guru dan Staf.
Pagi ini kita mulai simulasi absensi QR di sekolah:

1. Buka link: ${cleanUrl}
2. Gunakan Chrome atau Safari (jangan mode Incognito/Penyamaran).
3. Login memakai NIP masing-masing dan PIN awal: ${defaultPin}
4. Aktifkan GPS dan izinkan akses Kamera saat diminta browser.
5. Ambil foto selfie lalu pindai QR di Layar Monitor (QR berganti tiap 30 detik).

Jika terkendala izin GPS, kamera, atau perangkat terkunci, silakan temui ${operatorContact} di dekat Layar Monitor. Terima kasih.`;
    }

    return `Assalamu'alaikum Warahmatullahi Wabarakatuh.
Yth. Bapak/Ibu Guru dan Staf SDIT Al Izzah Pohuwato.

Mulai ${startDateLabel}, kita akan menerapkan uji coba Sistem Absensi Dynamic QR Code. Tidak perlu menginstal aplikasi tambahan, cukup dibuka melalui browser HP (Chrome/Safari).

Link Portal Absensi:
${cleanUrl}

Data Login Pegawai:
- Username / NIP: [Sesuai NIP/NIY masing-masing]
- PIN Awal: ${defaultPin}

Langkah Singkat Cara Absen:
1. Buka link di atas lewat Chrome/Safari (bukan mode penyamaran).
2. Login menggunakan NIP dan PIN Anda.
3. Ketuk Izinkan (Allow) untuk akses Lokasi GPS dan Kamera.
4. Pilih Absen Masuk (pagi, batas tepat waktu ${onTimeLimit} WITA) atau Absen Pulang (sore).
5. Ambil foto selfie verifikasi.
6. Ketuk Buka Kamera & Pindai QR Code, lalu arahkan ke Layar Monitor QR sekolah sebelum hitungan 30 detik habis.
7. Pastikan muncul keterangan "ALHAMDULILLAH, ABSENSI BERHASIL!".

Catatan Penting:
- Gunakan 1 HP yang sama setiap hari (sistem otomatis mengikat perangkat untuk mencegah titip absen).
- Jika berganti HP atau kendala login, silakan hubungi ${operatorContact}.

Wassalamu'alaikum Warahmatullahi Wabarakatuh.`;
  }, [defaultPin, onTimeLimit, operatorContact, portalUrl, startDateLabel, waTemplate]);

  const handleCopyWa = async () => {
    try {
      await navigator.clipboard.writeText(waMessage);
      setWaCopied(true);
      setTimeout(() => setWaCopied(false), 2200);
    } catch {
      // Ignore clipboard denial
    }
  };

  const handlePrintPoster = () => {
    window.print();
  };

  const handleSimulateScan = () => {
    if (simQrCountdown <= 0) {
      setSimScanResult('KEDALUWARSA');
    } else {
      setSimScanResult('BERHASIL');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Header Section (hidden when printing poster) */}
      <div className="print:hidden pb-6 border-b border-slate-200 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">
            Pusat Sosialisasi Sekolah · SDIT Al Izzah Pohuwato
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1 text-balance">
            Panduan Tutorial Interaktif & Poster Sosialisasi
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            Simulasi langkah demi langkah untuk latihan guru, poster resmi siap cetak untuk ditempel di ruang guru, dan teks pengumuman WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onNavigateMonitor}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Monitor className="w-4 h-4 text-emerald-700" />
            Lihat Monitor QR
          </button>
          <button
            type="button"
            onClick={onNavigateAbsensi}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <LogIn className="w-4 h-4" />
            Ke Portal Login
          </button>
        </div>
      </div>

      {/* Segmented Module Tabs (hidden when printing) */}
      <div className="print:hidden flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl mt-6 w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('SIMULASI')}
          className={`min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${
            activeTab === 'SIMULASI' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Smartphone className="w-4 h-4" />
          Simulasi Interaktif
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('POSTER')}
          className={`min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${
            activeTab === 'POSTER' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Printer className="w-4 h-4" />
          Poster Sosialisasi (Cetak A4)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('WHATSAPP')}
          className={`min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${
            activeTab === 'WHATSAPP' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <MessageSquareText className="w-4 h-4" />
          Pesan Pengumuman WhatsApp
        </button>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: INTERACTIVE TUTORIAL SIMULATOR                               */}
      {/* =================================================================== */}
      {activeTab === 'SIMULASI' && (
        <div className="mt-6 space-y-6">
          {/* Role Switcher Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">Pilih Peran Pengguna</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Simulasikan alur penggunaan sesuai peran di SDIT Al Izzah Pohuwato.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit">
              {(
                [
                  { id: 'PEGAWAI', label: 'Guru & Staf' },
                  { id: 'KEPALA_SEKOLAH', label: 'Kepala Sekolah' },
                  { id: 'OPERATOR', label: 'Operator Sekolah' },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => handleChangeRole(r.id)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    roleGuide === r.id ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {/* Two-Zone Sandbox Layout (7 cols Interactive Stage + 5 cols Step Deck) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* LEFT / MAIN INTERACTIVE STAGE */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
                  <div>
                    <div className="text-xs font-mono text-emerald-700 font-semibold">
                      Langkah {currentStep.number} dari 0{steps.length} · {currentStep.screenTitle}
                    </div>
                    <h3 className="text-xl font-bold text-slate-900 mt-1">{currentStep.title}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setStepIdx(0);
                      setSimSelfieTaken(false);
                      setSimQrCountdown(30);
                      setSimScanResult('IDLE');
                      setSimPermissionAllowed(true);
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Ulangi
                  </button>
                </div>

                {/* Interactive Device / Screen Stage */}
                <div className="mt-5 rounded-2xl bg-slate-50 border border-slate-200 p-5 sm:p-6">
                  {roleGuide === 'PEGAWAI' && stepIdx === 0 && (
                    <div className="max-w-sm mx-auto bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
                      <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                        <img
                          src="/assets/aistudio/LOGO_SD_957a9b6e.png"
                          alt="Logo SDIT Al Izzah Pohuwato"
                          className="w-10 h-10 object-contain"
                          referrerPolicy="no-referrer"
                        />
                        <div>
                          <div className="text-xs font-bold text-emerald-950">PORTAL ABSENSI</div>
                          <div className="text-[11px] text-slate-500">SDIT Al Izzah Pohuwato</div>
                        </div>
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-slate-700 mb-1">NIP / NIY Pegawai</div>
                        <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono text-xs text-slate-800">
                          199003152019032001
                        </div>
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-slate-700 mb-1">PIN Awal</div>
                        <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono text-xs text-slate-800">
                          ••••••
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStepIdx(1)}
                        className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors"
                      >
                        Simulasi Masuk Sekarang
                      </button>
                    </div>
                  )}

                  {roleGuide === 'PEGAWAI' && stepIdx === 1 && (
                    <div className="max-w-md mx-auto space-y-4">
                      <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl p-3.5">
                        <span className="text-xs font-semibold text-slate-800">Uji Kondisi Izin Browser HP:</span>
                        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                          <button
                            type="button"
                            onClick={() => setSimPermissionAllowed(true)}
                            className={`px-2.5 py-1 rounded-md text-xs font-semibold ${
                              simPermissionAllowed ? 'bg-emerald-700 text-white' : 'text-slate-600'
                            }`}
                          >
                            Diizinkan
                          </button>
                          <button
                            type="button"
                            onClick={() => setSimPermissionAllowed(false)}
                            className={`px-2.5 py-1 rounded-md text-xs font-semibold ${
                              !simPermissionAllowed ? 'bg-red-700 text-white' : 'text-slate-600'
                            }`}
                          >
                            Ditolak
                          </button>
                        </div>
                      </div>

                      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900 flex items-center gap-2">
                            <LocateFixed className="w-4 h-4 text-emerald-700" />
                            Validasi Lokasi GPS
                          </span>
                          <span
                            className={`font-mono font-semibold ${
                              simPermissionAllowed ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {simPermissionAllowed ? '● IZIN AKTIF' : '▲ AKSES DITOLAK'}
                          </span>
                        </div>
                        {simPermissionAllowed ? (
                          <div className="space-y-2 pt-2 border-t border-slate-100">
                            <div className="flex justify-between">
                              <span className="text-slate-500">Jarak ke Sekolah</span>
                              <span className="font-mono font-bold tabular-nums text-slate-900">18 meter</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-500">Status Radius</span>
                              <span className="font-semibold text-emerald-700">Di dalam radius (maks 150 m)</span>
                            </div>
                          </div>
                        ) : (
                          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 flex items-start gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>
                              Izin lokasi ditolak. Buka ikon gembok di sebelah alamat browser Chrome/Safari lalu ubah Lokasi menjadi <strong>Izinkan</strong>.
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {roleGuide === 'PEGAWAI' && stepIdx === 2 && (
                    <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                      <div className="text-xs font-semibold text-slate-700">Pilih Mode Simulasi Absensi:</div>
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setSimAttendanceType('MASUK')}
                          className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                            simAttendanceType === 'MASUK'
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          Absen Masuk
                        </button>
                        <button
                          type="button"
                          onClick={() => setSimAttendanceType('PULANG')}
                          className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                            simAttendanceType === 'PULANG'
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          Absen Pulang
                        </button>
                      </div>
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Mode Terpilih</span>
                          <span className="font-semibold text-slate-900">
                            {simAttendanceType === 'MASUK' ? 'Absen Masuk Pagi' : 'Absen Pulang Sore'}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Acuan Waktu Server</span>
                          <span className="font-mono tabular-nums text-slate-800">
                            {simAttendanceType === 'MASUK' ? '06:58:14 WITA (TEPAT WAKTU)' : '15:32:05 WITA (PULANG TERCATAT)'}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {roleGuide === 'PEGAWAI' && stepIdx === 3 && (
                    <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                      {!simSelfieTaken ? (
                        <>
                          <div className="aspect-video rounded-xl bg-slate-900 text-slate-200 flex flex-col items-center justify-center p-4 text-center">
                            <Camera className="w-8 h-8 text-amber-300 mb-2" />
                            <div className="text-xs font-medium">Pratinjau Kamera Depan HP</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              Pastikan wajah terlihat jelas sebelum mengambil foto
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSimSelfieTaken(true)}
                            className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center justify-center gap-2"
                          >
                            <Camera className="w-4 h-4" />
                            Simulasi Ambil Foto Selfie
                          </button>
                        </>
                      ) : (
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3">
                            <div className="w-14 h-14 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                              <UserCheck className="w-7 h-7" />
                            </div>
                            <div className="text-xs">
                              <div className="font-bold text-emerald-800">Foto Selfie Terverifikasi</div>
                              <div className="text-slate-500 mt-0.5">Terkompresi otomatis (~42 KB) · Siap pindai QR</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSimSelfieTaken(false)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Ulangi
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {roleGuide === 'PEGAWAI' && stepIdx === 4 && (
                    <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                        <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center">
                          {simQrCountdown > 0 && simQrDataUrl ? (
                            <img
                              src={simQrDataUrl}
                              alt="Simulasi QR Code Dinamis"
                              className="w-32 h-32 object-contain rounded-lg"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-32 h-32 rounded-lg bg-amber-50 border border-amber-200 flex flex-col items-center justify-center text-center p-2">
                              <Clock className="w-6 h-6 text-amber-700 mb-1" />
                              <span className="text-[11px] font-bold text-amber-900">Token Kedaluwarsa</span>
                            </div>
                          )}
                          <div className="mt-2 text-xs font-mono font-bold tabular-nums text-emerald-800">
                            Sisa waktu: {simQrCountdown} detik
                          </div>
                        </div>

                        <div className="space-y-2.5">
                          <div className="text-xs font-semibold text-slate-800">Coba Klik Sebelum & Sesudah 0 Detik:</div>
                          <button
                            type="button"
                            onClick={handleSimulateScan}
                            className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center justify-center gap-2"
                          >
                            <QrCode className="w-4 h-4" />
                            Pindai QR Sekarang
                          </button>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSimQrCountdown(30);
                                setSimScanResult('IDLE');
                              }}
                              className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center justify-center gap-1"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              QR Baru
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSimQrCountdown(0);
                                setSimScanResult('IDLE');
                              }}
                              className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-xs font-medium text-amber-900"
                            >
                              Uji Habis Waktu
                            </button>
                          </div>
                        </div>
                      </div>

                      {simScanResult === 'BERHASIL' && (
                        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>Token valid dan aktif. Lanjutkan ke langkah 06 untuk melihat bukti absensi.</span>
                        </div>
                      )}
                      {simScanResult === 'KEDALUWARSA' && (
                        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 flex items-center gap-2">
                          <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
                          <span>Ditolak: QR Code sudah kedaluwarsa. Klik QR Baru untuk mencoba memindai token segar.</span>
                        </div>
                      )}
                    </div>
                  )}

                  {roleGuide === 'PEGAWAI' && stepIdx === 5 && (
                    <div className="max-w-sm mx-auto bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-xs">
                      <div className="text-center pb-3 border-b border-slate-100">
                        <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto mb-2">
                          <CheckCircle2 className="w-6 h-6" />
                        </div>
                        <div className="text-sm font-bold text-emerald-900">ALHAMDULILLAH, ABSENSI BERHASIL!</div>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Nomor Transaksi</span>
                        <span className="font-mono font-semibold text-slate-900">ABS-20261214-A9F21C</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Jenis Absensi</span>
                        <span className="font-semibold text-slate-900">
                          {simAttendanceType === 'MASUK' ? 'Absen Masuk' : 'Absen Pulang'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Jam Server</span>
                        <span className="font-mono font-semibold text-emerald-700">06:58:14 WITA</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Lokasi</span>
                        <span className="text-slate-800">SDIT Al Izzah (18 m)</span>
                      </div>
                    </div>
                  )}

                  {/* KEPALA SEKOLAH & OPERATOR INTERACTIVE STAGES */}
                  {roleGuide !== 'PEGAWAI' && (
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center shrink-0">
                          {roleGuide === 'KEPALA_SEKOLAH' ? (
                            <ShieldCheck className="w-5 h-5" />
                          ) : (
                            <Users className="w-5 h-5" />
                          )}
                        </div>
                        <div>
                          <div className="text-xs font-medium text-emerald-700">
                            {roleGuide === 'KEPALA_SEKOLAH' ? 'Tampilan Kepala Sekolah' : 'Tampilan Operator Sistem'}
                          </div>
                          <h4 className="text-base font-bold text-slate-900 mt-0.5">{currentStep.screenTitle}</h4>
                          <p className="text-xs text-slate-600 mt-1 leading-relaxed">{currentStep.summary}</p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
                        {roleGuide === 'KEPALA_SEKOLAH' ? (
                          <>
                            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                              <div className="text-slate-500">Sudah Absen</div>
                              <div className="font-mono font-bold tabular-nums text-lg text-emerald-700 mt-1">24</div>
                            </div>
                            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                              <div className="text-slate-500">Belum Absen</div>
                              <div className="font-mono font-bold tabular-nums text-lg text-slate-700 mt-1">2</div>
                            </div>
                            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                              <div className="text-slate-500">Anomali Ditolak</div>
                              <div className="font-mono font-bold tabular-nums text-lg text-red-700 mt-1">0</div>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                              <div className="text-slate-500">Rotasi Token QR</div>
                              <div className="font-mono font-bold text-sm text-emerald-800 mt-1">30 Detik</div>
                            </div>
                            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                              <div className="text-slate-500">Radius Sekolah</div>
                              <div className="font-mono font-bold text-sm text-slate-900 mt-1">150 Meter</div>
                            </div>
                            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                              <div className="text-slate-500">Kunci Perangkat</div>
                              <div className="font-mono font-bold text-sm text-emerald-800 mt-1">Aktif</div>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Contextual Step Guidance */}
                <div className="mt-5 space-y-3">
                  <div className="text-sm text-slate-700 leading-relaxed">{currentStep.instruction}</div>
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                    <strong>Catatan Lapangan:</strong> {currentStep.tip}
                  </div>
                </div>
              </div>

              {/* Step Controls Footer */}
              <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={stepIdx === 0}
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-800 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Sebelumnya
                </button>
                <div className="text-xs font-mono tabular-nums text-slate-500">
                  {stepIdx + 1} / {steps.length}
                </div>
                <button
                  type="button"
                  disabled={stepIdx >= steps.length - 1}
                  onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  Berikutnya
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* RIGHT CONTROL & STEP INDEX DECK */}
            <div className="lg:col-span-5 space-y-5">
              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-3">
                  <BookOpen className="w-4 h-4 text-emerald-700" />
                  <h3 className="text-base font-bold text-slate-900">Daftar Langkah Panduan</h3>
                </div>
                <div className="space-y-2">
                  {steps.map((st, idx) => {
                    const active = idx === stepIdx;
                    const done = idx < stepIdx;
                    return (
                      <button
                        key={st.number}
                        type="button"
                        onClick={() => setStepIdx(idx)}
                        className={`w-full text-left p-3 rounded-xl border transition-colors flex items-start gap-3 ${
                          active
                            ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-full font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                            active
                              ? 'bg-emerald-700 text-white'
                              : done
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {done ? '✓' : st.number}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{st.title}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{st.summary}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Troubleshooting Reference */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h3 className="text-base font-bold text-slate-900">Solusi Kendala Umum Guru</h3>
                <div className="divide-y divide-slate-100 text-xs">
                  <div className="py-2.5">
                    <div className="font-semibold text-slate-900">Muncul peringatan perangkat tidak sesuai?</div>
                    <p className="text-slate-600 mt-0.5">
                      Pastikan tidak memakai mode Incognito. Jika ganti HP, minta Operator klik <strong>Reset HP</strong>.
                    </p>
                  </div>
                  <div className="py-2.5">
                    <div className="font-semibold text-slate-900">Lokasi terbaca di luar radius sekolah?</div>
                    <p className="text-slate-600 mt-0.5">
                      Pastikan berada di area sekolah, nyalakan GPS presisi tinggi, lalu ketuk <strong>Perbarui GPS</strong>.
                    </p>
                  </div>
                  <div className="py-2.5">
                    <div className="font-semibold text-slate-900">QR Code gagal dipindai / kedaluwarsa?</div>
                    <p className="text-slate-600 mt-0.5">
                      Tunggu 1–2 detik hingga QR baru muncul di monitor, lalu pindai ulang sebelum 30 detik berakhir.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: PRINTABLE SOCIALIZATION POSTER (A4 PORTRAIT)                */}
      {/* =================================================================== */}
      {activeTab === 'POSTER' && (
        <div className="mt-6 space-y-6">
          {/* Poster Customization & Print Toolbar (hidden when printing) */}
          <div className="print:hidden bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Kustomisasi & Cetak Poster Sosialisasi</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sesuaikan link portal dan PIN awal, lalu cetak ukuran A4 atau simpan sebagai PDF untuk dibagikan ke guru.
                </p>
              </div>
              <button
                type="button"
                onClick={handlePrintPoster}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <Printer className="w-4 h-4" />
                Cetak / Simpan PDF Poster
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Link Portal Sekolah (QR Poster)</label>
                <input
                  type="url"
                  value={portalUrl}
                  onChange={(e) => setPortalUrl(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">PIN Awal Pegawai</label>
                <input
                  type="text"
                  value={defaultPin}
                  onChange={(e) => setDefaultPin(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Batas Tepat Waktu (WITA)</label>
                <input
                  type="text"
                  value={onTimeLimit}
                  onChange={(e) => setOnTimeLimit(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Kontak Bantuan Operator</label>
                <input
                  type="text"
                  value={operatorContact}
                  onChange={(e) => setOperatorContact(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
                />
              </div>
            </div>
          </div>

          {/* ACTUAL PRINTABLE POSTER CANVAS (A4 Aspect Layout) */}
          <div className="max-w-4xl mx-auto bg-white border border-slate-300 rounded-3xl overflow-hidden shadow-sm print:shadow-none print:border-0 print:rounded-none print:max-w-none">
            {/* Poster Emerald Header */}
            <div className="bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 text-white p-7 sm:p-9 print:p-7">
              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
                <div className="w-20 h-20 rounded-2xl bg-white p-2 shadow-md flex items-center justify-center shrink-0">
                  <img
                    src="/assets/aistudio/LOGO_SD_957a9b6e.png"
                    alt="Logo SDIT Al Izzah Pohuwato"
                    className="w-full h-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="text-center sm:text-left">
                  <p className="text-xs font-semibold tracking-wider text-amber-300">
                    PANDUAN RESMI KEHADIRAN PEGAWAI · SDIT AL IZZAH POHUWATO
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight mt-1 text-balance">
                    Tata Cara Absensi Dynamic QR Code
                  </h2>
                  <p className="text-sm text-emerald-100/90 mt-1.5 max-w-2xl">
                    Cukup gunakan browser HP Anda (Chrome atau Safari) tanpa menginstal aplikasi tambahan. Zona waktu acuan server: Gorontalo (WITA).
                  </p>
                </div>
              </div>
            </div>

            {/* Poster Body: 4 Main Steps */}
            <div className="p-6 sm:p-9 print:p-6 space-y-7">
              <div>
                <h3 className="text-sm font-bold tracking-wide text-emerald-900 pb-2 border-b border-slate-200">
                  4 LANGKAH MUDAH MELAKUKAN ABSENSI HARIAN
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                  {[
                    {
                      no: '01',
                      title: 'Buka Portal & Login NIP',
                      desc: `Buka link portal absensi di Chrome/Safari HP (jangan mode Incognito), lalu masuk menggunakan NIP dan PIN awal (${defaultPin}).`,
                    },
                    {
                      no: '02',
                      title: 'Izinkan GPS & Ambil Selfie',
                      desc: 'Ketuk Izinkan saat diminta akses Lokasi & Kamera. Pastikan GPS di dalam radius sekolah, pilih Masuk/Pulang, lalu ambil foto selfie.',
                    },
                    {
                      no: '03',
                      title: 'Pindai QR di Layar Monitor',
                      desc: 'Ketuk Buka Kamera & Pindai QR Code lalu arahkan ke Layar Monitor sekolah. QR Code berganti otomatis setiap 30 detik.',
                    },
                    {
                      no: '04',
                      title: 'Bukti Kehadiran Tercatat',
                      desc: `Tunggu konfirmasi "ALHAMDULILLAH, ABSENSI BERHASIL!". Batas absen masuk tepat waktu pukul ${onTimeLimit} WITA.`,
                    },
                  ].map((item) => (
                    <div
                      key={item.no}
                      className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-start gap-3.5"
                    >
                      <span className="w-8 h-8 rounded-full bg-emerald-800 text-amber-300 font-mono text-xs font-bold flex items-center justify-center shrink-0">
                        {item.no}
                      </span>
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">{item.title}</h4>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">{item.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Rules & Principal Monitoring Strip */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 pt-2">
                <div className="md:col-span-7 p-5 rounded-2xl border border-slate-200 bg-white space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Ketentuan Penting Guru & Staf</h3>
                  <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
                    <li>
                      <strong>1. Kunci Perangkat HP:</strong> Gunakan 1 HP dan browser yang sama setiap hari untuk mencegah titip absen.
                    </li>
                    <li>
                      <strong>2. Radius Lokasi Sekolah:</strong> Absensi hanya dapat diproses ketika GPS HP berada di lingkungan SDIT Al Izzah Pohuwato.
                    </li>
                    <li>
                      <strong>3. Ganti HP / Kendala Login:</strong> Hubungi Operator untuk reset perangkat sebelum login di HP baru.
                    </li>
                    <li>
                      <strong>4. Khusus Kepala Sekolah:</strong> Gunakan akun Kepala Sekolah untuk memantau rekap kehadiran harian guru secara langsung di menu Dashboard Admin.
                    </li>
                  </ul>
                </div>

                {/* Scannable Portal Link QR */}
                <div className="md:col-span-5 p-5 rounded-2xl border border-emerald-200 bg-emerald-50/70 flex flex-col items-center justify-center text-center">
                  <div className="text-xs font-bold text-emerald-950">PINDAI UNTUK BUKA PORTAL HP</div>
                  <div className="mt-3 p-2 bg-white rounded-xl border border-emerald-200">
                    {posterQrUrl ? (
                      <img
                        src={posterQrUrl}
                        alt="QR Code Link Portal Absensi SDIT Al Izzah Pohuwato"
                        className="w-32 h-32 object-contain"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-32 h-32 bg-slate-100 rounded-lg" />
                    )}
                  </div>
                  <div className="mt-2.5 text-[11px] font-mono text-emerald-950 break-all px-2">
                    {portalUrl}
                  </div>
                  <div className="text-[11px] text-slate-600 mt-1">
                    QR ini khusus membuka alamat website absensi
                  </div>
                </div>
              </div>

              {/* Poster Footer */}
              <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  Bantuan Teknis: <strong className="text-slate-900">{operatorContact}</strong>
                </span>
                <span>SDIT Al Izzah Pohuwato · Sistem Absensi Dynamic QR Terverifikasi Server</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: WHATSAPP ANNOUNCEMENT TEMPLATES                              */}
      {/* =================================================================== */}
      {activeTab === 'WHATSAPP' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Configuration Panel */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Atur Isi Pengumuman</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pilih sasaran pesan lalu sesuaikan detail tanggal, link, dan PIN awal sekolah.
              </p>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-slate-700">Sasaran Pesan WhatsApp</span>
              <div className="grid grid-cols-1 gap-2">
                {(
                  [
                    { id: 'GURU', title: 'Grup Guru & Staf (Sosialisasi Awal)', desc: 'Berisi link, PIN awal, dan panduan 7 langkah absen.' },
                    { id: 'KEPALA_SEKOLAH', title: 'Kepala Sekolah (Laporan & Panduan Pantau)', desc: 'Berisi cara melihat rekap kehadiran dan audit keamanan.' },
                    { id: 'HARI_PERTAMA', title: 'Pengingat Pagi Hari Pertama Uji Coba', desc: 'Pesan singkat pengingat saat pagi hari pelaksanaan.' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setWaTemplate(item.id)}
                    className={`p-3.5 rounded-xl border text-left transition-colors ${
                      waTemplate === item.id
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="text-xs font-bold">{item.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{item.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-100 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tanggal Mulai Uji Coba</label>
                <input
                  type="text"
                  value={startDateLabel}
                  onChange={(e) => setStartDateLabel(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Link Portal Absensi</label>
                <input
                  type="url"
                  value={portalUrl}
                  onChange={(e) => setPortalUrl(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">PIN Awal Pegawai</label>
                  <input
                    type="text"
                    value={defaultPin}
                    onChange={(e) => setDefaultPin(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Batas Tepat Waktu</label>
                  <input
                    type="text"
                    value={onTimeLimit}
                    onChange={(e) => setOnTimeLimit(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nama / Kontak Operator</label>
                <input
                  type="text"
                  value={operatorContact}
                  onChange={(e) => setOperatorContact(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300"
                />
              </div>
            </div>
          </div>

          {/* Right Live WhatsApp Message Preview */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Pratinjau Teks Siap Kirim</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Salin teks di bawah lalu tempel langsung ke grup WhatsApp guru atau chat Kepala Sekolah.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyWa}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                {waCopied ? <Check className="w-4 h-4" /> : <MessageSquareText className="w-4 h-4" />}
                {waCopied ? 'Teks Tersalin' : 'Salin Teks WhatsApp'}
              </button>
            </div>
            <div className="p-5 bg-slate-50">
              <pre className="whitespace-pre-wrap font-sans text-xs sm:text-sm text-slate-800 leading-relaxed bg-white border border-slate-200 rounded-xl p-5">
                {waMessage}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
