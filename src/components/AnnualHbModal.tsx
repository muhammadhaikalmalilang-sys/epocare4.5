import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  X,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Search,
  RefreshCw,
  Download,
  TrendingUp,
  TrendingDown,
  Minus,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import {
  AnnualHbPatientRow,
  fetchAnnualHbFromSupabase,
} from '../services/supabaseSync';
import { getHbProtocolStyle, sortPatientsAlphabetically } from '../services/clinicalRules';

interface AnnualHbModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialYear: string;
  onSelectMonth?: (yearMonth: string) => void;
}

const MONTHS_META = [
  { key: '01', short: 'Jan', full: 'Januari' },
  { key: '02', short: 'Feb', full: 'Februari' },
  { key: '03', short: 'Mar', full: 'Maret' },
  { key: '04', short: 'Apr', full: 'April' },
  { key: '05', short: 'Mei', full: 'Mei' },
  { key: '06', short: 'Jun', full: 'Juni' },
  { key: '07', short: 'Jul', full: 'Juli' },
  { key: '08', short: 'Ags', full: 'Agustus' },
  { key: '09', short: 'Sep', full: 'September' },
  { key: '10', short: 'Okt', full: 'Oktober' },
  { key: '11', short: 'Nov', full: 'November' },
  { key: '12', short: 'Des', full: 'Desember' },
] as const;

type HbCategoryFilter = 'ALL' | 'CRITICAL' | 'PRC1' | 'EPO4' | 'EPO1' | 'HOLD' | 'EMPTY';

function getLatestAndPrevHb(patient: AnnualHbPatientRow): {
  latest: number;
  latestMonthKey: string | null;
  prev: number | null;
  avg: number | null;
  filledCount: number;
} {
  const nonZero: { monthKey: string; val: number }[] = [];
  for (const m of MONTHS_META) {
    const entry = patient.months[m.key];
    if (entry && typeof entry.hbValue === 'number' && entry.hbValue > 0) {
      nonZero.push({ monthKey: m.key, val: entry.hbValue });
    }
  }
  if (nonZero.length === 0) {
    return { latest: 0, latestMonthKey: null, prev: null, avg: null, filledCount: 0 };
  }
  const latestItem = nonZero[nonZero.length - 1];
  const prevItem = nonZero.length >= 2 ? nonZero[nonZero.length - 2] : null;
  const sum = nonZero.reduce((acc, cur) => acc + cur.val, 0);
  return {
    latest: latestItem.val,
    latestMonthKey: latestItem.monthKey,
    prev: prevItem ? prevItem.val : null,
    avg: Number((sum / nonZero.length).toFixed(2)),
    filledCount: nonZero.length,
  };
}

function matchesHbCategory(latestHb: number, filter: HbCategoryFilter): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'EMPTY') return latestHb <= 0;
  if (latestHb <= 0) return false;
  if (filter === 'CRITICAL') return latestHb < 5.95;
  if (filter === 'PRC1') return latestHb >= 5.95 && latestHb < 6.95;
  if (filter === 'EPO4') return latestHb >= 6.95 && latestHb < 8.95;
  if (filter === 'EPO1') return latestHb >= 8.95 && latestHb <= 12.0;
  if (filter === 'HOLD') return latestHb > 12.0;
  return true;
}

export const AnnualHbModal: React.FC<AnnualHbModalProps> = ({
  isOpen,
  onClose,
  initialYear,
  onSelectMonth,
}) => {
  const safeInitialYear = /^\d{4}$/.test(initialYear)
    ? initialYear
    : String(new Date().getFullYear());

  const [selectedYear, setSelectedYear] = useState<string>(safeInitialYear);
  const [availableYears, setAvailableYears] = useState<string[]>([safeInitialYear]);
  const [patients, setPatients] = useState<AnnualHbPatientRow[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [scheduleFilter, setScheduleFilter] = useState<string>('ALL');
  const [shiftFilter, setShiftFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<HbCategoryFilter>('ALL');
  const [onlyWithHb, setOnlyWithHb] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen && /^\d{4}$/.test(initialYear)) {
      setSelectedYear(initialYear);
    }
  }, [isOpen, initialYear]);

  const loadAnnualData = async (yearToLoad: string) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchAnnualHbFromSupabase(yearToLoad);
      if (!res.configured || !res.schemaReady) {
        setPatients([]);
        setErrorMsg(
          res.error ||
            'Database Supabase belum terhubung atau tabel belum tersedia.'
        );
        return;
      }
      if (!res.ok) {
        setErrorMsg(res.error || `Gagal memuat data HB tahun ${yearToLoad}.`);
        return;
      }
      const sorted = sortPatientsAlphabetically(res.patients);
      setPatients(sorted);

      const yrNum = parseInt(yearToLoad, 10) || new Date().getFullYear();
      const mergedYears = new Set<string>([
        ...res.availableYears,
        String(yrNum - 1),
        String(yrNum),
        String(yrNum + 1),
      ]);
      setAvailableYears(Array.from(mergedYears).sort());
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    void loadAnnualData(selectedYear);
  }, [isOpen, selectedYear]);

  const enrichedPatients = useMemo(() => {
    return patients.map((p) => ({
      ...p,
      stats: getLatestAndPrevHb(p),
    }));
  }, [patients]);

  const filteredPatients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return enrichedPatients.filter((p) => {
      if (q) {
        const matchName = p.name.toLowerCase().includes(q);
        const matchRm = (p.noRm || '').toLowerCase().includes(q);
        if (!matchName && !matchRm) return false;
      }
      if (scheduleFilter !== 'ALL' && p.scheduleDay !== scheduleFilter) return false;
      if (shiftFilter !== 'ALL' && p.scheduleShift !== shiftFilter) return false;
      if (onlyWithHb && p.stats.filledCount === 0) return false;
      if (!matchesHbCategory(p.stats.latest, categoryFilter)) return false;
      return true;
    });
  }, [enrichedPatients, searchTerm, scheduleFilter, shiftFilter, onlyWithHb, categoryFilter]);

  const summary = useMemo(() => {
    let totalReadings = 0;
    let sumReadings = 0;
    let critical = 0;
    let prc1 = 0;
    let epo4 = 0;
    let epo1 = 0;
    let hold = 0;

    const perMonth: Record<string, { count: number; sum: number }> = {};
    for (const m of MONTHS_META) {
      perMonth[m.key] = { count: 0, sum: 0 };
    }

    for (const p of filteredPatients) {
      for (const m of MONTHS_META) {
        const val = p.months[m.key]?.hbValue ?? 0;
        if (val > 0) {
          totalReadings++;
          sumReadings += val;
          perMonth[m.key].count++;
          perMonth[m.key].sum += val;
        }
      }
      const latest = p.stats.latest;
      if (latest > 0) {
        if (latest < 5.95) critical++;
        else if (latest < 6.95) prc1++;
        else if (latest < 8.95) epo4++;
        else if (latest <= 12.0) epo1++;
        else hold++;
      }
    }

    const activeMonthCount = MONTHS_META.filter((m) => perMonth[m.key].count > 0).length;
    const avgAnnual = totalReadings > 0 ? (sumReadings / totalReadings).toFixed(2) : '-';

    return {
      totalReadings,
      activeMonthCount,
      avgAnnual,
      critical,
      prc1,
      epo4,
      epo1,
      hold,
      perMonth,
    };
  }, [filteredPatients]);

  const handleExportAnnualExcel = () => {
    const rows = filteredPatients.map((p, idx) => {
      const rowObj: Record<string, string | number> = {
        No: idx + 1,
        'No. RM': p.noRm || '-',
        'Nama Pasien': p.name,
        Jadwal: p.scheduleDay,
        Shift: p.scheduleShift,
        Status: p.patientStatus,
      };
      for (const m of MONTHS_META) {
        const val = p.months[m.key]?.hbValue ?? 0;
        rowObj[m.short] = val > 0 ? Number(val.toFixed(1)) : 0;
      }
      rowObj['Rata-rata'] = p.stats.avg !== null ? Number(p.stats.avg.toFixed(2)) : 0;
      rowObj['HB Terakhir'] = p.stats.latest > 0 ? Number(p.stats.latest.toFixed(1)) : 0;
      return rowObj;
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet['!cols'] = [
      { wch: 5 },
      { wch: 12 },
      { wch: 28 },
      { wch: 16 },
      { wch: 15 },
      { wch: 14 },
      ...MONTHS_META.map(() => ({ wch: 7 })),
      { wch: 11 },
      { wch: 12 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, `HB ${selectedYear}`);
    XLSX.writeFile(workbook, `Rekap_Data_HB_Tahun_${selectedYear}.xlsx`);
  };

  if (!isOpen) return null;

  const yearNum = parseInt(selectedYear, 10) || new Date().getFullYear();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/65 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-xl w-full max-w-[1440px] max-h-[92vh] shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        
        {/* Modal Top Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="w-8 h-8 rounded-lg bg-rose-700 text-white flex items-center justify-center shrink-0">
              <CalendarRange className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-tight">
                Data HB / Tahun ({selectedYear})
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                Rekap nilai Hemoglobin pasien 12 bulan (Januari – Desember {selectedYear}) dari Supabase
              </p>
            </div>

            {/* Year Selector */}
            <div className="inline-flex items-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden h-8">
              <button
                type="button"
                onClick={() => setSelectedYear(String(yearNum - 1))}
                className="h-full px-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border-r border-slate-200 dark:border-slate-700 transition cursor-pointer"
                title={`Tahun ${yearNum - 1}`}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                aria-label="Pilih Tahun Data HB"
                className="h-full px-2.5 text-xs font-bold text-slate-900 dark:text-white bg-transparent focus:outline-hidden cursor-pointer font-mono tabular-nums"
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={yr} className="bg-white dark:bg-slate-800">
                    Tahun {yr}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setSelectedYear(String(yearNum + 1))}
                className="h-full px-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border-l border-slate-200 dark:border-slate-700 transition cursor-pointer"
                title={`Tahun ${yearNum + 1}`}
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadAnnualData(selectedYear)}
              disabled={isLoading}
              className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
              title="Muat ulang data HB tahun ini dari Supabase"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Muat Ulang</span>
            </button>

            <button
              type="button"
              onClick={handleExportAnnualExcel}
              disabled={isLoading || filteredPatients.length === 0}
              className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
              title="Unduh matriks rekap HB 12 bulan ke Excel (.xlsx)"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Ekspor Excel</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition cursor-pointer"
              aria-label="Tutup Rekap Data HB Tahunan"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Summary Strip (Single Elevation Hairline Bar) */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-slate-700 dark:text-slate-300 tabular-nums">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Pasien Ditampilkan:</span>{' '}
              <strong className="font-mono text-slate-900 dark:text-white">
                {filteredPatients.length}
              </strong>
              <span className="text-slate-400"> / {patients.length}</span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Bulan Terisi:</span>{' '}
              <strong className="font-mono text-slate-900 dark:text-white">
                {summary.activeMonthCount} / 12
              </strong>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Total Entri HB:</span>{' '}
              <strong className="font-mono text-slate-900 dark:text-white">
                {summary.totalReadings}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Rata-rata HB:</span>{' '}
              <strong className="font-mono text-slate-900 dark:text-white">
                {summary.avgAnnual} {summary.avgAnnual !== '-' ? 'g/dL' : ''}
              </strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium tabular-nums">
            <span className="text-rose-700 dark:text-rose-400">
              &lt;6.0 Kritis: <strong className="font-mono">{summary.critical}</strong>
            </span>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span className="text-amber-700 dark:text-amber-400">
              6.0–6.9 PRC: <strong className="font-mono">{summary.prc1}</strong>
            </span>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span className="text-blue-700 dark:text-blue-400">
              7.0–8.9 EPO 4x: <strong className="font-mono">{summary.epo4}</strong>
            </span>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span className="text-emerald-700 dark:text-emerald-400">
              9.0–12.0 EPO 1x: <strong className="font-mono">{summary.epo1}</strong>
            </span>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span className="text-purple-700 dark:text-purple-400">
              &gt;12.0 Hold: <strong className="font-mono">{summary.hold}</strong>
            </span>
          </div>
        </div>

        {/* Filter Toolbar */}
        <div className="px-4 sm:px-5 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative min-w-[180px] max-w-[240px] flex-1">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari nama atau No. RM..."
                className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-rose-500"
              />
            </div>

            <select
              value={scheduleFilter}
              onChange={(e) => setScheduleFilter(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 cursor-pointer focus:outline-hidden"
            >
              <option value="ALL">Semua Jadwal HD</option>
              <option value="Senin - Kamis">Senin - Kamis</option>
              <option value="Selasa - Jumat">Selasa - Jumat</option>
              <option value="Rabu - Sabtu">Rabu - Sabtu</option>
            </select>

            <select
              value={shiftFilter}
              onChange={(e) => setShiftFilter(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 cursor-pointer focus:outline-hidden"
            >
              <option value="ALL">Semua Shift</option>
              <option value="Shift 1 (Pagi)">Shift 1 (Pagi)</option>
              <option value="Shift 2 (Siang)">Shift 2 (Siang)</option>
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as HbCategoryFilter)}
              className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 cursor-pointer focus:outline-hidden"
            >
              <option value="ALL">Semua Kategori HB Terakhir</option>
              <option value="CRITICAL">&lt; 6.0 (Kritis / Ranap 2 Bag)</option>
              <option value="PRC1">6.0 – 6.9 (Transfusi 1 PRC)</option>
              <option value="EPO4">7.0 – 8.9 (EPO 4x 2000)</option>
              <option value="EPO1">9.0 – 12.0 (EPO 1x 2000)</option>
              <option value="HOLD">&gt; 12.0 (Tanpa EPO)</option>
              <option value="EMPTY">Belum Ada Nilai HB (0)</option>
            </select>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none px-1">
              <input
                type="checkbox"
                checked={onlyWithHb}
                onChange={(e) => setOnlyWithHb(e.target.checked)}
                className="rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer w-3.5 h-3.5"
              />
              <span>Hanya yang memiliki nilai HB (&gt;0)</span>
            </label>
          </div>

          {onSelectMonth && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden xl:inline">
              Klik nama bulan (Jan–Des) untuk langsung membuka matriks bulan tersebut
            </span>
          )}
        </div>

        {/* Table Body */}
        <div className="flex-1 overflow-auto relative bg-white dark:bg-slate-900">
          {errorMsg ? (
            <div className="p-8 flex flex-col items-center justify-center text-center gap-3">
              <AlertCircle className="w-8 h-8 text-rose-600" />
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Gagal Memuat Data HB Tahunan
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">{errorMsg}</p>
              <button
                type="button"
                onClick={() => void loadAnnualData(selectedYear)}
                className="h-8 px-4 rounded-lg bg-rose-700 hover:bg-rose-600 text-white text-xs font-semibold cursor-pointer transition"
              >
                Coba Lagi
              </button>
            </div>
          ) : isLoading ? (
            <div className="p-4 space-y-2">
              {Array.from({ length: 10 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-9 rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse"
                />
              ))}
            </div>
          ) : filteredPatients.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Tidak ada data HB untuk tahun {selectedYear} sesuai filter yang dipilih.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Coba ubah filter pencarian atau pilih tahun lain di bagian atas.
              </p>
            </div>
          ) : (
            <table className="w-full border-collapse text-xs text-left">
              <thead className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="sticky left-0 z-30 bg-slate-100 dark:bg-slate-800 py-2 px-2.5 text-center w-10 border-r border-slate-200 dark:border-slate-700 font-semibold">
                    No
                  </th>
                  <th className="sticky left-10 z-30 bg-slate-100 dark:bg-slate-800 py-2 px-3 min-w-[210px] border-r border-slate-200 dark:border-slate-700 font-semibold">
                    Pasien &amp; No. RM
                  </th>
                  <th className="py-2 px-2.5 min-w-[125px] border-r border-slate-200 dark:border-slate-700 font-semibold">
                    Jadwal &amp; Shift
                  </th>
                  {MONTHS_META.map((m) => {
                    const monthCode = `${selectedYear}-${m.key}`;
                    const hasData = summary.perMonth[m.key].count > 0;
                    return (
                      <th
                        key={m.key}
                        className="py-2 px-1.5 text-center min-w-[60px] border-r border-slate-200 dark:border-slate-700 font-semibold"
                      >
                        {onSelectMonth ? (
                          <button
                            type="button"
                            onClick={() => onSelectMonth(monthCode)}
                            className={`inline-flex items-center justify-center gap-0.5 px-1.5 py-0.5 rounded hover:bg-rose-100 dark:hover:bg-rose-900/50 hover:text-rose-800 dark:hover:text-rose-200 transition cursor-pointer ${
                              hasData ? 'text-slate-900 dark:text-white font-bold' : 'text-slate-400 dark:text-slate-500'
                            }`}
                            title={`Buka data bulan ${m.full} ${selectedYear} di tabel utama`}
                          >
                            <span>{m.short}</span>
                            <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                          </button>
                        ) : (
                          <span>{m.short}</span>
                        )}
                      </th>
                    );
                  })}
                  <th className="py-2 px-2.5 text-right min-w-[74px] border-r border-slate-200 dark:border-slate-700 font-semibold">
                    Rata²
                  </th>
                  <th className="py-2 px-2.5 text-right min-w-[115px] font-semibold">
                    Terakhir &amp; Tren
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredPatients.map((patient, idx) => {
                  const { latest, prev, avg } = patient.stats;
                  const delta =
                    latest > 0 && prev !== null ? Number((latest - prev).toFixed(1)) : null;

                  return (
                    <tr
                      key={`${patient.id}-${patient.noRm}-${idx}`}
                      className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 py-1.5 px-2.5 text-center font-mono tabular-nums text-[11px] text-slate-400 border-r border-slate-200 dark:border-slate-800">
                        {idx + 1}
                      </td>
                      <td className="sticky left-10 z-10 bg-white dark:bg-slate-900 py-1.5 px-3 border-r border-slate-200 dark:border-slate-800">
                        <div className="font-semibold text-slate-900 dark:text-white truncate max-w-[220px]" title={patient.name}>
                          {patient.name}
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {patient.noRm || '-'}
                          {patient.patientStatus && patient.patientStatus !== 'Aktif'
                            ? ` · ${patient.patientStatus}`
                            : ''}
                        </div>
                      </td>
                      <td className="py-1.5 px-2.5 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap">
                        <div className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                          {patient.scheduleDay}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {patient.scheduleShift}
                        </div>
                      </td>

                      {MONTHS_META.map((m) => {
                        const entry = patient.months[m.key];
                        const val = entry?.hbValue ?? 0;
                        const style = getHbProtocolStyle(val);
                        return (
                          <td
                            key={m.key}
                            className={`py-1.5 px-1.5 text-right font-mono tabular-nums text-[11.5px] border-r border-slate-200 dark:border-slate-800 ${
                              val > 0 ? style.cellClass : 'text-slate-300 dark:text-slate-600'
                            }`}
                            title={
                              val > 0
                                ? `${m.full} ${selectedYear}: ${val.toFixed(1)} g/dL${entry?.hbDate ? ` (${entry.hbDate})` : ''} — ${style.protocolName}`
                                : `${m.full} ${selectedYear}: Belum ada data Hb`
                            }
                          >
                            {val > 0 ? val.toFixed(1) : '—'}
                          </td>
                        );
                      })}

                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800">
                        {avg !== null ? avg.toFixed(2) : '—'}
                      </td>

                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {latest > 0 ? (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {latest.toFixed(1)}
                            </span>
                            {delta !== null && (
                              <span
                                className={`inline-flex items-center gap-0.5 text-[10px] font-semibold ${
                                  delta > 0
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : delta < 0
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                                title={`Perubahan dibanding pemeriksaan sebelumnya (${prev?.toFixed(1)} g/dL)`}
                              >
                                {delta > 0 ? (
                                  <TrendingUp className="w-3 h-3" />
                                ) : delta < 0 ? (
                                  <TrendingDown className="w-3 h-3" />
                                ) : (
                                  <Minus className="w-3 h-3" />
                                )}
                                <span>
                                  {delta > 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)}
                                </span>
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>

              <tfoot className="sticky bottom-0 z-20 bg-slate-100 dark:bg-slate-800 border-t-2 border-slate-300 dark:border-slate-700 text-[11px] font-semibold">
                <tr>
                  <td
                    colSpan={3}
                    className="sticky left-0 z-30 bg-slate-100 dark:bg-slate-800 py-2 px-3 text-slate-700 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700"
                  >
                    Rata-rata &amp; Jumlah Terisi / Bulan
                  </td>
                  {MONTHS_META.map((m) => {
                    const stat = summary.perMonth[m.key];
                    const monthAvg = stat.count > 0 ? (stat.sum / stat.count).toFixed(1) : '—';
                    return (
                      <td
                        key={m.key}
                        className="py-1.5 px-1.5 text-right font-mono tabular-nums border-r border-slate-200 dark:border-slate-700"
                      >
                        <div className="text-slate-900 dark:text-white font-bold">{monthAvg}</div>
                        <div className="text-[9.5px] font-normal text-slate-500 dark:text-slate-400">
                          n={stat.count}
                        </div>
                      </td>
                    );
                  })}
                  <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-white border-r border-slate-200 dark:border-slate-700">
                    {summary.avgAnnual}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {filteredPatients.length} pasien
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
