import React, { useState, useEffect } from 'react';
import { 
  Search, 
  Calendar, 
  Edit3, 
  Trash2, 
  Check, 
  Clock, 
  X, 
  AlertCircle, 
  Syringe, 
  Droplet, 
  ChevronDown, 
  ChevronLeft,
  ChevronRight,
  Info, 
  Sun, 
  Sunset, 
  ClipboardPaste, 
  Plus, 
  Users, 
  FlaskConical, 
  ArrowRightLeft
} from 'lucide-react';
import { PatientRecord, DoseStatus, HDDaySchedule, HDShift, PatientLifeStatus, LabScheduleScope } from '../types/dialysis';
import {
  getHbProtocolStyle,
  getEffectivePatientRecommendation,
  getEffectivePatientHb,
  sortPatientsAlphabetically,
  isStoppedPatient,
} from '../services/clinicalRules';
import { CellQuickMenuPopover, QuickMenuData } from './CellQuickMenuPopover';
import { 
  getMonthDaysInfo, 
  isDateInHDDay, 
  isPrimaryHDDay, 
  isPatientHbCheckDay, 
  getHDSessionWeek, 
  getPairedHDDate, 
  getDateDoseDisplayInfo, 
  DateDoseInfo,
  getActiveHDDaySchedule,
  getTodayDayName
} from '../services/googleSheets';

interface PatientTableProps {
  patients: PatientRecord[];
  selectedMonth: string;
  onMonthChange?: (month: string) => void;
  onEditPatient: (patient: PatientRecord) => void;
  onDeletePatient: (patientId: string) => void;
  onUpdateWeekStatus: (
    patientId: string, 
    weekKey: 'week1' | 'week2' | 'week3' | 'week4', 
    newStatus: DoseStatus,
    nurseName?: string
  ) => void;
  onUpdateDateAction?: (
    patientId: string,
    dateNumber: number,
    newStatus: DoseStatus,
    nurseName?: string,
    notes?: string,
    customCellText?: string,
    doseIU?: number
  ) => void;
  onRescheduleDate?: (
    patientId: string,
    sourceDate: number,
    targetDate: number,
    notes?: string
  ) => void;
  onCancelReschedule?: (
    patientId: string,
    dateNumber: number
  ) => void;
  onUpdateMidMonthHb?: (
    patientId: string,
    newHb: number,
    testDate: string,
    notes?: string,
    dateNumber?: number
  ) => void;
  onOpenBulkImportModal?: () => void;
  onOpenAddPatientModal?: () => void;
  onOpenMonthlyHbModal?: () => void;
  onOpenLabScheduleModal?: (patientId?: string) => void;
  onOpenExportExcelModal?: (schedule?: HDDaySchedule | 'ALL') => void;
  onOpenEpoSchedulePrintModal?: () => void;
  isSyncing?: boolean;
  isLocked?: boolean;
  onLockedNotice?: () => void;
  activeSheetTab?: HDDaySchedule | 'ALL';
  onSheetTabChange?: (tab: HDDaySchedule | 'ALL') => void;
  activeMonthMode?: LabScheduleScope;
}

/**
 * Tanda Visual Khusus Sel yang Memiliki Tindakan UPDATE HB
 */
const HbUpdateBadge: React.FC<{ info: DateDoseInfo; patientHb?: number }> = ({ info, patientHb }) => {
  if (!info.isHbUpdateDate) return null;
  const hbDisplay = info.updatedHbValue !== undefined ? info.updatedHbValue.toFixed(1) : (patientHb && patientHb > 0 ? patientHb.toFixed(1) : '');

  return (
    <span 
      className="absolute -top-1.5 -right-1 bg-rose-600 text-white font-bold text-[7px] px-1 py-[1px] rounded-full shadow-xs border border-white dark:border-slate-900 leading-none z-20 select-none pointer-events-none"
      title={`UPDATE HB: ${hbDisplay ? `${hbDisplay} g/dL` : 'Tercatat'}`}
    >
      Hb {hbDisplay || ''}
    </span>
  );
};

export const PatientTable: React.FC<PatientTableProps> = ({
  patients,
  selectedMonth,
  onMonthChange,
  onEditPatient,
  onDeletePatient,
  onUpdateWeekStatus,
  onUpdateDateAction,
  onRescheduleDate,
  onCancelReschedule,
  onUpdateMidMonthHb,
  onOpenBulkImportModal,
  onOpenAddPatientModal,
  onOpenMonthlyHbModal,
  onOpenLabScheduleModal,
  onOpenExportExcelModal,
  onOpenEpoSchedulePrintModal,
  isSyncing = false,
  isLocked = false,
  onLockedNotice,
  activeSheetTab: activeSheetTabProp,
  onSheetTabChange,
  activeMonthMode,
}) => {
  // Jadwal HD Aktif Hari Ini (Otomatis deteksi real-time)
  const todayActiveSchedule = getActiveHDDaySchedule();
  const todayDayName = getTodayDayName();

  // Aktif Sheet Tab: Menggunakan prop jika dikontrol, atau internal state default hari aktif
  const [internalActiveSheetTab, setInternalActiveSheetTab] = useState<HDDaySchedule | 'ALL'>(() => getActiveHDDaySchedule());
  const activeSheetTab = activeSheetTabProp !== undefined ? activeSheetTabProp : internalActiveSheetTab;
  const setActiveSheetTab = (tab: HDDaySchedule | 'ALL') => {
    setInternalActiveSheetTab(tab);
    onSheetTabChange?.(tab);
  };
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedShiftFilter, setSelectedShiftFilter] = useState<string>('ALL');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('ALL');

  // Format Nama Bulan untuk Judul
  const [yearStr, monthStr] = (selectedMonth || '2026-09').split('-');
  const currentYear = parseInt(yearStr, 10) || new Date().getFullYear();
  const currentMonthNum = parseInt(monthStr, 10) || (new Date().getMonth() + 1);
  const monthDate = new Date(currentYear, currentMonthNum - 1, 1);
  const monthLabel = monthDate.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  const currentMonthName = monthDate.toLocaleDateString('id-ID', { month: 'long' });

  // Popover Interaktif Pemilih Bulan & Tahun serta Legenda Matriks
  const [isMonthPickerOpen, setIsMonthPickerOpen] = useState(false);
  const [isLegendOpen, setIsLegendOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState<number>(currentYear);

  useEffect(() => {
    setPickerYear(currentYear);
  }, [currentYear]);

  const INDONESIA_MONTH_LIST = [
    { num: '01', name: 'Januari' },
    { num: '02', name: 'Februari' },
    { num: '03', name: 'Maret' },
    { num: '04', name: 'April' },
    { num: '05', name: 'Mei' },
    { num: '06', name: 'Juni' },
    { num: '07', name: 'Juli' },
    { num: '08', name: 'Agustus' },
    { num: '09', name: 'September' },
    { num: '10', name: 'Oktober' },
    { num: '11', name: 'November' },
    { num: '12', name: 'Desember' }
  ];

  // Nama bulan sebelumnya (contoh: "September" jika bulan aktif "Oktober")
  const prevMonthDate = new Date(currentYear, currentMonthNum - 2, 1);
  const prevMonthName = prevMonthDate.toLocaleDateString('id-ID', { month: 'long' });

  // Menu Popup Cepat saat Tombol Sel Diklik (Diekstrak ke CellQuickMenuPopover)
  const [quickMenuData, setQuickMenuData] = useState<QuickMenuData | null>(null);

  const monthInfo = getMonthDaysInfo(selectedMonth);

  const handleCellClick = (
    patient: PatientRecord,
    dateNumber: number,
    info: DateDoseInfo,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    if (isLocked) {
      if (onLockedNotice) onLockedNotice();
      return;
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const popoverWidth = 320;
    let x = rect.left;
    if (x + popoverWidth > window.innerWidth - 16) {
      x = window.innerWidth - popoverWidth - 16;
    }
    if (x < 16) x = 16;
    let y = rect.bottom + 6;
    if (y + 390 > window.innerHeight) {
      y = Math.max(16, rect.top - 380);
    }

    setQuickMenuData({ patient, dateNumber, info, x, y });
  };

  // Tampilan Matriks Sebulan Penuh (Tanggal 1 s/d Akhir Bulan)
  const totalDays = monthInfo.daysInMonth;
  const displayedDays = monthInfo.days;

  const realNow = new Date();
  const currentRealYM = `${realNow.getFullYear()}-${String(realNow.getMonth() + 1).padStart(2, '0')}`;
  const realTodayDate = selectedMonth === currentRealYM ? realNow.getDate() : -1;


  // Mode Pengurutan Pasien Berdasarkan Abjad Nama (A - Z secara otomatis)
  const [sortOrder, setSortOrder] = useState<'ASC' | 'DESC'>('ASC');

  // Filter Pasien (Sheet, Search, Shift, dan Status Pasien) - Otomatis terurut sesuai abjad nama
  const filteredPatients = sortPatientsAlphabetically(
    patients.filter((patient) => {
      const matchesSheet = activeSheetTab === 'ALL' || patient.scheduleDay === activeSheetTab;
      const matchesSearch = 
        patient.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        patient.noRm.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesShift = selectedShiftFilter === 'ALL' || patient.scheduleShift === selectedShiftFilter;
      
      const pStatus = patient.patientStatus || 'Aktif';
      const matchesStatus = 
        selectedStatusFilter === 'ALL'
          ? true
          : selectedStatusFilter === 'NON_AKTIF'
          ? pStatus !== 'Aktif'
          : pStatus === selectedStatusFilter;

      return matchesSheet && matchesSearch && matchesShift && matchesStatus;
    }),
    sortOrder
  );

  // Hitung jumlah pasien per status
  const countAktif = patients.filter((p) => !p.patientStatus || p.patientStatus === 'Aktif').length;
  const countMeninggal = patients.filter((p) => p.patientStatus === 'Meninggal Dunia').length;
  const countPindah = patients.filter((p) => p.patientStatus === 'Pindah RS').length;
  const countRanap = patients.filter((p) => p.patientStatus === 'Rawat Inap').length;
  const countBerhenti = patients.filter((p) => p.patientStatus === 'Berhenti HD').length;
  const countNonAktif = countMeninggal + countPindah + countRanap + countBerhenti;

  // Pisahkan Pasien Berdasarkan Shift (Otomatis Terurut Sesuai Abjad A - Z)
  const pagiPatients = sortPatientsAlphabetically(
    filteredPatients.filter((p) => p.scheduleShift.includes('Pagi')),
    sortOrder
  );
  const siangPatients = sortPatientsAlphabetically(
    filteredPatients.filter((p) => p.scheduleShift.includes('Siang')),
    sortOrder
  );
  const lainnyaPatients = sortPatientsAlphabetically(
    filteredPatients.filter((p) => !p.scheduleShift.includes('Pagi') && !p.scheduleShift.includes('Siang')),
    sortOrder
  );

  // Pasien pada sheet aktif saat ini (untuk badge tombol pilihan shift)
  const currentSheetPatients = patients.filter((p) => activeSheetTab === 'ALL' || p.scheduleDay === activeSheetTab);
  const countCurrentSheetPagi = currentSheetPatients.filter((p) => p.scheduleShift.includes('Pagi')).length;
  const countCurrentSheetSiang = currentSheetPatients.filter((p) => p.scheduleShift.includes('Siang')).length;

  // Hitung jumlah pasien per sheet untuk badge tab
  const countSeninKamis = patients.filter((p) => p.scheduleDay === 'Senin - Kamis').length;
  const countSelasaJumat = patients.filter((p) => p.scheduleDay === 'Selasa - Jumat').length;
  const countRabuSabtu = patients.filter((p) => p.scheduleDay === 'Rabu - Sabtu').length;

  // Akumulator Baris Total Harian Bawah
  const dailyPagi = new Array(monthInfo.daysInMonth).fill(0);
  const dailySiang = new Array(monthInfo.daysInMonth).fill(0);
  const dailyCekHb = new Array(monthInfo.daysInMonth).fill(0);
  const dailyEpoTerjadwal = new Array(monthInfo.daysInMonth).fill(0);
  const dailyEpoKeluar = new Array(monthInfo.daysInMonth).fill(0);
  const dailyPrc = new Array(monthInfo.daysInMonth).fill(0);
  const dailyTotal = new Array(monthInfo.daysInMonth).fill(0);

  const activeFilteredPatients = filteredPatients.filter((p) => !isStoppedPatient(p));

  activeFilteredPatients.forEach((patient) => {
    for (let d = 1; d <= monthInfo.daysInMonth; d++) {
      const info = getDateDoseDisplayInfo(patient, d, monthInfo, activeMonthMode);
      if (info.isHD) {
        if (!info.rescheduledToDate) {
          dailyTotal[d - 1]++;
          if (patient.scheduleShift.includes('Pagi')) dailyPagi[d - 1]++;
          else dailySiang[d - 1]++;
        }

        if (info.cellCode === 'Cek') {
          dailyCekHb[d - 1]++;
        } else if (info.cellCode === '2000') {
          dailyEpoTerjadwal[d - 1] += 1;
        } else if (info.cellCode === '4000') {
          dailyEpoTerjadwal[d - 1] += 2;
        } else if (info.cellCode === '✅') {
          dailyEpoKeluar[d - 1] += (info.doseIU === 4000 ? 2 : 1);
        }

        if (info.cellCode === 'PRC 2') {
          dailyPrc[d - 1] += 2;
        } else if (info.cellCode === 'PRC 1') {
          dailyPrc[d - 1] += 1;
        }
      }
    }
  });

  // Render satu baris pasien pada tampilan matriks kalender
  const renderPatientMatrixRow = (patient: PatientRecord, displayNo: number) => {
    const reco = getEffectivePatientRecommendation(patient, selectedMonth, activeMonthMode);
    const effectiveHb = getEffectivePatientHb(patient, selectedMonth, activeMonthMode);
    let patientEpoGiven = 0;

    return (
      <tr
        key={`${patient.id || patient.noRm}-${patient.scheduleDay}-${patient.scheduleShift}-${displayNo}`}
        className="h-8 hover:bg-blue-50/50 dark:hover:bg-slate-800/40 divide-x divide-slate-200 dark:divide-slate-800 transition"
      >
        {/* No */}
        <td className="py-1 px-1.5 text-center font-mono text-[10px] text-slate-400 sticky left-0 z-10 bg-white dark:bg-slate-900 w-[35px] min-w-[35px]">
          {displayNo}
        </td>

        {/* Nama Pasien & Status Keaktifan */}
        <td className={`py-1 px-2 font-bold sticky left-[35px] z-10 truncate max-w-[170px] min-w-[170px] ${
          patient.patientStatus === 'Meninggal Dunia'
            ? 'bg-slate-100/90 dark:bg-slate-900/90 text-slate-500 dark:text-slate-400'
            : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
        }`}>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span 
              className={`truncate max-w-[105px] ${patient.patientStatus === 'Meninggal Dunia' ? 'line-through text-slate-600 dark:text-slate-400' : ''}`} 
              title={`${patient.name}${patient.patientStatus && patient.patientStatus !== 'Aktif' ? ` • Status: ${patient.patientStatus}` : ''}${patient.statusDate ? ` (${patient.statusDate})` : ''}${patient.statusNotes ? ` — ${patient.statusNotes}` : ''}`}
            >
              {patient.name}
            </span>
            {patient.patientStatus === 'Meninggal Dunia' && (
              <span 
                className="px-1 py-0.2 rounded text-[7.5px] font-black bg-slate-900 text-white dark:bg-slate-800 shadow-2xs shrink-0"
                title={`Pasien Meninggal Dunia${patient.statusDate ? ` pada ${patient.statusDate}` : ''}${patient.statusNotes ? ` (${patient.statusNotes})` : ''}`}
              >
                Wafat
              </span>
            )}
            {patient.patientStatus === 'Pindah RS' && (
              <span 
                className="px-1 py-0.2 rounded text-[7.5px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950 dark:text-amber-200 shrink-0"
                title={`Pasien Pindah RS${patient.statusDate ? ` pada ${patient.statusDate}` : ''}${patient.statusNotes ? ` (${patient.statusNotes})` : ''}`}
              >
                Pindah RS
              </span>
            )}
            {patient.patientStatus === 'Rawat Inap' && (
              <span 
                className="px-1 py-0.2 rounded text-[7.5px] font-extrabold bg-purple-100 text-purple-900 border border-purple-300 dark:bg-purple-950 dark:text-purple-200 shrink-0"
                title={`Pasien Sedang Rawat Inap${patient.statusDate ? ` sejak ${patient.statusDate}` : ''}${patient.statusNotes ? ` (${patient.statusNotes})` : ''}`}
              >
                Ranap
              </span>
            )}
            {patient.patientStatus === 'Berhenti HD' && (
              <span 
                className="px-1 py-0.2 rounded text-[7.5px] font-extrabold bg-rose-100 text-rose-900 border border-rose-300 dark:bg-rose-950 dark:text-rose-200 shrink-0"
                title={`Pasien Berhenti/Cuti HD${patient.statusDate ? ` sejak ${patient.statusDate}` : ''}${patient.statusNotes ? ` (${patient.statusNotes})` : ''}`}
              >
                Berhenti
              </span>
            )}
          </div>
        </td>

        {/* Jadwal Shift (sebelumnya No. RM) */}
        <td 
          className="py-1 px-1.5 font-semibold text-[9px] sticky left-[195px] z-10 bg-white dark:bg-slate-900 min-w-[85px] max-w-[85px] text-center whitespace-nowrap"
          title={`Jadwal Shift: ${patient.scheduleShift} • ${patient.scheduleDay}${patient.noRm ? ` (No. RM: ${patient.noRm})` : ''}`}
        >
          <div className="flex items-center justify-center gap-1">
            <span className={`px-1.5 py-0.5 rounded font-bold ${
              patient.scheduleShift.includes('Pagi')
                ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
            }`}>
              {patient.scheduleShift.includes('Pagi') ? 'Pagi (P)' : 'Siang (S)'}
            </span>
            {patient.hdFrequency === '1 kali dalam satu minggu' && (
              <span 
                className="px-1 py-0.5 rounded text-[8px] font-bold bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300/60" 
                title={`Frekuensi HD: 1 kali dalam satu minggu (Hari ${patient.singleDay || 'Rutin'})`}
              >
                1x
              </span>
            )}
            {patient.hdFrequency === '1 kali / 2 minggu' && (
              <span 
                className="px-1 py-0.5 rounded text-[8px] font-bold bg-purple-50 text-purple-800 dark:bg-purple-950 dark:text-purple-300 border border-purple-300/60" 
                title={`Frekuensi HD: 1 kali / 2 minggu (Hari ${patient.singleDay || 'Rutin'} • Siklus 14 hari)`}
              >
                1x/2mgg
              </span>
            )}
          </div>
        </td>

        {/* Nilai HB Bulan Sebelumnya (HB + Nama Bulan Lalu) */}
        {(() => {
          const prevHbVal = (typeof patient.prevHbValue === 'number' && !isNaN(patient.prevHbValue) && patient.prevHbValue > 0)
            ? Number(patient.prevHbValue.toFixed(1))
            : 0;
          return (
            <td 
              className="py-1 px-1 text-center font-mono text-[10.5px] font-bold min-w-[80px] bg-slate-50/50 dark:bg-slate-850/50"
              title={`Nilai HB ${prevMonthName}: ${prevHbVal > 0 ? `${prevHbVal.toFixed(1)} g/dL` : '0.0 g/dL (Belum tercatat)'}`}
            >
              {prevHbVal > 0 ? (
                <span className="text-slate-700 dark:text-slate-300">
                  {prevHbVal.toFixed(1)}
                </span>
              ) : (
                <span className="text-slate-400 dark:text-slate-600 font-normal">-</span>
              )}
            </td>
          );
        })()}

        {/* Hb Bulan Berjalan (HB + Nama Bulan Aktif) */}
        {(() => {
          const displayHb = typeof effectiveHb === 'number' && !isNaN(effectiveHb) && effectiveHb > 0
            ? Number(effectiveHb.toFixed(1))
            : 0;
          const { cellClass, colorClass, protocolName } = getHbProtocolStyle(displayHb);
          return (
            <td 
              className={`py-1 px-1 text-center font-mono text-[11px] font-black min-w-[75px] transition-colors ${cellClass}`}
              title={
                displayHb > 0
                  ? `Kadar HB ${currentMonthName}: ${displayHb.toFixed(1)} g/dL • ${protocolName}`
                  : `Kadar HB ${currentMonthName}: 0.0 g/dL (Belum ada hasil Hb / Menunggu Lab)`
              }
            >
              <span className={colorClass}>
                {displayHb > 0 ? displayHb.toFixed(1) : '0.0'}
              </span>
            </td>
          );
        })()}

        {/* Alokasi Klinis */}
        <td className="py-1 px-2 text-[10px] min-w-[130px] max-w-[150px]">
          <span className="font-semibold line-clamp-1 text-slate-800 dark:text-slate-200" title={reco.title}>
            {reco.title}
          </span>
        </td>

        {/* Kolom Tanggal Sebulan Penuh (Ukuran Seragam & Rapi) */}
        {displayedDays.map((day) => {
          const info = getDateDoseDisplayInfo(patient, day.dateNumber, monthInfo, activeMonthMode);
          const cellTdBase = `w-[54px] min-w-[54px] max-w-[58px] p-[3px] text-center align-middle border-l border-slate-100 dark:border-slate-800/70 ${
            info.isHbUpdateDate ? 'bg-rose-50/70 dark:bg-rose-950/30' : ''
          }`;
          const btnBase = `w-full h-9 px-0.5 rounded-md transition cursor-pointer flex flex-col items-center justify-center leading-none gap-[2px] whitespace-nowrap relative ${
            info.isHbUpdateDate ? 'ring-2 ring-rose-500 ring-offset-1 dark:ring-offset-slate-900' : ''
          }`;

          if (!info.isHD) {
            return (
              <td
                key={day.dateNumber}
                className={`${cellTdBase} bg-slate-50/40 dark:bg-slate-900/30`}
              >
                <button
                  type="button"
                  onClick={(e) => handleCellClick(patient, day.dateNumber, info, e)}
                  className={`${btnBase} font-mono text-slate-300 dark:text-slate-600 hover:text-indigo-600 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/40 text-[11px] font-semibold ${
                    info.isHbUpdateDate ? 'text-rose-600 dark:text-rose-400' : ''
                  }`}
                  title={info.title || `Hari Bebas (Tgl ${day.dateNumber}) — Klik untuk reschedule tukar hari atau tambah sesi HD`}
                >
                  <HbUpdateBadge info={info} patientHb={effectiveHb} />
                  <span>–</span>
                </button>
              </td>
            );
          }

          if (info.rescheduledToDate || info.cellCode?.startsWith('→')) {
            const targetDate = info.rescheduledToDate || (info.cellCode.startsWith('→') ? info.cellCode.replace('→', '') : '');
            return (
              <td key={day.dateNumber} className={cellTdBase}>
                <button
                  type="button"
                  onClick={(e) => handleCellClick(patient, day.dateNumber, info, e)}
                  className={`${btnBase} bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white shadow-2xs`}
                  title={`${info.title} — Klik untuk batalkan atau ganti tanggal reschedule`}
                >
                  <HbUpdateBadge info={info} patientHb={effectiveHb} />
                  <span className="text-[10px] font-bold tracking-tight">→ {targetDate}</span>
                  <span className="text-[7.5px] font-medium text-amber-100">Tukar</span>
                </button>
              </td>
            );
          }

          if (info.rescheduledFromDate && info.cellCode === 'HD') {
            return (
              <td key={day.dateNumber} className={cellTdBase}>
                <button
                  type="button"
                  onClick={(e) => handleCellClick(patient, day.dateNumber, info, e)}
                  className={`${btnBase} bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white border border-amber-400 shadow-2xs`}
                  title={`${info.title} — Klik untuk ubah tindakan / status`}
                >
                  <HbUpdateBadge info={info} patientHb={effectiveHb} />
                  <span className="text-[10px] font-bold tracking-tight">HD*</span>
                  <span className="text-[7.5px] font-medium text-amber-100">dr. {info.rescheduledFromDate}</span>
                </button>
              </td>
            );
          }

          if (info.cellCode === 'PRC 2') {
            return (
              <td key={day.dateNumber} className={cellTdBase}>
                <button
                  type="button"
                  onClick={(e) => handleCellClick(patient, day.dateNumber, info, e)}
                  className={`${btnBase} bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white shadow-2xs`}
                  title={`${info.title} — Klik untuk ubah tindakan / status`}
                >
                  <HbUpdateBadge info={info} patientHb={effectiveHb} />
                  <span className="text-[10px] font-bold tracking-tight">PRC 2</span>
                  <span className="text-[7.5px] font-medium text-rose-100">2 Bag</span>
                </button>
              </td>
            );
          }

          if (info.cellCode === 'PRC 1') {
            return (
              <td key={day.dateNumber} className={cellTdBase}>
                <button
                  type="button"
                  onClick={(e) => handleCellClick(patient, day.dateNumber, info, e)}
                  className={`${btnBase} bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white shadow-2xs`}
                  title={`${info.title} — Klik untuk ubah tindakan / status`}
                >
                  <HbUpdateBadge info={info} patientHb={effectiveHb} />
                  <span className="text-[10px] font-bold tracking-tight">PRC 1</span>
                  <span className="text-[7.5px] font-medium text-amber-100">1 Bag</span>
                </button>
              </td>
            );
          }

          if (info.cellCode === '4000') {
            return (
              <td key={day.dateNumber} className={cellTdBase}>
                <button
                  type="button"
                  onClick={(e) => handleCellClick(patient, day.dateNumber, info, e)}
                  className={`${btnBase} bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white shadow-2xs`}
                  title={`${info.title} — Klik untuk ubah tindakan / status`}
                >
                  <HbUpdateBadge info={info} patientHb={effectiveHb} />
                  <span className="text-[10px] font-bold font-mono tabular-nums">4000</span>
                  <span className="text-[7.5px] font-medium text-indigo-100">2 Amp</span>
                </button>
              </td>
            );
          }

          if (info.cellCode === 'Cek') {
            const isHbNotInput = !effectiveHb || effectiveHb <= 0;
            const labStatus = patient.labSchedule?.status || (effectiveHb > 0 ? 'Selesai' : 'Terjadwal');
            const isDone = labStatus === 'Selesai';
            const isPostponed = labStatus === 'Ditunda';

            return (
              <td key={day.dateNumber} className={cellTdBase}>
                <button
                  type="button"
                  onClick={(e) => handleCellClick(patient, day.dateNumber, info, e)}
                  className={`${btnBase} shadow-2xs ${
                    isHbNotInput
                      ? 'bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white'
                      : 'bg-sky-50 text-blue-900 border border-blue-300 hover:bg-sky-100 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-700'
                  }`}
                  title={`${info.title} — Klik untuk ubah tindakan / status`}
                >
                  <HbUpdateBadge info={info} patientHb={effectiveHb} />
                  <span className="text-[10px] font-bold tracking-tight">Cek</span>
                  <span
                    className={`text-[7.5px] font-medium ${
                      isHbNotInput
                        ? 'text-indigo-100'
                        : isDone
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : isPostponed
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-blue-700 dark:text-sky-300'
                    }`}
                  >
                    {isDone ? '✓ Lab' : isPostponed ? 'Tunda' : 'Lab'}
                  </span>
                </button>
              </td>
            );
          }

          if (info.cellCode === '✅') {
            patientEpoGiven += info.doseIU === 4000 ? 2 : 1;
            const isPostponedGiven = Boolean(info.isCatchUp);
            return (
              <td key={day.dateNumber} className={cellTdBase}>
                <button
                  type="button"
                  onClick={(e) => handleCellClick(patient, day.dateNumber, info, e)}
                  className={`${btnBase} text-white shadow-2xs ${
                    isPostponedGiven
                      ? 'bg-indigo-700 hover:bg-indigo-800 active:bg-indigo-900'
                      : 'bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800'
                  }`}
                  title={`${info.title} — Klik tombol untuk ubah status`}
                >
                  <HbUpdateBadge info={info} patientHb={effectiveHb} />
                  <span className="text-[10px] font-bold font-mono tabular-nums">
                    ✓ {info.doseIU === 4000 ? '4000' : '2000'}
                  </span>
                  <span
                    className={`text-[7.5px] font-medium ${
                      isPostponedGiven ? 'text-indigo-100' : 'text-emerald-100'
                    }`}
                  >
                    {isPostponedGiven ? 'Alih' : 'Diberikan'}
                  </span>
                </button>
              </td>
            );
          }

          if (info.cellCode === '❌') {
            return (
              <td key={day.dateNumber} className={cellTdBase}>
                <button
                  type="button"
                  onClick={(e) => handleCellClick(patient, day.dateNumber, info, e)}
                  className={`${btnBase} bg-red-600 hover:bg-red-700 active:bg-red-800 text-white shadow-2xs`}
                  title={`${info.title} — Klik tombol untuk ubah status`}
                >
                  <HbUpdateBadge info={info} patientHb={effectiveHb} />
                  <span className="text-[10px] font-bold tracking-tight">Tunda</span>
                  <span className="text-[7.5px] font-medium text-red-100">→ Alih</span>
                </button>
              </td>
            );
          }

          if (info.cellCode === '2000') {
            return (
              <td key={day.dateNumber} className={cellTdBase}>
                <button
                  type="button"
                  onClick={(e) => handleCellClick(patient, day.dateNumber, info, e)}
                  className={`${btnBase} shadow-2xs ${
                    info.isCatchUp
                      ? 'bg-amber-100 hover:bg-amber-200 active:bg-amber-300 text-amber-950 border border-amber-400 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-600'
                      : 'bg-sky-50 text-sky-900 border border-sky-300 hover:bg-sky-100 active:bg-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-700'
                  }`}
                  title={`${info.title} — Klik tombol untuk ubah status`}
                >
                  <HbUpdateBadge info={info} patientHb={effectiveHb} />
                  <span className="text-[10px] font-bold font-mono tabular-nums">2000</span>
                  <span
                    className={`text-[7.5px] font-medium ${
                      info.isCatchUp
                        ? 'text-amber-800 dark:text-amber-300'
                        : 'text-sky-700 dark:text-sky-300'
                    }`}
                  >
                    {info.isCatchUp ? 'Alih' : 'EPO'}
                  </span>
                </button>
              </td>
            );
          }

          if (info.cellCode === 'Hold') {
            return (
              <td key={day.dateNumber} className={cellTdBase}>
                <button
                  type="button"
                  onClick={(e) => handleCellClick(patient, day.dateNumber, info, e)}
                  className={`${btnBase} text-purple-900 bg-purple-50 border border-purple-300 hover:bg-purple-100 active:bg-purple-200 dark:bg-purple-950/50 dark:text-purple-200 dark:border-purple-700 shadow-2xs`}
                  title={`${info.title} — Klik untuk ubah tindakan / status`}
                >
                  <HbUpdateBadge info={info} patientHb={effectiveHb} />
                  <span className="text-[10px] font-bold tracking-tight">Hold</span>
                  <span className="text-[7.5px] font-medium text-purple-700 dark:text-purple-300">Tunda</span>
                </button>
              </td>
            );
          }

          return (
            <td key={day.dateNumber} className={cellTdBase}>
              <button
                type="button"
                onClick={(e) => handleCellClick(patient, day.dateNumber, info, e)}
                className={`${btnBase} bg-emerald-50/90 border border-emerald-200/90 hover:bg-emerald-100 active:bg-emerald-200/70 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800/80`}
                title={`${info.title} — Klik untuk ubah tindakan / status`}
              >
                <HbUpdateBadge info={info} patientHb={effectiveHb} />
                <span className="text-[10px] font-bold tracking-tight">HD</span>
                <span className="text-[7.5px] font-medium text-emerald-700 dark:text-emerald-400">Rutin</span>
              </button>
            </td>
          );
        })}

        {/* Target EPO */}
        <td className="py-1 px-1.5 text-center font-bold text-blue-700 w-[55px] min-w-[55px] text-[10px]">
          {reco.totalEpoVials}
        </td>

        {/* Realisasi EPO */}
        <td
          className={`py-1 px-1.5 text-center font-bold w-[55px] min-w-[55px] text-[10px] ${
            patientEpoGiven > reco.totalEpoVials
              ? 'text-indigo-700 dark:text-indigo-300'
              : 'text-emerald-700'
          }`}
          title={
            patientEpoGiven > reco.totalEpoVials
              ? `${patientEpoGiven} vial telah diberikan (${
                  reco.totalEpoVials === 0
                    ? 'sebelum Update Hb mengubah protokol menjadi non-EPO'
                    : `${patientEpoGiven - reco.totalEpoVials} vial di luar target terbaru`
                })`
              : undefined
          }
        >
          <div className="flex flex-col items-center leading-tight">
            <span>{patientEpoGiven}</span>
            {reco.totalEpoVials === 0 && patientEpoGiven > 0 && (
              <span className="text-[7px] font-bold text-indigo-600 dark:text-indigo-400">
                Pra-Hb
              </span>
            )}
          </div>
        </td>

        {/* Rasio */}
        <td
          className={`py-1 px-1.5 text-center font-mono text-[9px] w-[55px] min-w-[55px] ${
            patientEpoGiven > reco.totalEpoVials
              ? 'text-indigo-700 dark:text-indigo-300 font-bold'
              : ''
          }`}
          title={
            patientEpoGiven > reco.totalEpoVials
              ? `${patientEpoGiven} vial diberikan sebelum Update Hb mengubah target menjadi ${reco.totalEpoVials}`
              : undefined
          }
        >
          {patientEpoGiven}:{reco.totalEpoVials}
        </td>

        {/* PRC */}
        <td className="py-1 px-1.5 text-center font-bold text-rose-600 w-[50px] min-w-[50px] text-[10px]">
          {reco.transfusionBags > 0 ? reco.transfusionBags : '-'}
        </td>

        {/* Status */}
        <td className="py-1 px-1 text-center w-[80px] min-w-[80px]">
          <div className="flex flex-col items-center justify-center gap-0.5">
            {patient.patientStatus && patient.patientStatus !== 'Aktif' ? (
              <span 
                className={`px-1.5 py-0.5 rounded text-[8px] font-black cursor-help ${
                  patient.patientStatus === 'Meninggal Dunia'
                    ? 'bg-slate-900 text-white dark:bg-slate-800'
                    : patient.patientStatus === 'Pindah RS'
                    ? 'bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950 dark:text-amber-200'
                    : patient.patientStatus === 'Rawat Inap'
                    ? 'bg-purple-100 text-purple-900 border border-purple-300 dark:bg-purple-950 dark:text-purple-200'
                    : 'bg-rose-100 text-rose-900 border border-rose-300 dark:bg-rose-950 dark:text-rose-200'
                }`}
                title={`Status Pasien: ${patient.patientStatus}${patient.statusDate ? ` (${patient.statusDate})` : ''}${patient.statusNotes ? ` — ${patient.statusNotes}` : ''}`}
              >
                {patient.patientStatus === 'Meninggal Dunia' ? 'Wafat' : patient.patientStatus}
              </span>
            ) : (
              <span className={`px-1.5 py-0.5 rounded text-[8px] font-semibold ${
                patient.overallStatus === 'Selesai'
                  ? 'bg-emerald-100 text-emerald-800'
                  : patient.overallStatus === 'Perlu Perhatian'
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-blue-100 text-blue-800'
              }`}>
                {patient.overallStatus}
              </span>
            )}
            {patient.statusDate && patient.patientStatus && patient.patientStatus !== 'Aktif' && (
              <span className="text-[7px] text-slate-400 font-mono leading-none" title={`Tanggal status: ${patient.statusDate}`}>
                {patient.statusDate}
              </span>
            )}
          </div>
        </td>

        {/* Aksi */}
        <td className="py-1 px-1 text-center w-[65px] min-w-[65px]">
          <div className="flex items-center justify-center gap-0.5">
            {onOpenLabScheduleModal && (
              <button
                type="button"
                onClick={() => onOpenLabScheduleModal(patient.id)}
                className="p-1 text-slate-400 hover:text-purple-600 rounded transition cursor-pointer"
                title={`Atur Jadwal Cek Lab Manual (${patient.name})`}
              >
                <FlaskConical className="w-3 h-3 text-purple-600" />
              </button>
            )}
            <button
              onClick={() => onEditPatient(patient)}
              className="p-1 text-slate-400 hover:text-indigo-600 rounded"
              title="Edit Data Pasien"
            >
              <Edit3 className="w-3 h-3" />
            </button>
            <button
              onClick={() => onDeletePatient(patient.id)}
              className="p-1 text-slate-400 hover:text-rose-600 rounded"
              title="Hapus Pasien"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </td>

      </tr>
    );
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
      
      {/* Header Tabel Ringkas: Judul Bulan, Popover Bulan & Popover Legenda */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-rose-600 to-rose-700 text-white flex items-center justify-center shadow-2xs shrink-0">
            <Syringe className="w-4 h-4 text-rose-50" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-white">
              Jadwal Terapi EPO &amp; Transfusi — <span className="capitalize">{monthLabel}</span>
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Matriks tanggal 1–{totalDays} {currentMonthName} • {patients.length} pasien
              {realTodayDate > 0 ? ` • Hari ini: ${todayDayName}, ${realTodayDate} ${currentMonthName}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Tombol Popover Legenda (Gabungan Warna Hb & Kode Sel) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsLegendOpen(!isLegendOpen)}
              className="h-8 px-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 text-xs font-semibold transition cursor-pointer"
              title="Lihat keterangan warna Hb dan arti kode pada sel matriks"
            >
              <Info className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              <span>Legenda</span>
              <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform ${isLegendOpen ? 'rotate-180' : ''}`} />
            </button>

            {isLegendOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setIsLegendOpen(false)} />
                <div className="absolute right-0 mt-1.5 z-50 w-80 bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 p-3.5 text-xs text-slate-700 dark:text-slate-200 space-y-3 animate-in fade-in zoom-in-95 duration-100">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                      Warna Kadar HB
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      <div className="flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400">
                        <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0" />
                        <span>&lt; 5.9 (PRC 2 Bag)</span>
                      </div>
                      <div className="flex items-center gap-1.5 font-semibold text-amber-600 dark:text-amber-400">
                        <span className="w-2 h-2 rounded-full bg-amber-600 shrink-0" />
                        <span>6.0–6.9 (PRC 1 Bag)</span>
                      </div>
                      <div className="flex items-center gap-1.5 font-semibold text-blue-600 dark:text-blue-400">
                        <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
                        <span>7.0–8.9 (EPO 4x)</span>
                      </div>
                      <div className="flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                        <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                        <span>9.0–12.0 (EPO 1x)</span>
                      </div>
                      <div className="flex items-center gap-1.5 font-semibold text-purple-600 dark:text-purple-400 col-span-2">
                        <span className="w-2 h-2 rounded-full bg-purple-600 shrink-0" />
                        <span>&gt; 12.0 (Hold / Tanpa EPO)</span>
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                      Kode Matriks Harian
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[10px]">
                      <span className="px-1.5 py-0.5 rounded bg-rose-700 text-white font-bold">Cek = Cek HB</span>
                      <span className="px-1.5 py-0.5 rounded bg-rose-800 text-white font-bold">PRC 2 = 2 Bag</span>
                      <span className="px-1.5 py-0.5 rounded bg-amber-600 text-white font-bold">PRC 1 = 1 Bag</span>
                      <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-900 font-bold border border-sky-300 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-700">2000 = EPO</span>
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 font-bold border border-amber-400">2000 Alih = Pengalihan</span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white font-bold">✓ 2000 = Diberikan</span>
                      <span className="px-1.5 py-0.5 rounded bg-indigo-700 text-white font-bold">✓ Alih = Tundaan Diberikan</span>
                      <span className="px-1.5 py-0.5 rounded bg-red-600 text-white font-bold">Tunda = → Alih</span>
                      <span className="px-1.5 py-0.5 rounded bg-amber-600 text-white font-bold">→ Tgl = Tukar</span>
                      <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-bold">Hb = Update Hb</span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-900 font-bold border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">HD = Rutin</span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Pemilih Bulan Aktif Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setPickerYear(currentYear);
                setIsMonthPickerOpen(!isMonthPickerOpen);
              }}
              className="h-8 px-2.5 rounded-lg bg-rose-50/90 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 flex items-center gap-1.5 cursor-pointer transition font-bold text-xs select-none"
              title="Pilih bulan & tahun"
            >
              <Calendar className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
              <span className="capitalize">{monthLabel}</span>
              <ChevronDown className={`w-3 h-3 text-rose-500 transition-transform duration-200 ${isMonthPickerOpen ? 'rotate-180' : ''}`} />
            </button>

            {isMonthPickerOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setIsMonthPickerOpen(false)}
                />
                <div className="absolute right-0 mt-1.5 z-50 w-72 bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 p-3.5 text-slate-800 dark:text-slate-100 animate-in fade-in zoom-in-95 duration-100">
                  <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setPickerYear(y => y - 1)}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                      title="Tahun Sebelumnya"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <div className="flex items-center gap-1.5 font-bold text-sm text-slate-800 dark:text-slate-200">
                      <span className="text-slate-500 dark:text-slate-400 text-xs">Tahun:</span>
                      <span className="text-rose-600 dark:text-rose-400 font-extrabold text-base tracking-tight">{pickerYear}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickerYear(y => y + 1)}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                      title="Tahun Selanjutnya"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 mb-3">
                    {INDONESIA_MONTH_LIST.map((m, idx) => {
                      const isSelected = pickerYear === currentYear && (idx + 1) === currentMonthNum;
                      return (
                        <button
                          key={m.num}
                          type="button"
                          onClick={() => {
                            onMonthChange?.(`${pickerYear}-${m.num}`);
                            setIsMonthPickerOpen(false);
                          }}
                          className={`py-2 px-2 text-xs font-bold rounded-lg text-center transition cursor-pointer ${
                            isSelected
                              ? 'bg-rose-600 text-white shadow-xs'
                              : 'bg-slate-50 dark:bg-slate-800/80 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 border border-slate-200/60 dark:border-slate-700/60'
                          }`}
                        >
                          {m.name}
                        </button>
                      );
                    })}
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        const now = new Date();
                        const y = now.getFullYear();
                        const m = String(now.getMonth() + 1).padStart(2, '0');
                        onMonthChange?.(`${y}-${m}`);
                        setIsMonthPickerOpen(false);
                      }}
                      className="text-rose-600 dark:text-rose-400 font-bold hover:underline py-1 px-1 rounded cursor-pointer"
                    >
                      Bulan Sekarang
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsMonthPickerOpen(false)}
                      className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 py-1 px-2 rounded hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer font-medium"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Daftar Sheet Tabs: Senin-Kamis, Selasa-Jumat, Rabu-Sabtu, Semua */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-850 px-3 sm:px-5 pt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveSheetTab('Senin - Kamis')}
            className={`h-8 px-3 rounded-t-lg font-semibold text-xs flex items-center gap-1.5 border-t-2 transition cursor-pointer shrink-0 ${
              activeSheetTab === 'Senin - Kamis'
                ? 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 border-rose-600 font-bold'
                : 'text-slate-600 dark:text-slate-400 border-transparent hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span>Senin - Kamis</span>
            {todayActiveSchedule === 'Senin - Kamis' && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" title={`Jadwal Hari Ini (${todayDayName})`} />
            )}
            <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">
              ({countSeninKamis})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSheetTab('Selasa - Jumat')}
            className={`h-8 px-3 rounded-t-lg font-semibold text-xs flex items-center gap-1.5 border-t-2 transition cursor-pointer shrink-0 ${
              activeSheetTab === 'Selasa - Jumat'
                ? 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 border-rose-600 font-bold'
                : 'text-slate-600 dark:text-slate-400 border-transparent hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span>Selasa - Jumat</span>
            {todayActiveSchedule === 'Selasa - Jumat' && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" title={`Jadwal Hari Ini (${todayDayName})`} />
            )}
            <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">
              ({countSelasaJumat})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSheetTab('Rabu - Sabtu')}
            className={`h-8 px-3 rounded-t-lg font-semibold text-xs flex items-center gap-1.5 border-t-2 transition cursor-pointer shrink-0 ${
              activeSheetTab === 'Rabu - Sabtu'
                ? 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 border-rose-600 font-bold'
                : 'text-slate-600 dark:text-slate-400 border-transparent hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span>Rabu - Sabtu</span>
            {todayActiveSchedule === 'Rabu - Sabtu' && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" title={`Jadwal Hari Ini (${todayDayName})`} />
            )}
            <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">
              ({countRabuSabtu})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSheetTab('ALL')}
            className={`h-8 px-3 rounded-t-lg font-medium text-xs border-t-2 transition cursor-pointer shrink-0 ${
              activeSheetTab === 'ALL'
                ? 'bg-white dark:bg-slate-900 text-rose-700 dark:text-white border-rose-600 font-bold'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 border-transparent'
            }`}
          >
            Semua ({patients.length})
          </button>
        </div>

        <span className="hidden md:inline text-[11px] text-slate-400 dark:text-slate-500 pb-1">
          Geser tabel ke kanan untuk melihat tgl 1–{totalDays}
        </span>
      </div>

      {/* Toolbar Filter Ringkas (Satu Baris Bersih) */}
      <div className="px-3 sm:px-5 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-[170px] max-w-[230px] flex-1">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Cari nama / No. RM..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs bg-slate-50/70 dark:bg-slate-800/60 focus:outline-hidden focus:ring-1 focus:ring-rose-500"
            />
          </div>

          {/* Filter Shift Pagi / Siang */}
          <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200/80 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setSelectedShiftFilter(selectedShiftFilter === 'Shift 1 (Pagi)' ? 'ALL' : 'Shift 1 (Pagi)')}
              className={`h-7 px-2.5 rounded-md font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer ${
                selectedShiftFilter === 'Shift 1 (Pagi)'
                  ? 'bg-rose-700 text-white shadow-2xs'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-700'
              }`}
              title="Filter Shift 1 (Pagi - 07:00 WIB)"
            >
              <Sun className="w-3.5 h-3.5 text-amber-500" />
              <span>Pagi ({countCurrentSheetPagi})</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedShiftFilter(selectedShiftFilter === 'Shift 2 (Siang)' ? 'ALL' : 'Shift 2 (Siang)')}
              className={`h-7 px-2.5 rounded-md font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer ${
                selectedShiftFilter === 'Shift 2 (Siang)'
                  ? 'bg-rose-700 text-white shadow-2xs'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-700'
              }`}
              title="Filter Shift 2 (Siang - 12:30 WIB)"
            >
              <Sunset className="w-3.5 h-3.5 text-amber-500" />
              <span>Siang ({countCurrentSheetSiang})</span>
            </button>
          </div>

          {/* Filter Status Pasien */}
          <select
            value={selectedStatusFilter}
            onChange={(e) => setSelectedStatusFilter(e.target.value)}
            className="h-8 px-2.5 rounded-lg font-semibold text-xs bg-slate-50/70 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 focus:outline-hidden cursor-pointer"
            title="Filter berdasarkan status pasien"
          >
            <option value="ALL">Semua Status ({patients.length})</option>
            <option value="Aktif">Aktif ({countAktif})</option>
            <option value="NON_AKTIF">Non-Aktif ({countNonAktif})</option>
            <option value="Meninggal Dunia">Meninggal Dunia ({countMeninggal})</option>
            <option value="Pindah RS">Pindah RS ({countPindah})</option>
            <option value="Rawat Inap">Rawat Inap ({countRanap})</option>
            <option value="Berhenti HD">Berhenti HD ({countBerhenti})</option>
          </select>

          {/* Urutan Abjad */}
          <button
            type="button"
            onClick={() => setSortOrder(prev => prev === 'ASC' ? 'DESC' : 'ASC')}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 font-semibold text-xs transition cursor-pointer select-none"
            title={`Urut abjad nama pasien (${sortOrder === 'ASC' ? 'A-Z' : 'Z-A'}). Klik untuk balik.`}
          >
            <span>Nama: {sortOrder === 'ASC' ? 'A → Z' : 'Z → A'}</span>
          </button>
        </div>

        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
          Menampilkan <strong className="text-slate-800 dark:text-slate-200">{filteredPatients.length}</strong> pasien
        </div>
      </div>

      {/* TAMPILAN MATRIKS KALENDER DENGAN PEMISAHAN SHIFT PAGI & SIANG PADA BARIS TERPISAH */}
      <div className="overflow-x-auto max-h-[82vh]">
          <table className="w-full text-left border-collapse text-[10px] font-sans">
            {/* Header Kolom - Modern Medical Deep Ruby dengan ukuran kolom minimalis */}
            <thead className="sticky top-0 z-20">
              <tr className="bg-rose-900 dark:bg-rose-950 text-white text-center font-bold tracking-wider divide-x divide-rose-800/80 text-[10px]">
                <th className="py-1.5 px-1.5 text-center sticky left-0 z-30 bg-rose-900 dark:bg-rose-950 w-[35px] min-w-[35px]">No</th>
                <th 
                  onClick={() => setSortOrder(prev => prev === 'ASC' ? 'DESC' : 'ASC')}
                  className="py-1.5 px-2 text-left sticky left-[35px] z-30 bg-rose-900 dark:bg-rose-950 min-w-[160px] max-w-[160px] cursor-pointer hover:bg-rose-800 transition select-none group"
                  title={`Otomatis urut abjad nama pasien (${sortOrder === 'ASC' ? 'A s/d Z' : 'Z s/d A'}). Klik untuk membalik.`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Nama Pasien</span>
                    <span className="px-1.5 py-0.2 rounded bg-rose-950/80 text-amber-300 text-[9px] font-mono font-black group-hover:bg-rose-800 border border-rose-700/60 shadow-2xs">
                      {sortOrder === 'ASC' ? 'A-Z ↑' : 'Z-A ↓'}
                    </span>
                  </div>
                </th>
                <th className="py-1.5 px-1.5 text-center sticky left-[195px] z-30 bg-rose-900 dark:bg-rose-950 min-w-[85px] max-w-[85px]">
                  Jadwal Shift
                </th>
                <th 
                  className="py-1.5 px-1 text-center min-w-[80px]" 
                  title={`Nilai Hb Laboratorium Bulan Sebelumnya (${prevMonthName})`}
                >
                  HB {prevMonthName}
                </th>
                <th 
                  className="py-1.5 px-1 text-center min-w-[75px]" 
                  title={`Nilai Hb Laboratorium Bulan Berjalan (${currentMonthName})`}
                >
                  HB {currentMonthName}
                </th>
                <th className="py-1.5 px-2 text-left min-w-[130px]">Alokasi Dosis</th>

                {/* Kolom Tanggal Sebulan Penuh (Ukuran Lega & Nyaman Dilihat: min-w-[48px] max-w-[54px]) */}
                {displayedDays.map((day) => {
                  const dayNamesShort = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
                  const DAY_NAMES_FULL = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
                  const isDialysisDay = activeSheetTab !== 'ALL' && isDateInHDDay(day.dayOfWeek, activeSheetTab);
                  const isToday = realTodayDate === day.dateNumber;

                  return (
                    <th
                      key={day.dateNumber}
                      className={`py-2 px-0.5 text-center transition w-[54px] min-w-[54px] max-w-[58px] ${
                        isDialysisDay ? 'bg-rose-800/95 text-amber-200 font-extrabold shadow-inner' : 'bg-rose-950/70 opacity-90'
                      } ${isToday ? 'bg-rose-700 ring-2 ring-amber-400 font-black' : ''}`}
                      title={`${DAY_NAMES_FULL[day.dayOfWeek]}, ${day.dateString}${isDialysisDay ? ' (Jadwal HD Aktif)' : ''}`}
                    >
                      <div className="flex flex-col items-center justify-center leading-tight">
                        <span className="text-[8.5px] font-black uppercase tracking-wider text-rose-100">
                          {dayNamesShort[day.dayOfWeek]}
                        </span>
                        <span className="text-xs sm:text-[13px] font-black text-amber-200 leading-tight">
                          {day.dateNumber}
                        </span>
                        {isToday && (
                          <span className="mt-0.5 px-1 py-0.1 rounded-full text-[6.5px] bg-amber-400 text-amber-950 font-black shadow-2xs leading-none">
                            Hari Ini
                          </span>
                        )}
                      </div>
                    </th>
                  );
                })}

                {/* Kolom Rekap Kanan Minimalis */}
                <th className="py-1.5 px-1 min-w-[55px] bg-rose-950 text-center">Target</th>
                <th className="py-1.5 px-1 min-w-[55px] bg-rose-950 text-center">Realisasi</th>
                <th className="py-1.5 px-1 min-w-[55px] bg-rose-950 text-center">Rasio</th>
                <th className="py-1.5 px-1 min-w-[50px] bg-rose-950 text-center">PRC</th>
                <th className="py-1.5 px-1 min-w-[75px] bg-rose-950 text-center">Status</th>
                <th className="py-1.5 px-1 min-w-[65px] bg-rose-950 text-center">Aksi</th>
              </tr>
            </thead>

            {/* Isi Baris Pasien: DIPISAHKAN BERDASARKAN SHIFT */}
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
              
              {/* JIKA TIDAK ADA PASIEN */}
              {filteredPatients.length === 0 && (
                <tr>
                  <td colSpan={displayedDays.length + 12} className="py-12 px-4 text-center">
                    <div className="max-w-md mx-auto space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 mx-auto flex items-center justify-center shadow-xs">
                        <Users className="w-6 h-6" />
                      </div>
                      <div>
                        <h4 className="font-bold text-slate-800 dark:text-slate-200 text-sm">
                          Belum Ada Pasien di Jadwal {activeSheetTab}
                        </h4>
                        <p className="text-xs text-slate-500 mt-1">
                          Anda dapat memasukkan banyak data pasien sekaligus dengan menyalin tabel dari Microsoft Excel atau mengunggah berkas CSV.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                        {onOpenBulkImportModal && (
                          <button
                            onClick={onOpenBulkImportModal}
                            className="px-4 py-2 bg-rose-700 hover:bg-rose-800 active:bg-rose-900 text-white font-bold rounded-lg text-xs flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                          >
                            <ClipboardPaste className="w-4 h-4" />
                            <span>Input Massal dari Excel / CSV</span>
                          </button>
                        )}
                        {onOpenAddPatientModal && (
                          <button
                            onClick={onOpenAddPatientModal}
                            className="px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-200 font-semibold rounded-lg text-xs flex items-center gap-1.5 transition cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                            <span>Tambah 1 Pasien</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </td>
                </tr>
              )}

              {/* SECTION 1: SHIFT PAGI (07:00 WIB) - BARIS TERPISAH (MERGE & CENTER) */}
              {pagiPatients.length > 0 && (
                <>
                  <tr className="bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200 font-bold border-y border-rose-200 dark:border-rose-900/60">
                    <td 
                      colSpan={displayedDays.length + 12} 
                      className="py-1 px-3 text-center bg-rose-50/90 dark:bg-rose-950/50"
                    >
                      <div className="flex items-center justify-center gap-1.5">
                        <Sun className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400 shrink-0" />
                        <span>KELOMPOK SHIFT PAGI (07:00 WIB) — {pagiPatients.length} Pasien</span>
                      </div>
                    </td>
                  </tr>
                  {pagiPatients.map((patient, idx) => renderPatientMatrixRow(patient, idx + 1))}
                </>
              )}

              {/* SECTION 2: SHIFT SIANG (12:30 WIB) - BARIS TERPISAH (MERGE & CENTER) */}
              {siangPatients.length > 0 && (
                <>
                  <tr className="bg-amber-50 dark:bg-amber-950/50 text-amber-950 dark:text-amber-200 font-bold border-y border-amber-200 dark:border-amber-900/60">
                    <td 
                      colSpan={displayedDays.length + 12} 
                      className="py-1 px-3 text-center bg-amber-50/90 dark:bg-amber-950/50"
                    >
                      <div className="flex items-center justify-center gap-1.5">
                        <Sunset className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span>KELOMPOK SHIFT SIANG (12:30 WIB) — {siangPatients.length} Pasien</span>
                      </div>
                    </td>
                  </tr>
                  {siangPatients.map((patient, idx) => renderPatientMatrixRow(patient, idx + 1))}
                </>
              )}

              {/* SECTION 3: SHIFT LAINNYA / TIDAK TERDEFINISI */}
              {lainnyaPatients.length > 0 && (
                <>
                  <tr className="bg-slate-100 dark:bg-slate-850 text-slate-800 dark:text-slate-200 font-bold border-y border-slate-300 dark:border-slate-700">
                    <td 
                      colSpan={displayedDays.length + 12} 
                      className="py-1 px-3 text-center bg-slate-100/90 dark:bg-slate-850/90"
                    >
                      <div className="flex items-center justify-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400 shrink-0" />
                        <span>KELOMPOK SHIFT LAINNYA — {lainnyaPatients.length} Pasien</span>
                      </div>
                    </td>
                  </tr>
                  {lainnyaPatients.map((patient, idx) => renderPatientMatrixRow(patient, idx + 1))}
                </>
              )}

            </tbody>

            {/* BARIS TOTAL RINGKASAN BAWAH */}
            <tfoot className="divide-y divide-slate-200 dark:divide-slate-800 font-bold text-[9px]">
              {/* Row 1: Total Shift Pagi */}
              <tr className="bg-rose-50/60 dark:bg-rose-950/20 text-rose-900 dark:text-rose-200 divide-x divide-rose-200/70 dark:divide-rose-900/40">
                <td colSpan={6} className="py-1 px-3 text-left sticky left-0 z-10 bg-rose-50/90 dark:bg-rose-950/60 font-semibold">
                  Total Shift Pagi (P)
                </td>
                {displayedDays.map((day) => {
                  const cnt = dailyPagi[day.dateNumber - 1];
                  return (
                    <td key={day.dateNumber} className="w-[54px] min-w-[54px] max-w-[58px] py-1 px-0 text-center font-bold text-xs">
                      {cnt > 0 ? cnt : '-'}
                    </td>
                  );
                })}
                <td colSpan={6} className="py-1 px-2 text-center bg-rose-100 dark:bg-rose-900/40 font-bold text-rose-900 dark:text-rose-200">
                  {displayedDays.reduce((a, b) => a + dailyPagi[b.dateNumber - 1], 0)} Sesi Pagi
                </td>
              </tr>

              {/* Row 2: Total Shift Siang */}
              <tr className="bg-amber-50/60 dark:bg-amber-950/20 text-slate-800 dark:text-amber-200 divide-x divide-amber-200/70 dark:divide-amber-900/40">
                <td colSpan={6} className="py-1 px-3 text-left sticky left-0 z-10 bg-amber-50/90 dark:bg-amber-950/60 font-semibold">
                  Total Shift Siang (S)
                </td>
                {displayedDays.map((day) => {
                  const cnt = dailySiang[day.dateNumber - 1];
                  return (
                    <td key={day.dateNumber} className="w-[54px] min-w-[54px] max-w-[58px] py-1 px-0 text-center font-bold text-xs">
                      {cnt > 0 ? cnt : '-'}
                    </td>
                  );
                })}
                <td colSpan={6} className="py-1 px-2 text-center bg-amber-100 dark:bg-amber-900/40 font-bold text-amber-950 dark:text-amber-200">
                  {displayedDays.reduce((a, b) => a + dailySiang[b.dateNumber - 1], 0)} Sesi Siang
                </td>
              </tr>

              {/* Row 3: Total Kebutuhan Transfusi PRC (Sesi Cek Hb) */}
              <tr className="bg-rose-100/50 dark:bg-rose-900/20 text-rose-950 dark:text-rose-200 divide-x divide-rose-200/70 dark:divide-rose-900/40">
                <td colSpan={6} className="py-1 px-3 text-left sticky left-0 z-10 bg-rose-100/80 dark:bg-rose-900/50 font-semibold">
                  Kebutuhan Transfusi PRC (Kantong)
                </td>
                {displayedDays.map((day) => {
                  const cnt = dailyPrc[day.dateNumber - 1];
                  return (
                    <td key={day.dateNumber} className="w-[54px] min-w-[54px] max-w-[58px] py-1 px-0 text-center font-extrabold text-rose-700 dark:text-rose-400 text-xs">
                      {cnt > 0 ? cnt : '-'}
                    </td>
                  );
                })}
                <td colSpan={6} className="py-1 px-2 text-center bg-rose-200/80 dark:bg-rose-800/60 font-extrabold text-rose-950 dark:text-rose-100">
                  {displayedDays.reduce((a, b) => a + dailyPrc[b.dateNumber - 1], 0)} Kantong PRC
                </td>
              </tr>

              {/* Row 3.5: Total Pasien Cek Hb (Cek) */}
              <tr className="bg-amber-100/50 dark:bg-amber-950/20 text-amber-950 dark:text-amber-200 divide-x divide-amber-200/70 dark:divide-amber-900/40">
                <td colSpan={6} className="py-1 px-3 text-left sticky left-0 z-10 bg-amber-100/80 dark:bg-amber-950/50 font-bold">
                  Jadwal Cek Hb Lab (Cek)
                </td>
                {displayedDays.map((day) => {
                  const cnt = dailyCekHb[day.dateNumber - 1];
                  return (
                    <td key={day.dateNumber} className="w-[54px] min-w-[54px] max-w-[58px] py-1 px-0 text-center font-black text-amber-800 dark:text-amber-300 text-xs">
                      {cnt > 0 ? cnt : '-'}
                    </td>
                  );
                })}
                <td colSpan={6} className="py-1 px-2 text-center bg-amber-200/80 dark:bg-amber-800/60 font-black text-amber-950 dark:text-amber-100">
                  {displayedDays.reduce((a, b) => a + dailyCekHb[b.dateNumber - 1], 0)} Sesi Cek Hb
                </td>
              </tr>

              {/* Row 4: Total Kebutuhan Harian EPO (Ampul 2000 IU) */}
              <tr className="bg-rose-50/70 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200 divide-x divide-rose-200/70 dark:divide-rose-900/40">
                <td colSpan={6} className="py-1 px-3 text-left sticky left-0 z-10 bg-rose-50/90 dark:bg-rose-950/60 font-bold">
                  Kebutuhan Harian EPO (Ampul 2000 IU)
                </td>
                {displayedDays.map((day) => {
                  const cnt = dailyEpoTerjadwal[day.dateNumber - 1];
                  return (
                    <td key={day.dateNumber} className="w-[54px] min-w-[54px] max-w-[58px] py-1 px-0 text-center font-extrabold text-rose-700 dark:text-rose-300 text-xs">
                      {cnt > 0 ? cnt : '-'}
                    </td>
                  );
                })}
                <td colSpan={6} className="py-1 px-2 text-center bg-rose-100 dark:bg-rose-900/50 font-extrabold text-rose-900 dark:text-rose-200">
                  {displayedDays.reduce((a, b) => a + dailyEpoTerjadwal[b.dateNumber - 1], 0)} Ampul Terjadwal
                </td>
              </tr>

              {/* Row 5: Epo Keluar */}
              <tr className="bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-950 dark:text-emerald-200 divide-x divide-emerald-200/70 dark:divide-emerald-900/40">
                <td colSpan={6} className="py-1 px-3 text-left sticky left-0 z-10 bg-emerald-50/90 dark:bg-emerald-950/60 font-bold">
                  Epo Keluar
                </td>
                {displayedDays.map((day) => {
                  const cnt = dailyEpoKeluar[day.dateNumber - 1];
                  return (
                    <td key={day.dateNumber} className="w-[54px] min-w-[54px] max-w-[58px] py-1 px-0 text-center font-extrabold text-emerald-700 dark:text-emerald-300 text-xs">
                      {cnt > 0 ? cnt : '-'}
                    </td>
                  );
                })}
                <td colSpan={6} className="py-1 px-2 text-center bg-emerald-100 dark:bg-emerald-900/50 font-extrabold text-emerald-950 dark:text-emerald-100">
                  {displayedDays.reduce((a, b) => a + dailyEpoKeluar[b.dateNumber - 1], 0)} Ampul Diberikan
                </td>
              </tr>

              {/* Row 6: Total Pasien HD Harian */}
              <tr className="bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white divide-x divide-slate-200 dark:divide-slate-700">
                <td colSpan={6} className="py-1 px-3 text-left sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 font-semibold">
                  Total Pasien HD per Hari
                </td>
                {displayedDays.map((day) => {
                  const cnt = dailyTotal[day.dateNumber - 1];
                  return (
                    <td key={day.dateNumber} className="w-[54px] min-w-[54px] max-w-[58px] py-1 px-0 text-center font-bold text-xs">
                      {cnt > 0 ? cnt : '-'}
                    </td>
                  );
                })}
                <td colSpan={6} className="py-1 px-2 text-center bg-slate-200 dark:bg-slate-700 font-bold">
                  {activeFilteredPatients.length !== filteredPatients.length
                    ? `${activeFilteredPatients.length} Aktif / ${filteredPatients.length} Total`
                    : `${activeFilteredPatients.length} Pasien`}
                </td>
              </tr>
            </tfoot>

          </table>
        </div>

      {/* MENU AKSI CEPAT KLIK TOMBOL (Diekstrak ke CellQuickMenuPopover) */}
      {quickMenuData && (
        <CellQuickMenuPopover
          data={quickMenuData}
          selectedMonth={selectedMonth}
          currentMonthName={currentMonthName}
          monthInfo={monthInfo}
          onClose={() => setQuickMenuData(null)}
          onUpdateWeekStatus={onUpdateWeekStatus}
          onUpdateDateAction={onUpdateDateAction}
          onRescheduleDate={onRescheduleDate}
          onCancelReschedule={onCancelReschedule}
          onUpdateMidMonthHb={onUpdateMidMonthHb}
          onOpenMonthlyHbModal={onOpenMonthlyHbModal}
        />
      )}

    </div>
  );
};
