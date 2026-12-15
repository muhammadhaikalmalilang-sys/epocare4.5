import { LabScheduleScope, PatientRecord, SpreadsheetConfig } from '../types/dialysis';

export interface SupabaseMonthResponse {
  configured: boolean;
  schemaReady: boolean;
  projectId: string;
  patients: PatientRecord[];
  labScheduleMode: LabScheduleScope | null;
  error?: string;
}

export interface SupabaseWriteResult {
  ok: boolean;
  configured: boolean;
  schemaReady: boolean;
  error?: string;
}

export interface SupabaseStatusResponse {
  ok: boolean;
  projectId: string;
  supabaseUrl: string;
  configured: boolean;
  schemaReady: boolean;
  totalRows: number;
  months: { monthPeriod: string; patientCount: number; labScheduleMode: string | null }[];
  error?: string;
}

export const SQL_SCHEMA_SCRIPT = `-- EPOCARE - Supabase PostgreSQL Schema
-- Jalankan skrip ini di Supabase Dashboard > SQL Editor

CREATE TABLE IF NOT EXISTS public.epocare_patients (
  id TEXT NOT NULL,
  month_period TEXT NOT NULL,
  no_rm TEXT NOT NULL,
  name TEXT NOT NULL,
  age INTEGER,
  gender TEXT,
  patient_status TEXT NOT NULL DEFAULT 'Aktif',
  status_date TEXT,
  status_notes TEXT,
  hd_frequency TEXT NOT NULL DEFAULT '2 kali dalam satu minggu',
  single_day TEXT,
  last_hd_date TEXT,
  schedule_day TEXT NOT NULL,
  schedule_shift TEXT NOT NULL,
  hb_value NUMERIC(5, 2) NOT NULL DEFAULT 0,
  hb_date TEXT NOT NULL,
  prev_hb_value NUMERIC(5, 2),
  is_selective_hb BOOLEAN NOT NULL DEFAULT FALSE,
  lab_schedule JSONB,
  recommendation JSONB NOT NULL,
  weeks JSONB NOT NULL,
  daily_records JSONB NOT NULL DEFAULT '{}'::jsonb,
  overall_status TEXT NOT NULL DEFAULT 'Menunggu',
  clinical_notes TEXT,
  doctor_in_charge TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, month_period)
);

CREATE INDEX IF NOT EXISTS idx_epocare_patients_month_name
  ON public.epocare_patients (month_period, name);

CREATE INDEX IF NOT EXISTS idx_epocare_patients_no_rm
  ON public.epocare_patients (no_rm);

CREATE TABLE IF NOT EXISTS public.epocare_monthly_settings (
  month_period TEXT PRIMARY KEY,
  lab_schedule_mode TEXT NOT NULL DEFAULT 'PILIHAN',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.epocare_app_config (
  config_key TEXT PRIMARY KEY,
  config_value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.epocare_patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.epocare_monthly_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.epocare_app_config ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.epocare_patients TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.epocare_monthly_settings TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.epocare_app_config TO service_role;`;

const MONTH_CACHE_PREFIX = 'epocare_supa_month_v1_';
const monthMemoryCache = new Map<string, { data: SupabaseMonthResponse; updatedAt: number }>();
const inflightMonthRequests = new Map<string, Promise<SupabaseMonthResponse | null>>();

const annualHbMemoryCache = new Map<string, { data: SupabaseAnnualHbResponse; updatedAt: number }>();
const inflightAnnualRequests = new Map<string, Promise<SupabaseAnnualHbResponse>>();
const ANNUAL_CACHE_TTL_MS = 45_000;

export function invalidateAnnualHbCache(): void {
  annualHbMemoryCache.clear();
}

export function getCachedMonthFromSupabase(monthPeriod: string): SupabaseMonthResponse | null {
  const memHit = monthMemoryCache.get(monthPeriod);
  if (memHit) return memHit.data;

  if (typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(`${MONTH_CACHE_PREFIX}${monthPeriod}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { data?: SupabaseMonthResponse; updatedAt?: number };
        if (
          parsed &&
          parsed.data &&
          parsed.data.configured &&
          parsed.data.schemaReady &&
          Array.isArray(parsed.data.patients)
        ) {
          monthMemoryCache.set(monthPeriod, {
            data: parsed.data,
            updatedAt: parsed.updatedAt || Date.now(),
          });
          return parsed.data;
        }
      }
    } catch {
      // ignore storage quota/JSON errors
    }
  }
  return null;
}

export function setCachedMonthForSupabase(
  monthPeriod: string,
  patients: PatientRecord[],
  labScheduleMode?: LabScheduleScope | null,
  projectId?: string
): void {
  const prev = getCachedMonthFromSupabase(monthPeriod);
  const entry: SupabaseMonthResponse = {
    configured: true,
    schemaReady: true,
    projectId: projectId || prev?.projectId || '',
    patients,
    labScheduleMode: labScheduleMode !== undefined ? labScheduleMode : prev?.labScheduleMode ?? null,
  };
  const now = Date.now();
  monthMemoryCache.set(monthPeriod, { data: entry, updatedAt: now });

  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(
        `${MONTH_CACHE_PREFIX}${monthPeriod}`,
        JSON.stringify({ data: entry, updatedAt: now })
      );
    } catch {
      // ignore storage quota errors
    }
  }
}

export async function fetchSupabaseStatus(): Promise<SupabaseStatusResponse | null> {
  try {
    const res = await fetch('/api/supabase/status');
    const contentType = res.headers.get('content-type') || '';
    const data = await res.json().catch(() => null);
    if (!data || typeof data !== 'object') {
      return {
        ok: false,
        projectId: '',
        supabaseUrl: '',
        configured: false,
        schemaReady: false,
        totalRows: 0,
        months: [],
        error: `Endpoint /api/supabase/status mengembalikan respons tidak valid (HTTP ${res.status}, ${contentType || 'unknown'}). Pastikan api/index.ts, api/[...route].ts, dan vercel.json terbaru sudah ter-deploy di Vercel.`,
      };
    }
    return {
      ok: Boolean(data.ok),
      projectId: String(data.projectId || ''),
      supabaseUrl: String(data.supabaseUrl || ''),
      configured: Boolean(data.configured),
      schemaReady: Boolean(data.schemaReady),
      totalRows: Number(data.totalRows || 0),
      months: Array.isArray(data.months) ? data.months : [],
      error: typeof data.error === 'string' ? data.error : undefined,
    };
  } catch (err) {
    console.warn('Supabase status check failed:', err);
    return null;
  }
}

export async function fetchMonthFromSupabase(
  monthPeriod: string,
  options?: { force?: boolean }
): Promise<SupabaseMonthResponse | null> {
  if (!options?.force) {
    const inflight = inflightMonthRequests.get(monthPeriod);
    if (inflight) return inflight;
  }

  const reqPromise = (async (): Promise<SupabaseMonthResponse | null> => {
    try {
      const res = await fetch(`/api/supabase/patients?month=${encodeURIComponent(monthPeriod)}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return {
          configured: true,
          schemaReady: true,
          projectId: '',
          patients: [],
          labScheduleMode: null,
          error: data?.error || 'Gagal memuat data dari Supabase.',
        };
      }
      const parsed: SupabaseMonthResponse = {
        configured: Boolean(data?.configured),
        schemaReady: Boolean(data?.schemaReady),
        projectId: String(data?.projectId || ''),
        patients: Array.isArray(data?.patients) ? data.patients : [],
        labScheduleMode:
          data?.labScheduleMode === 'SELURUH' || data?.labScheduleMode === 'PILIHAN'
            ? data.labScheduleMode
            : null,
      };
      if (parsed.configured && parsed.schemaReady) {
        setCachedMonthForSupabase(
          monthPeriod,
          parsed.patients,
          parsed.labScheduleMode,
          parsed.projectId
        );
      }
      return parsed;
    } catch (err) {
      console.warn('Supabase fetch skipped:', err);
      return null;
    } finally {
      inflightMonthRequests.delete(monthPeriod);
    }
  })();

  inflightMonthRequests.set(monthPeriod, reqPromise);
  return reqPromise;
}

export function prefetchMonthFromSupabase(monthPeriod: string): void {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthPeriod)) return;
  if (monthMemoryCache.has(monthPeriod) || inflightMonthRequests.has(monthPeriod)) return;
  void fetchMonthFromSupabase(monthPeriod);
}

export async function syncMonthToSupabase(
  monthPeriod: string,
  patients: PatientRecord[],
  mode: 'upsert' | 'replace' = 'upsert',
  labScheduleMode?: LabScheduleScope,
  options?: { preserveExistingDailyRecords?: boolean }
): Promise<SupabaseWriteResult> {
  try {
    const res = await fetch('/api/supabase/patients/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        monthPeriod,
        patients,
        mode,
        ...(labScheduleMode ? { labScheduleMode } : {}),
        ...(options?.preserveExistingDailyRecords ? { preserveExistingDailyRecords: true } : {}),
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        schemaReady: true,
        error: data?.error || 'Gagal menyinkronkan data ke Supabase.',
      };
    }
    setCachedMonthForSupabase(monthPeriod, patients, labScheduleMode);
    invalidateAnnualHbCache();
    return {
      ok: true,
      configured: Boolean(data?.configured),
      schemaReady: Boolean(data?.schemaReady),
    };
  } catch (err) {
    console.warn('Supabase sync skipped:', err);
    return {
      ok: false,
      configured: false,
      schemaReady: false,
      error: 'Koneksi ke server Supabase terputus.',
    };
  }
}

export async function upsertPatientToSupabase(
  monthPeriod: string,
  patient: PatientRecord,
  syncDemographicsAcrossMonths = false
): Promise<SupabaseWriteResult> {
  try {
    const res = await fetch('/api/supabase/patients/upsert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        monthPeriod,
        patient,
        syncDemographicsAcrossMonths,
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        schemaReady: true,
        error: data?.error || 'Gagal menyimpan data pasien ke Supabase.',
      };
    }
    invalidateAnnualHbCache();
    if (syncDemographicsAcrossMonths) {
      monthMemoryCache.forEach((_, key) => {
        if (key !== monthPeriod) monthMemoryCache.delete(key);
      });
      if (typeof window !== 'undefined') {
        try {
          for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
            const k = window.sessionStorage.key(i);
            if (k && k.startsWith(MONTH_CACHE_PREFIX) && k !== `${MONTH_CACHE_PREFIX}${monthPeriod}`) {
              window.sessionStorage.removeItem(k);
            }
          }
        } catch {
          // ignore storage errors
        }
      }
    }
    return {
      ok: true,
      configured: Boolean(data?.configured),
      schemaReady: Boolean(data?.schemaReady),
    };
  } catch (err) {
    console.warn('Supabase patient upsert skipped:', err);
    return {
      ok: false,
      configured: false,
      schemaReady: false,
      error: 'Koneksi ke server Supabase terputus.',
    };
  }
}

export async function deletePatientFromSupabase(
  patientId: string,
  monthPeriod: string
): Promise<SupabaseWriteResult> {
  try {
    const res = await fetch(
      `/api/supabase/patients/${encodeURIComponent(patientId)}?month=${encodeURIComponent(monthPeriod)}`,
      { method: 'DELETE' }
    );
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        schemaReady: true,
        error: data?.error || 'Gagal menghapus data pasien di Supabase.',
      };
    }
    invalidateAnnualHbCache();
    return {
      ok: true,
      configured: Boolean(data?.configured),
      schemaReady: Boolean(data?.schemaReady),
    };
  } catch (err) {
    console.warn('Supabase patient delete skipped:', err);
    return {
      ok: false,
      configured: false,
      schemaReady: false,
      error: 'Koneksi ke server Supabase terputus.',
    };
  }
}

export async function fetchSpreadsheetConfigFromSupabase(): Promise<SpreadsheetConfig | null> {
  try {
    const res = await fetch('/api/supabase/config');
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.configured && data?.schemaReady && data?.config && typeof data.config === 'object') {
      return data.config as SpreadsheetConfig;
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveSpreadsheetConfigToSupabase(config: SpreadsheetConfig): Promise<void> {
  try {
    await fetch('/api/supabase/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ config }),
    });
  } catch {
    // ignore network failure
  }
}

export async function saveMonthlySettingToSupabase(
  monthPeriod: string,
  labScheduleMode: LabScheduleScope
): Promise<SupabaseWriteResult> {
  try {
    const res = await fetch('/api/supabase/monthly-settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ monthPeriod, labScheduleMode }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        schemaReady: true,
        error: data?.error || 'Gagal menyimpan mode bulan ke Supabase.',
      };
    }
    const cached = getCachedMonthFromSupabase(monthPeriod);
    if (cached) {
      setCachedMonthForSupabase(monthPeriod, cached.patients, labScheduleMode, cached.projectId);
    }
    return {
      ok: true,
      configured: Boolean(data?.configured),
      schemaReady: Boolean(data?.schemaReady),
    };
  } catch {
    return {
      ok: false,
      configured: false,
      schemaReady: false,
      error: 'Koneksi ke server Supabase terputus.',
    };
  }
}

export interface AnnualHbMonthEntry {
  hbValue: number;
  hbDate?: string;
}

export interface AnnualHbPatientRow {
  id: string;
  noRm: string;
  name: string;
  scheduleDay: string;
  scheduleShift: string;
  patientStatus: string;
  hdFrequency: string;
  doctorInCharge: string;
  months: Record<string, AnnualHbMonthEntry>;
}

export interface SupabaseAnnualHbResponse {
  ok: boolean;
  configured: boolean;
  schemaReady: boolean;
  projectId: string;
  year: string;
  availableYears: string[];
  patients: AnnualHbPatientRow[];
  error?: string;
}

export async function fetchAnnualHbFromSupabase(
  year: string,
  options?: { force?: boolean }
): Promise<SupabaseAnnualHbResponse> {
  if (!options?.force) {
    const cached = annualHbMemoryCache.get(year);
    if (cached && Date.now() - cached.updatedAt < ANNUAL_CACHE_TTL_MS) {
      return cached.data;
    }
    const inflight = inflightAnnualRequests.get(year);
    if (inflight) return inflight;
  }

  const reqPromise = (async (): Promise<SupabaseAnnualHbResponse> => {
    try {
      const res = await fetch(`/api/supabase/hb-annual?year=${encodeURIComponent(year)}`);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || typeof data !== 'object') {
        return {
          ok: false,
          configured: true,
          schemaReady: true,
          projectId: '',
          year,
          availableYears: [year],
          patients: [],
          error: data?.error || `Gagal memuat data HB tahun ${year} (HTTP ${res.status}).`,
        };
      }
      const parsed: SupabaseAnnualHbResponse = {
        ok: Boolean(data.ok),
        configured: Boolean(data.configured),
        schemaReady: Boolean(data.schemaReady),
        projectId: String(data.projectId || ''),
        year: String(data.year || year),
        availableYears: Array.isArray(data.availableYears) ? data.availableYears : [year],
        patients: Array.isArray(data.patients) ? data.patients : [],
        error: typeof data.error === 'string' ? data.error : undefined,
      };
      if (parsed.ok && parsed.configured && parsed.schemaReady) {
        annualHbMemoryCache.set(year, { data: parsed, updatedAt: Date.now() });
      }
      return parsed;
    } catch (err) {
      console.warn('Annual HB fetch failed:', err);
      return {
        ok: false,
        configured: false,
        schemaReady: false,
        projectId: '',
        year,
        availableYears: [year],
        patients: [],
        error: 'Koneksi ke server Supabase terputus saat memuat data HB tahunan.',
      };
    } finally {
      inflightAnnualRequests.delete(year);
    }
  })();

  inflightAnnualRequests.set(year, reqPromise);
  return reqPromise;
}
