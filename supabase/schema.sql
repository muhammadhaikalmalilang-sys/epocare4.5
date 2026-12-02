-- EPOCARE 4.0 - Supabase PostgreSQL Schema
-- Project ID: vpzvaenrcmlffhbmkdla
-- URL: https://vpzvaenrcmlffhbmkdla.supabase.co
--
-- Jalankan skrip ini di Supabase Dashboard > SQL Editor untuk membuat tabel dan index.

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

-- Aktifkan Row Level Security (RLS).
-- Akses dari backend server.ts menggunakan SUPABASE_SERVICE_ROLE_KEY melewati RLS secara aman di server.
ALTER TABLE public.epocare_patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.epocare_monthly_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.epocare_app_config ENABLE ROW LEVEL SECURITY;

-- Pastikan role service_role memiliki hak akses penuh pada tabel-tabel EPOCARE
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.epocare_patients TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.epocare_monthly_settings TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.epocare_app_config TO service_role;
