import 'dotenv/config';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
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

export function createApiApp(): Express {
  const app = express();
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
      const settingsPromise = client
        .from('epocare_monthly_settings')
        .select('month_period, lab_schedule_mode');

      const allPatientRows: { month_period?: string }[] = [];
      let from = 0;
      const PAGE_SIZE = 1000;
      while (true) {
        const pageRes = await client
          .from('epocare_patients')
          .select('month_period')
          .range(from, from + PAGE_SIZE - 1);

        if (pageRes.error) {
          if (isMissingTableError(pageRes.error)) {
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
          const isPermDenied = pageRes.error.code === '42501';
          console.error('Supabase status error:', pageRes.error.message);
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
              : pageRes.error.message || 'Gagal memeriksa status Supabase.',
          });
        }

        const chunk = pageRes.data || [];
        allPatientRows.push(...(chunk as { month_period?: string }[]));
        if (chunk.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
      }

      const settingsRes = await settingsPromise;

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
      const [patientsRes, settingsRes] = await Promise.all([
        client
          .from('epocare_patients')
          .select('*')
          .eq('month_period', month)
          .order('name', { ascending: true }),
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

      const labScheduleMode =
        !settingsRes.error &&
        settingsRes.data &&
        (settingsRes.data.lab_schedule_mode === 'SELURUH' ||
          settingsRes.data.lab_schedule_mode === 'PILIHAN')
          ? settingsRes.data.lab_schedule_mode
          : null;

      return res.json({
        configured: true,
        schemaReady: true,
        projectId: env.projectId,
        patients: (patientsRes.data || []).map((row) => fromDbRow(row as Record<string, unknown>)),
        labScheduleMode,
      });
    } catch (err) {
      console.error('Supabase GET /api/supabase/patients error:', err);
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
        const idsToDelete = (existingRows || [])
          .map((r) => String(r.id))
          .filter((id) => !incomingIds.has(id));

        if (idsToDelete.length > 0) {
          const { error: delErr } = await client
            .from('epocare_patients')
            .delete()
            .eq('month_period', monthPeriod)
            .in('id', idsToDelete);

          if (delErr) {
            console.error('Supabase delete stale patients failed:', delErr.message);
            return res.status(500).json({ error: 'Gagal membersihkan data pasien lama di Supabase.' });
          }
        }
      }

      if (rows.length > 0) {
        const CHUNK_SIZE = 200;
        for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
          const chunk = rows.slice(i, i + CHUNK_SIZE);
          const { error: upsertErr } = await client
            .from('epocare_patients')
            .upsert(chunk, { onConflict: 'id,month_period' });

          if (upsertErr) {
            if (isMissingTableError(upsertErr)) {
              return res.json({ configured: true, schemaReady: false, syncedCount: 0 });
            }
            console.error('Supabase batch upsert failed:', upsertErr.message);
            return res.status(500).json({ error: 'Gagal menyimpan data pasien ke Supabase.' });
          }
        }
      }

      if (labScheduleMode) {
        const { error: settingErr } = await client
          .from('epocare_monthly_settings')
          .upsert(
            {
              month_period: monthPeriod,
              lab_schedule_mode: labScheduleMode,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'month_period' }
          );

        if (settingErr && !isMissingTableError(settingErr)) {
          console.error('Supabase monthly settings upsert failed:', settingErr.message);
        }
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

        await client
          .from('epocare_patients')
          .update(demographicPatch)
          .eq('id', row.id)
          .neq('month_period', monthPeriod);

        if (row.no_rm) {
          await client
            .from('epocare_patients')
            .update(demographicPatch)
            .eq('no_rm', row.no_rm)
            .neq('month_period', monthPeriod);
        }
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
