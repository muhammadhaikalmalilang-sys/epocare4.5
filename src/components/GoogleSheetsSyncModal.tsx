import React, { useState } from 'react';
import {
  X,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Copy,
  Check,
  Database,
  ShieldCheck,
  CalendarRange,
  FileSpreadsheet
} from 'lucide-react';
import { SQL_SCHEMA_SCRIPT, SupabaseStatusResponse } from '../services/supabaseSync';

interface GoogleSheetsSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedMonth: string;
  onSelectMonth?: (month: string) => void;
  onOpenExportExcelModal?: () => void;
  supabaseStatus?: SupabaseStatusResponse | null;
  onRefreshSupabaseStatus?: () => Promise<void>;
  onReloadCurrentMonthFromSupabase?: () => Promise<void>;
}

export const GoogleSheetsSyncModal: React.FC<GoogleSheetsSyncModalProps> = ({
  isOpen,
  onClose,
  selectedMonth,
  onSelectMonth,
  onOpenExportExcelModal,
  supabaseStatus,
  onRefreshSupabaseStatus,
  onReloadCurrentMonthFromSupabase,
}) => {
  const [copiedSql, setCopiedSql] = useState(false);
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false);
  const [isReloadingMonth, setIsReloadingMonth] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setStatusMessage(null);
      if (onRefreshSupabaseStatus) {
        void onRefreshSupabaseStatus();
      }
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isSupabaseConfigured = Boolean(supabaseStatus?.configured);
  const isSchemaReady = Boolean(supabaseStatus?.schemaReady);
  const isSupabaseReady = isSupabaseConfigured && isSchemaReady;

  const handleCopySql = () => {
    navigator.clipboard.writeText(SQL_SCHEMA_SCRIPT);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2500);
  };

  const handleRefreshStatus = async () => {
    if (!onRefreshSupabaseStatus) return;
    setIsRefreshingStatus(true);
    try {
      await onRefreshSupabaseStatus();
      setStatusMessage({
        type: 'success',
        text: 'Status database Supabase berhasil diperbarui.',
      });
    } finally {
      setIsRefreshingStatus(false);
    }
  };

  const handleReloadMonth = async () => {
    if (!onReloadCurrentMonthFromSupabase) return;
    setIsReloadingMonth(true);
    try {
      await onReloadCurrentMonthFromSupabase();
      setStatusMessage({
        type: 'success',
        text: `Data bulan ${selectedMonth} berhasil dimuat ulang langsung dari Supabase.`,
      });
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Gagal memuat ulang data dari Supabase.',
      });
    } finally {
      setIsReloadingMonth(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md sm:max-w-2xl w-full shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-emerald-50/70 dark:bg-emerald-950/40 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <Database className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-tight">
                Database Supabase (Penyimpanan Tunggal)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Seluruh data pasien, nilai Hb, jadwal matriks, dan mode per-bulan tersimpan langsung di Supabase PostgreSQL
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Body Content */}
        <div className="p-4 sm:p-5 space-y-4 flex-1 overflow-y-auto">
          {/* Status Koneksi Supabase */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-850 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <ShieldCheck
                  className={`w-4.5 h-4.5 ${
                    isSupabaseReady
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                />
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  Status Koneksi Supabase ({supabaseStatus?.projectId || 'Supabase'})
                </span>
              </div>
              <button
                type="button"
                onClick={handleRefreshStatus}
                disabled={isRefreshingStatus}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${isRefreshingStatus ? 'animate-spin' : ''}`} />
                <span>Cek Status</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500">Kunci API Server</div>
                <div
                  className={`font-bold mt-0.5 ${
                    isSupabaseConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'
                  }`}
                >
                  {isSupabaseConfigured ? 'Terhubung' : 'Belum Diatur'}
                </div>
              </div>
              <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500">Tabel PostgreSQL</div>
                <div
                  className={`font-bold mt-0.5 ${
                    isSchemaReady ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'
                  }`}
                >
                  {isSchemaReady ? 'Siap Digunakan' : 'Belum Dibuat'}
                </div>
              </div>
              <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500">Total Data di Supabase</div>
                <div className="font-bold mt-0.5 text-slate-900 dark:text-white">
                  {supabaseStatus?.totalRows || 0} Baris ({supabaseStatus?.months.length || 0} Bulan)
                </div>
              </div>
            </div>

            {/* Bulan yang sudah tersimpan */}
            {supabaseStatus && supabaseStatus.months.length > 0 && (
              <div className="pt-1">
                <div className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                  Arsip Bulan Tersimpan di Supabase (klik untuk membuka):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {supabaseStatus.months.map((m) => (
                    <button
                      key={m.monthPeriod}
                      type="button"
                      onClick={() => {
                        onSelectMonth?.(m.monthPeriod);
                        onClose();
                      }}
                      className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold border transition cursor-pointer ${
                        m.monthPeriod === selectedMonth
                          ? 'bg-emerald-100 border-emerald-300 text-emerald-900 dark:bg-emerald-950 dark:border-emerald-700 dark:text-emerald-200'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {m.monthPeriod}: {m.patientCount} pasien
                      {m.labScheduleMode ? ` (${m.labScheduleMode})` : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Panduan Setup bila ENV belum diatur atau Schema belum dibuat */}
            {!isSupabaseConfigured && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-900 dark:text-rose-200 space-y-1">
                <div className="font-bold">Langkah 1: Tambahkan SUPABASE_SERVICE_ROLE_KEY (Secret Key)</div>
                {supabaseStatus?.error ? (
                  <p>{supabaseStatus.error}</p>
                ) : (
                  <p>
                    Buka <strong>Supabase Dashboard &gt; Project Settings &gt; API Keys</strong>, salin{' '}
                    <strong>Secret key</strong> (diawali <code>sb_secret_...</code> atau legacy{' '}
                    <code>service_role</code>), lalu simpan sebagai{' '}
                    <code>SUPABASE_SERVICE_ROLE_KEY</code> di Secrets / <code>.env</code>.
                  </p>
                )}
              </div>
            )}

            {isSupabaseConfigured && !isSchemaReady && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-950 dark:text-amber-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">Langkah 2: Jalankan SQL Schema / Izin Tabel di Supabase</span>
                  <button
                    type="button"
                    onClick={handleCopySql}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10.5px] inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedSql ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>SQL Tersalin!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Salin SQL Schema</span>
                      </>
                    )}
                  </button>
                </div>
                {supabaseStatus?.error && (
                  <p className="font-semibold text-rose-700 dark:text-rose-300">{supabaseStatus.error}</p>
                )}
                <p>
                  Salin SQL schema di atas, tempel ke <strong>Supabase Dashboard &gt; SQL Editor &gt; Run</strong>,
                  lalu klik <strong>Cek Status</strong>.
                </p>
              </div>
            )}
          </div>

          {statusMessage && (
            <div
              className={`p-3 rounded-xl flex items-start gap-2.5 text-xs ${
                statusMessage.type === 'success'
                  ? 'bg-emerald-50 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800'
                  : statusMessage.type === 'error'
                  ? 'bg-rose-50 text-rose-900 border border-rose-300 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800'
                  : 'bg-blue-50 text-blue-900 border border-blue-300 dark:bg-blue-950/50 dark:text-blue-200 dark:border-blue-800'
              }`}
            >
              {statusMessage.type === 'success' && (
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              )}
              {statusMessage.type === 'error' && (
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
              )}
              <span className="font-medium leading-relaxed text-[11px] sm:text-xs">
                {statusMessage.text}
              </span>
            </div>
          )}

          {/* Aksi Database Langsung */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {onReloadCurrentMonthFromSupabase && (
              <button
                type="button"
                onClick={handleReloadMonth}
                disabled={isReloadingMonth || !isSupabaseReady}
                className="p-3.5 rounded-xl font-bold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-60 transition shadow-sm flex items-center justify-center gap-2 text-xs cursor-pointer"
              >
                <CalendarRange className={`w-4 h-4 ${isReloadingMonth ? 'animate-spin' : ''}`} />
                <span>Muat Ulang Bulan {selectedMonth} dari Supabase</span>
              </button>
            )}

            {onOpenExportExcelModal && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenExportExcelModal();
                }}
                className="p-3.5 rounded-xl font-bold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition flex items-center justify-center gap-2 text-xs cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>Ekspor Laporan ke Excel (.xlsx)</span>
              </button>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-850 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Penyimpanan aktif: 100% Supabase PostgreSQL (tanpa cache lokal atau Google Sheet)
          </span>
          <button
            onClick={onClose}
            className="h-8.5 px-4 rounded-lg font-semibold text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
