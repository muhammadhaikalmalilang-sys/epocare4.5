import { LabScheduleScope, PatientRecord } from '../types/dialysis';

export interface SupabaseMonthResponse {
  configured: boolean;
  schemaReady: boolean;
  projectId: string;
  patients: PatientRecord[];
  labScheduleMode: LabScheduleScope | null;
}

export async function fetchMonthFromSupabase(monthPeriod: string): Promise<SupabaseMonthResponse | null> {
  try {
    const res = await fetch(`/api/supabase/patients?month=${encodeURIComponent(monthPeriod)}`);
    if (!res.ok) return null;
    const data = await res.json();
    return {
      configured: Boolean(data.configured),
      schemaReady: Boolean(data.schemaReady),
      projectId: String(data.projectId || ''),
      patients: Array.isArray(data.patients) ? data.patients : [],
      labScheduleMode:
        data.labScheduleMode === 'SELURUH' || data.labScheduleMode === 'PILIHAN'
          ? data.labScheduleMode
          : null,
    };
  } catch (err) {
    console.warn('Supabase fetch skipped:', err);
    return null;
  }
}

export async function syncMonthToSupabase(
  monthPeriod: string,
  patients: PatientRecord[],
  mode: 'upsert' | 'replace' = 'upsert',
  labScheduleMode?: LabScheduleScope
): Promise<boolean> {
  try {
    const res = await fetch('/api/supabase/patients/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        monthPeriod,
        patients,
        mode,
        ...(labScheduleMode ? { labScheduleMode } : {}),
      }),
    });
    return res.ok;
  } catch (err) {
    console.warn('Supabase sync skipped:', err);
    return false;
  }
}

export async function upsertPatientToSupabase(
  monthPeriod: string,
  patient: PatientRecord,
  syncDemographicsAcrossMonths = false
): Promise<boolean> {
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
    return res.ok;
  } catch (err) {
    console.warn('Supabase patient upsert skipped:', err);
    return false;
  }
}

export async function deletePatientFromSupabase(
  patientId: string,
  monthPeriod: string
): Promise<boolean> {
  try {
    const res = await fetch(
      `/api/supabase/patients/${encodeURIComponent(patientId)}?month=${encodeURIComponent(monthPeriod)}`,
      { method: 'DELETE' }
    );
    return res.ok;
  } catch (err) {
    console.warn('Supabase patient delete skipped:', err);
    return false;
  }
}

export async function saveMonthlySettingToSupabase(
  monthPeriod: string,
  labScheduleMode: LabScheduleScope
): Promise<boolean> {
  try {
    const res = await fetch('/api/supabase/monthly-settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ monthPeriod, labScheduleMode }),
    });
    return res.ok;
  } catch (err) {
    console.warn('Supabase monthly setting save skipped:', err);
    return false;
  }
}
