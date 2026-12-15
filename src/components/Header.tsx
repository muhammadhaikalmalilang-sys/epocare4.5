import React, { useState, useRef, useEffect } from 'react';
import {
  Activity,
  FileSpreadsheet,
  Calculator,
  Printer,
  Plus,
  RefreshCw,
  Calendar,
  CheckCircle2,
  AlertCircle,
  ClipboardPaste,
  Droplet,
  CalendarDays,
  Layers,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Download,
  Syringe,
  Database,
  CalendarRange,
  Menu,
} from 'lucide-react';
import { SupabaseStatusResponse } from '../services/supabaseSync';

interface HeaderProps {
  selectedMonth: string;
  onMonthChange: (month: string) => void;
  onOpenSyncModal: () => void;
  onOpenMonthlyHbModal: () => void;
  onOpenAnnualHbModal: () => void;
  onOpenLabScheduleModal: () => void;
  onOpenCalculatorModal: () => void;
  onOpenPrintModal: () => void;
  onOpenEpoSchedulePrintModal?: () => void;
  onOpenExportExcelModal: () => void;
  onOpenAddPatientModal: () => void;
  onOpenBulkImportModal: () => void;
  onOpenWorkflowGuide?: () => void;
  isSyncing: boolean;
  pendingHbCount?: number;
  scheduledLabCount?: number;
  supabaseStatus?: SupabaseStatusResponse | null;
}

export const Header: React.FC<HeaderProps> = ({
  selectedMonth,
  onMonthChange,
  onOpenSyncModal,
  onOpenMonthlyHbModal,
  onOpenAnnualHbModal,
  onOpenLabScheduleModal,
  onOpenCalculatorModal,
  onOpenPrintModal,
  onOpenEpoSchedulePrintModal,
  onOpenExportExcelModal,
  onOpenAddPatientModal,
  onOpenBulkImportModal,
  onOpenWorkflowGuide,
  isSyncing,
  pendingHbCount,
  scheduledLabCount,
  supabaseStatus,
}) => {
  const isSupabaseReady = Boolean(supabaseStatus?.configured && supabaseStatus?.schemaReady);
  const isSupabaseConnected = Boolean(supabaseStatus?.configured);

  const [yearStr, monthStr] = (selectedMonth || '2026-10').split('-');
  const dateObj = new Date(parseInt(yearStr, 10) || 2026, (parseInt(monthStr, 10) || 10) - 1, 1);
  const formattedMonth = dateObj.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });

  const handlePrevMonth = () => {
    const [y, m] = (selectedMonth || '2026-10').split('-').map(Number);
    const prevDate = new Date(y, m - 2, 1);
    const prevStr = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    onMonthChange(prevStr);
  };

  const handleNextMonth = () => {
    const [y, m] = (selectedMonth || '2026-10').split('-').map(Number);
    const nextDate = new Date(y, m, 1);
    const nextStr = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}`;
    onMonthChange(nextStr);
  };

  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    if (isMoreMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isMoreMenuOpen]);

  return (
    <header className="bg-gradient-to-r from-rose-900 via-rose-800 to-slate-900 text-white border-b border-rose-700/50 sticky top-0 z-30 shadow-sm backdrop-blur-md">
      <div className="max-w-[1600px] 2xl:max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          {/* Brand & Subtitle */}
          <div className="flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-rose-700/80 border border-rose-500/40 text-white flex items-center justify-center shrink-0">
                <Activity className="w-4.5 h-4.5 text-rose-100" />
              </div>
              <div>
                <h1 className="text-sm sm:text-base font-bold text-white tracking-tight leading-tight">
                  EPOCARE
                </h1>
                <p className="text-[11px] text-rose-200/85 leading-tight">
                  RS Happy Land Medical Centre Yogyakarta
                </p>
              </div>
            </div>
          </div>

          {/* Primary Controls & Unified Utility Menu */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {/* Navigasi Bulan */}
            <div
              className="h-8.5 inline-flex items-center rounded-lg border border-rose-600/60 bg-rose-950/60 overflow-hidden"
              title="Navigasi bulan alokasi"
            >
              <button
                type="button"
                onClick={handlePrevMonth}
                title="Bulan Sebelumnya"
                className="h-full px-2 hover:bg-rose-800/80 text-rose-200 hover:text-white transition cursor-pointer border-r border-rose-700/40 flex items-center justify-center"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              <div
                className="relative h-full flex items-center gap-1.5 px-2.5 text-xs cursor-pointer hover:bg-rose-900/60 transition"
                title="Klik untuk memilih bulan & tahun"
                onClick={(e) => {
                  try {
                    const inputEl = e.currentTarget.querySelector('input[type="month"]') as HTMLInputElement;
                    if (inputEl && typeof inputEl.showPicker === 'function') {
                      inputEl.showPicker();
                    }
                  } catch (_) {}
                }}
              >
                <Calendar className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                <span className="font-bold text-white text-xs tracking-tight capitalize whitespace-nowrap">
                  {formattedMonth}
                </span>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => onMonthChange(e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  title="Pilih Bulan & Tahun"
                />
              </div>

              <button
                type="button"
                onClick={handleNextMonth}
                title="Bulan Selanjutnya"
                className="h-full px-2 hover:bg-rose-800/80 text-rose-200 hover:text-white transition cursor-pointer border-l border-rose-700/40 flex items-center justify-center"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* CEK HB */}
            <button
              type="button"
              onClick={onOpenLabScheduleModal}
              className="h-8.5 inline-flex items-center gap-1.5 px-2.5 sm:px-3 text-xs font-semibold rounded-lg text-white bg-rose-950/50 hover:bg-rose-900/80 border border-rose-600/50 transition cursor-pointer whitespace-nowrap"
              title="Jadwal pemeriksaan Cek Hb bulan selanjutnya"
            >
              <CalendarDays className="w-3.5 h-3.5 text-rose-200 shrink-0" />
              <span>Cek HB</span>
              {scheduledLabCount !== undefined && scheduledLabCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-300 text-amber-950">
                  {scheduledLabCount}
                </span>
              )}
            </button>

            {/* NILAI HB */}
            <button
              type="button"
              onClick={onOpenMonthlyHbModal}
              className="h-8.5 inline-flex items-center gap-1.5 px-2.5 sm:px-3 text-xs font-semibold rounded-lg text-white bg-rose-700 hover:bg-rose-600 active:bg-rose-800 border border-rose-500/60 transition cursor-pointer whitespace-nowrap"
              title="Input / Perbarui Nilai Hb Awal Bulan"
            >
              <Droplet className="w-3.5 h-3.5 fill-white text-white shrink-0" />
              <span>Nilai HB</span>
              {pendingHbCount !== undefined && pendingHbCount > 0 && (
                <span
                  className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-300 text-amber-950"
                  title={`${pendingHbCount} pasien belum memiliki hasil Hb (Hb: 0)`}
                >
                  {pendingHbCount}
                </span>
              )}
            </button>

            {/* Data HB / Tahun */}
            <button
              type="button"
              onClick={onOpenAnnualHbModal}
              className="h-8.5 inline-flex items-center gap-1.5 px-2.5 sm:px-3 text-xs font-semibold rounded-lg text-white bg-rose-950/50 hover:bg-rose-900/80 border border-rose-600/50 transition cursor-pointer whitespace-nowrap"
              title="Lihat Rekap Data HB Pasien dalam Satu Tahun Penuh (Januari - Desember)"
            >
              <CalendarRange className="w-3.5 h-3.5 text-rose-200 shrink-0" />
              <span>Data HB / Tahun</span>
            </button>

            {/* Menu Lainnya (Cetak, Excel, Kalkulator, Panduan, Database) */}
            <div className="relative" ref={moreMenuRef}>
              <button
                type="button"
                onClick={() => setIsMoreMenuOpen(!isMoreMenuOpen)}
                className={`h-8.5 inline-flex items-center gap-1.5 px-2.5 sm:px-3 text-xs font-semibold rounded-lg text-white border transition cursor-pointer whitespace-nowrap ${
                  isMoreMenuOpen
                    ? 'bg-rose-900 border-rose-400'
                    : 'bg-rose-950/50 hover:bg-rose-900/80 border-rose-600/50'
                }`}
                title="Menu cetak, Excel, kalkulator, panduan, dan database Supabase"
              >
                <Menu className="w-3.5 h-3.5 text-rose-200 shrink-0" />
                <span>Menu</span>
                {isSyncing ? (
                  <RefreshCw className="w-3 h-3 animate-spin text-emerald-300 shrink-0" />
                ) : (
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isSupabaseReady
                        ? 'bg-emerald-400'
                        : isSupabaseConnected
                        ? 'bg-amber-400'
                        : 'bg-rose-400'
                    }`}
                    title={isSupabaseReady ? 'Supabase Terhubung' : 'Perlu cek koneksi Supabase'}
                  />
                )}
                <ChevronDown
                  className={`w-3 h-3 text-rose-200 transition-transform duration-150 ${
                    isMoreMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isMoreMenuOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-72 bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 py-1.5 z-50 text-slate-800 dark:text-slate-100 animate-in fade-in zoom-in-95 duration-100">
                  {/* Cetak & Laporan */}
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Cetak &amp; Data Excel
                  </div>

                  {onOpenEpoSchedulePrintModal && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreMenuOpen(false);
                        onOpenEpoSchedulePrintModal();
                      }}
                      className="w-full text-left px-3 py-2 text-xs flex items-center gap-2.5 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                    >
                      <div className="w-7 h-7 rounded-lg bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                        <Syringe className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">Cetak Jadwal EPO</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">Daftar pasien EPO per hari &amp; shift</div>
                      </div>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      onOpenPrintModal();
                    }}
                    className="w-full text-left px-3 py-2 text-xs flex items-center gap-2.5 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                      <Printer className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">Cetak Rekap Farmasi / DPJP</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Ringkasan alokasi &amp; logistik</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      onOpenExportExcelModal();
                    }}
                    className="w-full text-left px-3 py-2 text-xs flex items-center gap-2.5 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                      <Download className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">Ekspor ke Excel (.xlsx)</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Unduh matriks &amp; rekap bulanan</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      onOpenBulkImportModal();
                    }}
                    className="w-full text-left px-3 py-2 text-xs flex items-center gap-2.5 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
                      <ClipboardPaste className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">Import Excel / CSV</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Salin-tempel atau unggah data pasien</div>
                    </div>
                  </button>

                  {/* Alat & Sistem */}
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Alat &amp; Sistem
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      onOpenCalculatorModal();
                    }}
                    className="w-full text-left px-3 py-2 text-xs flex items-center gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
                      <Calculator className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">Kalkulator Dosis Hb</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Simulasi cepat protokol klinis</div>
                    </div>
                  </button>

                  {onOpenWorkflowGuide && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreMenuOpen(false);
                        onOpenWorkflowGuide();
                      }}
                      className="w-full text-left px-3 py-2 text-xs flex items-center gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
                    >
                      <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
                        <Layers className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">Alur Penggunaan</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">Panduan 6 langkah operasional</div>
                      </div>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      onOpenSyncModal();
                    }}
                    className="w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
                        <Database className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">Database Supabase</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {isSupabaseReady
                            ? `${supabaseStatus?.totalRows || 0} data tersimpan`
                            : 'Cek status & konfigurasi'}
                        </div>
                      </div>
                    </div>
                    {isSyncing ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600 shrink-0" />
                    ) : isSupabaseReady ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Tambah Pasien Baru */}
            <button
              type="button"
              onClick={onOpenAddPatientModal}
              className="h-8.5 inline-flex items-center gap-1.5 px-3 text-xs font-bold rounded-lg text-rose-950 bg-white hover:bg-rose-50 active:bg-rose-100 shadow-xs transition cursor-pointer shrink-0"
              title="Tambah 1 data pasien hemodialisa baru"
            >
              <Plus className="w-3.5 h-3.5 text-rose-900 shrink-0" />
              <span>Tambah Pasien</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};

