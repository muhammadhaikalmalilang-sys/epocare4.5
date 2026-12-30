/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { Header } from './components/Header';
import { DashboardStats } from './components/DashboardStats';
import { PatientTable } from './components/PatientTable';
import { PatientModal } from './components/PatientModal';
import { GoogleSheetsSyncModal } from './components/GoogleSheetsSyncModal';
import { ClinicalCalculatorModal } from './components/ClinicalCalculatorModal';
import { PrintReportModal } from './components/PrintReportModal';
import { BulkImportModal } from './components/BulkImportModal';
import { MonthlyHbInputModal } from './components/MonthlyHbInputModal';
import { LabScheduleModal } from './components/LabScheduleModal';
import { ExportExcelModal } from './components/ExportExcelModal';
import { WorkflowGuideModal } from './components/WorkflowGuideModal';
import { EpoSchedulePrintModal } from './components/EpoSchedulePrintModal';
import { AnnualHbModal } from './components/AnnualHbModal';
import { PatientRecord, DoseStatus, HDDaySchedule, LabSchedule, LabScheduleScope, isSelectiveHbCandidate } from './types/dialysis';
import {
  calculateClinicalRecommendation,
  generateDefaultWeeks,
  getEffectivePatientRecommendation,
  isDemoPatient,
  sortPatientsAlphabetically,
  DEFAULT_NURSE_NAME,
  isNonEpoCellText,
} from './services/clinicalRules';
import { 
  getPairedHDDate,
  getDateDoseDisplayInfo,
  getMonthDaysInfo,
  getHDSessionWeek,
  getFirstHDDateOfMonth,
  getNextYearMonth,
  getPreviousYearMonth,
  getPatientMonthHDSessions,
  isSummaryOrHeaderRow,
  getNowInIndonesianTime,
  isPrimaryHDDay,
  getActiveHDDaySchedule,
  isDateInHDDay,
  isStaleNonRoutineRecord
} from './services/googleSheets';
import { 
  CheckCircle2, 
  AlertCircle, 
  Info,
  ArrowRight,
  Database,
  RefreshCw,
  Lock,
  Unlock
} from 'lucide-react';
import {
  fetchSupabaseStatus,
  fetchMonthFromSupabase,
  getCachedMonthFromSupabase,
  setCachedMonthForSupabase,
  prefetchMonthFromSupabase,
  syncMonthToSupabase,
  upsertPatientToSupabase,
  deletePatientFromSupabase,
  saveMonthlySettingToSupabase,
  type SupabaseStatusResponse,
  type SupabaseWriteResult,
} from './services/supabaseSync';

const isRemovedDemoNote = (note?: string): boolean => {
  if (!note) return false;
  const lower = note.toLowerCase().trim();
  return (
    lower.includes('penjadwalan epo hari awal: pemberian epo tgl 7 september 2026 ditunda') ||
    lower.includes('pasien mengeluh lemas, konjungtiva anemis berat') ||
    lower.includes('hasil lab hb awal bulan belum diinputkan') ||
    lower.includes('transfusi 1 bag saat hd running') ||
    lower.includes('rutin epo 4x sebulan di hari awal (senin)') ||
    lower.includes('rutin epo 4x sebulan, periksa saturasi transferin') ||
    lower.includes('target hb tercapai stabil, maintenance 1 ampul di m1') ||
    lower.includes('hb di atas target 12 g/dl, tunda injeksi epo bulan ini') ||
    lower.includes('hb diatas 12.00 mg/dl')
  );
};

/**
 * Memastikan seluruh pasien memiliki ID unik tanpa duplikasi (mencegah error React key)
 * serta mengurutkan daftar pasien secara otomatis sesuai abjad nama (A - Z).
 */
export const ensureUniquePatientIds = (patientList: PatientRecord[]): PatientRecord[] => {
  const seenIds = new Set<string>();
  const unique = patientList.map((p, index) => {
    let patientId = (p.id || '').trim();
    if (!patientId || seenIds.has(patientId)) {
      const cleanRm = (p.noRm || `pat${index}`).replace(/[^a-zA-Z0-9_-]/g, '');
      patientId = `${patientId || 'pat'}-${cleanRm}-${index}-${Math.random().toString(36).substring(2, 7)}`;
    }
    seenIds.add(patientId);
    return {
      ...p,
      id: patientId,
    };
  });
  return sortPatientsAlphabetically(unique);
};

export const normalizePatientsForMonth = (
  patientList: PatientRecord[],
  targetMonth: string
): PatientRecord[] => {
  const seenIds = new Set<string>();
  const monthInfo = getMonthDaysInfo(targetMonth);

  const normalized = patientList
    .filter((p) => !isSummaryOrHeaderRow(p.name, p.noRm) && !isDemoPatient(p))
    .map((p, idx) => {
      let currentId = (p.id || '').trim();
      const note = isRemovedDemoNote(p.clinicalNotes) ? '' : p.clinicalNotes;

      if (!currentId || seenIds.has(currentId)) {
        const cleanRm = (p.noRm || `pat${idx}`).replace(/[^a-zA-Z0-9_-]/g, '');
        currentId = `${currentId || 'pat'}-${cleanRm}-${idx}-${Math.random().toString(36).substring(2, 7)}`;
      }
      seenIds.add(currentId);

      const directHb =
        typeof p.hbValue === 'number' && !Number.isNaN(p.hbValue) && p.hbValue > 0
          ? p.hbValue
          : 0;
      const finishedLabHb =
        directHb <= 0 &&
        p.labSchedule?.status === 'Selesai' &&
        typeof p.labSchedule.resultHb === 'number' &&
        p.labSchedule.resultHb > 0
          ? Number(p.labSchedule.resultHb)
          : 0;
      const normalizedHb = directHb > 0 ? directHb : finishedLabHb;

      // Sinkronisasi status Cek Hb Pilihan: HANYA nilai Hb <= 8.9 mg/dl yang masuk Cek Hb Pilihan
      const refHb = (typeof p.prevHbValue === 'number' && p.prevHbValue > 0)
        ? Number(p.prevHbValue.toFixed(1))
        : (normalizedHb > 0 ? Number(normalizedHb.toFixed(1)) : undefined);

      let isSelective = p.isSelectiveHb;
      let labSchedule = p.labSchedule;

      if (refHb !== undefined) {
        if (refHb >= 9.0) {
          if (isSelective || labSchedule?.isSelectiveHb || labSchedule?.testType?.includes('Pilihan')) {
            isSelective = false;
            if (labSchedule) {
              labSchedule = {
                ...labSchedule,
                testType: 'Rutin Hb (Evaluasi EPO)',
                isSelectiveHb: false,
                selectiveReason: undefined,
              };
            }
          }
        } else if (refHb <= 8.9) {
          if (labSchedule?.testType && (labSchedule.testType === 'Cek Hb Pilihan (Hb < 9.0)' || (labSchedule.testType as any) === 'Cek Hb Pilihan (Hb ≤ 9.0)')) {
            labSchedule = {
              ...labSchedule,
              testType: 'Cek Hb Pilihan (Hb ≤ 8.9)',
            };
          }
        }
      }

      const sessions = getPatientMonthHDSessions(p, monthInfo);
      const firstHdDate = sessions.length >= 1 ? sessions[0] : null;
      const secondHdDate = sessions.length >= 2 ? sessions[1] : (sessions[0] || null);
      const isSingleSessFreq = p.hdFrequency === '1 kali dalam satu minggu' || p.hdFrequency === '1 kali / 2 minggu';

      // Bersihkan catatan dailyRecords usang yang jatuh pada tanggal di luar jadwal HD bulan target
      let dailyRecords = p.dailyRecords;
      let removedStaleSheetMarks = false;
      if (dailyRecords && Object.keys(dailyRecords).length > 0) {
        let dailyChanged = false;
        const nextDaily: Record<number, typeof dailyRecords[number]> = { ...dailyRecords };

        for (const [dateStr, rec] of Object.entries(dailyRecords)) {
          const dNum = parseInt(dateStr, 10);
          const dayInfo = monthInfo.days[dNum - 1];
          if (!dayInfo) {
            delete nextDaily[dNum];
            dailyChanged = true;
            continue;
          }
          const isRoutine = isDateInHDDay(
            dayInfo.dayOfWeek,
            p.scheduleDay,
            p.singleDay,
            p.hdFrequency,
            dayInfo.dateString,
            p.lastHdDate
          );
          if (!isRoutine && isStaleNonRoutineRecord(rec)) {
            if (
              rec.administeredAt === 'Tercatat di Google Sheets' ||
              rec.notes === 'Ditunda di Google Sheets' ||
              rec.notes === 'Dibatalkan di Google Sheets'
            ) {
              removedStaleSheetMarks = true;
            }
            delete nextDaily[dNum];
            dailyChanged = true;
          }
        }

        // Bersihkan status 'Belum' pada pertemuan pertama pasien 2x/minggu (sesi Cek Hb)
        if (sessions.length >= 2 && !isSingleSessFreq) {
          const firstSessionDate = sessions[0].dateNumber;
          if (nextDaily[firstSessionDate]?.status === 'Belum' && !nextDaily[firstSessionDate]?.postponedFromDate && !nextDaily[firstSessionDate]?.customCellText) {
            delete nextDaily[firstSessionDate];
            dailyChanged = true;
          }
        }

        if (dailyChanged) {
          dailyRecords = nextDaily;
        }
      }

      // Sinkronisasi rekomendasi klinis dengan nilai Hb efektif bulan berjalan
      let recommendation = p.recommendation;
      if (normalizedHb > 0) {
        const expectedReco = calculateClinicalRecommendation(normalizedHb, p.hdFrequency);
        if (
          !recommendation ||
          recommendation.category !== expectedReco.category ||
          (p.hdFrequency === '1 kali / 2 minggu' &&
            expectedReco.category === 'EPO_4X_2000' &&
            (recommendation.totalEpoVials !== 4 || recommendation.totalEpoIu !== 8000))
        ) {
          recommendation = expectedReco;
        }
      } else if (
        p.hdFrequency === '1 kali / 2 minggu' &&
        recommendation?.category === 'EPO_4X_2000' &&
        (recommendation.totalEpoVials !== 4 || recommendation.totalEpoIu !== 8000)
      ) {
        recommendation = calculateClinicalRecommendation(normalizedHb, p.hdFrequency);
      }

      if (
        dailyRecords &&
        Object.keys(dailyRecords).length > 0 &&
        (recommendation?.category === 'TRANSFUSI_2_RAWAT_INAP' ||
          recommendation?.category === 'TRANSFUSI_1_KANTONG' ||
          recommendation?.category === 'HOLD_EVALUASI' ||
          recommendation?.category === 'MENUNGGU_HASIL_LAB')
      ) {
        const cleanedDaily = { ...dailyRecords };
        let cleanedChanged = false;
        for (const [dKey, rec] of Object.entries(cleanedDaily)) {
          if (
            rec &&
            rec.status === 'Belum' &&
            !rec.customCellText &&
            !rec.isHbUpdateDate &&
            !(typeof rec.updatedHbValue === 'number' && rec.updatedHbValue > 0) &&
            !rec.postponedFromDate &&
            !rec.rescheduledFromDate &&
            !rec.rescheduledToDate
          ) {
            delete cleanedDaily[parseInt(dKey, 10)];
            cleanedChanged = true;
          }
        }
        if (cleanedChanged) {
          dailyRecords = cleanedDaily;
        }
      }

      let weeks = p.weeks;
      const hasInvalidWeekPlannedDate = Boolean(
        weeks &&
        (['week1', 'week2', 'week3', 'week4'] as const).some((wKey) => {
          const pd = weeks[wKey]?.plannedDate;
          if (!pd || !/^\d{4}-\d{2}-\d{2}$/.test(pd)) return false;
          if (!pd.startsWith(targetMonth)) return true;
          const dNum = parseInt(pd.slice(8, 10), 10);
          const dayInfo = monthInfo.days[dNum - 1];
          if (!dayInfo) return true;
          return !isDateInHDDay(
            dayInfo.dayOfWeek,
            p.scheduleDay,
            p.singleDay,
            p.hdFrequency,
            dayInfo.dateString,
            p.lastHdDate
          );
        })
      );
      if ((removedStaleSheetMarks || hasInvalidWeekPlannedDate) && weeks) {
        const defaultWeeks = generateDefaultWeeks(
          recommendation?.category || 'MENUNGGU_HASIL_LAB',
          targetMonth,
          p.hdFrequency,
          p.scheduleDay,
          p.singleDay,
          p.lastHdDate
        );
        const rebuiltWeeks: PatientRecord['weeks'] = { ...defaultWeeks };
        (['week1', 'week2', 'week3', 'week4'] as const).forEach((wKey) => {
          const existingW = weeks[wKey];
          if (!existingW) return;
          const isStaleWeek =
            existingW.administeredAt === 'Tercatat di Google Sheets' ||
            existingW.notes === 'Ditunda di Google Sheets';
          if (!isStaleWeek && (existingW.status === 'Diberikan' || existingW.status === 'Tunda' || existingW.status === 'Batal')) {
            rebuiltWeeks[wKey] = {
              ...rebuiltWeeks[wKey],
              status: existingW.status,
              administeredAt: existingW.administeredAt,
              administeredBy: existingW.administeredBy,
              doseIU: existingW.doseIU || rebuiltWeeks[wKey].doseIU,
              notes: existingW.notes,
            };
          }
        });
        weeks = rebuiltWeeks;
      }

      if (recommendation?.category === 'EPO_1X_2000') {
        const targetHdDate = isSingleSessFreq ? firstHdDate : secondHdDate;
        if (weeks) {
          const w2Status = weeks.week2?.status;
          const w3Status = weeks.week3?.status;
          const w4Status = weeks.week4?.status;
          if (
            (w2Status === 'Belum' || (weeks.week2?.doseIU && weeks.week2.doseIU > 0)) ||
            (w3Status === 'Belum' || (weeks.week3?.doseIU && weeks.week3.doseIU > 0)) ||
            (w4Status === 'Belum' || (weeks.week4?.doseIU && weeks.week4.doseIU > 0)) ||
            (targetHdDate && weeks.week1?.plannedDate !== targetHdDate.dateString)
          ) {
            weeks = {
              ...weeks,
              week1: {
                weekNumber: 1,
                status: weeks.week1?.status || 'Belum',
                doseIU: 2000,
                plannedDate: targetHdDate ? targetHdDate.dateString : weeks.week1?.plannedDate,
                notes: isSingleSessFreq
                  ? 'Pemberian EPO Pemeliharaan dimulai dari sesi awal HD di bulan terkait'
                  : 'Otomatis dijadwalkan pada pertemuan HD kedua di bulan terkait',
              },
              week2: w2Status === 'Diberikan' ? weeks.week2 : { weekNumber: 2, status: 'Tidak Ada Jadwal', doseIU: 0 },
              week3: w3Status === 'Diberikan' ? weeks.week3 : { weekNumber: 3, status: 'Tidak Ada Jadwal', doseIU: 0 },
              week4: w4Status === 'Diberikan' ? weeks.week4 : { weekNumber: 4, status: 'Tidak Ada Jadwal', doseIU: 0 },
            };
          }
        }

        if (dailyRecords) {
          const hasGiven = Object.values(dailyRecords).some((r) => r.status === 'Diberikan');
          const belumKeys = Object.entries(dailyRecords)
            .filter(([_, r]) => r.status === 'Belum' && !r.postponedFromDate)
            .map(([k]) => parseInt(k, 10));

          if (hasGiven && belumKeys.length > 0) {
            const newDaily = { ...dailyRecords };
            belumKeys.forEach((k) => delete newDaily[k]);
            dailyRecords = newDaily;
          } else if (belumKeys.length > 1) {
            const newDaily = { ...dailyRecords };
            belumKeys.slice(1).forEach((k) => delete newDaily[k]);
            dailyRecords = newDaily;
          }
        }
      } else if (recommendation?.category === 'EPO_4X_2000') {
        if (p.hdFrequency === '1 kali / 2 minggu') {
          const firstSession = sessions[0] || null;
          const secondSession = sessions.length >= 2 ? sessions[1] : null;
          if (weeks && firstSession) {
            const firstWeekNum = firstSession.dateNumber <= 7 ? 1 : 2;
            const secondWeekNum = (secondSession && secondSession.dateNumber <= 21) ? 3 : 4;
            const w1Key = `week${firstWeekNum}` as 'week1' | 'week2';
            const w2Key = `week${secondWeekNum}` as 'week3' | 'week4';
            const shouldSyncBiweeklyWeeks =
              weeks[w1Key]?.plannedDate !== firstSession.dateString ||
              (weeks[w1Key]?.status !== 'Diberikan' && weeks[w1Key]?.doseIU !== 4000) ||
              (Boolean(secondSession) && weeks[w2Key]?.status !== 'Diberikan' && weeks[w2Key]?.doseIU !== 4000);
            if (shouldSyncBiweeklyWeeks) {
              const newWeeks: PatientRecord['weeks'] = {
                week1: { weekNumber: 1, status: 'Tidak Ada Jadwal', doseIU: 0 },
                week2: { weekNumber: 2, status: 'Tidak Ada Jadwal', doseIU: 0 },
                week3: { weekNumber: 3, status: 'Tidak Ada Jadwal', doseIU: 0 },
                week4: { weekNumber: 4, status: 'Tidak Ada Jadwal', doseIU: 0 },
              };
              newWeeks[w1Key] = {
                weekNumber: firstWeekNum as 1 | 2,
                plannedDate: firstSession.dateString,
                status: weeks[w1Key]?.status || 'Belum',
                doseIU: weeks[w1Key]?.status === 'Diberikan' ? (weeks[w1Key]?.doseIU || 4000) : 4000,
                administeredAt: weeks[w1Key]?.administeredAt,
                administeredBy: weeks[w1Key]?.administeredBy,
                notes: weeks[w1Key]?.notes || 'Terjadwal EPO Sesi Awal HD 4000 IU / 2 vial (1x/2 Minggu)',
              };
              if (secondSession) {
                newWeeks[w2Key] = {
                  weekNumber: secondWeekNum as 3 | 4,
                  plannedDate: secondSession.dateString,
                  status: weeks[w2Key]?.status || 'Belum',
                  doseIU: weeks[w2Key]?.status === 'Diberikan' ? (weeks[w2Key]?.doseIU || 4000) : 4000,
                  administeredAt: weeks[w2Key]?.administeredAt,
                  administeredBy: weeks[w2Key]?.administeredBy,
                  notes: weeks[w2Key]?.notes || 'Terjadwal EPO Sesi HD Kedua 4000 IU / 2 vial (1x/2 Minggu)',
                };
              }
              weeks = newWeeks;
            }
          }
        } else if (p.hdFrequency === '1 kali dalam satu minggu') {
          const firstSession = sessions[0] || null;
          if (weeks && firstSession && weeks.week1?.plannedDate !== firstSession.dateString && weeks.week1?.status !== 'Diberikan') {
            weeks = {
              ...weeks,
              week1: {
                ...weeks.week1,
                plannedDate: firstSession.dateString,
                notes: 'Pemberian EPO Sesi Awal HD (HD 1x/Minggu)',
              }
            };
          }
        } else if (weeks && secondHdDate && weeks.week1?.plannedDate !== secondHdDate.dateString && weeks.week1?.status !== 'Diberikan') {
          weeks = {
            ...weeks,
            week1: {
              ...weeks.week1,
              plannedDate: secondHdDate.dateString,
              notes: 'Otomatis dijadwalkan pada pertemuan HD kedua di bulan terkait',
            }
          };
        }
      }

      return {
        ...p,
        id: currentId,
        hbValue: normalizedHb,
        monthPeriod: targetMonth,
        clinicalNotes: note,
        isSelectiveHb: isSelective,
        labSchedule,
        recommendation,
        weeks,
        dailyRecords: dailyRecords || {},
      };
    });

  return sortPatientsAlphabetically(normalized);
};

export default function App() {
  // Current Month: format YYYY-MM (Kalender Indonesia WIB)
  const currentRealMonth = getNowInIndonesianTime().yearMonth;
  const [selectedMonth, setSelectedMonth] = useState<string>(currentRealMonth);
  const isPastMonth = selectedMonth < currentRealMonth;
  const [isPastMonthUnlocked, setIsPastMonthUnlocked] = useState(false);

  // Patient Records & Mode Penjadwalan per Bulan (100% dari Supabase)
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [monthScheduleModes, setMonthScheduleModes] = useState<Record<string, LabScheduleScope>>({});

  // Modals state
  const [isPatientModalOpen, setIsPatientModalOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<PatientRecord | null>(null);
  const [isBulkImportModalOpen, setIsBulkImportModalOpen] = useState(false);
  const [isMonthlyHbModalOpen, setIsMonthlyHbModalOpen] = useState(false);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [isCalculatorModalOpen, setIsCalculatorModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isEpoSchedulePrintModalOpen, setIsEpoSchedulePrintModalOpen] = useState(false);
  const [isLabScheduleModalOpen, setIsLabScheduleModalOpen] = useState(false);
  const [isExportExcelModalOpen, setIsExportExcelModalOpen] = useState(false);
  const [isWorkflowGuideOpen, setIsWorkflowGuideOpen] = useState(false);
  const [isAnnualHbModalOpen, setIsAnnualHbModalOpen] = useState(false);
  const [exportExcelTarget, setExportExcelTarget] = useState<HDDaySchedule | 'ALL'>('ALL');
  const [activeSheetTab, setActiveSheetTab] = useState<HDDaySchedule | 'ALL'>(() => getActiveHDDaySchedule());

  // Syncing status & notifications
  const [isSyncing, setIsSyncing] = useState(true);
  const [supabaseStatus, setSupabaseStatus] = useState<SupabaseStatusResponse | null>(null);
  const [toastNotification, setToastNotification] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const handleModeChange = (month: string, mode: LabScheduleScope) => {
    setMonthScheduleModes((prev) => ({ ...prev, [month]: mode }));
  };

  const refreshSupabaseStatus = async () => {
    const status = await fetchSupabaseStatus();
    if (status) {
      setSupabaseStatus(status);
      if (Array.isArray(status.months)) {
        const modesMap: Record<string, LabScheduleScope> = {};
        status.months.forEach((m) => {
          if (m.labScheduleMode === 'SELURUH' || m.labScheduleMode === 'PILIHAN') {
            modesMap[m.monthPeriod] = m.labScheduleMode;
          }
        });
        if (Object.keys(modesMap).length > 0) {
          setMonthScheduleModes((prev) => ({ ...prev, ...modesMap }));
        }
      }
    }
  };

  useEffect(() => {
    if (toastNotification) {
      const timer = setTimeout(() => {
        setToastNotification(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [toastNotification]);

  const selectedMonthRef = useRef(selectedMonth);
  useEffect(() => {
    selectedMonthRef.current = selectedMonth;
  }, [selectedMonth]);

  const patientsRef = useRef<PatientRecord[]>(patients);
  patientsRef.current = patients;
  const hydratedMonthsRef = useRef<Set<string>>(new Set());
  const mutationVersionRef = useRef(0);

  useEffect(() => {
    if (!hydratedMonthsRef.current.has(selectedMonth)) return;
    setCachedMonthForSupabase(
      selectedMonth,
      patients,
      monthScheduleModes[selectedMonth] ?? null,
      supabaseStatus?.projectId
    );
  }, [patients, selectedMonth, monthScheduleModes, supabaseStatus?.projectId]);

  const trackSupabaseWrite = (promise: Promise<SupabaseWriteResult>) => {
    mutationVersionRef.current += 1;
    void promise.then((res) => {
      if (res && !res.ok && res.configured && res.schemaReady && res.error) {
        setToastNotification({
          type: 'error',
          message: res.error,
        });
      }
    });
  };

  const applyBaselineSupabaseStatus = (info: {
    configured: boolean;
    schemaReady: boolean;
    projectId: string;
    error?: string;
  }) => {
    setSupabaseStatus((prev) => {
      if (
        prev &&
        prev.configured === info.configured &&
        prev.schemaReady === info.schemaReady &&
        prev.totalRows > 0
      ) {
        return prev;
      }
      return {
        ok: info.configured && info.schemaReady,
        projectId: info.projectId || prev?.projectId || '',
        supabaseUrl: prev?.supabaseUrl || '',
        configured: info.configured,
        schemaReady: info.schemaReady,
        totalRows: prev?.totalRows || 0,
        months: prev?.months || [],
        error: info.error,
      };
    });
  };

  // Penarikan Data Otomatis dari Supabase (Dengan Cache Instan + Revalidasi Latar Belakang)
  const loadMonthFromSupabase = async (
    targetMonth: string,
    options?: { force?: boolean }
  ) => {
    const force = Boolean(options?.force);
    const cached = !force ? getCachedMonthFromSupabase(targetMonth) : null;
    const startMutVer = mutationVersionRef.current;

    if (cached && cached.configured && cached.schemaReady && cached.patients.length > 0) {
      hydratedMonthsRef.current.add(targetMonth);
      if (cached.labScheduleMode) {
        handleModeChange(targetMonth, cached.labScheduleMode);
      }
      setPatients(normalizePatientsForMonth(cached.patients, targetMonth));
      applyBaselineSupabaseStatus({
        configured: true,
        schemaReady: true,
        projectId: cached.projectId,
      });
      setIsSyncing(false);
    } else {
      setIsSyncing(true);
    }

    try {
      const supaRes = await fetchMonthFromSupabase(targetMonth, { force: true });
      if (selectedMonthRef.current !== targetMonth) return;

      if (!supaRes) return;

      applyBaselineSupabaseStatus({
        configured: supaRes.configured,
        schemaReady: supaRes.schemaReady,
        projectId: supaRes.projectId,
        error: supaRes.error,
      });

      if (!supaRes.configured || !supaRes.schemaReady) {
        void refreshSupabaseStatus();
      }

      if (supaRes.configured && supaRes.schemaReady) {
        if (mutationVersionRef.current === startMutVer || !cached) {
          hydratedMonthsRef.current.add(targetMonth);
          if (supaRes.labScheduleMode) {
            handleModeChange(targetMonth, supaRes.labScheduleMode);
          }
          if (supaRes.patients.length > 0) {
            const unique = normalizePatientsForMonth(supaRes.patients, targetMonth);
            setPatients(unique);
          } else if (!cached) {
            setPatients([]);
          }
        }
        const prevMonth = getPreviousYearMonth(targetMonth);
        setTimeout(() => {
          prefetchMonthFromSupabase(prevMonth);
        }, 350);
      } else if (supaRes.error) {
        setToastNotification({
          type: 'error',
          message: supaRes.error,
        });
      }
    } finally {
      if (selectedMonthRef.current === targetMonth) {
        setIsSyncing(false);
      }
    }
  };

  useEffect(() => {
    void loadMonthFromSupabase(selectedMonth);
  }, []);

  // Add or Edit Patient
  const handleSavePatient = (patientData: Partial<PatientRecord>) => {
    if (editingPatient) {
      // Update existing
      const updated = normalizePatientsForMonth(patientsRef.current.map((p) => {
        const isMatch = p.id === editingPatient.id || (
          Boolean(p.noRm && editingPatient.noRm) && 
          p.noRm.toLowerCase().trim() === editingPatient.noRm.toLowerCase().trim()
        );
        if (!isMatch) return p;
        const merged: PatientRecord = {
          ...p,
          ...patientData,
          id: p.id,
          dailyRecords: patientData.dailyRecords !== undefined ? patientData.dailyRecords : (p.dailyRecords || {}),
          updatedAt: new Date().toISOString(),
        };
        return merged;
      }), selectedMonth);

      setPatients(updated);

      const savedTarget = updated.find((p) => (
        p.id === editingPatient.id || (
          Boolean(p.noRm && editingPatient.noRm) && 
          p.noRm.toLowerCase().trim() === editingPatient.noRm.toLowerCase().trim()
        )
      ));
      if (savedTarget) {
        trackSupabaseWrite(upsertPatientToSupabase(selectedMonth, savedTarget, true));
      }

      setToastNotification({
        type: 'success',
        message: `Perubahan data pasien ${patientData.name || editingPatient.name} berhasil disimpan ke Supabase.`,
      });
    } else {
      // Create new
      const newPatient: PatientRecord = {
        id: `pat-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        noRm: patientData.noRm || `RM-${Math.floor(10000 + Math.random() * 90000)}`,
        name: patientData.name || 'Pasien Baru',
        age: patientData.age,
        gender: patientData.gender || 'L',
        patientStatus: patientData.patientStatus || 'Aktif',
        statusDate: patientData.statusDate,
        statusNotes: patientData.statusNotes,
        hdFrequency: patientData.hdFrequency || '2 kali dalam satu minggu',
        singleDay: patientData.singleDay,
        lastHdDate: patientData.lastHdDate,
        scheduleDay: patientData.scheduleDay || 'Senin - Kamis',
        scheduleShift: patientData.scheduleShift || 'Shift 1 (Pagi)',
        hbValue: typeof patientData.hbValue === 'number' ? patientData.hbValue : 0,
        hbDate: patientData.hbDate || getFirstHDDateOfMonth(selectedMonth, patientData.scheduleDay || 'Senin - Kamis', patientData.singleDay, patientData.hdFrequency, patientData.lastHdDate).dateString,
        monthPeriod: selectedMonth,
        recommendation: patientData.recommendation!,
        weeks: patientData.weeks!,
        dailyRecords: patientData.dailyRecords || {},
        overallStatus: patientData.overallStatus || 'Berjalan',
        clinicalNotes: patientData.clinicalNotes,
        doctorInCharge: patientData.doctorInCharge || 'dr. Sp.PD-KGH',
        updatedAt: new Date().toISOString(),
      };
      const updated = sortPatientsAlphabetically([...patientsRef.current, newPatient]);
      setPatients(updated);

      trackSupabaseWrite(upsertPatientToSupabase(selectedMonth, newPatient, false));

      // Pindahkan sheet tab aktif ke jadwal pasien baru agar langsung terlihat otomatis urut abjad
      if (newPatient.scheduleDay) {
        setActiveSheetTab(newPatient.scheduleDay);
      }

      setToastNotification({
        type: 'success',
        message: `Pasien baru ${newPatient.name} berhasil disimpan ke Supabase di jadwal ${newPatient.scheduleDay}.`,
      });
    }
    setEditingPatient(null);
  };

  // Navigasi & Sinkronisasi Perpindahan Bulan (Cache Instan + Revalidasi Supabase):
  const handleMonthChange = async (newMonth: string) => {
    setIsPastMonthUnlocked(false);
    setSelectedMonth(newMonth);
    selectedMonthRef.current = newMonth;

    const cached = getCachedMonthFromSupabase(newMonth);
    const startMutVer = mutationVersionRef.current;

    if (cached && cached.configured && cached.schemaReady && cached.patients.length > 0) {
      hydratedMonthsRef.current.add(newMonth);
      if (cached.labScheduleMode) {
        handleModeChange(newMonth, cached.labScheduleMode);
      }
      setPatients(normalizePatientsForMonth(cached.patients, newMonth));
      setIsSyncing(false);

      // Revalidasi diam-diam di latar belakang agar data tetap mutakhir
      void fetchMonthFromSupabase(newMonth, { force: true }).then((freshRes) => {
        if (
          selectedMonthRef.current !== newMonth ||
          mutationVersionRef.current !== startMutVer ||
          !freshRes?.configured ||
          !freshRes.schemaReady
        ) {
          return;
        }
        if (freshRes.labScheduleMode) {
          handleModeChange(newMonth, freshRes.labScheduleMode);
        }
        if (freshRes.patients.length > 0) {
          setPatients(normalizePatientsForMonth(freshRes.patients, newMonth));
        }
      });

      const prevOfNew = getPreviousYearMonth(newMonth);
      setTimeout(() => prefetchMonthFromSupabase(prevOfNew), 300);
      return;
    }

    setIsSyncing(true);

    try {
      const supaRes = await fetchMonthFromSupabase(newMonth);
      if (selectedMonthRef.current !== newMonth) return;

      if (!supaRes?.configured || !supaRes.schemaReady) {
        if (supaRes?.error) {
          setToastNotification({ type: 'error', message: supaRes.error });
        }
        return;
      }

      if (supaRes.labScheduleMode) {
        handleModeChange(newMonth, supaRes.labScheduleMode);
      }

      if (supaRes.patients.length > 0) {
        hydratedMonthsRef.current.add(newMonth);
        const unique = normalizePatientsForMonth(supaRes.patients, newMonth);
        setPatients(unique);
        const prevOfNew = getPreviousYearMonth(newMonth);
        setTimeout(() => prefetchMonthFromSupabase(prevOfNew), 300);
        return;
      }

      // Jika newMonth belum ada data di Supabase, ambil acuan dari bulan sebelumnya (cek cache dulu)
      const prevMonthStr = getPreviousYearMonth(newMonth);
      const prevSupaRes =
        getCachedMonthFromSupabase(prevMonthStr) || (await fetchMonthFromSupabase(prevMonthStr));
      if (selectedMonthRef.current !== newMonth) return;

      const scope: LabScheduleScope = supaRes.labScheduleMode || monthScheduleModes[newMonth] || 'PILIHAN';
      const baseRoster = (prevSupaRes?.patients && prevSupaRes.patients.length > 0)
        ? prevSupaRes.patients
        : patientsRef.current;

      if (baseRoster.length === 0) {
        setPatients([]);
        return;
      }

      const prevMonthByRm = new Map<string, number>();
      const prevMonthById = new Map<string, number>();
      const prevMonthByName = new Map<string, number>();
      const hasPrevMonthData = Boolean(prevSupaRes?.patients && prevSupaRes.patients.length > 0);
      if (prevSupaRes?.patients) {
        prevSupaRes.patients.forEach((pp) => {
          const effPrev =
            typeof pp.hbValue === 'number' && pp.hbValue > 0
              ? pp.hbValue
              : pp.labSchedule?.status === 'Selesai' &&
                typeof pp.labSchedule.resultHb === 'number' &&
                pp.labSchedule.resultHb > 0
              ? pp.labSchedule.resultHb
              : 0;
          const rmKey = (pp.noRm || '').toLowerCase().trim();
          const idKey = (pp.id || '').toLowerCase().trim();
          const nameKey = (pp.name || '').replace(/\s+/g, ' ').toLowerCase().trim();
          if (rmKey && rmKey !== '-') prevMonthByRm.set(rmKey, effPrev);
          if (idKey) prevMonthById.set(idKey, effPrev);
          if (nameKey) prevMonthByName.set(nameKey, effPrev);
        });
      }

      const generated: PatientRecord[] = baseRoster.map((p) => {
        const targetFirstDate = getFirstHDDateOfMonth(
          newMonth,
          p.scheduleDay,
          p.singleDay,
          p.hdFrequency,
          p.lastHdDate
        ).dateString;

        const rmKey = (p.noRm || '').toLowerCase().trim();
        const idKey = (p.id || '').toLowerCase().trim();
        const nameKey = (p.name || '').replace(/\s+/g, ' ').toLowerCase().trim();
        const matchedPrev =
          (rmKey && rmKey !== '-' && prevMonthByRm.has(rmKey) ? prevMonthByRm.get(rmKey) : undefined) ??
          (idKey && prevMonthById.has(idKey) ? prevMonthById.get(idKey) : undefined) ??
          (nameKey && prevMonthByName.has(nameKey) ? prevMonthByName.get(nameKey) : undefined);

        let priorHb = 0;
        if (matchedPrev !== undefined) {
          priorHb = matchedPrev;
        } else if (!hasPrevMonthData && p.monthPeriod === prevMonthStr) {
          priorHb = typeof p.hbValue === 'number' && p.hbValue > 0 ? p.hbValue : 0;
        } else if (!hasPrevMonthData && typeof p.prevHbValue === 'number' && p.prevHbValue > 0) {
          priorHb = p.prevHbValue;
        }

        const isCandidate = (priorHb > 0 && priorHb < 9.0) || isSelectiveHbCandidate({ ...p, prevHbValue: priorHb });

        if (scope === 'SELURUH') {
          const reco = calculateClinicalRecommendation(0, p.hdFrequency);
          const weeks = generateDefaultWeeks('MENUNGGU_HASIL_LAB', newMonth, p.hdFrequency, p.scheduleDay, p.singleDay, p.lastHdDate);
          return {
            ...p,
            hbValue: 0,
            prevHbValue: priorHb,
            hbDate: targetFirstDate,
            monthPeriod: newMonth,
            recommendation: reco,
            overallStatus: 'Menunggu',
            weeks,
            dailyRecords: {},
            labSchedule: {
              scheduledDate: targetFirstDate,
              testType: 'Rutin Hb (Evaluasi EPO)',
              status: 'Terjadwal',
              notes: 'Evaluasi rutin awal bulan (Cek Hb Seluruh Pasien)',
              isSelectiveHb: false,
            },
            updatedAt: new Date().toISOString(),
          };
        } else {
          if (priorHb >= 9.0 && !isCandidate) {
            const reco = calculateClinicalRecommendation(priorHb, p.hdFrequency);
            const weeks = generateDefaultWeeks(reco.category, newMonth, p.hdFrequency, p.scheduleDay, p.singleDay, p.lastHdDate);
            return {
              ...p,
              hbValue: priorHb,
              prevHbValue: priorHb,
              hbDate: targetFirstDate,
              monthPeriod: newMonth,
              recommendation: reco,
              overallStatus: reco.category === 'TRANSFUSI_2_RAWAT_INAP' ? 'Perlu Perhatian' : 'Berjalan',
              weeks,
              dailyRecords: {},
              labSchedule: {
                scheduledDate: '',
                testType: 'Rutin Hb (Evaluasi EPO)',
                status: 'Tidak Ada Jadwal',
                notes: `Tidak dijadwalkan Cek Hb bulan depan (Hb acuan ${priorHb.toFixed(1)} g/dL)`,
                isSelectiveHb: false,
              },
              updatedAt: new Date().toISOString(),
            };
          } else {
            const reco = calculateClinicalRecommendation(0, p.hdFrequency);
            const weeks = generateDefaultWeeks('MENUNGGU_HASIL_LAB', newMonth, p.hdFrequency, p.scheduleDay, p.singleDay, p.lastHdDate);
            return {
              ...p,
              hbValue: 0,
              prevHbValue: priorHb,
              hbDate: targetFirstDate,
              monthPeriod: newMonth,
              recommendation: reco,
              overallStatus: 'Menunggu',
              weeks,
              dailyRecords: {},
              labSchedule: {
                scheduledDate: targetFirstDate,
                testType: 'Cek Hb Pilihan (Hb ≤ 8.9)',
                status: 'Terjadwal',
                notes: `⭐ Cek Hb Pilihan: Evaluasi anemia (Hb acuan ${priorHb > 0 ? priorHb.toFixed(1) : '≤ 8.9'} g/dL)`,
                isSelectiveHb: true,
                selectiveReason: `Nilai Hb acuan ≤ 8.9 g/dL (${priorHb > 0 ? priorHb.toFixed(1) : '≤ 8.9'})`,
              },
              updatedAt: new Date().toISOString(),
            };
          }
        }
      });

      hydratedMonthsRef.current.add(newMonth);
      const sortedGenerated = normalizePatientsForMonth(generated, newMonth);
      setPatients(sortedGenerated);
      trackSupabaseWrite(syncMonthToSupabase(newMonth, sortedGenerated, 'upsert', scope));
    } finally {
      if (selectedMonthRef.current === newMonth) {
        setIsSyncing(false);
      }
    }
  };

  // Delete Patient
  const handleDeletePatient = (patientId: string) => {
    const target = patientsRef.current.find((p) => p.id === patientId);
    const confirmed = window.confirm(
      `Apakah Anda yakin ingin menghapus data pasien ${target?.name || 'ini'} dari jadwal alokasi?`
    );
    if (!confirmed) return;

    const remainingList = patientsRef.current.filter((p) => p.id !== patientId);
    setPatients(remainingList);
    trackSupabaseWrite(deletePatientFromSupabase(patientId, selectedMonth));
    setToastNotification({
      type: 'info',
      message: `Pasien ${target?.name || ''} telah dihapus dari Supabase.`,
    });
  };

  // Update Week Status (M1, M2, M3, M4)
  const handleUpdateWeekStatus = (
    patientId: string,
    weekKey: 'week1' | 'week2' | 'week3' | 'week4',
    newStatus: DoseStatus,
    nurseName?: string
  ) => {
    let changedPatient: PatientRecord | null = null;
    const updatedList = patientsRef.current.map((patient) => {
      if (patient.id !== patientId) return patient;

      const currentWeek = patient.weeks[weekKey];
      const updatedWeek = {
        ...currentWeek,
        status: newStatus,
        administeredAt: newStatus === 'Diberikan' 
          ? new Date().toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })
          : undefined,
        administeredBy: newStatus === 'Diberikan' ? (nurseName || 'Perawat HD') : undefined,
      };

      const updatedWeeks = {
        ...patient.weeks,
        [weekKey]: updatedWeek,
      };

      // Recalculate overall status
      const allActiveWeeks = ['week1', 'week2', 'week3', 'week4'].filter(
        (k) => (updatedWeeks as any)[k].status !== 'Tidak Ada Jadwal'
      );
      const allDone = allActiveWeeks.every(
        (k) => (updatedWeeks as any)[k].status === 'Diberikan'
      );

      let overallStatus = patient.overallStatus;
      if (patient.recommendation.category === 'TRANSFUSI_2_RAWAT_INAP') {
        overallStatus = 'Perlu Perhatian';
      } else if (allDone && allActiveWeeks.length > 0) {
        overallStatus = 'Selesai';
      } else {
        overallStatus = 'Berjalan';
      }

      changedPatient = {
        ...patient,
        weeks: updatedWeeks,
        overallStatus,
        updatedAt: new Date().toISOString(),
      };
      return changedPatient;
    });

    setPatients(updatedList);
    if (changedPatient) {
      trackSupabaseWrite(upsertPatientToSupabase(selectedMonth, changedPatient));
    }
  };

  // Update Date-level action (Injeksi Diberikan, Tunda ke Hari Kedua, Ubah Sel Kustom, Reset, dll)
  const handleUpdateDateAction = (
    patientId: string,
    dateNumber: number,
    newStatus: DoseStatus,
    nurseName?: string,
    notes?: string,
    customCellText?: string,
    doseIU?: number
  ) => {
    const updatedList = patientsRef.current.map((patient) => {
      if (patient.id !== patientId) return patient;

      const monthInfo = getMonthDaysInfo(selectedMonth);
        const dayInfo = monthInfo.days[dateNumber - 1];
        if (!dayInfo) return patient;

        const isOnceWeekly = patient.hdFrequency === '1 kali dalam satu minggu';
        const { isPrimary, pairedDate } = getPairedHDDate(
          dateNumber,
          dayInfo.dayOfWeek,
          patient.scheduleDay,
          monthInfo.daysInMonth,
          patient.hdFrequency,
          patient.singleDay
        );

        const sessions = getPatientMonthHDSessions(patient, monthInfo);
        const currIdx = sessions.findIndex((s) => s.dateNumber === dateNumber);
        const nextSession = currIdx >= 0 && currIdx < sessions.length - 1 ? sessions[currIdx + 1] : null;
        const targetNextDate = nextSession ? nextSession.dateNumber : pairedDate;

        const currentRecords = { ...(patient.dailyRecords || {}) };

        if (customCellText !== undefined) {
          const nowStr = new Date().toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' });
          const isGiven = customCellText === '✅' || newStatus === 'Diberikan';
          const parsedFromNote = notes?.match(/pengalihan\s+dari\s+(?:penundaan\s+)?tgl\s+(\d+)/i)?.[1];
          const explicitFromDate =
            currentRecords[dateNumber]?.postponedFromDate ||
            (parsedFromNote ? parseInt(parsedFromNote, 10) : undefined);

          const resolvedCustomDose =
            doseIU !== undefined
              ? doseIU
              : isNonEpoCellText(customCellText)
              ? 0
              : customCellText === '4000'
              ? 4000
              : 2000;

          currentRecords[dateNumber] = {
            ...(currentRecords[dateNumber] || {}),
            status: isGiven ? 'Diberikan' : newStatus,
            customCellText: customCellText || undefined,
            doseIU: resolvedCustomDose,
            administeredAt: isGiven ? nowStr : undefined,
            administeredBy: isGiven ? (nurseName || DEFAULT_NURSE_NAME) : undefined,
            ...(newStatus === 'Tunda' && targetNextDate ? { postponedToDate: targetNextDate } : {}),
            ...(isGiven && explicitFromDate ? { postponedFromDate: explicitFromDate } : {}),
            notes: notes || undefined,
          };

          if (newStatus === 'Tunda' && targetNextDate) {
            const existingNext = currentRecords[targetNextDate];
            currentRecords[targetNextDate] = {
              ...(existingNext || {}),
              status: existingNext?.status === 'Diberikan' ? 'Diberikan' : existingNext?.status || 'Belum',
              doseIU:
                existingNext?.status === 'Diberikan'
                  ? existingNext.doseIU
                  : resolvedCustomDose,
              postponedFromDate: dateNumber,
              notes:
                existingNext?.notes ||
                `Jadwal Pengganti (${resolvedCustomDose} IU) dari penundaan tgl ${dateNumber}`,
            };
          }

          setToastNotification({
            type: 'success',
            message: `Isi sel tgl ${dateNumber} diubah menjadi "${customCellText}". Seluruh terapi sebelumnya tetap tersimpan utuh!`,
          });
        } else if (newStatus === 'Tunda') {
          const activeModeForPostpone = monthScheduleModes[selectedMonth];
          const recoForPostpone = getEffectivePatientRecommendation(patient, selectedMonth, activeModeForPostpone);
          const defaultPostponeDose =
            patient.hdFrequency === '1 kali / 2 minggu' && recoForPostpone.category === 'EPO_4X_2000'
              ? 4000
              : 2000;
          const postponedDose =
            doseIU !== undefined
              ? doseIU
              : currentRecords[dateNumber]?.doseIU ?? defaultPostponeDose;
          if (targetNextDate) {
            const isBiweekly = patient.hdFrequency === '1 kali / 2 minggu';
            const defaultNote = isBiweekly
              ? `Ditunda tgl ${dateNumber}, dialihkan ke sesi HD 14 hari berikutnya tgl ${targetNextDate}`
              : `Ditunda tgl ${dateNumber}, dialihkan ke sesi HD berikutnya tgl ${targetNextDate}`;
            currentRecords[dateNumber] = {
              status: 'Tunda',
              doseIU: postponedDose,
              postponedToDate: targetNextDate,
              notes: notes || defaultNote,
            };
            const existingNext = currentRecords[targetNextDate];
            currentRecords[targetNextDate] = {
              ...(existingNext || {}),
              status: existingNext?.status === 'Diberikan' ? 'Diberikan' : 'Belum',
              doseIU: existingNext?.status === 'Diberikan' ? existingNext.doseIU : postponedDose,
              postponedFromDate: dateNumber,
              notes:
                existingNext?.status === 'Diberikan'
                  ? existingNext.notes || `Pengalihan dari penundaan tgl ${dateNumber}`
                  : `Jadwal Pengganti (${postponedDose} IU) dari penundaan tgl ${dateNumber}`,
            };
            setToastNotification({
              type: 'info',
              message: isBiweekly
                ? `Pemberian EPO tgl ${dateNumber} (${postponedDose} IU) Ditunda (❌) dan otomatis dialihkan ke sesi HD 14 hari berikutnya tgl ${targetNextDate}.`
                : `Pemberian EPO tgl ${dateNumber} Ditunda (❌) dan otomatis dialihkan ke sesi HD berikutnya tgl ${targetNextDate}.`,
            });
          } else {
            currentRecords[dateNumber] = {
              status: 'Tunda',
              doseIU: postponedDose,
              notes: notes || `Ditunda tgl ${dateNumber} (Akhir bulan — alokasi dialihkan ke bulan berikutnya)`,
            };
            setToastNotification({
              type: 'info',
              message: `Pemberian EPO tgl ${dateNumber} Ditunda (❌) pada sesi akhir bulan.`,
            });
          }
        } else if (newStatus === 'Diberikan') {
          const nowStr = new Date().toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' });
          const activeModeForGive = monthScheduleModes[selectedMonth];
          const recoForGive = getEffectivePatientRecommendation(patient, selectedMonth, activeModeForGive);
          const defaultGiveDose =
            patient.hdFrequency === '1 kali / 2 minggu' && recoForGive.category === 'EPO_4X_2000'
              ? 4000
              : 2000;
          const resolvedDose =
            doseIU !== undefined ? doseIU : (currentRecords[dateNumber]?.doseIU ?? defaultGiveDose);
          currentRecords[dateNumber] = {
            ...(currentRecords[dateNumber] || {}),
            status: 'Diberikan',
            doseIU: resolvedDose,
            administeredAt: nowStr,
            administeredBy: nurseName || DEFAULT_NURSE_NAME,
            notes: notes || undefined,
          };
          setToastNotification({
            type: 'success',
            message: `EPO Diberikan (✅) ${resolvedDose} IU (${resolvedDose === 4000 ? '2 vial' : '1 vial'}) pada tanggal ${dateNumber}.`,
          });
        } else if (newStatus === 'Batal') {
          currentRecords[dateNumber] = {
            ...(currentRecords[dateNumber] || {}),
            status: 'Batal',
            notes: notes || 'Dibatalkan',
          };
          setToastNotification({
            type: 'info',
            message: `Pemberian EPO tgl ${dateNumber} dibatalkan.`,
          });
        } else if (newStatus === 'Belum') {
          // Reset status tanggal dan batalkan pengalihan / reschedule terkait
          const existing = currentRecords[dateNumber];
          if (existing?.postponedToDate) {
            const destDate = existing.postponedToDate;
            if (currentRecords[destDate]?.postponedFromDate === dateNumber) {
              if (currentRecords[destDate].status === 'Belum') {
                delete currentRecords[destDate];
              } else {
                delete currentRecords[destDate].postponedFromDate;
              }
            }
          }
          if (existing?.postponedFromDate) {
            const srcDate = existing.postponedFromDate;
            if (currentRecords[srcDate]?.postponedToDate === dateNumber) {
              delete currentRecords[srcDate].postponedToDate;
            }
          }
          if (existing?.rescheduledToDate) {
            const destDate = existing.rescheduledToDate;
            if (currentRecords[destDate]?.rescheduledFromDate === dateNumber) {
              if (currentRecords[destDate].status === 'Belum') {
                delete currentRecords[destDate];
              } else {
                delete currentRecords[destDate].rescheduledFromDate;
              }
            }
          }
          if (existing?.rescheduledFromDate) {
            const srcDate = existing.rescheduledFromDate;
            if (currentRecords[srcDate]?.rescheduledToDate === dateNumber) {
              delete currentRecords[srcDate];
            }
          }
          delete currentRecords[dateNumber];
          setToastNotification({
            type: 'info',
            message: `Status tanggal ${dateNumber} di-reset ke jadwal default semula.`,
          });
        }

        const activeMode = monthScheduleModes[selectedMonth];
        const effReco = getEffectivePatientRecommendation(patient, selectedMonth, activeMode);

        // Hitung total vial EPO diberikan (4000 IU = 2 vial) dan sinkronkan status overall
        let totalGivenVials = 0;
        for (let d = 1; d <= monthInfo.daysInMonth; d++) {
          const info = getDateDoseDisplayInfo({ ...patient, dailyRecords: currentRecords }, d, monthInfo, activeMode);
          if (info.cellCode === '✅' || (info.cellCode as any) === 'P') {
            totalGivenVials += info.doseIU === 4000 ? 2 : 1;
          }
        }

        let overallStatus = patient.overallStatus;
        if (effReco.category === 'TRANSFUSI_2_RAWAT_INAP') {
          overallStatus = 'Perlu Perhatian';
        } else if (totalGivenVials >= effReco.totalEpoVials && effReco.totalEpoVials > 0) {
          overallStatus = 'Selesai';
        } else if (totalGivenVials > 0) {
          overallStatus = 'Berjalan';
        } else {
          overallStatus = 'Menunggu';
        }

        // Sinkronkan ke alokasi minggu (weeks) secara akurat tanpa merusak dosis non-EPO atau sesi lain di minggu sama
        const updatedWeeks = { ...patient.weeks };
        const recAtDate = currentRecords[dateNumber];
        const originalSourceDate = recAtDate?.postponedFromDate || dateNumber;
        const weekNum = getHDSessionWeek(
          originalSourceDate,
          monthInfo.daysInMonth,
          patient.scheduleDay,
          recAtDate?.postponedFromDate,
          patient.singleDay,
          patient.hdFrequency,
          selectedMonth
        );
        const weekKey = `week${weekNum}` as 'week1' | 'week2' | 'week3' | 'week4';
        const isEpoAction =
          !isNonEpoCellText(customCellText) &&
          (customCellText === '✅' || customCellText === '2000' || customCellText === '4000' || customCellText === undefined) &&
          (recAtDate?.doseIU !== 0 || customCellText === '✅');

        if (updatedWeeks[weekKey]) {
          if (newStatus === 'Diberikan' && isEpoAction) {
            updatedWeeks[weekKey] = {
              ...updatedWeeks[weekKey],
              status: 'Diberikan',
              doseIU: recAtDate?.doseIU || (customCellText === '4000' ? 4000 : updatedWeeks[weekKey].doseIU || 2000),
              administeredAt: recAtDate?.administeredAt,
              administeredBy: recAtDate?.administeredBy,
              notes: recAtDate?.postponedFromDate
                ? `Diberikan pada Hari Kedua (tgl ${dateNumber}) pengalihan dari penundaan tgl ${recAtDate.postponedFromDate}`
                : undefined,
            };
          } else if (newStatus === 'Tunda' && !isNonEpoCellText(customCellText)) {
            updatedWeeks[weekKey] = {
              ...updatedWeeks[weekKey],
              status: 'Tunda',
              notes: targetNextDate ? `Ditunda tgl ${dateNumber}, dialihkan ke sesi HD berikutnya tgl ${targetNextDate}` : 'Ditunda',
            };
          } else if (newStatus === 'Belum' && customCellText === undefined) {
            let hasOtherGivenInWeek = false;
            for (let d = 1; d <= monthInfo.daysInMonth; d++) {
              const otherRec = currentRecords[d];
              if (!otherRec || otherRec.status !== 'Diberikan') continue;
              if (isNonEpoCellText(otherRec.customCellText)) continue;
              const otherWeek = getHDSessionWeek(
                otherRec.postponedFromDate || d,
                monthInfo.daysInMonth,
                patient.scheduleDay,
                otherRec.postponedFromDate,
                patient.singleDay,
                patient.hdFrequency,
                selectedMonth
              );
              if (otherWeek === weekNum) {
                hasOtherGivenInWeek = true;
                break;
              }
            }
            if (!hasOtherGivenInWeek) {
              updatedWeeks[weekKey] = {
                ...updatedWeeks[weekKey],
                status: 'Belum',
                notes: undefined,
                administeredAt: undefined,
                administeredBy: undefined,
              };
            }
          }
        }

        const updatedPatientRecord: PatientRecord = {
          ...patient,
          dailyRecords: currentRecords,
          weeks: updatedWeeks,
          overallStatus,
          updatedAt: new Date().toISOString(),
        };
        return updatedPatientRecord;
    });

    setPatients(updatedList);

    const syncedDatePat = updatedList.find((p) => p.id === patientId);
    if (syncedDatePat) {
      trackSupabaseWrite(upsertPatientToSupabase(selectedMonth, syncedDatePat));
    }
  };

  // Reschedule 1 Sesi HD (Tukar Hari Bebas / Geser Jadwal Sesi Tertentu)
  // Tidak mengubah jadwal reguler (scheduleDay / scheduleShift), hanya mengubah sel pada matriks kalender bulan berjalan
  const handleRescheduleDate = (
    patientId: string,
    sourceDate: number,
    targetDate: number,
    notes?: string
  ) => {
    let changedPatient: PatientRecord | null = null;
    const updatedList = patientsRef.current.map((patient) => {
      if (patient.id !== patientId) return patient;

      const monthInfo = getMonthDaysInfo(selectedMonth);
      const currentRecords = { ...(patient.dailyRecords || {}) };

      // Deteksi apa isi/dosis sesi di sourceDate sebelum di-reschedule
      const sourceInfo = getDateDoseDisplayInfo(patient, sourceDate, monthInfo, monthScheduleModes[selectedMonth]);
      const inheritedDose = sourceInfo.doseIU || (sourceInfo.cellCode === '4000' ? 4000 : (sourceInfo.cellCode === '2000' ? 2000 : undefined));
      let inheritedCellCode: string = 'HD';

      if (sourceInfo.cellCode === 'PRC 1' || sourceInfo.cellCode === 'PRC 2') {
        inheritedCellCode = sourceInfo.cellCode;
      } else if (sourceInfo.cellCode === 'Cek') {
        inheritedCellCode = 'Cek';
      } else if (sourceInfo.cellCode === '4000') {
        inheritedCellCode = '4000';
      } else if (sourceInfo.cellCode === '2000') {
        inheritedCellCode = '2000';
      } else if (sourceInfo.cellCode === 'Hold') {
        inheritedCellCode = 'Hold';
      } else {
        inheritedCellCode = 'HD';
      }

      const noteText = notes || `Reschedule HD dari tgl ${sourceDate} ke tgl ${targetDate}`;

      // 1. Sesi Asal (sourceDate): Pasien tidak HD pada tanggal ini, dipindah ke targetDate
      currentRecords[sourceDate] = {
        ...(currentRecords[sourceDate] || {}),
        status: 'Tunda',
        rescheduledToDate: targetDate,
        customCellText: `→${targetDate}`,
        notes: noteText,
      };

      // 2. Sesi Tujuan (targetDate): Menjadi sesi HD aktif pengganti tukar hari
      currentRecords[targetDate] = {
        ...(currentRecords[targetDate] || {}),
        status: 'Belum',
        rescheduledFromDate: sourceDate,
        doseIU: inheritedDose,
        customCellText: inheritedCellCode,
        notes: `Sesi HD pengganti tukar hari dari tgl ${sourceDate}${notes ? `: ${notes}` : ''}`,
      };

      changedPatient = {
        ...patient,
        dailyRecords: currentRecords,
        updatedAt: new Date().toISOString(),
      };
      return changedPatient;
    });

    setPatients(updatedList);
    if (changedPatient) {
      trackSupabaseWrite(upsertPatientToSupabase(selectedMonth, changedPatient));
    }

    const pat = updatedList.find((p) => p.id === patientId);
    setToastNotification({
      type: 'success',
      message: `Reschedule ${pat?.name || 'Pasien'}: Sesi tgl ${sourceDate} berhasil dipindah ke tgl ${targetDate}. Jadwal reguler tetap aman!`,
    });
  };

  // Batalkan Reschedule (Kembalikan ke jadwal semula)
  const handleCancelReschedule = (patientId: string, dateNumber: number) => {
    let changedPatient: PatientRecord | null = null;
    const updatedList = patientsRef.current.map((patient) => {
      if (patient.id !== patientId) return patient;
      const currentRecords = { ...(patient.dailyRecords || {}) };
      const rec = currentRecords[dateNumber];
      if (!rec) return patient;

      if (rec.rescheduledToDate) {
        const dest = rec.rescheduledToDate;
        delete currentRecords[dateNumber];
        if (currentRecords[dest]?.rescheduledFromDate === dateNumber) {
          delete currentRecords[dest];
        }
      } else if (rec.rescheduledFromDate) {
        const src = rec.rescheduledFromDate;
        delete currentRecords[dateNumber];
        if (currentRecords[src]?.rescheduledToDate === dateNumber) {
          delete currentRecords[src];
        }
      }

      changedPatient = {
        ...patient,
        dailyRecords: currentRecords,
        updatedAt: new Date().toISOString(),
      };
      return changedPatient;
    });

    setPatients(updatedList);
    if (changedPatient) {
      trackSupabaseWrite(upsertPatientToSupabase(selectedMonth, changedPatient));
    }

    const pat = updatedList.find((p) => p.id === patientId);
    setToastNotification({
      type: 'info',
      message: `Reschedule ${pat?.name || 'Pasien'} dibatalkan. Sesi telah dikembalikan ke status jadwal reguler semula.`,
    });
  };

  // Update Nilai Hb di Tengah Bulan / Sel Spesifik (Evaluasi Lab Pasca Transfusi / Lab Khusus)
  // Menyesuaikan rekomendasi terapi lanjutan dan terapi sesi selanjutnya sesuai protokol klinis
  // tanpa mereset atau menghapus riwayat sesi yang sudah berstatus 'Diberikan' (✅)
  const handleUpdateMidMonthHb = (
    patientId: string,
    newHb: number,
    testDate: string,
    notes?: string,
    dateNumber?: number
  ) => {
    let appliedRecoTitle = '';
    const updatedList = patientsRef.current.map((patient) => {
      if (patient.id !== patientId) return patient;

        const validHb = Number(newHb.toFixed(1));
        const reco = calculateClinicalRecommendation(validHb, patient.hdFrequency);
        appliedRecoTitle = reco.protocolBadge || reco.title;
        const isCategoryChanged = reco.category !== patient.recommendation.category;

        // 1. Seluruh dailyRecords riwayat sebelumnya 100% AMAN DIPERTAHANKAN
        const currentDailyRecords = { ...(patient.dailyRecords || {}) };
        const monthInfo = getMonthDaysInfo(selectedMonth);
        const sessions = getPatientMonthHDSessions(patient, monthInfo);

        // 2. Cek dosis EPO yang sudah pernah berstatus 'Diberikan' (✅) sebelum tanggal update (kecualikan sel non-EPO)
        const isGivenEpoRecord = (r?: { status?: string; customCellText?: string; doseIU?: number }) => {
          if (!r || r.status !== 'Diberikan') return false;
          const code = (r.customCellText || '').trim();
          if (isNonEpoCellText(code)) return false;
          if (r.doseIU === 0 && code !== '✅' && code !== '2000' && code !== '4000') return false;
          return true;
        };
        const recordVials = (r: { customCellText?: string; doseIU?: number }) =>
          r.doseIU === 4000 || (r.customCellText || '').trim() === '4000' ? 2 : 1;

        const alreadyGivenDoses = Object.entries(currentDailyRecords).filter(([dStr, r]) => {
          const dNum = parseInt(dStr, 10);
          return isGivenEpoRecord(r) && (!dateNumber || dNum < dateNumber);
        });
        const givenVialsBefore = alreadyGivenDoses.reduce((sum, [, r]) => sum + recordVials(r), 0);
        const totalGivenVialsInMonth = Object.values(currentDailyRecords).reduce(
          (sum, r) => sum + (isGivenEpoRecord(r) ? recordVials(r) : 0),
          0
        );
        const hasGivenBefore = givenVialsBefore > 0;
        const isBiweekly = patient.hdFrequency === '1 kali / 2 minggu';
        const maxEpo4xQuota = 4;

        // 3. Tentukan isi sel pada tanggal spesifik yang diupdate (dateNumber)
        let cellText = '2000';
        let dose = 2000;
        let dateNote = notes || `Update Hb ${validHb} g/dL (${reco.title})`;

        if (reco.category === 'TRANSFUSI_2_RAWAT_INAP') {
          cellText = 'PRC 2';
          dose = 0;
          dateNote = notes || `Update Hb ${validHb} g/dL (Protokol 1: Transfusi 2 Bag PRC via Rawat Inap)`;
        } else if (reco.category === 'TRANSFUSI_1_KANTONG') {
          cellText = 'PRC 1';
          dose = 0;
          dateNote = notes || `Update Hb ${validHb} g/dL (Protokol 2: Transfusi 1 Bag PRC)`;
        } else if (reco.category === 'HOLD_EVALUASI') {
          cellText = 'Hold';
          dose = 0;
          dateNote = notes || `Update Hb ${validHb} g/dL (Protokol 5: Tanpa Terapi EPO / Hold)`;
        } else if (reco.category === 'EPO_1X_2000') {
          if (hasGivenBefore) {
            cellText = 'HD';
            dose = 0;
            dateNote = notes || `Update Hb ${validHb} g/dL (Target 1x 2000 IU Maintenance bulan ini telah diberikan di sesi sebelumnya)`;
          } else {
            cellText = '2000';
            dose = 2000;
            dateNote = notes || `Update Hb ${validHb} g/dL (Protokol 4: Terjadwal EPO 1x 2000 IU Maintenance)`;
          }
        } else if (reco.category === 'EPO_4X_2000') {
          const remainingVials = Math.max(0, maxEpo4xQuota - totalGivenVialsInMonth);
          if (remainingVials <= 0) {
            cellText = 'HD';
            dose = 0;
            dateNote = notes || `Update Hb ${validHb} g/dL (Target ${maxEpo4xQuota} vial EPO bulan ini telah terpenuhi)`;
          } else if (isBiweekly && remainingVials >= 2) {
            cellText = '4000';
            dose = 4000;
            dateNote = notes || `Update Hb ${validHb} g/dL (Protokol 3: Terjadwal EPO 4000 IU / 2 vial — HD 1x/2 Minggu)`;
          } else {
            cellText = '2000';
            dose = 2000;
            dateNote = notes || `Update Hb ${validHb} g/dL (Protokol 3: Terjadwal EPO 2000 IU / 1 vial)`;
          }
        } else if (reco.category === 'MENUNGGU_HASIL_LAB') {
          cellText = 'Cek';
          dose = 0;
        }

        if (dateNumber) {
          const existingAtDate = currentDailyRecords[dateNumber];
          currentDailyRecords[dateNumber] = {
            ...(existingAtDate || {}),
            status: existingAtDate?.status === 'Diberikan' ? 'Diberikan' : 'Belum',
            customCellText: existingAtDate?.status === 'Diberikan' ? '✅' : cellText,
            doseIU: existingAtDate?.status === 'Diberikan' ? (existingAtDate.doseIU || dose) : dose,
            isHbUpdateDate: true,
            updatedHbValue: validHb,
            updatedHbDate: testDate,
            notes: dateNote,
          };

          // 4. TERAPI SELANJUTNYA: Sesuaikan seluruh sesi HD setelah tanggal tersebut (d > dateNumber)
          // mengikuti protokol klinis dari nilai Hb yang baru saja diinputkan & batas kuota bulanan!
          const futureHDSessions = sessions.filter((s) => s.dateNumber > dateNumber);
          let epoAllocatedForMaintenance = (cellText === '2000') || hasGivenBefore;
          const addedVialsAtDate =
            existingAtDate?.status !== 'Diberikan'
              ? cellText === '4000'
                ? 2
                : cellText === '2000'
                ? 1
                : 0
              : 0;
          let epo4xAllocatedCount = totalGivenVialsInMonth + addedVialsAtDate;

          futureHDSessions.forEach((fut) => {
            const d = fut.dateNumber;
            const existingFut = currentDailyRecords[d];

            // Riwayat sesi yang sudah berstatus 'Diberikan' (✅) tetap aman dan tidak diubah
            if (existingFut?.status === 'Diberikan') return;

            const resTo = existingFut?.rescheduledToDate;
            const resFrom = existingFut?.rescheduledFromDate;

            if (reco.category === 'TRANSFUSI_2_RAWAT_INAP') {
              currentDailyRecords[d] = {
                ...(existingFut || {}),
                status: 'Belum',
                customCellText: 'HD',
                doseIU: 0,
                notes: `Sesi Rutin HD (Pasca Transfusi 2 Bag Rawat Inap tgl ${dateNumber})`,
                ...(resTo ? { rescheduledToDate: resTo } : {}),
                ...(resFrom ? { rescheduledFromDate: resFrom } : {}),
              };
            } else if (reco.category === 'TRANSFUSI_1_KANTONG') {
              currentDailyRecords[d] = {
                ...(existingFut || {}),
                status: 'Belum',
                customCellText: 'HD',
                doseIU: 0,
                notes: `Sesi Rutin HD (Observasi Pasca Transfusi 1 Bag PRC tgl ${dateNumber})`,
                ...(resTo ? { rescheduledToDate: resTo } : {}),
                ...(resFrom ? { rescheduledFromDate: resFrom } : {}),
              };
            } else if (reco.category === 'HOLD_EVALUASI') {
              currentDailyRecords[d] = {
                ...(existingFut || {}),
                status: 'Belum',
                customCellText: 'Hold',
                doseIU: 0,
                notes: `Protokol 5: Tanpa Terapi EPO (Hb ${validHb} g/dL > 12.00 g/dL)`,
                ...(resTo ? { rescheduledToDate: resTo } : {}),
                ...(resFrom ? { rescheduledFromDate: resFrom } : {}),
              };
            } else if (reco.category === 'EPO_1X_2000') {
              // Maintenance: Tepat 1x 2000 IU per bulan
              if (!epoAllocatedForMaintenance) {
                epoAllocatedForMaintenance = true;
                currentDailyRecords[d] = {
                  ...(existingFut || {}),
                  status: 'Belum',
                  customCellText: '2000',
                  doseIU: 2000,
                  notes: `Terjadwal EPO 1x 2000 IU Maintenance (Protokol 4)`,
                  ...(resTo ? { rescheduledToDate: resTo } : {}),
                  ...(resFrom ? { rescheduledFromDate: resFrom } : {}),
                };
              } else {
                currentDailyRecords[d] = {
                  ...(existingFut || {}),
                  status: 'Belum',
                  customCellText: 'HD',
                  doseIU: 0,
                  notes: `Sesi Rutin HD (Target Maintenance 1x 2000 IU bulan ini telah dialokasikan)`,
                  ...(resTo ? { rescheduledToDate: resTo } : {}),
                  ...(resFrom ? { rescheduledFromDate: resFrom } : {}),
                };
              }
            } else if (reco.category === 'EPO_4X_2000') {
              // Dosis Penuh: maksimal 4 vial / bulan (2x 4000 IU untuk 1x/2 minggu, 4x 2000 IU untuk 1x & 2x/minggu)
              const remainingForFut = maxEpo4xQuota - epo4xAllocatedCount;
              const canSchedule = remainingForFut > 0;
              if (isBiweekly) {
                if (remainingForFut >= 2) {
                  epo4xAllocatedCount += 2;
                  currentDailyRecords[d] = {
                    ...(existingFut || {}),
                    status: 'Belum',
                    customCellText: '4000',
                    doseIU: 4000,
                    notes: `Terjadwal EPO 4000 IU / 2 vial (HD 1x/2 Minggu)`,
                    ...(resTo ? { rescheduledToDate: resTo } : {}),
                    ...(resFrom ? { rescheduledFromDate: resFrom } : {}),
                  };
                } else if (remainingForFut === 1) {
                  epo4xAllocatedCount += 1;
                  currentDailyRecords[d] = {
                    ...(existingFut || {}),
                    status: 'Belum',
                    customCellText: '2000',
                    doseIU: 2000,
                    notes: `Terjadwal EPO 2000 IU / 1 vial (Sisa kuota HD 1x/2 Minggu)`,
                    ...(resTo ? { rescheduledToDate: resTo } : {}),
                    ...(resFrom ? { rescheduledFromDate: resFrom } : {}),
                  };
                } else {
                  currentDailyRecords[d] = {
                    ...(existingFut || {}),
                    status: 'Belum',
                    customCellText: 'HD',
                    doseIU: 0,
                    notes: `Sesi Rutin HD (Kuota ${maxEpo4xQuota} vial bulan ini telah terpenuhi/terjadwal)`,
                    ...(resTo ? { rescheduledToDate: resTo } : {}),
                    ...(resFrom ? { rescheduledFromDate: resFrom } : {}),
                  };
                }
              } else if (patient.hdFrequency === '1 kali dalam satu minggu') {
                if (canSchedule) {
                  epo4xAllocatedCount++;
                  currentDailyRecords[d] = {
                    ...(existingFut || {}),
                    status: 'Belum',
                    customCellText: '2000',
                    doseIU: 2000,
                    notes: `Terjadwal EPO 2000 IU (HD 1x/Minggu)`,
                    ...(resTo ? { rescheduledToDate: resTo } : {}),
                    ...(resFrom ? { rescheduledFromDate: resFrom } : {}),
                  };
                } else {
                  currentDailyRecords[d] = {
                    ...(existingFut || {}),
                    status: 'Belum',
                    customCellText: 'HD',
                    doseIU: 0,
                    notes: `Sesi Rutin HD (Kuota ${maxEpo4xQuota} vial bulan ini telah terpenuhi/terjadwal)`,
                    ...(resTo ? { rescheduledToDate: resTo } : {}),
                    ...(resFrom ? { rescheduledFromDate: resFrom } : {}),
                  };
                }
              } else {
                // Pasien HD 2x/minggu: Hari Awal (Senin/Selasa/Rabu) = 2000 IU selama kuota < 4, sisanya HD Rutin
                const dayObj = monthInfo.days.find((day) => day.dateNumber === d);
                const dayOfWeek = dayObj ? dayObj.dayOfWeek : 1;
                const isPrimary = isPrimaryHDDay(dayOfWeek, patient.scheduleDay, patient.singleDay, patient.hdFrequency);

                if (isPrimary && canSchedule) {
                  epo4xAllocatedCount++;
                  currentDailyRecords[d] = {
                    ...(existingFut || {}),
                    status: 'Belum',
                    customCellText: '2000',
                    doseIU: 2000,
                    notes: `Terjadwal EPO 2000 IU (Protokol 3: Dosis Penuh)`,
                    ...(resTo ? { rescheduledToDate: resTo } : {}),
                    ...(resFrom ? { rescheduledFromDate: resFrom } : {}),
                  };
                } else {
                  currentDailyRecords[d] = {
                    ...(existingFut || {}),
                    status: 'Belum',
                    customCellText: 'HD',
                    doseIU: 0,
                    notes: isPrimary
                      ? `Sesi Rutin HD (Kuota ${maxEpo4xQuota}x 2000 IU bulan ini telah terpenuhi/terjadwal)`
                      : `Sesi Rutin HD`,
                    ...(resTo ? { rescheduledToDate: resTo } : {}),
                    ...(resFrom ? { rescheduledFromDate: resFrom } : {}),
                  };
                }
              }
            }
          });
        }

        // 5. Pertahankan status minggu yang sudah 'Diberikan'
        let weeks = patient.weeks;
        if (isCategoryChanged) {
          const generated = generateDefaultWeeks(
            reco.category,
            selectedMonth,
            patient.hdFrequency,
            patient.scheduleDay,
            patient.singleDay,
            patient.lastHdDate
          );
          const mergedWeeks = { ...generated };
          (['week1', 'week2', 'week3', 'week4'] as const).forEach((wKey) => {
            if (patient.weeks && patient.weeks[wKey]?.status === 'Diberikan') {
              mergedWeeks[wKey] = {
                ...mergedWeeks[wKey],
                status: 'Diberikan',
                administeredAt: patient.weeks[wKey].administeredAt,
                administeredBy: patient.weeks[wKey].administeredBy,
                doseIU: patient.weeks[wKey].doseIU || mergedWeeks[wKey].doseIU,
                notes: patient.weeks[wKey].notes,
              };
            }
          });
          weeks = mergedWeeks;
        }

        // Pertahankan prevHbValue sebagai nilai HB bulan kalender sebelumnya (riwayat evaluasi tengah bulan tersimpan di dailyRecords)
        const prevHb = typeof patient.prevHbValue === 'number' && patient.prevHbValue > 0 ? patient.prevHbValue : 0;

        const computedOverallStatus: 'Menunggu' | 'Berjalan' | 'Selesai' | 'Perlu Perhatian' =
          validHb === 0
            ? 'Menunggu'
            : reco.category === 'TRANSFUSI_2_RAWAT_INAP'
            ? 'Perlu Perhatian'
            : totalGivenVialsInMonth >= reco.totalEpoVials && reco.totalEpoVials > 0
            ? 'Selesai'
            : 'Berjalan';

        // 6. Sinkronisasi labSchedule agar selalu konsisten dengan nilai Hb baru
        const updatedLabSchedule = {
          ...(patient.labSchedule || {
            scheduledDate: testDate,
            testType: 'Darah Lengkap & Hb',
            notes: '',
          }),
          status: 'Selesai' as const,
          resultHb: validHb,
          completedAt: testDate,
          notes: notes || patient.labSchedule?.notes,
        };

        const updatedPat: PatientRecord = {
          ...patient,
          hbValue: validHb,
          prevHbValue: prevHb,
          hbDate: testDate || patient.hbDate,
          labSchedule: updatedLabSchedule,
          recommendation: reco,
          weeks,
          dailyRecords: currentDailyRecords,
          clinicalNotes: notes 
            ? `${patient.clinicalNotes ? patient.clinicalNotes + ' • ' : ''}${notes}` 
            : (patient.clinicalNotes || `Update Hb ${validHb} g/dL (Evaluasi tgl ${testDate})`),
          overallStatus: computedOverallStatus,
          updatedAt: new Date().toISOString(),
        };
        return updatedPat;
    });
    setPatients(updatedList);

    const midHbTarget = updatedList.find((p) => p.id === patientId);
    if (midHbTarget) {
      trackSupabaseWrite(upsertPatientToSupabase(selectedMonth, midHbTarget));
    }

    setToastNotification({
      type: 'success',
      message: `Nilai Hb berhasil diperbarui menjadi ${newHb.toFixed(1)} g/dL (tgl ${dateNumber || testDate}). Protokol: ${appliedRecoTitle}. Seluruh terapi selanjutnya otomatis disesuaikan sesuai protokol klinis!`,
    });
  };

  // Bulk Import Patients Handler
  const handleImportPatients = (newPatients: PatientRecord[], mode: 'append' | 'replace') => {
    const sanitizedNew = ensureUniquePatientIds(newPatients);
    if (mode === 'replace') {
      setPatients(sanitizedNew);
      trackSupabaseWrite(
        syncMonthToSupabase(selectedMonth, sanitizedNew, 'replace').then((res) => {
          if (res.ok) void refreshSupabaseStatus();
          return res;
        })
      );
      setToastNotification({
        type: 'success',
        message: `Berhasil mengganti seluruh data dengan ${sanitizedNew.length} pasien baru dan disimpan ke Supabase.`,
      });
    } else {
      // Append mode: update if same RM exists, or add new
      const incomingRmMap = new Map(sanitizedNew.map((p) => [p.noRm.toLowerCase(), p]));
      const updatedExisting = patientsRef.current.map((p) => {
        const match = incomingRmMap.get(p.noRm.toLowerCase());
        if (match) {
          incomingRmMap.delete(p.noRm.toLowerCase());
          return match;
        }
        return p;
      });
      const remainingNew = Array.from(incomingRmMap.values());
      const combined = ensureUniquePatientIds([...remainingNew, ...updatedExisting]);
      setPatients(combined);
      trackSupabaseWrite(
        syncMonthToSupabase(selectedMonth, combined, 'upsert').then((res) => {
          if (res.ok) void refreshSupabaseStatus();
          return res;
        })
      );
      setToastNotification({
        type: 'success',
        message: `Berhasil memasukkan ${sanitizedNew.length} pasien (${remainingNew.length} pasien baru, ${sanitizedNew.length - remainingNew.length} data diperbarui) ke Supabase.`,
      });
    }
  };

  // Batch Update Hb Awal Bulan (Runtutan 2, 3, 4, 5)
  const handleSaveBatchHb = async (
    updatedHbList: { id: string; hbValue: number; hbDate: string }[],
    targetMonth?: string,
    scope?: 'SELURUH' | 'PILIHAN'
  ) => {
    const effectiveMonth = targetMonth || selectedMonth;
    const effectiveScope = scope || 'PILIHAN';

    const isSingle = updatedHbList.length === 1;
    const targetPat = isSingle ? patients.find((p) => p.id === updatedHbList[0].id) : null;

    if (!isSingle) {
      handleModeChange(effectiveMonth, effectiveScope);
    }

    const updateMap = new Map(updatedHbList.map((item) => [item.id, item]));

    const updatePatientItem = (patient: PatientRecord): PatientRecord => {
      const update = updateMap.get(patient.id);
      if (!update) return patient;

      const validHb = update.hbValue;
      const reco = calculateClinicalRecommendation(validHb, patient.hdFrequency);
      const isCategoryChanged = reco.category !== patient.recommendation.category;
      
      // PERTAHANKAN TERAPI YANG SUDAH DILAKUKAN SEBELUMNYA (TIDAK BOLEH DIRESET/DIHAPUS),
      // tetapi bersihkan entri kosong status 'Belum' yang usang apabila kategori berubah atau masuk protokol Non-EPO:
      const dailyRecords = patient.dailyRecords ? { ...patient.dailyRecords } : {};
      if (
        isCategoryChanged ||
        reco.category === 'TRANSFUSI_2_RAWAT_INAP' ||
        reco.category === 'TRANSFUSI_1_KANTONG' ||
        reco.category === 'HOLD_EVALUASI' ||
        reco.category === 'MENUNGGU_HASIL_LAB'
      ) {
        for (const [dKey, rec] of Object.entries(dailyRecords)) {
          if (
            rec &&
            rec.status === 'Belum' &&
            !rec.customCellText &&
            !rec.isHbUpdateDate &&
            !(typeof rec.updatedHbValue === 'number' && rec.updatedHbValue > 0) &&
            !rec.postponedFromDate &&
            !rec.rescheduledFromDate &&
            !rec.rescheduledToDate
          ) {
            delete dailyRecords[parseInt(dKey, 10)];
          }
        }
      }

      let weeks = patient.weeks;
      if (isCategoryChanged) {
        const newGeneratedWeeks = generateDefaultWeeks(
          reco.category,
          effectiveMonth,
          patient.hdFrequency,
          patient.scheduleDay,
          patient.singleDay,
          patient.lastHdDate
        );
        // Pertahankan status 'Diberikan' atau tindakan yang sudah berjalan pada minggu sebelumnya
        const mergedWeeks = { ...newGeneratedWeeks };
        (['week1', 'week2', 'week3', 'week4'] as const).forEach((wKey) => {
          if (patient.weeks && patient.weeks[wKey]?.status === 'Diberikan') {
            mergedWeeks[wKey] = {
              ...mergedWeeks[wKey],
              status: 'Diberikan',
              administeredAt: patient.weeks[wKey].administeredAt,
              administeredBy: patient.weeks[wKey].administeredBy,
              doseIU: patient.weeks[wKey].doseIU || mergedWeeks[wKey].doseIU,
              notes: patient.weeks[wKey].notes,
            };
          }
        });
        weeks = mergedWeeks;
      }

      // PENTING: prevHbValue adalah nilai HB bulan kalender SEBELUMNYA, jangan timpa dengan HB bulan berjalan!
      const prevHb = typeof patient.prevHbValue === 'number' && patient.prevHbValue > 0 ? patient.prevHbValue : 0;

      const isSelective = (prevHb > 0 && prevHb < 9.0) || isSelectiveHbCandidate({ ...patient, prevHbValue: prevHb });

      let updatedLabSchedule = patient.labSchedule;
      if (validHb > 0) {
        updatedLabSchedule = {
          ...(patient.labSchedule || {
            scheduledDate: update.hbDate || patient.hbDate,
            testType: isSelective ? 'Cek Hb Pilihan (Hb ≤ 8.9)' : 'Rutin Hb (Evaluasi EPO)',
            notes: '',
          }),
          status: 'Selesai',
          resultHb: validHb,
          completedAt: new Date().toISOString(),
        };
      } else if (effectiveScope === 'SELURUH') {
        updatedLabSchedule = {
          ...(patient.labSchedule || {
            scheduledDate: update.hbDate || patient.hbDate,
            testType: 'Rutin Hb (Evaluasi EPO)',
            notes: '',
          }),
          status: 'Terjadwal',
          resultHb: undefined,
        };
      } else if (effectiveScope === 'PILIHAN') {
        if (prevHb >= 9.0 && !isSelective) {
          updatedLabSchedule = {
            ...(patient.labSchedule || {
              scheduledDate: '',
              testType: 'Rutin Hb (Evaluasi EPO)',
              notes: '',
            }),
            status: 'Tidak Ada Jadwal',
            resultHb: undefined,
          };
        } else {
          updatedLabSchedule = {
            ...(patient.labSchedule || {
              scheduledDate: update.hbDate || patient.hbDate,
              testType: 'Cek Hb Pilihan (Hb ≤ 8.9)',
              notes: '',
            }),
            status: 'Terjadwal',
            resultHb: undefined,
          };
        }
      }

      return {
        ...patient,
        hbValue: validHb,
        prevHbValue: prevHb,
        hbDate: update.hbDate || patient.hbDate,
        monthPeriod: effectiveMonth,
        recommendation: reco,
        weeks,
        dailyRecords,
        labSchedule: updatedLabSchedule,
        overallStatus: validHb === 0 
          ? 'Menunggu' 
          : reco.category === 'TRANSFUSI_2_RAWAT_INAP' 
          ? 'Perlu Perhatian' 
          : 'Berjalan',
        updatedAt: new Date().toISOString(),
      };
    };

    let finalHbUpdatedList: PatientRecord[] = [];
    if (effectiveMonth === selectedMonth) {
      finalHbUpdatedList = patientsRef.current.map(updatePatientItem);
      setPatients(finalHbUpdatedList);
      trackSupabaseWrite(
        syncMonthToSupabase(effectiveMonth, finalHbUpdatedList, 'upsert', !isSingle ? effectiveScope : undefined)
      );
    } else {
      const supaTarget = await fetchMonthFromSupabase(effectiveMonth);
      const baseList = (supaTarget?.patients && supaTarget.patients.length > 0)
        ? supaTarget.patients
        : patientsRef.current;
      finalHbUpdatedList = baseList.map(updatePatientItem);
      trackSupabaseWrite(
        syncMonthToSupabase(effectiveMonth, finalHbUpdatedList, 'upsert', !isSingle ? effectiveScope : undefined)
      );
    }

    if (isSingle && targetPat) {
      setToastNotification({
        type: 'success',
        message: `Nilai Hb ${updatedHbList[0].hbValue.toFixed(1)} g/dL untuk ${targetPat.name} berhasil disimpan ke Supabase tanpa merubah pasien lain.`,
      });
    } else {
      const isSelectiveMode = effectiveScope === 'PILIHAN';
      setToastNotification({
        type: 'success',
        message: isSelectiveMode
          ? `Berhasil menyimpan data Cek HB Pilihan bulan ${effectiveMonth} ke Supabase!`
          : `Berhasil menyimpan data Cek HB Seluruh Pasien bulan ${effectiveMonth} ke Supabase!`,
      });
    }
  };

  // Simpan Jadwal Cek Lab Manual & Cek Hb Pilihan (100% Supabase)
  const handleSaveLabSchedules = (
    updatedSchedules: { id: string; labSchedule: LabSchedule; hbDate?: string; prevHbValue?: number; isSelectiveHb?: boolean }[],
    scope?: LabScheduleScope,
    targetMonth?: string
  ) => {
    const effectiveScope = scope || 'PILIHAN';
    const effectiveTargetMonth = targetMonth || getNextYearMonth(selectedMonth);

    handleModeChange(effectiveTargetMonth, effectiveScope);
    void saveMonthlySettingToSupabase(effectiveTargetMonth, effectiveScope);

    const scheduleMap = new Map(updatedSchedules.map((item) => [item.id, item]));

    // 1. Update status labSchedule di bulan berjalan
    const updatedCurrentMonth = patientsRef.current.map((patient) => {
      const item = scheduleMap.get(patient.id);
      if (!item) return patient;

      return {
        ...patient,
        labSchedule: item.labSchedule,
        prevHbValue: item.prevHbValue !== undefined ? item.prevHbValue : patient.prevHbValue,
        isSelectiveHb: item.isSelectiveHb !== undefined ? item.isSelectiveHb : patient.isSelectiveHb,
        updatedAt: new Date().toISOString(),
      };
    });

    setPatients(updatedCurrentMonth);
    trackSupabaseWrite(syncMonthToSupabase(selectedMonth, updatedCurrentMonth, 'upsert'));

    // 2. OTOMATIS GENERATE & SIMPAN DATA UNTUK BULAN SELANJUTNYA (effectiveTargetMonth) DI SUPABASE:
    const targetMonthPatients: PatientRecord[] = patientsRef.current.map((p) => {
      const targetFirstDate = getFirstHDDateOfMonth(
        effectiveTargetMonth,
        p.scheduleDay,
        p.singleDay,
        p.hdFrequency,
        p.lastHdDate
      ).dateString;

      const priorHb = (typeof p.hbValue === 'number' && p.hbValue > 0)
        ? p.hbValue
        : (p.labSchedule?.status === 'Selesai' && typeof p.labSchedule.resultHb === 'number' && p.labSchedule.resultHb > 0
          ? p.labSchedule.resultHb
          : 0);

      const isCandidate = (priorHb > 0 && priorHb < 9.0) || isSelectiveHbCandidate({ ...p, prevHbValue: priorHb });

      if (effectiveScope === 'SELURUH') {
        const reco = calculateClinicalRecommendation(0, p.hdFrequency);
        const weeks = generateDefaultWeeks('MENUNGGU_HASIL_LAB', effectiveTargetMonth, p.hdFrequency, p.scheduleDay, p.singleDay, p.lastHdDate);
        return {
          ...p,
          hbValue: 0,
          prevHbValue: priorHb,
          hbDate: targetFirstDate,
          monthPeriod: effectiveTargetMonth,
          recommendation: reco,
          overallStatus: 'Menunggu',
          weeks,
          dailyRecords: {},
          labSchedule: {
            scheduledDate: targetFirstDate,
            testType: 'Rutin Hb (Evaluasi EPO)',
            status: 'Terjadwal',
            notes: 'Evaluasi rutin awal bulan (Cek Hb Seluruh Pasien)',
            isSelectiveHb: false,
          },
          updatedAt: new Date().toISOString(),
        };
      } else {
        if (priorHb >= 9.0 && !isCandidate) {
          const reco = calculateClinicalRecommendation(priorHb, p.hdFrequency);
          const weeks = generateDefaultWeeks(reco.category, effectiveTargetMonth, p.hdFrequency, p.scheduleDay, p.singleDay, p.lastHdDate);
          return {
            ...p,
            hbValue: priorHb,
            prevHbValue: priorHb,
            hbDate: targetFirstDate,
            monthPeriod: effectiveTargetMonth,
            recommendation: reco,
            overallStatus: reco.category === 'TRANSFUSI_2_RAWAT_INAP' ? 'Perlu Perhatian' : 'Berjalan',
            weeks,
            dailyRecords: {},
            labSchedule: {
              scheduledDate: '',
              testType: 'Rutin Hb (Evaluasi EPO)',
              status: 'Tidak Ada Jadwal',
              notes: `Tidak dijadwalkan Cek Hb bulan depan (Hb acuan ${priorHb.toFixed(1)} g/dL)`,
              isSelectiveHb: false,
            },
            updatedAt: new Date().toISOString(),
          };
        } else {
          const reco = calculateClinicalRecommendation(0, p.hdFrequency);
          const weeks = generateDefaultWeeks('MENUNGGU_HASIL_LAB', effectiveTargetMonth, p.hdFrequency, p.scheduleDay, p.singleDay, p.lastHdDate);
          return {
            ...p,
            hbValue: 0,
            prevHbValue: priorHb,
            hbDate: targetFirstDate,
            monthPeriod: effectiveTargetMonth,
            recommendation: reco,
            overallStatus: 'Menunggu',
            weeks,
            dailyRecords: {},
            labSchedule: {
              scheduledDate: targetFirstDate,
              testType: 'Cek Hb Pilihan (Hb ≤ 8.9)',
              status: 'Terjadwal',
              notes: `⭐ Cek Hb Pilihan: Evaluasi anemia (Hb acuan ${priorHb > 0 ? priorHb.toFixed(1) : '≤ 8.9'} g/dL)`,
              isSelectiveHb: true,
              selectiveReason: `Nilai Hb acuan ≤ 8.9 g/dL (${priorHb > 0 ? priorHb.toFixed(1) : '≤ 8.9'})`,
            },
            updatedAt: new Date().toISOString(),
          };
        }
      }
    });

    trackSupabaseWrite(
      syncMonthToSupabase(effectiveTargetMonth, targetMonthPatients, 'upsert', effectiveScope).then((res) => {
        if (res.ok) void refreshSupabaseStatus();
        return res;
      })
    );

    if (selectedMonth === effectiveTargetMonth) {
      setPatients(targetMonthPatients);
    }

    const isScopePilihan = effectiveScope === 'PILIHAN';
    const scheduledCount = updatedSchedules.filter((s) => s.labSchedule.status === 'Terjadwal').length;
    setToastNotification({
      type: 'success',
      message: isScopePilihan
        ? `Jadwal Cek HB Pilihan tersimpan di Supabase untuk ${effectiveTargetMonth}! Pasien stabil (≥ 9.0) otomatis melanjutkan nilai bulan lalu, pasien anemia (≤ 8.9) berstatus 0 (Menunggu Hasil Lab).`
        : `Jadwal Cek HB Seluruh Pasien tersimpan di Supabase untuk ${effectiveTargetMonth}! Seluruh (${scheduledCount}) pasien berstatus 0 (Menunggu Hasil Lab).`,
    });
  };

  const pendingHbCount = patients.filter((p) => p.hbValue <= 0).length;
  const scheduledLabCount = patients.filter((p) => p.labSchedule?.status === 'Terjadwal' || (!p.labSchedule && p.hbValue <= 0)).length;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans selection:bg-rose-600 selection:text-white">
      
      {/* Toast Notification Banner */}
      {toastNotification && (
        <div className="print:hidden fixed top-20 right-4 z-50 max-w-md animate-in slide-in-from-top-4 duration-200">
          <div className={`p-4 rounded-xl shadow-xl border flex items-start gap-3 text-xs ${
            toastNotification.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-100 dark:border-emerald-700'
              : toastNotification.type === 'error'
              ? 'bg-rose-50 text-rose-900 border-rose-300 dark:bg-rose-950 dark:text-rose-100 dark:border-rose-700'
              : 'bg-indigo-50 text-indigo-900 border-indigo-300 dark:bg-indigo-950 dark:text-indigo-100 dark:border-indigo-700'
          }`}>
            {toastNotification.type === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />}
            {toastNotification.type === 'error' && <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />}
            {toastNotification.type === 'info' && <Info className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />}
            <div className="flex-1 font-medium">{toastNotification.message}</div>
            <button
              onClick={() => setToastNotification(null)}
              className="text-slate-400 hover:text-slate-600 ml-2"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Main App Header */}
      <div className="print:hidden">
        <Header
          selectedMonth={selectedMonth}
          onMonthChange={handleMonthChange}
          onOpenSyncModal={() => setIsSyncModalOpen(true)}
          onOpenMonthlyHbModal={() => setIsMonthlyHbModalOpen(true)}
          onOpenAnnualHbModal={() => setIsAnnualHbModalOpen(true)}
          onOpenLabScheduleModal={() => setIsLabScheduleModalOpen(true)}
          onOpenCalculatorModal={() => setIsCalculatorModalOpen(true)}
          onOpenPrintModal={() => setIsPrintModalOpen(true)}
          onOpenEpoSchedulePrintModal={() => setIsEpoSchedulePrintModalOpen(true)}
          onOpenExportExcelModal={() => {
            setExportExcelTarget('ALL');
            setIsExportExcelModalOpen(true);
          }}
          onOpenAddPatientModal={() => {
            setEditingPatient(null);
            setIsPatientModalOpen(true);
          }}
          onOpenBulkImportModal={() => setIsBulkImportModalOpen(true)}
          onOpenWorkflowGuide={() => setIsWorkflowGuideOpen(true)}
          isSyncing={isSyncing}
          pendingHbCount={pendingHbCount}
          scheduledLabCount={scheduledLabCount}
          supabaseStatus={supabaseStatus}
        />
      </div>

      {/* Main Content Area */}
      <main className="print:hidden flex-1 max-w-[1920px] 2xl:max-w-[2400px] w-full mx-auto px-3 sm:px-5 lg:px-6 py-4 sm:py-5 space-y-4">
        
        {/* Indikator Loading Supabase */}
        {isSyncing && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-medium flex items-center gap-2">
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600 shrink-0" />
            <span>Memuat data bulan {selectedMonth} dari Supabase...</span>
          </div>
        )}

        {/* Supabase Database Setup Banner */}
        {supabaseStatus && (!supabaseStatus.configured || !supabaseStatus.schemaReady) && (
          <div className="bg-gradient-to-r from-emerald-700 via-teal-700 to-slate-800 text-white rounded-xl px-4 py-3 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-white/15 shrink-0">
                <Database className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-xs sm:text-sm">
                  {!supabaseStatus.configured
                    ? 'Database Utama Supabase Belum Terhubung'
                    : 'Buat Tabel Schema Supabase untuk Penyimpanan Utama'}
                </h3>
                <p className="text-[11px] text-emerald-100/90">
                  {!supabaseStatus.configured
                    ? 'Tambahkan SUPABASE_SERVICE_ROLE_KEY di environment variables agar data tersimpan penuh di Supabase.'
                    : 'Salin & jalankan SQL Schema di Supabase Dashboard > SQL Editor agar database siap digunakan.'}
                </p>
              </div>
            </div>
            <button
              onClick={() => setIsSyncModalOpen(true)}
              className="h-8 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg bg-white text-emerald-800 hover:bg-emerald-50 active:bg-emerald-100 shadow-xs transition cursor-pointer shrink-0"
            >
              <span>Setup Database</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Clinical Protocol & Key Statistics */}
        <DashboardStats
          patients={patients}
          selectedMonth={selectedMonth}
          activeMonthMode={monthScheduleModes[selectedMonth]}
        />

        {/* Past Month Archive Protection Banner */}
        {isPastMonth && (
          <div className={`px-3.5 py-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs transition ${
            isPastMonthUnlocked
              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200'
              : 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
          }`}>
            <div className="flex items-center gap-2.5">
              <span className={`p-1.5 rounded-lg text-white shrink-0 ${
                isPastMonthUnlocked ? 'bg-amber-600' : 'bg-slate-700'
              }`}>
                {isPastMonthUnlocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              </span>
              <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2">
                <span className="font-bold">
                  {isPastMonthUnlocked ? 'Mode Koreksi Bulan Lampau Aktif' : 'Arsip Bulan Lampau Terkunci'}
                </span>
                <span className="hidden sm:inline text-slate-400">•</span>
                <span className="text-[11px] text-slate-600 dark:text-slate-400">
                  {isPastMonthUnlocked
                    ? 'Anda dapat mengoreksi riwayat tindakan pasien.'
                    : 'Melindungi rekam medis historis dari perubahan tidak disengaja.'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsPastMonthUnlocked(!isPastMonthUnlocked)}
              className={`h-7 px-2.5 rounded-lg font-semibold text-xs transition cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0 ${
                isPastMonthUnlocked
                  ? 'bg-slate-700 hover:bg-slate-800 text-white'
                  : 'bg-amber-600 hover:bg-amber-700 text-white'
              }`}
            >
              {isPastMonthUnlocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              <span>{isPastMonthUnlocked ? 'Kunci Kembali' : 'Buka Kunci Edit'}</span>
            </button>
          </div>
        )}

        {/* Patient Table & Schedule Management */}
        <PatientTable
          patients={patients}
          selectedMonth={selectedMonth}
          onMonthChange={handleMonthChange}
          activeSheetTab={activeSheetTab}
          onSheetTabChange={setActiveSheetTab}
          isLocked={isPastMonth && !isPastMonthUnlocked}
          onLockedNotice={() => {
            setToastNotification({
              type: 'info',
              message: 'Data bulan lampau sedang dalam mode arsip terkunci. Klik tombol "Buka Kunci Edit" di atas tabel jika ingin mengubah data.',
            });
          }}
          onEditPatient={(patient) => {
            if (isPastMonth && !isPastMonthUnlocked) {
              setToastNotification({
                type: 'info',
                message: 'Data bulan lampau sedang dalam mode arsip terkunci. Buka kunci terlebih dahulu untuk mengedit pasien.',
              });
              return;
            }
            setEditingPatient(patient);
            setIsPatientModalOpen(true);
          }}
          onDeletePatient={(patientId) => {
            if (isPastMonth && !isPastMonthUnlocked) {
              setToastNotification({
                type: 'info',
                message: 'Data bulan lampau sedang dalam mode arsip terkunci. Buka kunci terlebih dahulu untuk menghapus pasien.',
              });
              return;
            }
            handleDeletePatient(patientId);
          }}
          onUpdateWeekStatus={handleUpdateWeekStatus}
          onUpdateDateAction={handleUpdateDateAction}
          onRescheduleDate={handleRescheduleDate}
          onCancelReschedule={handleCancelReschedule}
          onUpdateMidMonthHb={handleUpdateMidMonthHb}
          onOpenBulkImportModal={() => setIsBulkImportModalOpen(true)}
          onOpenAddPatientModal={() => {
            setEditingPatient(null);
            setIsPatientModalOpen(true);
          }}
          onOpenMonthlyHbModal={() => setIsMonthlyHbModalOpen(true)}
          onOpenLabScheduleModal={() => setIsLabScheduleModalOpen(true)}
          onOpenExportExcelModal={(target) => {
            setExportExcelTarget(target || 'ALL');
            setIsExportExcelModalOpen(true);
          }}
          onOpenEpoSchedulePrintModal={() => setIsEpoSchedulePrintModalOpen(true)}
          isSyncing={isSyncing}
          activeMonthMode={monthScheduleModes[selectedMonth]}
        />

      </main>

      {/* Footer */}
      <footer className="print:hidden bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-2.5 text-[11px] text-slate-500 dark:text-slate-400 text-center">
        <p className="flex items-center justify-center gap-1.5 flex-wrap px-4">
          <strong className="text-rose-700 dark:text-rose-400 font-bold">EPOCARE</strong>
          <span>•</span>
          <span>RS Happy Land Medical Centre</span>
        </p>
      </footer>

      {/* Modals */}
      <PatientModal
        isOpen={isPatientModalOpen}
        onClose={() => {
          setIsPatientModalOpen(false);
          setEditingPatient(null);
        }}
        onSave={handleSavePatient}
        initialPatient={editingPatient}
        defaultScheduleDay={activeSheetTab !== 'ALL' ? activeSheetTab : undefined}
        currentMonth={selectedMonth}
      />

      <GoogleSheetsSyncModal
        isOpen={isSyncModalOpen}
        onClose={() => setIsSyncModalOpen(false)}
        selectedMonth={selectedMonth}
        onSelectMonth={(month) => void handleMonthChange(month)}
        onOpenExportExcelModal={() => {
          setExportExcelTarget('ALL');
          setIsExportExcelModalOpen(true);
        }}
        supabaseStatus={supabaseStatus}
        onRefreshSupabaseStatus={refreshSupabaseStatus}
        onReloadCurrentMonthFromSupabase={() => loadMonthFromSupabase(selectedMonth, { force: true })}
      />

      <ClinicalCalculatorModal
        isOpen={isCalculatorModalOpen}
        onClose={() => setIsCalculatorModalOpen(false)}
        onApplyToNewPatient={(hb) => {
          setEditingPatient(null);
          setIsPatientModalOpen(true);
        }}
      />

      <PrintReportModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        patients={patients}
        selectedMonth={selectedMonth}
        activeMonthMode={monthScheduleModes[selectedMonth]}
        onSwitchToEpoSchedule={() => {
          setIsPrintModalOpen(false);
          setIsEpoSchedulePrintModalOpen(true);
        }}
      />

      <EpoSchedulePrintModal
        isOpen={isEpoSchedulePrintModalOpen}
        onClose={() => setIsEpoSchedulePrintModalOpen(false)}
        patients={patients}
        selectedMonth={selectedMonth}
        activeMonthMode={monthScheduleModes[selectedMonth]}
      />

      <BulkImportModal
        isOpen={isBulkImportModalOpen}
        onClose={() => setIsBulkImportModalOpen(false)}
        onImportPatients={handleImportPatients}
        selectedMonth={selectedMonth}
      />

      <MonthlyHbInputModal
        isOpen={isMonthlyHbModalOpen}
        onClose={() => setIsMonthlyHbModalOpen(false)}
        patients={patients}
        selectedMonth={selectedMonth}
        activeMonthMode={monthScheduleModes[selectedMonth]}
        onModeChange={handleModeChange}
        onMonthChange={handleMonthChange}
        onSaveBatchHb={handleSaveBatchHb}
        onOpenLabScheduleModal={() => {
          setIsMonthlyHbModalOpen(false);
          setIsLabScheduleModalOpen(true);
        }}
        onOpenWorkflowGuide={() => setIsWorkflowGuideOpen(true)}
      />

      <LabScheduleModal
        isOpen={isLabScheduleModalOpen}
        onClose={() => setIsLabScheduleModalOpen(false)}
        patients={patients}
        selectedMonth={selectedMonth}
        monthScheduleModes={monthScheduleModes}
        onModeChange={handleModeChange}
        onMonthChange={handleMonthChange}
        onSaveLabSchedules={handleSaveLabSchedules}
      />

      <ExportExcelModal
        isOpen={isExportExcelModalOpen}
        onClose={() => setIsExportExcelModalOpen(false)}
        patients={patients}
        selectedMonth={selectedMonth}
        onMonthChange={handleMonthChange}
        initialSchedule={exportExcelTarget}
        activeMonthMode={monthScheduleModes[selectedMonth]}
      />

      <WorkflowGuideModal
        isOpen={isWorkflowGuideOpen}
        onClose={() => setIsWorkflowGuideOpen(false)}
        onOpenMonthlyHbModal={() => setIsMonthlyHbModalOpen(true)}
        onOpenLabScheduleModal={() => setIsLabScheduleModalOpen(true)}
      />

      <AnnualHbModal
        isOpen={isAnnualHbModalOpen}
        onClose={() => setIsAnnualHbModalOpen(false)}
        initialYear={selectedMonth.slice(0, 4)}
        onSelectMonth={(month) => {
          setIsAnnualHbModalOpen(false);
          void handleMonthChange(month);
        }}
      />

    </div>
  );
}
