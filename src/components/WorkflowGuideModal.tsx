import React from 'react';
import { 
  X, 
  CheckCircle2, 
  CalendarDays, 
  Droplet, 
  Sparkles, 
  Syringe, 
  ArrowRight,
  Clock,
  Layers,
  FileSpreadsheet,
  AlertCircle
} from 'lucide-react';

interface WorkflowGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenMonthlyHbModal?: () => void;
  onOpenLabScheduleModal?: () => void;
}

export const WorkflowGuideModal: React.FC<WorkflowGuideModalProps> = ({
  isOpen,
  onClose,
  onOpenMonthlyHbModal,
  onOpenLabScheduleModal,
}) => {
  if (!isOpen) return null;

  const steps = [
    {
      step: 1,
      title: 'Pelaksanaan Cek HB Awal Bulan',
      category: 'Pemeriksaan Klinis',
      color: 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200',
      badgeColor: 'bg-blue-600 text-white',
      icon: Droplet,
      desc: 'Terdapat dua mode cakupan pemeriksaan Cek HB di awal bulan:',
      points: [
        'Cek HB Seluruh Pasien: Seluruh pasien hemodialisa dijadwalkan cek darah Hb pada sesi HD pertama awal bulan (status awal Hb: 0 / Menunggu Hasil Lab).',
        'Cek HB Pilihan: Hanya menjadwalkan pasien dengan nilai Hb bulan sebelumnya ≤ 8.9 g/dL. Pasien dengan Hb ≥ 9.0 g/dL tidak masuk Cek HB Pilihan (berstatus Tidak Ada Jadwal cek lab dan otomatis memakai nilai Hb bulan sebelumnya untuk dosis maintenance).',
        'Tanggal tindakan otomatis menyesuaikan jadwal rutin masing-masing pasien (Senin–Kamis, Selasa–Jumat, Rabu–Sabtu, 1x/minggu, atau 1x/2 minggu).'
      ]
    },
    {
      step: 2,
      title: 'Buka Menu "NILAI HB"',
      category: 'Tindakan di Aplikasi',
      color: 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200',
      badgeColor: 'bg-rose-600 text-white',
      icon: Clock,
      desc: 'Setelah darah diambil dan hasil laboratorium keluar, buka menu NILAI HB pada Bulan Evaluasi yang sesuai:',
      points: [
        'Tanggal tindakan Cek HB otomatis mengikuti sesi HD pertama pasien di bulan evaluasi (dapat diubah manual bila pasien berhalangan atau pindah hari).',
        'Tersedia tombol "Sesuaikan Jadwal Rutin Pasien" di toolbar utama untuk menyelaraskan tanggal seluruh pasien ke jadwal rutin bulan aktif.',
        'Menu NILAI HB digunakan untuk hasil lab awal bulan (menentukan protokol & alokasi bulanan), sedangkan tombol UPDATE HB di sel tanggal matriks digunakan untuk evaluasi Hb ulang di tengah bulan tanpa menghapus terapi ✅ yang sudah diberikan.'
      ]
    },
    {
      step: 3,
      title: 'Mode Input: CEK HB SELURUH PASIEN',
      category: 'Input Rutin Semua Pasien',
      color: 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200',
      badgeColor: 'bg-indigo-600 text-white',
      icon: Layers,
      desc: 'Digunakan saat bulan berjalan memakai mode Cek HB Seluruh Pasien:',
      points: [
        'Menampilkan seluruh pasien untuk menginput hasil nilai Hb awal bulan.',
        'Nilai Hb bulan sebelumnya otomatis dicatat ke riwayat (prevHbValue) sebagai acuan klinis.'
      ]
    },
    {
      step: 4,
      title: 'Mode Input: CEK HB PILIHAN (Hb ≤ 8.9 g/dL)',
      category: 'Input Selektif (Hb ≤ 8.9 g/dL)',
      color: 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200',
      badgeColor: 'bg-amber-600 text-white',
      icon: Sparkles,
      desc: 'Digunakan saat bulan berjalan memakai mode Cek HB Pilihan (khusus pasien dengan Hb bulan sebelumnya ≤ 8.9 g/dL):',
      points: [
        'Hanya menampilkan dan memperbarui pasien dalam kategori Cek HB Pilihan (Hb acuan ≤ 8.9 g/dL).',
        'Pasien dengan Hb bulan sebelumnya ≥ 9.0 g/dL tidak masuk daftar ini dan nilai Hb bulan sebelumnya tetap dipertahankan secara utuh.'
      ]
    },
    {
      step: 5,
      title: 'Otomatis Alokasi Kebutuhan EPO & Transfusi',
      category: 'Kalkulasi Protokol Klinis',
      color: 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200',
      badgeColor: 'bg-emerald-600 text-white',
      icon: Syringe,
      desc: 'Begitu nilai Hb disimpan, sistem otomatis memperbarui Supabase, protokol terapi, dan matriks jadwal:',
      points: [
        '≤ 5.9 g/dL: Transfusi 2 Bag PRC + Rawat Inap (Tanpa EPO)',
        '6.0 – 6.9 g/dL: Transfusi 1 Bag PRC Rawat Jalan',
        '7.0 – 8.9 g/dL: Terapi EPO 4 vial/bulan (4x 2000 IU mulai pertemuan HD kedua untuk 2x/mgg, mulai Sesi 1 untuk 1x/mgg). Khusus pasien HD 1x/2 minggu: mulai Sesi 1 terjadwal otomatis 2x 4000 IU (2 vial/sesi, kuota tepat 4 vial / 8.000 IU/bulan).',
        '9.0 – 12.0 g/dL: Terapi EPO 1x/bulan (2000 IU/bulan, dijadwalkan pada pertemuan HD kedua).',
        '> 12.0 g/dL: Evaluasi Klinis / Hold EPO (Tanpa EPO).',
        'Sesuai protokol klinis hemodialisa, pemberian EPO otomatis dialokasikan mulai pertemuan HD kedua di bulan berjalan (pertemuan pertama fokus pada evaluasi lab Cek Hb).'
      ]
    },
    {
      step: 6,
      title: 'Penjadwalan Cek HB Bulan Depan (Menu "CEK HB")',
      category: 'Langkah Terakhir Siklus',
      color: 'border-purple-500 bg-purple-50/70 dark:bg-purple-950/40 text-purple-900 dark:text-purple-200',
      badgeColor: 'bg-purple-600 text-white',
      icon: CalendarDays,
      desc: 'Setelah data Hb bulan berjalan lengkap, buka menu CEK HB untuk menyusun jadwal sampling bulan berikutnya:',
      points: [
        'Mode Cek HB Pilihan (Hb ≤ 8.9 g/dL): hanya pasien dengan Hb acuan ≤ 8.9 g/dL yang dijadwalkan cek lab bulan depan; pasien dengan Hb ≥ 9.0 g/dL tidak masuk Cek HB Pilihan (status Tidak Ada Jadwal dan otomatis melanjutkan nilai Hb bulan ini).',
        'Mode Cek HB Seluruh Pasien: seluruh pasien aktif dijadwalkan cek lab pada sesi HD pertama bulan depan (termasuk pasien dengan Hb ≥ 9.0 g/dL untuk evaluasi menyeluruh).',
        'Simpan jadwal agar mode per-bulan dan jadwal bulan depan tersimpan langsung di Supabase, lalu unduh rekap Excel atau cetak jadwal bila diperlukan.'
      ]
    }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Header Modal */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-slate-900 via-rose-950 to-indigo-950 text-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center font-bold shadow-xs">
              <Layers className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white leading-tight">
                6 Runtutan Alur Penggunaan Aplikasi Hemodialisa
              </h3>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Standar Operasional Siklus Cek Hb, Input Nilai, Alokasi EPO/PRC, dan Penjadwalan Bulan Depan
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white transition cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body - List of 6 Steps */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 text-xs">
          
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 text-[11.5px] leading-relaxed">
            💡 <strong>Prinsip Kerja Siklus Bulanan:</strong> Setiap awal bulan dilakukan cek darah Hb (mode Cek HB Seluruh Pasien atau Cek HB Pilihan untuk Hb bulan sebelumnya ≤ 8.9 g/dL). Nilai Hb diinput di menu <strong>NILAI HB</strong> agar protokol EPO/PRC dan matriks jadwal langsung terhitung, lalu diakhiri penjadwalan bulan depan di menu <strong>CEK HB</strong>.
          </div>

          <div className="space-y-3">
            {steps.map((st) => {
              const IconComp = st.icon;
              return (
                <div 
                  key={st.step}
                  className={`p-3.5 rounded-xl border-l-4 ${st.color} border shadow-2xs space-y-1.5`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className={`w-5 h-5 rounded-full ${st.badgeColor} flex items-center justify-center font-bold text-[11px] shrink-0`}>
                        {st.step}
                      </span>
                      <h4 className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm">
                        {st.title}
                      </h4>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-white/80 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                      {st.category}
                    </span>
                  </div>

                  <p className="text-[11.5px] font-medium text-slate-800 dark:text-slate-200 pl-7">
                    {st.desc}
                  </p>

                  <ul className="pl-11 list-disc space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                    {st.points.map((pt, pIdx) => (
                      <li key={pIdx}>
                        {pt}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>

        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-850 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="text-[11px] text-slate-500">
            Aplikasi siap memandu setiap tahapan secara otomatis & aman.
          </div>

          <div className="flex items-center gap-2">
            {onOpenMonthlyHbModal && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenMonthlyHbModal();
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer"
              >
                <Droplet className="w-3.5 h-3.5 fill-white" />
                <span>Buka NILAI HB</span>
              </button>
            )}

            {onOpenLabScheduleModal && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLabScheduleModal();
                }}
                className="px-3 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-semibold text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer"
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Buka Jadwal Cek HB</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 font-medium text-xs cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
