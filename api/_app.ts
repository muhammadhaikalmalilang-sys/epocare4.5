import 'dotenv/config';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import compression from 'compression';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function getSupabaseEnv() {
  const projectId = (process.env.SUPABASE_PROJECT_ID || 'vpzvaenrcmlffhbmkdla').trim();
  const url = (process.env.SUPABASE_URL || `https://${projectId}.supabase.co`).trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  const hasPublishableOnly =
    serviceKey.startsWith('sb_publishable_') || (!serviceKey && Boolean(anonKey));

  return {
    projectId,
    url,
    serviceKey,
    hasPublishableOnly,
  };
}

let cachedClient: SupabaseClient | null = null;
let cachedClientKey = '';

function getSupabaseClient(): SupabaseClient | null {
  const { url, serviceKey } = getSupabaseEnv();
  if (!url || !serviceKey || serviceKey.startsWith('sb_publishable_')) {
    return null;
  }
  const cacheSig = `${url}::${serviceKey}`;
  if (!cachedClient || cachedClientKey !== cacheSig) {
    cachedClient = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedClientKey = cacheSig;
  }
  return cachedClient;
}

const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

function isValidMonth(month: unknown): month is string {
  return typeof month === 'string' && MONTH_REGEX.test(month);
}

function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { code?: string; message?: string };
  return (
    errObj.code === '42P01' ||
    errObj.code === 'PGRST205' ||
    (typeof errObj.message === 'string' &&
      (errObj.message.includes('Could not find the table') ||
        errObj.message.includes('does not exist')))
  );
}

interface PatientPayload {
  id: string;
  noRm: string;
  name: string;
  age?: number;
  gender?: 'L' | 'P';
  patientStatus?: string;
  statusDate?: string;
  statusNotes?: string;
  hdFrequency?: string;
  singleDay?: string;
  lastHdDate?: string;
  scheduleDay: string;
  scheduleShift: string;
  hbValue: number;
  hbDate: string;
  prevHbValue?: number;
  isSelectiveHb?: boolean;
  labSchedule?: Record<string, unknown>;
  recommendation: Record<string, unknown>;
  weeks: Record<string, unknown>;
  dailyRecords?: Record<string, unknown>;
  overallStatus?: string;
  clinicalNotes?: string;
  doctorInCharge?: string;
  monthPeriod?: string;
  updatedAt?: string;
}

function isValidPatientPayload(item: unknown): item is PatientPayload {
  if (!item || typeof item !== 'object') return false;
  const p = item as Record<string, unknown>;
  return (
    typeof p.id === 'string' &&
    p.id.trim().length > 0 &&
    typeof p.name === 'string' &&
    p.name.trim().length > 0 &&
    typeof p.scheduleDay === 'string' &&
    typeof p.scheduleShift === 'string' &&
    typeof p.hbValue === 'number' &&
    Number.isFinite(p.hbValue) &&
    typeof p.recommendation === 'object' &&
    p.recommendation !== null &&
    typeof p.weeks === 'object' &&
    p.weeks !== null
  );
}

function toDbRow(patient: PatientPayload, monthPeriod: string) {
  return {
    id: patient.id.trim(),
    month_period: monthPeriod,
    no_rm: typeof patient.noRm === 'string' ? patient.noRm.trim() : '',
    name: patient.name.trim(),
    age: typeof patient.age === 'number' && Number.isFinite(patient.age) ? Math.trunc(patient.age) : null,
    gender: patient.gender === 'L' || patient.gender === 'P' ? patient.gender : null,
    patient_status: typeof patient.patientStatus === 'string' ? patient.patientStatus : 'Aktif',
    status_date: typeof patient.statusDate === 'string' ? patient.statusDate : null,
    status_notes: typeof patient.statusNotes === 'string' ? patient.statusNotes : null,
    hd_frequency: typeof patient.hdFrequency === 'string' ? patient.hdFrequency : '2 kali dalam satu minggu',
    single_day: typeof patient.singleDay === 'string' ? patient.singleDay : null,
    last_hd_date: typeof patient.lastHdDate === 'string' ? patient.lastHdDate : null,
    schedule_day: patient.scheduleDay,
    schedule_shift: patient.scheduleShift,
    hb_value: Number(patient.hbValue.toFixed(2)),
    hb_date: typeof patient.hbDate === 'string' ? patient.hbDate : `${monthPeriod}-01`,
    prev_hb_value:
      typeof patient.prevHbValue === 'number' && Number.isFinite(patient.prevHbValue)
        ? Number(patient.prevHbValue.toFixed(2))
        : null,
    is_selective_hb: Boolean(patient.isSelectiveHb),
    lab_schedule: patient.labSchedule ?? null,
    recommendation: patient.recommendation,
    weeks: patient.weeks,
    daily_records: patient.dailyRecords ?? {},
    overall_status: typeof patient.overallStatus === 'string' ? patient.overallStatus : 'Menunggu',
    clinical_notes: typeof patient.clinicalNotes === 'string' ? patient.clinicalNotes : null,
    doctor_in_charge: typeof patient.doctorInCharge === 'string' ? patient.doctorInCharge : null,
    updated_at: patient.updatedAt || new Date().toISOString(),
  };
}

function fromDbRow(row: Record<string, unknown>) {
  return {
    id: String(row.id || ''),
    noRm: String(row.no_rm || ''),
    name: String(row.name || ''),
    age: typeof row.age === 'number' ? row.age : undefined,
    gender: row.gender === 'L' || row.gender === 'P' ? row.gender : undefined,
    patientStatus: typeof row.patient_status === 'string' ? row.patient_status : 'Aktif',
    statusDate: typeof row.status_date === 'string' ? row.status_date : undefined,
    statusNotes: typeof row.status_notes === 'string' ? row.status_notes : undefined,
    hdFrequency: typeof row.hd_frequency === 'string' ? row.hd_frequency : '2 kali dalam satu minggu',
    singleDay: typeof row.single_day === 'string' ? row.single_day : undefined,
    lastHdDate: typeof row.last_hd_date === 'string' ? row.last_hd_date : undefined,
    scheduleDay: String(row.schedule_day || 'Senin - Kamis'),
    scheduleShift: String(row.schedule_shift || 'Shift 1 (Pagi)'),
    hbValue: row.hb_value !== null && row.hb_value !== undefined ? Number(row.hb_value) : 0,
    hbDate: String(row.hb_date || ''),
    prevHbValue:
      row.prev_hb_value !== null && row.prev_hb_value !== undefined
        ? Number(row.prev_hb_value)
        : undefined,
    isSelectiveHb: Boolean(row.is_selective_hb),
    labSchedule: row.lab_schedule && typeof row.lab_schedule === 'object' ? row.lab_schedule : undefined,
    monthPeriod: String(row.month_period || ''),
    recommendation: row.recommendation,
    weeks: row.weeks,
    dailyRecords: row.daily_records && typeof row.daily_records === 'object' ? row.daily_records : {},
    overallStatus: typeof row.overall_status === 'string' ? row.overall_status : 'Menunggu',
    clinicalNotes: typeof row.clinical_notes === 'string' ? row.clinical_notes : undefined,
    doctorInCharge: typeof row.doctor_in_charge === 'string' ? row.doctor_in_charge : undefined,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString(),
  };
}

const PATIENT_SELECT_COLUMNS =
  'id, month_period, no_rm, name, age, gender, patient_status, status_date, status_notes, hd_frequency, single_day, last_hd_date, schedule_day, schedule_shift, hb_value, hb_date, prev_hb_value, is_selective_hb, lab_schedule, recommendation, weeks, daily_records, overall_status, clinical_notes, doctor_in_charge, updated_at';

export function createApiApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', compression({ threshold: 1024 }));
  app.use(express.json({ limit: '10mb' }));

  // Normalisasi URL apabila Vercel rewrite menambahkan /api/index
  app.use((req: Request, _res: Response, next: NextFunction) => {
    if (req.url.startsWith('/api/index')) {
      req.url = req.url.replace('/api/index', '/api') || '/api';
    }
    next();
  });

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    const env = getSupabaseEnv();
    const client = getSupabaseClient();
    res.json({
      ok: true,
      projectId: env.projectId,
      supabaseUrl: env.url,
      configured: Boolean(client),
    });
  });

  // Supabase database status & per-month summary
  app.get('/api/supabase/status', async (_req: Request, res: Response) => {
    const env = getSupabaseEnv();
    const client = getSupabaseClient();
    if (!client) {
      return res.json({
        ok: true,
        projectId: env.projectId,
        supabaseUrl: env.url,
        configured: false,
        schemaReady: false,
        totalRows: 0,
        months: [],
        ...(env.hasPublishableOnly
          ? {
              error:
                'Kunci yang terpasang adalah Publishable/Anon Key (sb_publishable_...), bukan Secret / service_role key. Buka Supabase Dashboard > Project Settings > API Keys dan gunakan Secret key (sb_secret_... atau service_role) untuk SUPABASE_SERVICE_ROLE_KEY.',
            }
          : {}),
      });
    }

    try {
      const PAGE_SIZE = 1000;
      const [settingsRes, firstPageRes] = await Promise.all([
        client.from('epocare_monthly_settings').select('month_period, lab_schedule_mode'),
        client
          .from('epocare_patients')
          .select('month_period', { count: 'exact' })
          .range(0, PAGE_SIZE - 1),
      ]);

      if (firstPageRes.error) {
        if (isMissingTableError(firstPageRes.error)) {
          return res.json({
            ok: true,
            projectId: env.projectId,
            supabaseUrl: env.url,
            configured: true,
            schemaReady: false,
            totalRows: 0,
            months: [],
          });
        }
        const isPermDenied = firstPageRes.error.code === '42501';
        console.error('Supabase status error:', firstPageRes.error.message);
        return res.status(isPermDenied ? 403 : 500).json({
          ok: false,
          projectId: env.projectId,
          supabaseUrl: env.url,
          configured: true,
          schemaReady: false,
          totalRows: 0,
          months: [],
          error: isPermDenied
            ? 'Izin tabel untuk service_role belum diberikan (42501). Jalankan SQL GRANT ALL PRIVILEGES ON TABLE public.epocare_patients, public.epocare_monthly_settings, public.epocare_app_config TO service_role; di Supabase SQL Editor.'
            : firstPageRes.error.message || 'Gagal memeriksa status Supabase.',
        });
      }

      const allPatientRows: { month_period?: string }[] = [
        ...((firstPageRes.data || []) as { month_period?: string }[]),
      ];
      const totalCount = typeof firstPageRes.count === 'number' ? firstPageRes.count : allPatientRows.length;

      if (totalCount > PAGE_SIZE && (firstPageRes.data?.length || 0) === PAGE_SIZE) {
        const extraPages: PromiseLike<{ data: { month_period?: string }[] | null; error: { message?: string } | null }>[] = [];
        for (let from = PAGE_SIZE; from < totalCount; from += PAGE_SIZE) {
          extraPages.push(
            client
              .from('epocare_patients')
              .select('month_period')
              .range(from, from + PAGE_SIZE - 1)
          );
        }
        const extraResults = await Promise.all(extraPages);
        for (const extraRes of extraResults) {
          if (!extraRes.error && Array.isArray(extraRes.data)) {
            allPatientRows.push(...extraRes.data);
          }
        }
      }

      const countsByMonth = new Map<string, number>();
      for (const row of allPatientRows) {
        const m = String(row.month_period || '');
        if (m) {
          countsByMonth.set(m, (countsByMonth.get(m) || 0) + 1);
        }
      }

      const modeByMonth = new Map<string, string>();
      if (!settingsRes.error && Array.isArray(settingsRes.data)) {
        for (const s of settingsRes.data) {
          const m = String((s as { month_period?: string }).month_period || '');
          const mode = String((s as { lab_schedule_mode?: string }).lab_schedule_mode || '');
          if (m && mode) {
            modeByMonth.set(m, mode);
          }
        }
      }

      const allMonths = Array.from(new Set([...countsByMonth.keys(), ...modeByMonth.keys()])).sort();
      const months = allMonths.map((monthPeriod) => ({
        monthPeriod,
        patientCount: countsByMonth.get(monthPeriod) || 0,
        labScheduleMode: modeByMonth.get(monthPeriod) || null,
      }));

      return res.json({
        ok: true,
        projectId: env.projectId,
        supabaseUrl: env.url,
        configured: true,
        schemaReady: true,
        totalRows: allPatientRows.length,
        months,
      });
    } catch (err) {
      console.error('Supabase GET /api/supabase/status error:', err);
      return res.status(500).json({
        ok: false,
        projectId: env.projectId,
        supabaseUrl: env.url,
        configured: true,
        schemaReady: false,
        totalRows: 0,
        months: [],
        error: 'Terjadi kesalahan saat memeriksa status database Supabase.',
      });
    }
  });

  // Get all patients & monthly settings for a month
  app.get('/api/supabase/patients', async (req: Request, res: Response) => {
    const env = getSupabaseEnv();
    const month = req.query.month;
    if (!isValidMonth(month)) {
      return res.status(400).json({ error: 'Parameter month harus berformat YYYY-MM.' });
    }

    const client = getSupabaseClient();
    if (!client) {
      return res.json({
        configured: false,
        schemaReady: false,
        projectId: env.projectId,
        patients: [],
        labScheduleMode: null,
      });
    }

    try {
      const [yStr, mStr] = month.split('-');
      let prevYear = Number(yStr);
      let prevM = Number(mStr) - 1;
      if (prevM < 1) {
        prevM = 12;
        prevYear -= 1;
      }
      const prevMonth = `${prevYear}-${String(prevM).padStart(2, '0')}`;

      const [patientsRes, prevPatientsRes, settingsRes] = await Promise.all([
        client
          .from('epocare_patients')
          .select(PATIENT_SELECT_COLUMNS)
          .eq('month_period', month)
          .order('name', { ascending: true }),
        client
          .from('epocare_patients')
          .select('id, no_rm, name, hb_value, lab_schedule')
          .eq('month_period', prevMonth),
        client
          .from('epocare_monthly_settings')
          .select('lab_schedule_mode')
          .eq('month_period', month)
          .maybeSingle(),
      ]);

      if (patientsRes.error) {
        if (isMissingTableError(patientsRes.error)) {
          return res.json({
            configured: true,
            schemaReady: false,
            projectId: env.projectId,
            patients: [],
            labScheduleMode: null,
          });
        }
        console.error('Supabase fetch patients failed:', patientsRes.error.message);
        return res.status(500).json({ error: 'Gagal membaca data pasien dari Supabase.' });
      }

      const prevRows = !prevPatientsRes.error && Array.isArray(prevPatientsRes.data)
        ? (prevPatientsRes.data as Array<{
            id?: unknown;
            no_rm?: unknown;
            name?: unknown;
            hb_value?: unknown;
            lab_schedule?: { status?: unknown; resultHb?: unknown } | null;
          }>)
        : [];
      const hasPrevMonthRows = prevRows.length > 0;
      const prevByRm = new Map<string, number>();
      const prevById = new Map<string, number>();
      const prevByName = new Map<string, number>();

      for (const prow of prevRows) {
        const pName = String(prow.name || '').trim();
        const pRm = String(prow.no_rm || '').trim();
        const pId = String(prow.id || '').trim();
        if (
          !pName ||
          pId === 'pat--' ||
          pRm === '-' ||
          pName.toLowerCase().startsWith('(belum ada data') ||
          pName.toLowerCase().startsWith('total ') ||
          pName.toLowerCase() === 'nama pasien'
        ) {
          continue;
        }
        let pHb =
          prow.hb_value !== null && prow.hb_value !== undefined && !Number.isNaN(Number(prow.hb_value))
            ? Number(prow.hb_value)
            : 0;
        if (
          pHb <= 0 &&
          prow.lab_schedule &&
          prow.lab_schedule.status === 'Selesai' &&
          typeof prow.lab_schedule.resultHb === 'number' &&
          prow.lab_schedule.resultHb > 0
        ) {
          pHb = Number(prow.lab_schedule.resultHb);
        }
        if (pRm && pRm !== '-') {
          prevByRm.set(pRm.toLowerCase(), pHb);
        }
        if (pId) {
          prevById.set(pId.toLowerCase(), pHb);
        }
        prevByName.set(pName.replace(/\s+/g, ' ').toLowerCase(), pHb);
      }

      const labScheduleMode =
        !settingsRes.error &&
        settingsRes.data &&
        (settingsRes.data.lab_schedule_mode === 'SELURUH' ||
          settingsRes.data.lab_schedule_mode === 'PILIHAN')
          ? settingsRes.data.lab_schedule_mode
          : null;

      const patients = (patientsRes.data || []).map((row) => {
        const patient = fromDbRow(row as Record<string, unknown>);
        if (
          patient.hbValue <= 0 &&
          patient.labSchedule &&
          (patient.labSchedule as { status?: unknown }).status === 'Selesai' &&
          typeof (patient.labSchedule as { resultHb?: unknown }).resultHb === 'number' &&
          ((patient.labSchedule as { resultHb: number }).resultHb > 0)
        ) {
          patient.hbValue = Number((patient.labSchedule as { resultHb: number }).resultHb);
        }
        if (hasPrevMonthRows) {
          const rmKey = patient.noRm.trim().toLowerCase();
          const idKey = patient.id.trim().toLowerCase();
          const nameKey = patient.name.trim().replace(/\s+/g, ' ').toLowerCase();
          const matchedPrev =
            (rmKey && rmKey !== '-' && prevByRm.has(rmKey) ? prevByRm.get(rmKey) : undefined) ??
            (idKey && prevById.has(idKey) ? prevById.get(idKey) : undefined) ??
            (nameKey && prevByName.has(nameKey) ? prevByName.get(nameKey) : undefined);
          if (matchedPrev !== undefined) {
            patient.prevHbValue = matchedPrev;
          }
        }
        return patient;
      });

      return res.json({
        configured: true,
        schemaReady: true,
        projectId: env.projectId,
        patients,
        labScheduleMode,
      });
    } catch (err) {
      console.error('Supabase GET /api/supabase/patients error:', err);
      return res.status(500).json({ error: 'Terjadi kesalahan saat menghubungi Supabase.' });
    }
  });

  // Get 12-month annual HB data for a year
  app.get('/api/supabase/hb-annual', async (req: Request, res: Response) => {
    const env = getSupabaseEnv();
    const rawYear = typeof req.query.year === 'string' ? req.query.year.trim() : '';
    const year = /^\d{4}$/.test(rawYear) ? rawYear : String(new Date().getFullYear());

    const client = getSupabaseClient();
    if (!client) {
      return res.json({
        ok: true,
        configured: false,
        schemaReady: false,
        projectId: env.projectId,
        year,
        availableYears: [year],
        patients: [],
      });
    }

    try {
      const yearStart = `${year}-01`;
      const yearEnd = `${year}-12`;

      const PAGE_SIZE = 1000;
      const annualSelectCols =
        'id, month_period, no_rm, name, schedule_day, schedule_shift, hb_value, hb_date, patient_status, hd_frequency, doctor_in_charge, lab_schedule';

      const [minPeriodRes, maxPeriodRes, settingsYearsRes, firstAnnualRes] = await Promise.all([
        client
          .from('epocare_patients')
          .select('month_period')
          .order('month_period', { ascending: true })
          .limit(1),
        client
          .from('epocare_patients')
          .select('month_period')
          .order('month_period', { ascending: false })
          .limit(1),
        client
          .from('epocare_monthly_settings')
          .select('month_period'),
        client
          .from('epocare_patients')
          .select(annualSelectCols, { count: 'exact' })
          .gte('month_period', yearStart)
          .lte('month_period', yearEnd)
          .order('month_period', { ascending: true })
          .order('name', { ascending: true })
          .range(0, PAGE_SIZE - 1),
      ]);

      if (firstAnnualRes.error) {
        if (isMissingTableError(firstAnnualRes.error)) {
          return res.json({
            ok: true,
            configured: true,
            schemaReady: false,
            projectId: env.projectId,
            year,
            availableYears: [year],
            patients: [],
          });
        }
        console.error('Supabase GET /api/supabase/hb-annual error:', firstAnnualRes.error.message);
        return res.status(500).json({ error: 'Gagal memuat data HB tahunan dari Supabase.' });
      }

      type AnnualRawRow = {
        id?: string;
        month_period?: string;
        no_rm?: string;
        name?: string;
        schedule_day?: string;
        schedule_shift?: string;
        hb_value?: number | string | null;
        hb_date?: string | null;
        patient_status?: string | null;
        hd_frequency?: string | null;
        doctor_in_charge?: string | null;
        lab_schedule?: { status?: string; resultHb?: number } | null;
      };

      const allYearRows: AnnualRawRow[] = [...((firstAnnualRes.data || []) as AnnualRawRow[])];
      const annualTotal = typeof firstAnnualRes.count === 'number' ? firstAnnualRes.count : allYearRows.length;

      if (annualTotal > PAGE_SIZE && (firstAnnualRes.data?.length || 0) === PAGE_SIZE) {
        const extraAnnualPages = [];
        for (let from = PAGE_SIZE; from < annualTotal; from += PAGE_SIZE) {
          extraAnnualPages.push(
            client
              .from('epocare_patients')
              .select(annualSelectCols)
              .gte('month_period', yearStart)
              .lte('month_period', yearEnd)
              .order('month_period', { ascending: true })
              .order('name', { ascending: true })
              .range(from, from + PAGE_SIZE - 1)
          );
        }
        const extraAnnualResults = await Promise.all(extraAnnualPages);
        for (const extraRes of extraAnnualResults) {
          if (extraRes.error) {
            console.error('Supabase GET /api/supabase/hb-annual page error:', extraRes.error.message);
            return res.status(500).json({ error: 'Gagal memuat data HB tahunan dari Supabase.' });
          }
          if (Array.isArray(extraRes.data)) {
            allYearRows.push(...(extraRes.data as AnnualRawRow[]));
          }
        }
      }

      const yearSet = new Set<string>([year]);
      const addPeriodYear = (mp?: unknown) => {
        if (typeof mp === 'string' && /^\d{4}-\d{2}$/.test(mp)) {
          yearSet.add(mp.slice(0, 4));
        }
      };
      if (!minPeriodRes.error && Array.isArray(minPeriodRes.data)) {
        minPeriodRes.data.forEach((r) => addPeriodYear((r as { month_period?: string }).month_period));
      }
      if (!maxPeriodRes.error && Array.isArray(maxPeriodRes.data)) {
        maxPeriodRes.data.forEach((r) => addPeriodYear((r as { month_period?: string }).month_period));
      }
      if (!settingsYearsRes.error && Array.isArray(settingsYearsRes.data)) {
        settingsYearsRes.data.forEach((r) => addPeriodYear((r as { month_period?: string }).month_period));
      }
      const minYr = Math.min(...Array.from(yearSet).map(Number));
      const maxYr = Math.max(...Array.from(yearSet).map(Number));
      for (let y = minYr; y <= maxYr; y++) {
        yearSet.add(String(y));
      }

      type AnnualEntry = {
        id: string;
        noRm: string;
        name: string;
        scheduleDay: string;
        scheduleShift: string;
        patientStatus: string;
        hdFrequency: string;
        doctorInCharge: string;
        months: Record<string, { hbValue: number; hbDate?: string }>;
      };

      const patientMap = new Map<string, AnnualEntry>();

      for (const row of allYearRows) {
        const name = String(row.name || '').trim();
        const noRm = String(row.no_rm || '').trim();
        const id = String(row.id || '').trim();
        const monthPeriod = String(row.month_period || '').trim();

        if (!name || !/^\d{4}-(0[1-9]|1[0-2])$/.test(monthPeriod)) continue;
        if (
          id === 'pat--' ||
          noRm === '-' ||
          name.toLowerCase().startsWith('(belum ada data') ||
          name.toLowerCase().startsWith('total ') ||
          name.toLowerCase() === 'nama pasien'
        ) {
          continue;
        }

        const key = noRm && noRm !== '-' ? `rm:${noRm.toLowerCase()}` : `id:${id.toLowerCase()}`;
        const monthKey = monthPeriod.slice(5, 7);

        let hbVal =
          row.hb_value !== null && row.hb_value !== undefined && !Number.isNaN(Number(row.hb_value))
            ? Number(row.hb_value)
            : 0;
        if (
          hbVal <= 0 &&
          row.lab_schedule &&
          row.lab_schedule.status === 'Selesai' &&
          typeof row.lab_schedule.resultHb === 'number' &&
          row.lab_schedule.resultHb > 0
        ) {
          hbVal = Number(row.lab_schedule.resultHb);
        }

        const existing = patientMap.get(key);
        if (!existing) {
          patientMap.set(key, {
            id: id || key,
            noRm,
            name,
            scheduleDay: String(row.schedule_day || 'Senin - Kamis'),
            scheduleShift: String(row.schedule_shift || 'Shift 1 (Pagi)'),
            patientStatus: String(row.patient_status || 'Aktif'),
            hdFrequency: String(row.hd_frequency || '2 kali dalam satu minggu'),
            doctorInCharge: String(row.doctor_in_charge || ''),
            months: {
              [monthKey]: {
                hbValue: Number(hbVal.toFixed(2)),
                hbDate: row.hb_date ? String(row.hb_date) : undefined,
              },
            },
          });
        } else {
          existing.name = name || existing.name;
          existing.noRm = noRm || existing.noRm;
          existing.scheduleDay = String(row.schedule_day || existing.scheduleDay);
          existing.scheduleShift = String(row.schedule_shift || existing.scheduleShift);
          existing.patientStatus = String(row.patient_status || existing.patientStatus);
          existing.hdFrequency = String(row.hd_frequency || existing.hdFrequency);
          if (row.doctor_in_charge) {
            existing.doctorInCharge = String(row.doctor_in_charge);
          }
          existing.months[monthKey] = {
            hbValue: Number(hbVal.toFixed(2)),
            hbDate: row.hb_date ? String(row.hb_date) : undefined,
          };
        }
      }

      const patients = Array.from(patientMap.values()).sort((a, b) =>
        a.name.localeCompare(b.name, 'id', { sensitivity: 'base', numeric: true })
      );

      return res.json({
        ok: true,
        configured: true,
        schemaReady: true,
        projectId: env.projectId,
        year,
        availableYears: Array.from(yearSet).sort(),
        patients,
      });
    } catch (err) {
      console.error('Supabase GET /api/supabase/hb-annual error:', err);
      return res.status(500).json({ error: 'Terjadi kesalahan saat menghubungi Supabase.' });
    }
  });

  // Sync a batch of patients for a month (upsert or replace)
  app.post('/api/supabase/patients/sync', async (req: Request, res: Response) => {
    const { monthPeriod, patients, mode, labScheduleMode, preserveExistingDailyRecords } = req.body || {};
    if (!isValidMonth(monthPeriod)) {
      return res.status(400).json({ error: 'monthPeriod harus berformat YYYY-MM.' });
    }
    if (!Array.isArray(patients)) {
      return res.status(400).json({ error: 'patients harus berupa array.' });
    }
    if (mode !== undefined && mode !== 'upsert' && mode !== 'replace') {
      return res.status(400).json({ error: 'mode tidak valid.' });
    }
    if (
      labScheduleMode !== undefined &&
      labScheduleMode !== 'SELURUH' &&
      labScheduleMode !== 'PILIHAN'
    ) {
      return res.status(400).json({ error: 'labScheduleMode tidak valid.' });
    }

    const validPatients = patients.filter(isValidPatientPayload);
    const client = getSupabaseClient();
    if (!client) {
      return res.json({ configured: false, schemaReady: false, syncedCount: 0 });
    }

    try {
      let rows = validPatients.map((p) => toDbRow(p, monthPeriod));

      if (preserveExistingDailyRecords && mode !== 'replace' && rows.length > 0) {
        const { data: existingRows, error: existingErr } = await client
          .from('epocare_patients')
          .select('id, daily_records, weeks, overall_status')
          .eq('month_period', monthPeriod);

        if (existingErr && isMissingTableError(existingErr)) {
          return res.json({ configured: true, schemaReady: false, syncedCount: 0 });
        }

        if (!existingErr && Array.isArray(existingRows) && existingRows.length > 0) {
          const existingMap = new Map<string, { daily_records: unknown; weeks: unknown; overall_status: unknown }>();
          for (const ex of existingRows) {
            const exObj = ex as { id?: string; daily_records?: unknown; weeks?: unknown; overall_status?: unknown };
            if (exObj.id) {
              existingMap.set(String(exObj.id), {
                daily_records: exObj.daily_records,
                weeks: exObj.weeks,
                overall_status: exObj.overall_status,
              });
            }
          }

          rows = rows.map((row) => {
            const ex = existingMap.get(row.id);
            if (!ex) return row;
            const incomingDailyCount =
              row.daily_records && typeof row.daily_records === 'object'
                ? Object.keys(row.daily_records).length
                : 0;
            const existingDailyCount =
              ex.daily_records && typeof ex.daily_records === 'object'
                ? Object.keys(ex.daily_records as Record<string, unknown>).length
                : 0;

            if (incomingDailyCount === 0 && existingDailyCount > 0) {
              return {
                ...row,
                daily_records: ex.daily_records as Record<string, unknown>,
                weeks: (ex.weeks as Record<string, unknown>) || row.weeks,
                overall_status:
                  typeof ex.overall_status === 'string' && ex.overall_status
                    ? ex.overall_status
                    : row.overall_status,
              };
            }
            return row;
          });
        }
      }

      let idsToDelete: string[] = [];
      if (mode === 'replace') {
        const { data: existingRows, error: listErr } = await client
          .from('epocare_patients')
          .select('id')
          .eq('month_period', monthPeriod);

        if (listErr) {
          if (isMissingTableError(listErr)) {
            return res.json({ configured: true, schemaReady: false, syncedCount: 0 });
          }
          console.error('Supabase list existing ids failed:', listErr.message);
          return res.status(500).json({ error: 'Gagal sinkronisasi data pasien ke Supabase.' });
        }

        const incomingIds = new Set(rows.map((r) => r.id));
        idsToDelete = (existingRows || [])
          .map((r) => String(r.id))
          .filter((id) => !incomingIds.has(id));
      }

      const upsertTasks: PromiseLike<{ error: { code?: string; message?: string } | null }>[] = [];
      if (rows.length > 0) {
        const CHUNK_SIZE = 350;
        for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
          const chunk = rows.slice(i, i + CHUNK_SIZE);
          upsertTasks.push(
            client
              .from('epocare_patients')
              .upsert(chunk, { onConflict: 'id,month_period' })
          );
        }
      }

      const settingTask = labScheduleMode
        ? client
            .from('epocare_monthly_settings')
            .upsert(
              {
                month_period: monthPeriod,
                lab_schedule_mode: labScheduleMode,
                updated_at: new Date().toISOString(),
              },
              { onConflict: 'month_period' }
            )
        : null;

      const [upsertResults, settingRes] = await Promise.all([
        Promise.all(upsertTasks),
        settingTask ? Promise.resolve(settingTask) : Promise.resolve(null),
      ]);

      for (const resItem of upsertResults) {
        if (resItem.error) {
          if (isMissingTableError(resItem.error)) {
            return res.json({ configured: true, schemaReady: false, syncedCount: 0 });
          }
          console.error('Supabase batch upsert failed:', resItem.error.message);
          return res.status(500).json({ error: 'Gagal menyimpan data pasien ke Supabase.' });
        }
      }

      if (mode === 'replace' && idsToDelete.length > 0) {
        const DELETE_CHUNK_SIZE = 200;
        const deleteTasks: PromiseLike<{ error: { code?: string; message?: string } | null }>[] = [];
        for (let i = 0; i < idsToDelete.length; i += DELETE_CHUNK_SIZE) {
          deleteTasks.push(
            client
              .from('epocare_patients')
              .delete()
              .eq('month_period', monthPeriod)
              .in('id', idsToDelete.slice(i, i + DELETE_CHUNK_SIZE))
          );
        }
        const deleteResults = await Promise.all(deleteTasks);
        for (const delRes of deleteResults) {
          if (delRes.error) {
            console.error('Supabase delete stale patients failed:', delRes.error.message);
            return res.status(500).json({ error: 'Gagal membersihkan data pasien lama di Supabase.' });
          }
        }
      }

      if (settingRes?.error && !isMissingTableError(settingRes.error)) {
        console.error('Supabase monthly settings upsert failed:', settingRes.error.message);
      }

      return res.json({
        configured: true,
        schemaReady: true,
        syncedCount: rows.length,
      });
    } catch (err) {
      console.error('Supabase POST /api/supabase/patients/sync error:', err);
      return res.status(500).json({ error: 'Terjadi kesalahan saat menyinkronkan ke Supabase.' });
    }
  });

  // Upsert a single patient (with optional cross-month demographic sync)
  app.post('/api/supabase/patients/upsert', async (req: Request, res: Response) => {
    const { monthPeriod, patient, syncDemographicsAcrossMonths } = req.body || {};
    if (!isValidMonth(monthPeriod)) {
      return res.status(400).json({ error: 'monthPeriod harus berformat YYYY-MM.' });
    }
    if (!isValidPatientPayload(patient)) {
      return res.status(400).json({ error: 'Data pasien tidak valid.' });
    }

    const client = getSupabaseClient();
    if (!client) {
      return res.json({ configured: false, schemaReady: false });
    }

    try {
      const row = toDbRow(patient, monthPeriod);
      const { error } = await client
        .from('epocare_patients')
        .upsert(row, { onConflict: 'id,month_period' });

      if (error) {
        if (isMissingTableError(error)) {
          return res.json({ configured: true, schemaReady: false });
        }
        console.error('Supabase single upsert failed:', error.message);
        return res.status(500).json({ error: 'Gagal menyimpan pasien ke Supabase.' });
      }

      if (syncDemographicsAcrossMonths) {
        const demographicPatch = {
          name: row.name,
          no_rm: row.no_rm,
          age: row.age,
          gender: row.gender,
          schedule_day: row.schedule_day,
          schedule_shift: row.schedule_shift,
          hd_frequency: row.hd_frequency,
          single_day: row.single_day,
          last_hd_date: row.last_hd_date,
          doctor_in_charge: row.doctor_in_charge,
          patient_status: row.patient_status,
          status_date: row.status_date,
          status_notes: row.status_notes,
          updated_at: row.updated_at,
        };

        const crossMonthUpdates = [
          client
            .from('epocare_patients')
            .update(demographicPatch)
            .eq('id', row.id)
            .neq('month_period', monthPeriod),
        ];

        if (row.no_rm) {
          crossMonthUpdates.push(
            client
              .from('epocare_patients')
              .update(demographicPatch)
              .eq('no_rm', row.no_rm)
              .neq('month_period', monthPeriod)
          );
        }

        await Promise.all(crossMonthUpdates);
      }

      return res.json({ configured: true, schemaReady: true });
    } catch (err) {
      console.error('Supabase POST /api/supabase/patients/upsert error:', err);
      return res.status(500).json({ error: 'Terjadi kesalahan saat menyimpan pasien ke Supabase.' });
    }
  });

  // Delete a patient for a specific month
  app.delete('/api/supabase/patients/:id', async (req: Request, res: Response) => {
    const patientId = req.params.id;
    const month = req.query.month;

    if (!patientId || typeof patientId !== 'string' || !patientId.trim()) {
      return res.status(400).json({ error: 'ID pasien wajib diisi.' });
    }
    if (!isValidMonth(month)) {
      return res.status(400).json({ error: 'Parameter month harus berformat YYYY-MM.' });
    }

    const client = getSupabaseClient();
    if (!client) {
      return res.json({ configured: false, schemaReady: false });
    }

    try {
      const { error } = await client
        .from('epocare_patients')
        .delete()
        .eq('id', patientId.trim())
        .eq('month_period', month);

      if (error) {
        if (isMissingTableError(error)) {
          return res.json({ configured: true, schemaReady: false });
        }
        console.error('Supabase delete patient failed:', error.message);
        return res.status(500).json({ error: 'Gagal menghapus pasien dari Supabase.' });
      }

      return res.json({ configured: true, schemaReady: true });
    } catch (err) {
      console.error('Supabase DELETE /api/supabase/patients error:', err);
      return res.status(500).json({ error: 'Terjadi kesalahan saat menghapus pasien di Supabase.' });
    }
  });

  // Save monthly setting (labScheduleMode)
  app.post('/api/supabase/monthly-settings', async (req: Request, res: Response) => {
    const { monthPeriod, labScheduleMode } = req.body || {};
    if (!isValidMonth(monthPeriod)) {
      return res.status(400).json({ error: 'monthPeriod harus berformat YYYY-MM.' });
    }
    if (labScheduleMode !== 'SELURUH' && labScheduleMode !== 'PILIHAN') {
      return res.status(400).json({ error: 'labScheduleMode tidak valid.' });
    }

    const client = getSupabaseClient();
    if (!client) {
      return res.json({ configured: false, schemaReady: false });
    }

    try {
      const { error } = await client
        .from('epocare_monthly_settings')
        .upsert(
          {
            month_period: monthPeriod,
            lab_schedule_mode: labScheduleMode,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'month_period' }
        );

      if (error) {
        if (isMissingTableError(error)) {
          return res.json({ configured: true, schemaReady: false });
        }
        console.error('Supabase save monthly setting failed:', error.message);
        return res.status(500).json({ error: 'Gagal menyimpan pengaturan bulan ke Supabase.' });
      }

      return res.json({ configured: true, schemaReady: true });
    } catch (err) {
      console.error('Supabase POST /api/supabase/monthly-settings error:', err);
      return res.status(500).json({ error: 'Terjadi kesalahan saat menyimpan pengaturan bulan.' });
    }
  });

  // Get/Save shared app config
  app.get('/api/supabase/config', async (_req: Request, res: Response) => {
    const client = getSupabaseClient();
    if (!client) {
      return res.json({ configured: false, schemaReady: false, config: null });
    }

    try {
      const { data, error } = await client
        .from('epocare_app_config')
        .select('config_value')
        .eq('config_key', 'spreadsheet_config')
        .maybeSingle();

      if (error) {
        if (isMissingTableError(error)) {
          return res.json({ configured: true, schemaReady: false, config: null });
        }
        console.error('Supabase fetch config failed:', error.message);
        return res.status(500).json({ error: 'Gagal membaca konfigurasi aplikasi.' });
      }

      return res.json({
        configured: true,
        schemaReady: true,
        config: data?.config_value ?? null,
      });
    } catch (err) {
      console.error('Supabase GET /api/supabase/config error:', err);
      return res.status(500).json({ error: 'Terjadi kesalahan saat membaca konfigurasi.' });
    }
  });

  app.post('/api/supabase/config', async (req: Request, res: Response) => {
    const rawConfig = req.body?.config;
    if (!rawConfig || typeof rawConfig !== 'object' || typeof rawConfig.spreadsheetId !== 'string') {
      return res.status(400).json({ error: 'Konfigurasi tidak valid.' });
    }

    const sanitizedConfig = {
      spreadsheetId: rawConfig.spreadsheetId.trim(),
      spreadsheetName: typeof rawConfig.spreadsheetName === 'string' ? rawConfig.spreadsheetName.trim() : undefined,
      spreadsheetUrl: typeof rawConfig.spreadsheetUrl === 'string' ? rawConfig.spreadsheetUrl.trim() : undefined,
      sheetName: typeof rawConfig.sheetName === 'string' ? rawConfig.sheetName.trim() : '',
      lastSyncedAt: typeof rawConfig.lastSyncedAt === 'string' ? rawConfig.lastSyncedAt : undefined,
      appsScriptUrl: typeof rawConfig.appsScriptUrl === 'string' ? rawConfig.appsScriptUrl.trim() : undefined,
      syncMode:
        rawConfig.syncMode === 'oauth' || rawConfig.syncMode === 'appsscript' || rawConfig.syncMode === 'csv'
          ? rawConfig.syncMode
          : 'appsscript',
    };

    const client = getSupabaseClient();
    if (!client) {
      return res.json({ configured: false, schemaReady: false });
    }

    try {
      const { error } = await client
        .from('epocare_app_config')
        .upsert(
          {
            config_key: 'spreadsheet_config',
            config_value: sanitizedConfig,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'config_key' }
        );

      if (error) {
        if (isMissingTableError(error)) {
          return res.json({ configured: true, schemaReady: false });
        }
        console.error('Supabase save config failed:', error.message);
        return res.status(500).json({ error: 'Gagal menyimpan konfigurasi aplikasi.' });
      }

      return res.json({ configured: true, schemaReady: true });
    } catch (err) {
      console.error('Supabase POST /api/supabase/config error:', err);
      return res.status(500).json({ error: 'Terjadi kesalahan saat menyimpan konfigurasi.' });
    }
  });

  return app;
}
