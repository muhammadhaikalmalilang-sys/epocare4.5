import React, { useState } from 'react';
import {
  Users,
  Syringe,
  Droplets,
  AlertTriangle,
  TrendingUp,
  Info,
  Package,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { PatientRecord, LabScheduleScope } from '../types/dialysis';
import { getEffectivePatientRecommendation } from '../services/clinicalRules';

interface DashboardStatsProps {
  patients: PatientRecord[];
  selectedMonth?: string;
  activeMonthMode?: LabScheduleScope;
}

export const DashboardStats: React.FC<DashboardStatsProps> = ({
  patients,
  selectedMonth,
  activeMonthMode,
}) => {
  const [showProtocol, setShowProtocol] = useState(false);
  const [showLogistics, setShowLogistics] = useState(false);
  const totalPatients = patients.length;

  const isStoppedPatient = (p: PatientRecord) =>
    p.patientStatus === 'Meninggal Dunia' ||
    p.patientStatus === 'Pindah RS' ||
    p.patientStatus === 'Berhenti HD';

  const activePatients = patients.filter((p) => !isStoppedPatient(p));

  const rawatInap2Bag = activePatients.filter(
    (p) =>
      getEffectivePatientRecommendation(p, selectedMonth, activeMonthMode).category ===
      'TRANSFUSI_2_RAWAT_INAP'
  );
  const transfusi1Bag = activePatients.filter(
    (p) =>
      getEffectivePatientRecommendation(p, selectedMonth, activeMonthMode).category ===
      'TRANSFUSI_1_KANTONG'
  );
  const totalBagsPrNeeded = rawatInap2Bag.length * 2 + transfusi1Bag.length;

  const epo4x = activePatients.filter(
    (p) =>
      getEffectivePatientRecommendation(p, selectedMonth, activeMonthMode).category ===
      'EPO_4X_2000'
  );
  const epo1x = activePatients.filter(
    (p) =>
      getEffectivePatientRecommendation(p, selectedMonth, activeMonthMode).category ===
      'EPO_1X_2000'
  );
  const totalEpoVialsNeeded = activePatients.reduce(
    (sum, p) =>
      sum +
      (getEffectivePatientRecommendation(p, selectedMonth, activeMonthMode).totalEpoVials || 0),
    0
  );

  let totalUsedVials = 0;
  let targetFulfilledDoses = 0;
  patients.forEach((p) => {
    let vialsInDaily = 0;
    if (p.dailyRecords) {
      Object.values(p.dailyRecords).forEach((r) => {
        if (r.status === 'Diberikan') {
          vialsInDaily += r.doseIU === 4000 ? 2 : 1;
        }
      });
    }
    let vialsInWeeks = 0;
    ['week1', 'week2', 'week3', 'week4'].forEach((w) => {
      const wk = (p.weeks as any)?.[w];
      if (wk?.status === 'Diberikan') {
        vialsInWeeks += wk?.doseIU === 4000 ? 2 : 1;
      }
    });
    const givenVials = Math.max(vialsInDaily, vialsInWeeks);
    totalUsedVials += givenVials;

    if (!isStoppedPatient(p)) {
      const patientTarget =
        getEffectivePatientRecommendation(p, selectedMonth, activeMonthMode).totalEpoVials || 0;
      targetFulfilledDoses += Math.min(givenVials, patientTarget);
    }
  });

  const extraOutsideTargetVials = Math.max(0, totalUsedVials - targetFulfilledDoses);

  const holdEpo = activePatients.filter(
    (p) =>
      getEffectivePatientRecommendation(p, selectedMonth, activeMonthMode).category ===
      'HOLD_EVALUASI'
  );
  const pendingHbPatients = activePatients.filter(
    (p) =>
      getEffectivePatientRecommendation(p, selectedMonth, activeMonthMode).category ===
      'MENUNGGU_HASIL_LAB'
  );

  const progressPercent =
    totalEpoVialsNeeded > 0 ? Math.round((targetFulfilledDoses / totalEpoVialsNeeded) * 100) : 0;

  return (
    <div className="space-y-3">
      {/* Alert Ringkas Jika Ada Pasien Belum Input Hasil Hb */}
      {pendingHbPatients.length > 0 && (
        <div className="px-3.5 py-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl flex items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="truncate">
              <strong>{pendingHbPatients.length} pasien</strong> belum memiliki hasil Hb (Hb: 0 / Menunggu Lab). Terapi EPO ditunda hingga hasil tersedia.
            </span>
          </div>
          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-200/80 dark:bg-amber-900 text-amber-900 dark:text-amber-200 whitespace-nowrap shrink-0">
            {pendingHbPatients.length} Pasien
          </span>
        </div>
      )}

      {/* 4 KPI Cards Utama */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Total Pasien */}
        <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Pasien HD
            </span>
            <div className="w-7 h-7 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 flex items-center justify-center">
              <Users className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="my-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white leading-none">
              {totalPatients}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">pasien</span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1.5 border-t border-slate-100 dark:border-slate-800">
            Shift Pagi &amp; Siang
          </div>
        </div>

        {/* Kebutuhan Transfusi PRC */}
        <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Kebutuhan PRC
            </span>
            <div className="w-7 h-7 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 flex items-center justify-center">
              <Droplets className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="my-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400 leading-none">
              {totalBagsPrNeeded}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">kantong</span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span className="text-rose-700 dark:text-rose-400 font-semibold">
              {rawatInap2Bag.length} ranap
            </span>
            <span>{transfusi1Bag.length} saat HD</span>
          </div>
        </div>

        {/* Kebutuhan Ampul EPO */}
        <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Kebutuhan EPO 2000 IU
            </span>
            <div className="w-7 h-7 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 flex items-center justify-center">
              <Syringe className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="my-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-rose-700 dark:text-rose-300 leading-none">
              {totalEpoVialsNeeded}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              vial ({totalEpoVialsNeeded * 2000} IU)
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5 truncate">
            <span>{epo4x.length} (4x)</span>
            <span>·</span>
            <span>{epo1x.length} (1x)</span>
            <span>·</span>
            <span className="text-rose-700 dark:text-rose-300 font-medium">
              {holdEpo.length} tanpa EPO
            </span>
          </div>
        </div>

        {/* Realisasi Pemberian EPO */}
        <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Realisasi EPO
            </span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="my-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 leading-none">
              {targetFulfilledDoses}/{totalEpoVialsNeeded}
            </span>
            <span className="text-xs font-semibold text-emerald-600 font-mono">
              ({progressPercent}%)
            </span>
          </div>
          <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-1">
            <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-emerald-500 h-1.5 rounded-full transition-all duration-500"
                style={{ width: `${Math.min(progressPercent, 100)}%` }}
              />
            </div>
            {extraOutsideTargetVials > 0 && (
              <div
                className="text-[10px] text-slate-500 dark:text-slate-400 truncate"
                title={`Total vial EPO yang sudah diberikan adalah ${totalUsedVials} vial (${targetFulfilledDoses} sesuai target + ${extraOutsideTargetVials} vial sebelum Update Hb / di luar target).`}
              >
                Terpakai <strong className="font-mono text-slate-700 dark:text-slate-200">{totalUsedVials}</strong> vial (+{extraOutsideTargetVials} pra-Update Hb)
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dua Panel Referensi Lipat: Protokol Klinis & Logistik Farmasi/BDRS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Bar 1: Protokol Klinis Hemodialisa (Collapsible) */}
        <div className="bg-gradient-to-r from-rose-900 via-rose-800 to-slate-900 text-white rounded-xl border border-rose-800/40 shadow-2xs overflow-hidden">
          <button
            type="button"
            onClick={() => setShowProtocol(!showProtocol)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-white/5 transition cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="p-1 rounded-md bg-rose-700/80 text-rose-100 shrink-0">
                <Info className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <span className="font-semibold text-xs text-white flex items-center gap-2 flex-wrap">
                  <span>Protokol Klinis Hb Awal Bulan</span>
                  <span className="text-[11px] font-normal text-rose-200/90">
                    Target: <strong className="text-amber-300 font-mono">10.0 – 12.0 g/dL</strong>
                  </span>
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1 text-rose-200 text-xs font-medium shrink-0">
              <span>{showProtocol ? 'Tutup' : '5 Protokol'}</span>
              {showProtocol ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </div>
          </button>
        </div>

        {/* Bar 2: Rincian Logistik Farmasi & Bank Darah (BDRS) */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden">
          <button
            type="button"
            onClick={() => setShowLogistics(!showLogistics)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                <Package className="w-3.5 h-3.5" />
              </div>
              <span className="font-semibold text-slate-800 dark:text-slate-200 text-xs flex items-center gap-2 flex-wrap">
                <span>Logistik Farmasi &amp; BDRS</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 border border-rose-200/60 dark:border-rose-800/60">
                  {totalEpoVialsNeeded} Vial EPO · {totalBagsPrNeeded} Bag PRC
                </span>
              </span>
            </div>
            <div className="flex items-center gap-1 text-slate-400 text-xs font-medium shrink-0">
              <span>{showLogistics ? 'Tutup' : 'Rincian'}</span>
              {showLogistics ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </div>
          </button>
        </div>
      </div>

      {/* Konten Ekspansi: 5 Protokol Klinis */}
      {showProtocol && (
        <div className="bg-gradient-to-r from-rose-900 via-rose-800 to-slate-900 text-white rounded-xl p-3 shadow-xs border border-rose-800/40 animate-in fade-in duration-150">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-xs">
            <div className="bg-slate-900/50 rounded-lg p-2.5 border border-white/10 border-l-4 border-l-rose-500">
              <div className="flex items-center justify-between font-bold text-rose-300">
                <span>1. Hb &lt; 5.9</span>
                <span className="px-1.5 py-0.2 rounded text-[9px] bg-rose-500/30 text-rose-200">
                  PRC 2
                </span>
              </div>
              <p className="mt-1 font-semibold text-white">Transfusi Protokol 2</p>
              <p className="mt-0.5 text-[11px] text-rose-200/80">2 Bag via Rawat Inap</p>
            </div>

            <div className="bg-slate-900/50 rounded-lg p-2.5 border border-white/10 border-l-4 border-l-amber-500">
              <div className="flex items-center justify-between font-bold text-amber-300">
                <span>2. Hb 6.0 – 6.9</span>
                <span className="px-1.5 py-0.2 rounded text-[9px] bg-amber-500/30 text-amber-200">
                  PRC 1
                </span>
              </div>
              <p className="mt-1 font-semibold text-white">Transfusi Protokol 1</p>
              <p className="mt-0.5 text-[11px] text-amber-200/80">1 Bag PRC saat sesi HD</p>
            </div>

            <div className="bg-slate-900/50 rounded-lg p-2.5 border border-white/10 border-l-4 border-l-rose-400">
              <div className="flex items-center justify-between font-bold text-rose-300">
                <span>3. Hb 7.0 – 8.9</span>
                <span className="px-1.5 py-0.2 rounded text-[9px] bg-rose-500/30 text-rose-200">
                  2000 x 4
                </span>
              </div>
              <p className="mt-1 font-semibold text-white">Terapi EPO 4x 2000 IU</p>
              <p className="mt-0.5 text-[11px] text-rose-200/80">1x/mgg &amp; 1x/2mgg: Sesi Awal</p>
            </div>

            <div className="bg-slate-900/50 rounded-lg p-2.5 border border-white/10 border-l-4 border-l-emerald-400">
              <div className="flex items-center justify-between font-bold text-emerald-300">
                <span>4. Hb 9.0 – 12.0</span>
                <span className="px-1.5 py-0.2 rounded text-[9px] bg-emerald-500/30 text-emerald-200">
                  2000 x 1
                </span>
              </div>
              <p className="mt-1 font-semibold text-white">Terapi EPO 1x 2000 IU</p>
              <p className="mt-0.5 text-[11px] text-emerald-200/80">Maintenance 1x/bulan</p>
            </div>

            <div className="bg-slate-900/50 rounded-lg p-2.5 border border-white/10 border-l-4 border-l-purple-400">
              <div className="flex items-center justify-between font-bold text-purple-300">
                <span>5. Hb &gt; 12.00</span>
                <span className="px-1.5 py-0.2 rounded text-[9px] bg-purple-500/30 text-purple-200">
                  Hold
                </span>
              </div>
              <p className="mt-1 font-semibold text-white">Tanpa Terapi EPO</p>
              <p className="mt-0.5 text-[11px] text-purple-200/80">Kadar Hb di atas 12.00 g/dL</p>
            </div>
          </div>
        </div>
      )}

      {/* Konten Ekspansi: Rincian Logistik Farmasi & BDRS */}
      {showLogistics && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs animate-in fade-in duration-150">
          {/* Estimasi Kebutuhan EPO Mingguan */}
          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-850/40 space-y-2">
            <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center justify-between text-[11px] pb-1.5 border-b border-slate-200/60 dark:border-slate-800">
              <span className="flex items-center gap-1">
                <Syringe className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400" />
                <span>Estimasi Pengeluaran EPO per Minggu</span>
              </span>
              <span className="text-rose-700 dark:text-rose-300 font-mono font-bold">
                Total: {totalEpoVialsNeeded} vial
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5 text-center">
              <div className="p-1.5 rounded bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700/60">
                <div className="text-[10px] text-slate-500 font-semibold">Minggu 1</div>
                <div className="text-sm font-bold text-slate-900 dark:text-white font-mono mt-0.5">
                  {epo4x.length}
                </div>
                <div className="text-[9px] text-slate-400">vial</div>
              </div>
              <div className="p-1.5 rounded bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800">
                <div className="text-[10px] text-rose-800 dark:text-rose-300 font-bold">
                  Minggu 2
                </div>
                <div className="text-sm font-bold text-rose-800 dark:text-rose-200 font-mono mt-0.5">
                  {epo4x.length + epo1x.length}
                </div>
                <div className="text-[9px] text-rose-600 dark:text-rose-400">+EPO 1x</div>
              </div>
              <div className="p-1.5 rounded bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700/60">
                <div className="text-[10px] text-slate-500 font-semibold">Minggu 3</div>
                <div className="text-sm font-bold text-slate-900 dark:text-white font-mono mt-0.5">
                  {epo4x.length}
                </div>
                <div className="text-[9px] text-slate-400">vial</div>
              </div>
              <div className="p-1.5 rounded bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700/60">
                <div className="text-[10px] text-slate-500 font-semibold">Minggu 4</div>
                <div className="text-sm font-bold text-slate-900 dark:text-white font-mono mt-0.5">
                  {epo4x.length}
                </div>
                <div className="text-[9px] text-slate-400">vial</div>
              </div>
            </div>
          </div>

          {/* Estimasi Permintaan Darah BDRS */}
          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-850/40 space-y-2">
            <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center justify-between text-[11px] pb-1.5 border-b border-slate-200/60 dark:border-slate-800">
              <span className="flex items-center gap-1">
                <Droplets className="w-3.5 h-3.5 text-rose-600" />
                <span>Kebutuhan Darah PRC (BDRS)</span>
              </span>
              <span className="text-rose-700 dark:text-rose-400 font-mono font-bold">
                Total: {totalBagsPrNeeded} bag
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="p-2 rounded bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center justify-between">
                <div>
                  <div className="font-bold text-rose-950 dark:text-rose-200 text-xs">
                    Rawat Inap
                  </div>
                  <div className="text-[10px] text-rose-700 dark:text-rose-300">
                    Hb &lt; 5.9 (2 Bag)
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-base font-bold font-mono text-rose-800 dark:text-rose-200 leading-none">
                    {rawatInap2Bag.length * 2}
                  </span>
                  <span className="text-[10px] block text-rose-600">
                    bag ({rawatInap2Bag.length} ps)
                  </span>
                </div>
              </div>
              <div className="p-2 rounded bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between">
                <div>
                  <div className="font-bold text-amber-950 dark:text-amber-200 text-xs">
                    Transfusi HD
                  </div>
                  <div className="text-[10px] text-amber-700 dark:text-amber-300">
                    Hb 6.0–6.9 (1 Bag)
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-base font-bold font-mono text-amber-800 dark:text-amber-200 leading-none">
                    {transfusi1Bag.length}
                  </span>
                  <span className="text-[10px] block text-amber-600">
                    bag ({transfusi1Bag.length} ps)
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

