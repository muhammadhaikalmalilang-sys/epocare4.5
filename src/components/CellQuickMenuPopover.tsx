import React, { useState, useEffect } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import { DoseStatus, PatientRecord } from '../types/dialysis';
import { DEFAULT_NURSE_NAME, isNonEpoCellText } from '../services/clinicalRules';
import { DateDoseInfo, getHDSessionWeek, isDateInHDDay } from '../services/googleSheets';

export interface QuickMenuData {
  patient: PatientRecord;
  dateNumber: number;
  info: DateDoseInfo;
  x: number;
  y: number;
}

interface CellQuickMenuPopoverProps {
  data: QuickMenuData;
  selectedMonth: string;
  currentMonthName: string;
  monthInfo: {
    daysInMonth: number;
    days: { dateNumber: number; dayOfWeek: number; dateString: string }[];
  };
  onClose: () => void;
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
    sourceDateNumber: number,
    targetDateNumber: number,
    notes?: string
  ) => void;
  onCancelReschedule?: (patientId: string, dateNumber: number) => void;
  onUpdateMidMonthHb?: (
    patientId: string,
    newHb: number,
    testDate: string,
    notes?: string,
    dateNumber?: number
  ) => void;
  onOpenMonthlyHbModal?: () => void;
}

export const CellQuickMenuPopover: React.FC<CellQuickMenuPopoverProps> = ({
  data,
  selectedMonth,
  currentMonthName,
  monthInfo,
  onClose,
  onUpdateWeekStatus,
  onUpdateDateAction,
  onRescheduleDate,
  onCancelReschedule,
  onUpdateMidMonthHb,
  onOpenMonthlyHbModal,
}) => {
  const [quickMenuMode, setQuickMenuMode] = useState<'ACTIONS' | 'UPDATE_HB' | 'CUSTOM_CELL' | 'RESCHEDULE'>('ACTIONS');
  const [quickHbValue, setQuickHbValue] = useState<string>('');
  const [quickHbNotes, setQuickHbNotes] = useState<string>('');
  const [quickCustomText, setQuickCustomText] = useState<string>('');
  const [quickCustomDose, setQuickCustomDose] = useState<number>(2000);
  const [quickCustomStatus, setQuickCustomStatus] = useState<DoseStatus>('Belum');
  const [targetRescheduleDate, setTargetRescheduleDate] = useState<number>(1);
  const [rescheduleNotes, setRescheduleNotes] = useState<string>('');

  useEffect(() => {
    setQuickMenuMode('ACTIONS');
    setQuickHbValue(data.patient.hbValue > 0 ? String(data.patient.hbValue) : '');
    setQuickHbNotes('');
    setQuickCustomText(data.info.cellCode !== '-' ? data.info.cellCode : '2000');
    setQuickCustomDose(data.info.doseIU ?? (data.info.cellCode === '4000' ? 4000 : isNonEpoCellText(data.info.cellCode) ? 0 : 2000));
    setQuickCustomStatus(data.info.cellCode === '✅' ? 'Diberikan' : 'Belum');
    const defaultNext =
      data.info.rescheduledToDate ||
      (data.dateNumber + 1 <= monthInfo.daysInMonth
        ? data.dateNumber + 1
        : data.dateNumber > 1
        ? data.dateNumber - 1
        : 1);
    setTargetRescheduleDate(defaultNext);
    setRescheduleNotes('');
  }, [data, monthInfo.daysInMonth]);

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div
        className="fixed z-50 bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 p-2.5 flex flex-col gap-2 animate-in fade-in zoom-in-95 duration-100 w-[320px] max-w-[95vw]"
        style={{ top: data.y, left: data.x }}
      >
        {/* Header Mini Info */}
        <div className="flex items-center justify-between pb-1.5 border-b border-slate-100 dark:border-slate-800 text-[11px]">
          <div className="font-bold text-slate-800 dark:text-slate-200 truncate pr-1 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-rose-600 inline-block shrink-0" />
            <span>{data.patient.name.split(' ')[0]}</span>
            <span className="text-slate-400 font-normal">•</span>
            <span className="font-semibold text-rose-700 dark:text-rose-400">
              Tgl {data.dateNumber} {currentMonthName}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 cursor-pointer leading-none text-xs"
          >
            ✕
          </button>
        </div>

        {/* TAMPILAN UTAMA: MENU AKSI SESI HD */}
        {quickMenuMode === 'ACTIONS' && (
          <div className="space-y-1.5">
            {/* Banner Penanda Khusus UPDATE HB */}
            {data.info.isHbUpdateDate && (
              <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-[10.5px] text-rose-950 dark:text-rose-200 flex items-start gap-2 shadow-2xs">
                <div className="w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center text-xs shrink-0 mt-0.5">
                  🩸
                </div>
                <div className="flex-1 leading-snug">
                  <div className="font-bold flex items-center justify-between text-rose-800 dark:text-rose-300">
                    <span>Sesi Ada UPDATE HB</span>
                    <span className="font-mono bg-rose-600 text-white px-1.5 py-0.5 rounded text-[10px] font-black">
                      {data.info.updatedHbValue !== undefined
                        ? `${data.info.updatedHbValue.toFixed(1)} g/dL`
                        : `${data.patient.hbValue.toFixed(1)} g/dL`}
                    </span>
                  </div>
                  <div className="text-[9.5px] text-rose-700 dark:text-rose-300/90 mt-0.5">
                    Nilai Hb telah diinputkan pada sesi ini. Seluruh terapi lanjutan telah diselaraskan dengan protokol klinis.
                  </div>
                </div>
              </div>
            )}

            {/* KONDISI A: SESI INI TELAH DI-RESCHEDULE KELUAR (TIDAK HD PADA TANGGAL INI) */}
            {Boolean(data.info.rescheduledToDate) ? (
              <div className="space-y-2">
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-[11px] text-amber-950 dark:text-amber-200 space-y-1">
                  <div className="font-bold flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                    <ArrowRightLeft className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Sesi Di-reschedule (Tukar Hari)</span>
                  </div>
                  <p className="leading-snug text-[10.5px]">
                    Sesi tgl <strong>{data.dateNumber}</strong> dipindahkan ke tgl{' '}
                    <strong>
                      {data.info.rescheduledToDate} {currentMonthName}
                    </strong>
                    . Pasien <strong>tidak HD</strong> pada tanggal ini.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (onCancelReschedule) {
                      onCancelReschedule(data.patient.id, data.dateNumber);
                    } else if (onUpdateDateAction) {
                      onUpdateDateAction(data.patient.id, data.dateNumber, 'Belum');
                    }
                    onClose();
                  }}
                  className="w-full p-2 rounded-lg text-left bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white shadow-xs transition cursor-pointer flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-md bg-white/20 flex items-center justify-center font-bold text-xs shrink-0">
                      🔄
                    </div>
                    <div>
                      <div className="text-xs font-bold leading-tight">Batalkan Reschedule</div>
                      <div className="text-[10px] text-rose-100 font-medium">
                        Kembalikan sesi ke tgl {data.dateNumber}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-black bg-rose-800/80 px-1.5 py-0.5 rounded text-white shrink-0">
                    Batal
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setQuickMenuMode('RESCHEDULE')}
                  className="w-full p-2 rounded-lg text-left bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white shadow-xs transition cursor-pointer flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-md bg-white/20 flex items-center justify-center font-bold text-xs shrink-0">
                      <ArrowRightLeft className="w-3.5 h-3.5 text-white" />
                    </div>
                    <div>
                      <div className="text-xs font-bold leading-tight">Ganti Tanggal Reschedule Lain</div>
                      <div className="text-[10px] text-amber-100 font-medium">Pilih hari pengganti yang berbeda</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-black bg-amber-800/80 px-1.5 py-0.5 rounded text-white shrink-0">
                    Ubah ➔
                  </span>
                </button>
              </div>
            ) : Boolean(data.info.rescheduledFromDate) ? (
              /* KONDISI B: SESI INI ADALAH SESI HD PENGGANTI TUKAR HARI BEBAS */
              <div className="space-y-1.5">
                <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-[10.5px] text-emerald-950 dark:text-emerald-200 space-y-0.5">
                  <div className="font-bold flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300">
                    <ArrowRightLeft className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Sesi HD Pengganti (Tukar Hari Bebas)</span>
                  </div>
                  <p className="leading-snug">
                    Sesi HD ini merupakan pengganti dari tgl{' '}
                    <strong>
                      {data.info.rescheduledFromDate} {currentMonthName}
                    </strong>
                    .
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const dose = data.info.doseIU ?? (data.info.cellCode === '4000' ? 4000 : isNonEpoCellText(data.info.cellCode) ? 0 : 2000);
                    if (onUpdateDateAction) {
                      onUpdateDateAction(
                        data.patient.id,
                        data.dateNumber,
                        'Diberikan',
                        DEFAULT_NURSE_NAME,
                        `HD Pengganti dari tgl ${data.info.rescheduledFromDate} selesai`,
                        '✅',
                        dose
                      );
                    }
                    onClose();
                  }}
                  className="w-full p-2 rounded-lg text-left bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white shadow-xs transition cursor-pointer flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-md bg-white/20 flex items-center justify-center font-bold text-xs shrink-0">
                      ✅
                    </div>
                    <div>
                      <div className="text-xs font-bold leading-tight">HD / Terapi Selesai Diberikan</div>
                      <div className="text-[10px] text-emerald-100 font-medium">Tandai sesi terlaksana dengan baik</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-black bg-emerald-800/80 px-1.5 py-0.5 rounded text-white shrink-0">
                    Selesai ✅
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (onCancelReschedule) {
                      onCancelReschedule(data.patient.id, data.dateNumber);
                    } else if (onUpdateDateAction) {
                      onUpdateDateAction(data.patient.id, data.dateNumber, 'Belum');
                    }
                    onClose();
                  }}
                  className="w-full p-2 rounded-lg text-left bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition cursor-pointer flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-md bg-slate-200 dark:bg-slate-700 flex items-center justify-center font-bold text-xs text-slate-700 dark:text-slate-300 shrink-0">
                      🔄
                    </div>
                    <div>
                      <div className="text-xs font-bold leading-tight">Batalkan Reschedule Ini</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                        Kembalikan ke tgl {data.info.rescheduledFromDate}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-semibold text-slate-500 shrink-0">Batal</span>
                </button>
              </div>
            ) : !data.info.isHD ? (
              /* KONDISI C: HARI BEBAS (BUKAN JADWAL RUTIN PASIEN) */
              <div className="space-y-1.5">
                <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10.5px] text-slate-700 dark:text-slate-300 space-y-1">
                  <div className="font-bold flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
                    <span>🗓️</span>
                    <span>Hari Bebas (Bukan Jadwal HD Rutin)</span>
                  </div>
                  <p className="leading-snug text-[10px]">
                    Tanggal{' '}
                    <strong>
                      {data.dateNumber} {currentMonthName}
                    </strong>{' '}
                    bukan hari HD reguler {data.patient.name.split(' ')[0]}. Anda dapat menjadikannya sesi pengganti atau sesi tambahan:
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (onUpdateDateAction) {
                      onUpdateDateAction(
                        data.patient.id,
                        data.dateNumber,
                        'Belum',
                        undefined,
                        'Sesi HD Tambahan / Tukar Hari Bebas',
                        'HD',
                        0
                      );
                    }
                    onClose();
                  }}
                  className="w-full p-2 rounded-lg text-left bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white shadow-xs transition cursor-pointer flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-md bg-white/20 flex items-center justify-center font-bold text-xs shrink-0">
                      🏥
                    </div>
                    <div>
                      <div className="text-xs font-bold leading-tight">Jadikan Sesi HD Rutin Pengganti</div>
                      <div className="text-[10px] text-emerald-100 font-medium">Sesi HD tanpa suntikan EPO</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-black bg-emerald-800/80 px-1.5 py-0.5 rounded text-white shrink-0">
                    HD Rutin
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (onUpdateDateAction) {
                      onUpdateDateAction(
                        data.patient.id,
                        data.dateNumber,
                        'Belum',
                        undefined,
                        'Sesi Terjadwal EPO 2000 IU',
                        '2000',
                        2000
                      );
                    }
                    onClose();
                  }}
                  className="w-full p-2 rounded-lg text-left bg-sky-600 hover:bg-sky-700 active:bg-sky-800 text-white shadow-xs transition cursor-pointer flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-md bg-white/20 flex items-center justify-center font-bold text-xs shrink-0">
                      💉
                    </div>
                    <div>
                      <div className="text-xs font-bold leading-tight">Jadwalkan Terapi EPO (2000 IU)</div>
                      <div className="text-[10px] text-sky-100 font-medium">Terjadwal 1 ampul EPO</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-black bg-sky-800/80 px-1.5 py-0.5 rounded text-white shrink-0">
                    2000 IU
                  </span>
                </button>
              </div>
            ) : (
              /* KONDISI D: SESI HD REGULER AKTIF */
              <>
                {/* 1. EPO DIBERIKAN */}
                <button
                  type="button"
                  onClick={() => {
                    const dose = data.info.cellCode === '4000' ? 4000 : data.info.doseIU || 2000;
                    if (onUpdateDateAction) {
                      onUpdateDateAction(
                        data.patient.id,
                        data.dateNumber,
                        'Diberikan',
                        DEFAULT_NURSE_NAME,
                        data.info.isCatchUp
                          ? `Pengalihan dari tgl ${data.info.postponedFromDate || data.info.pairedDate}`
                          : undefined,
                        '✅',
                        dose
                      );
                    } else {
                      const weekNum = getHDSessionWeek(
                        data.dateNumber,
                        monthInfo.daysInMonth,
                        data.patient.scheduleDay,
                        undefined,
                        data.patient.singleDay,
                        data.patient.hdFrequency,
                        selectedMonth
                      );
                      onUpdateWeekStatus(data.patient.id, `week${weekNum}` as any, 'Diberikan', DEFAULT_NURSE_NAME);
                    }
                    onClose();
                  }}
                  className="w-full p-2 rounded-lg text-left bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white shadow-xs transition cursor-pointer flex items-center justify-between group"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-md bg-white/20 flex items-center justify-center font-bold text-xs shrink-0">
                      ✅
                    </div>
                    <div>
                      <div className="text-xs font-bold leading-tight">EPO diberikan (Selesai)</div>
                      <div className="text-[10px] text-emerald-100 font-medium">Tandai injeksi selesai diberikan</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-black bg-emerald-800/80 px-1.5 py-0.5 rounded text-white shrink-0">
                    {data.info.cellCode === '4000' ? '4000 IU' : '2000 IU'}
                  </span>
                </button>

                {/* 2. DITUNDA KE SESI BERIKUTNYA */}
                {(() => {
                  const destDate = data.info.postponedToDate || data.info.pairedDate;
                  const isOnceWeekly = data.patient.hdFrequency === '1 kali dalam satu minggu';
                  const isBiweekly = data.patient.hdFrequency === '1 kali / 2 minggu';
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        const defaultNote = isBiweekly
                          ? `Ditunda tgl ${data.dateNumber}, dialihkan ke sesi HD 14 hari berikutnya tgl ${destDate || '-'}`
                          : isOnceWeekly
                          ? `Ditunda tgl ${data.dateNumber}, dialihkan ke sesi HD berikutnya tgl ${destDate || '-'}`
                          : data.info.isPrimary
                          ? `Ditunda di Hari Awal, dialihkan ke Hari Ke-2 tgl ${destDate || '-'}`
                          : `Ditunda di Hari Kedua, dialihkan ke sesi HD berikutnya tgl ${destDate || '-'}`;

                        if (onUpdateDateAction) {
                          const postponeDose = data.info.cellCode === '4000' ? 4000 : data.info.doseIU;
                          onUpdateDateAction(
                            data.patient.id,
                            data.dateNumber,
                            'Tunda',
                            DEFAULT_NURSE_NAME,
                            destDate ? defaultNote : 'Ditunda',
                            '❌',
                            postponeDose
                          );
                        } else {
                          const weekNum = getHDSessionWeek(
                            data.dateNumber,
                            monthInfo.daysInMonth,
                            data.patient.scheduleDay,
                            undefined,
                            data.patient.singleDay,
                            data.patient.hdFrequency,
                            selectedMonth
                          );
                          onUpdateWeekStatus(data.patient.id, `week${weekNum}` as any, 'Tunda', DEFAULT_NURSE_NAME);
                        }
                        onClose();
                      }}
                      className="w-full p-2 rounded-lg text-left bg-red-600 hover:bg-red-700 active:bg-red-800 text-white shadow-xs transition cursor-pointer flex items-center justify-between group"
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-md bg-white/20 flex items-center justify-center font-bold text-xs shrink-0">
                          ✕
                        </div>
                        <div>
                          <div className="text-xs font-bold leading-tight">Ditunda (Sesi Berikutnya)</div>
                          <div className="text-[10px] text-red-100 font-medium">
                            {destDate ? `Dialihkan ke tgl ${destDate}` : 'Dialihkan ke sesi berikutnya'}
                          </div>
                        </div>
                      </div>
                      {destDate && (
                        <span className="text-[10px] font-black bg-red-800/80 px-1.5 py-0.5 rounded text-white shrink-0">
                          ➔ {destDate}
                        </span>
                      )}
                    </button>
                  );
                })()}

                {/* 3. RESCHEDULE SESI (TUKAR HARI BEBAS - HANYA UBAH 1 HARI INI SAJA) */}
                <button
                  type="button"
                  onClick={() => setQuickMenuMode('RESCHEDULE')}
                  className="w-full p-2 rounded-lg text-left bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white shadow-xs transition cursor-pointer flex items-center justify-between group"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-md bg-white/20 flex items-center justify-center font-bold text-xs shrink-0">
                      <ArrowRightLeft className="w-3.5 h-3.5 text-white" />
                    </div>
                    <div>
                      <div className="text-xs font-bold leading-tight">Reschedule Sesi (Tukar Hari)</div>
                      <div className="text-[10px] text-amber-100 font-medium">
                        Pindah 1 hari ini saja, jadwal reguler aman
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-black bg-amber-800/80 px-1.5 py-0.5 rounded text-white shrink-0 flex items-center gap-0.5">
                    <span>Pilih Hari</span>
                    <span>➔</span>
                  </span>
                </button>

                {/* 4. UPDATE HB */}
                <button
                  type="button"
                  onClick={() => setQuickMenuMode('UPDATE_HB')}
                  className="w-full p-2 rounded-lg text-left bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white shadow-xs transition cursor-pointer flex items-center justify-between group"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-md bg-white/20 flex items-center justify-center font-bold text-xs shrink-0">
                      🩸
                    </div>
                    <div>
                      <div className="text-xs font-bold leading-tight">UPDATE HB</div>
                      <div className="text-[10px] text-rose-100 font-medium">
                        Input Hb &amp; ubah sel sesuai protokol klinis
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold bg-rose-800/80 px-1.5 py-0.5 rounded text-white shrink-0">
                    Input Nilai
                  </span>
                </button>

                {/* 5. RESET KE JADWAL SEMULA */}
                <button
                  type="button"
                  onClick={() => {
                    if (onUpdateDateAction) {
                      onUpdateDateAction(data.patient.id, data.dateNumber, 'Belum');
                    } else {
                      const weekNum = getHDSessionWeek(
                        data.dateNumber,
                        monthInfo.daysInMonth,
                        data.patient.scheduleDay,
                        undefined,
                        data.patient.singleDay,
                        data.patient.hdFrequency,
                        selectedMonth
                      );
                      onUpdateWeekStatus(data.patient.id, `week${weekNum}` as any, 'Belum');
                    }
                    onClose();
                  }}
                  className="w-full p-2 rounded-lg text-left bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition cursor-pointer flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-md bg-slate-200 dark:bg-slate-700 flex items-center justify-center font-bold text-xs text-slate-700 dark:text-slate-300 shrink-0">
                      🔄
                    </div>
                    <div>
                      <div className="text-xs font-bold leading-tight">RESET</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                        Kembalikan sel ke jadwal semula
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-semibold text-slate-500 shrink-0">Default</span>
                </button>
              </>
            )}

            {/* Opsi Lanjutan Tambahan: Ganti Isi Sel Kustom Secara Manual */}
            <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setQuickMenuMode('CUSTOM_CELL')}
                className="text-[10px] font-semibold text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 cursor-pointer flex items-center gap-1"
              >
                <span>✏️ Opsi Ubah Isi Sel Manual</span>
              </button>
              {onOpenMonthlyHbModal && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenMonthlyHbModal();
                    onClose();
                  }}
                  className="text-[10px] font-semibold text-rose-600 hover:text-rose-700 dark:text-rose-400 cursor-pointer"
                >
                  Buka Form Semua Pasien
                </button>
              )}
            </div>
          </div>
        )}

        {/* SUB-VIEW: UPDATE HB */}
        {quickMenuMode === 'UPDATE_HB' && (
          <div className="space-y-2 text-xs animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-1 border-b border-slate-100 dark:border-slate-800">
              <div className="font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                <span>🩸</span>
                <span>Update Hb Sesi Tgl {data.dateNumber}</span>
              </div>
              <button
                type="button"
                onClick={() => setQuickMenuMode('ACTIONS')}
                className="text-[10px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 font-bold cursor-pointer"
              >
                ← Kembali
              </button>
            </div>

            <div className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[10px] text-emerald-900 dark:text-emerald-200 leading-snug">
              <div className="font-bold flex items-center gap-1 mb-0.5 text-emerald-800 dark:text-emerald-300">
                <span>🛡️</span>
                <span>Riwayat Terapi Tetap Aman:</span>
              </div>
              <span>
                Terapi yang sudah berstatus <strong>Diberikan (✅)</strong> sebelumnya tidak akan direset atau dihapus. Tampilan sel tgl {data.dateNumber} dan sesi ke depan otomatis menyesuaikan protokol klinis baru.
              </span>
            </div>

            <div className="flex items-center justify-between text-[11px] bg-slate-50 dark:bg-slate-800/60 p-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <span className="text-slate-500">Hb Acuan Saat Ini:</span>
              <span className="font-bold text-slate-800 dark:text-slate-200 font-mono">
                {data.patient.hbValue > 0 ? `${data.patient.hbValue.toFixed(1)} g/dL` : '0.0 g/dL (Menunggu Lab)'}
              </span>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-0.5">
                Nilai Hb Terbaru (g/dL) *
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="25"
                value={quickHbValue}
                onChange={(e) => setQuickHbValue(e.target.value)}
                placeholder="Contoh: 8.8"
                className="w-full px-2.5 py-1.5 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold text-sm focus:ring-2 focus:ring-rose-500 focus:outline-hidden"
                autoFocus
              />
            </div>

            {(() => {
              const val = parseFloat(quickHbValue.replace(',', '.'));
              if (isNaN(val) || val <= 0) return null;

              let previewTitle = '';
              let previewCellCode = '';
              let previewStyle = '';
              let previewNote = '';
              let previewSubsequent = '';

              if (val < 5.95) {
                previewTitle = 'Protokol 1: Transfusi 2 Bag PRC (Rawat Inap)';
                previewCellCode = 'PRC 2';
                previewStyle = 'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-950/70 dark:text-rose-200';
                previewNote = `Sel tgl ${data.dateNumber} berubah menjadi "PRC 2"`;
                previewSubsequent = 'Sesi selanjutnya: HD Rutin (tanpa EPO) pemantauan Rawat Inap';
              } else if (val >= 5.95 && val < 6.95) {
                previewTitle = 'Protokol 2: Transfusi 1 Bag PRC';
                previewCellCode = 'PRC 1';
                previewStyle = 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/70 dark:text-amber-200';
                previewNote = `Sel tgl ${data.dateNumber} berubah menjadi "PRC 1"`;
                previewSubsequent = 'Sesi selanjutnya: HD Rutin observasi pasca transfusi (tanpa EPO)';
              } else if (val >= 6.95 && val < 8.95) {
                previewTitle = 'Protokol 3: Terapi EPO Dosis Penuh (4x 2000 IU)';
                previewCellCode = '2000';
                previewStyle = 'bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-950/70 dark:text-blue-200';
                previewNote = `Sel tgl ${data.dateNumber} terjadwal EPO 2000 IU`;
                previewSubsequent = 'Sesi selanjutnya: Terapi EPO 2000 IU mingguan pada Hari Awal HD';
              } else if (val >= 8.95 && val <= 12.0) {
                previewTitle = 'Protokol 4: Terapi EPO Maintenance (1x 2000 IU)';
                previewCellCode = '2000';
                previewStyle = 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-200';
                previewNote = `Sel tgl ${data.dateNumber} terjadwal EPO 1x 2000 IU`;
                previewSubsequent = 'Sesi selanjutnya: HD Rutin (Kuota maintenance 1 ampul/bln terpenuhi)';
              } else {
                previewTitle = 'Protokol 5: Tanpa Terapi EPO (Hb > 12.00 g/dL)';
                previewCellCode = 'Hold';
                previewStyle = 'bg-purple-100 text-purple-900 border-purple-300 dark:bg-purple-950/70 dark:text-purple-200';
                previewNote = `Sel tgl ${data.dateNumber} berubah menjadi "Hold"`;
                previewSubsequent = 'Sesi selanjutnya: Seluruh terapi EPO di-Hold (Hb > 12.00 g/dL)';
              }

              return (
                <div className={`p-2 rounded-lg border text-[10px] space-y-1 ${previewStyle}`}>
                  <div className="font-bold flex items-center justify-between">
                    <span>📋 Protokol Klinis Otomatis:</span>
                    <span className="font-mono font-black text-xs px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/40">
                      {previewCellCode}
                    </span>
                  </div>
                  <div className="font-semibold">{previewTitle}</div>
                  <div className="text-[9.5px] opacity-90 font-medium">➔ {previewNote}</div>
                  <div className="text-[9.5px] opacity-90 font-medium">➔ {previewSubsequent}</div>
                </div>
              );
            })()}

            <div>
              <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                Catatan Klinis (Opsional)
              </label>
              <input
                type="text"
                value={quickHbNotes}
                onChange={(e) => setQuickHbNotes(e.target.value)}
                placeholder="Misal: Cek lab pasca transfusi darah"
                className="w-full px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-[11px] focus:outline-hidden"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                const parsed = parseFloat(quickHbValue.replace(',', '.'));
                if (isNaN(parsed) || parsed < 0) return;
                const testDate = `${selectedMonth}-${String(data.dateNumber).padStart(2, '0')}`;
                if (onUpdateMidMonthHb) {
                  onUpdateMidMonthHb(data.patient.id, parsed, testDate, quickHbNotes, data.dateNumber);
                }
                onClose();
              }}
              className="w-full py-2 px-2.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white shadow-2xs transition cursor-pointer flex items-center justify-center gap-1.5"
            >
              <span>💾 Simpan &amp; Terapkan Protokol</span>
            </button>

            <button
              type="button"
              onClick={() => setQuickMenuMode('ACTIONS')}
              className="w-full py-0.5 text-[10px] text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 font-semibold cursor-pointer text-center"
            >
              ← Kembali ke Menu Aksi
            </button>
          </div>
        )}

        {/* SUB-VIEW: UBAH ISI SEL SECARA MANUAL (CUSTOM CHIPS) */}
        {quickMenuMode === 'CUSTOM_CELL' && (
          <div className="space-y-2 text-xs animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-1 border-b border-slate-100 dark:border-slate-800">
              <div className="font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                <span>✏️</span>
                <span>Ubah Isi Sel Manual</span>
              </div>
              <button
                type="button"
                onClick={() => setQuickMenuMode('ACTIONS')}
                className="text-[10px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 font-bold cursor-pointer"
              >
                ← Kembali
              </button>
            </div>

            <div className="p-1 rounded bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-[10px] text-blue-900 dark:text-blue-200 leading-tight">
              Pilih isi sel pada sesi tgl{' '}
              <strong>
                {data.dateNumber} {currentMonthName}
              </strong>
              . Terapi sesi lain tetap aman.
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Pilihan Cepat:
              </label>
              <div className="grid grid-cols-3 gap-1 text-[10px] font-bold">
                {[
                  { code: '2000', label: '2000 IU', color: 'bg-sky-100 text-sky-900 border-sky-300' },
                  { code: '4000', label: '4000 IU', color: 'bg-indigo-100 text-indigo-900 border-indigo-300' },
                  { code: 'PRC 1', label: 'PRC 1', color: 'bg-amber-100 text-amber-900 border-amber-300' },
                  { code: 'PRC 2', label: 'PRC 2', color: 'bg-rose-100 text-rose-900 border-rose-300' },
                  { code: 'Cek', label: 'Cek Lab', color: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
                  { code: 'Hold', label: 'Hold', color: 'bg-purple-100 text-purple-900 border-purple-300' },
                  { code: 'HD', label: 'HD Rutin', color: 'bg-emerald-50 text-emerald-900 border-emerald-300' },
                  { code: '✅', label: '✅ Selesai', color: 'bg-emerald-600 text-white border-emerald-700' },
                  { code: '❌', label: '❌ Tunda', color: 'bg-red-600 text-white border-red-700' },
                ].map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => {
                      setQuickCustomText(item.code);
                      if (item.code === '4000') {
                        setQuickCustomDose(4000);
                        setQuickCustomStatus('Belum');
                      } else if (item.code === '2000') {
                        setQuickCustomDose(2000);
                        setQuickCustomStatus('Belum');
                      } else if (isNonEpoCellText(item.code)) {
                        setQuickCustomDose(0);
                        setQuickCustomStatus('Belum');
                      } else if (item.code === '✅') {
                        setQuickCustomStatus('Diberikan');
                      } else if (item.code === '❌') {
                        setQuickCustomStatus('Tunda');
                      }
                    }}
                    className={`py-1 px-1 rounded-md border text-center transition cursor-pointer ${item.color} ${
                      quickCustomText === item.code ? 'ring-2 ring-indigo-500 font-black scale-102' : 'opacity-85 hover:opacity-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setQuickMenuMode('UPDATE_HB')}
                  className="col-span-3 py-1.5 px-2 rounded-md border text-center transition cursor-pointer bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white border-rose-700 flex items-center justify-center gap-1.5 font-bold"
                >
                  <span>UPDATE HB</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                Teks Kustom / Catatan
              </label>
              <input
                type="text"
                value={quickCustomText}
                onChange={(e) => setQuickCustomText(e.target.value)}
                placeholder="Contoh: 2000, 4000, PRC 1, dll"
                className="w-full px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-hidden"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                const text = quickCustomText.trim() || '2000';
                const dose =
                  text === '4000' ? 4000 : isNonEpoCellText(text) ? 0 : quickCustomDose;
                const nextStatus: DoseStatus =
                  text === '✅' || quickCustomStatus === 'Diberikan'
                    ? 'Diberikan'
                    : text === '❌' || quickCustomStatus === 'Tunda'
                    ? 'Tunda'
                    : 'Belum';
                if (onUpdateDateAction) {
                  onUpdateDateAction(
                    data.patient.id,
                    data.dateNumber,
                    nextStatus,
                    DEFAULT_NURSE_NAME,
                    quickHbNotes || undefined,
                    text,
                    dose
                  );
                }
                onClose();
              }}
              className="w-full py-1.5 px-2 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white shadow-2xs transition cursor-pointer flex items-center justify-center gap-1.5"
            >
              <span>Terapkan Isi Sel ({quickCustomText})</span>
            </button>

            <button
              type="button"
              onClick={() => setQuickMenuMode('ACTIONS')}
              className="w-full py-0.5 text-[10px] text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 font-semibold cursor-pointer text-center"
            >
              ← Kembali ke Menu Utama
            </button>
          </div>
        )}

        {/* SUB-VIEW: RESCHEDULE SESI */}
        {quickMenuMode === 'RESCHEDULE' && (
          <div className="space-y-2.5 text-xs animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-1.5 border-b border-slate-100 dark:border-slate-800">
              <div className="font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                <ArrowRightLeft className="w-4 h-4 text-amber-600" />
                <span>Reschedule Sesi Tgl {data.dateNumber}</span>
              </div>
              <button
                type="button"
                onClick={() => setQuickMenuMode('ACTIONS')}
                className="text-[10px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 font-bold cursor-pointer"
              >
                ← Kembali
              </button>
            </div>

            <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[10.5px] text-emerald-950 dark:text-emerald-200 leading-snug space-y-0.5">
              <div className="font-bold flex items-center gap-1 text-emerald-800 dark:text-emerald-300">
                <span>🛡️</span>
                <span>Jadwal Reguler Tetap Aman:</span>
              </div>
              <p>
                Reschedule <strong>hanya memindahkan sesi 1 hari ini saja</strong> (tgl {data.dateNumber}). Jadwal reguler pasien ({data.patient.scheduleDay} • {data.patient.scheduleShift}) tidak akan berubah!
              </p>
            </div>

            <div>
              <div className="text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                <span>Pilihan Cepat:</span>
                <span className="text-[9px] text-slate-400 font-normal">Pilih 1 hari tujuan</span>
              </div>
              <div className="grid grid-cols-3 gap-1 text-[10px] font-bold">
                {data.dateNumber + 1 <= monthInfo.daysInMonth && (
                  <button
                    type="button"
                    onClick={() => setTargetRescheduleDate(data.dateNumber + 1)}
                    className={`p-1.5 rounded-lg border text-center transition cursor-pointer ${
                      targetRescheduleDate === data.dateNumber + 1
                        ? 'bg-amber-600 text-white border-amber-700 font-black ring-2 ring-amber-400 shadow-xs'
                        : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200'
                    }`}
                  >
                    <div className="text-[9px] opacity-80 leading-none">Besok (+1)</div>
                    <div className="text-xs font-black mt-0.5">Tgl {data.dateNumber + 1}</div>
                  </button>
                )}
                {data.dateNumber + 2 <= monthInfo.daysInMonth && (
                  <button
                    type="button"
                    onClick={() => setTargetRescheduleDate(data.dateNumber + 2)}
                    className={`p-1.5 rounded-lg border text-center transition cursor-pointer ${
                      targetRescheduleDate === data.dateNumber + 2
                        ? 'bg-amber-600 text-white border-amber-700 font-black ring-2 ring-amber-400 shadow-xs'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="text-[9px] opacity-80 leading-none">Lusa (+2)</div>
                    <div className="text-xs font-black mt-0.5">Tgl {data.dateNumber + 2}</div>
                  </button>
                )}
                {data.dateNumber - 1 >= 1 && (
                  <button
                    type="button"
                    onClick={() => setTargetRescheduleDate(data.dateNumber - 1)}
                    className={`p-1.5 rounded-lg border text-center transition cursor-pointer ${
                      targetRescheduleDate === data.dateNumber - 1
                        ? 'bg-amber-600 text-white border-amber-700 font-black ring-2 ring-amber-400 shadow-xs'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="text-[9px] opacity-80 leading-none">Kemarin (-1)</div>
                    <div className="text-xs font-black mt-0.5">Tgl {data.dateNumber - 1}</div>
                  </button>
                )}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                <span>Atau Pilih Dari Kalender Bulan {currentMonthName}:</span>
                <span className="text-[9px] text-amber-700 dark:text-amber-400 font-bold">
                  Tujuan: Tgl {targetRescheduleDate}
                </span>
              </div>

              <div className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="grid grid-cols-7 gap-1 text-[8.5px] font-bold text-center text-slate-400 mb-1">
                  <span>M</span><span>S</span><span>S</span><span>R</span><span>K</span><span>J</span><span>S</span>
                </div>
                <div className="grid grid-cols-7 gap-1 text-[10px]">
                  {(() => {
                    const firstDayOfWeek = monthInfo.days[0]?.dayOfWeek || 0;
                    const emptyPads = Array.from({ length: firstDayOfWeek });
                    return (
                      <>
                        {emptyPads.map((_, i) => (
                          <div key={`pad-${i}`} className="h-7" />
                        ))}
                        {monthInfo.days.map((d) => {
                          const isSrc = d.dateNumber === data.dateNumber;
                          const isTarget = d.dateNumber === targetRescheduleDate;
                          const isRoutine = isDateInHDDay(
                            d.dayOfWeek,
                            data.patient.scheduleDay,
                            data.patient.singleDay,
                            data.patient.hdFrequency,
                            d.dateString,
                            data.patient.lastHdDate
                          );

                          return (
                            <button
                              key={d.dateNumber}
                              type="button"
                              disabled={isSrc}
                              onClick={() => setTargetRescheduleDate(d.dateNumber)}
                              className={`h-7 rounded-md font-bold transition flex flex-col items-center justify-center leading-none cursor-pointer relative ${
                                isSrc
                                  ? 'bg-rose-100 text-rose-400 line-through cursor-not-allowed border border-rose-300'
                                  : isTarget
                                  ? 'bg-amber-600 text-white ring-2 ring-amber-400 font-black shadow-xs'
                                  : isRoutine
                                  ? 'bg-emerald-100/70 hover:bg-emerald-200 text-emerald-950 border border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-200'
                                  : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                              }`}
                              title={
                                isSrc
                                  ? `Tgl ${d.dateNumber} adalah tanggal asal yang di-reschedule`
                                  : `${d.dateString} (${isRoutine ? 'HD Reguler' : 'Hari Bebas'})`
                              }
                            >
                              <span>{d.dateNumber}</span>
                              {!isSrc && !isRoutine && (
                                <span className="w-1 h-1 rounded-full bg-emerald-500 mt-0.5" />
                              )}
                            </button>
                          );
                        })}
                      </>
                    );
                  })()}
                </div>
              </div>
              <div className="flex items-center gap-2 mt-1 text-[8.5px] text-slate-500">
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                  <span>Titik hijau: Hari Bebas (Bukan jadwal HD rutin)</span>
                </span>
              </div>
            </div>

            <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[10px] space-y-1">
              <div className="font-bold text-amber-900 dark:text-amber-300 flex items-center justify-between">
                <span>📋 Alur Reschedule:</span>
                <span className="font-mono bg-amber-100 dark:bg-amber-900/60 px-1 py-0.2 rounded font-bold">
                  {data.dateNumber} ➔ {targetRescheduleDate}
                </span>
              </div>
              <div className="text-slate-700 dark:text-slate-300 leading-tight">
                • Tgl <strong>{data.dateNumber}</strong>: Ditandai <strong>→{targetRescheduleDate}</strong> (Tidak HD)
              </div>
              <div className="text-slate-700 dark:text-slate-300 leading-tight">
                • Tgl <strong>{targetRescheduleDate}</strong>: Aktif sebagai{' '}
                <strong>
                  HD Pengganti ({data.info.cellCode === '2000' || data.info.cellCode === '4000' ? `${data.info.cellCode} IU` : 'HD Rutin'})
                </strong>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-0.5">
                Catatan Reschedule (Opsional):
              </label>
              <input
                type="text"
                value={rescheduleNotes}
                onChange={(e) => setRescheduleNotes(e.target.value)}
                placeholder={`Contoh: Pasien berhalangan tgl ${data.dateNumber}, tukar ke tgl ${targetRescheduleDate}`}
                className="w-full px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-[11px] focus:ring-1 focus:ring-amber-500 focus:outline-hidden"
              />
            </div>

            <button
              type="button"
              disabled={targetRescheduleDate === data.dateNumber}
              onClick={() => {
                if (targetRescheduleDate === data.dateNumber) return;
                if (onRescheduleDate) {
                  onRescheduleDate(
                    data.patient.id,
                    data.dateNumber,
                    targetRescheduleDate,
                    rescheduleNotes.trim() || undefined
                  );
                }
                onClose();
              }}
              className="w-full py-2 px-3 rounded-lg text-xs font-black bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white shadow-xs transition cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Konfirmasi Reschedule ke Tgl {targetRescheduleDate}</span>
            </button>

            <button
              type="button"
              onClick={() => setQuickMenuMode('ACTIONS')}
              className="w-full py-0.5 text-[10px] text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 font-semibold cursor-pointer text-center"
            >
              ← Kembali ke Menu Utama
            </button>
          </div>
        )}
      </div>
    </>
  );
};
