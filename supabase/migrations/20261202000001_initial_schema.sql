-- Kudilog Initial Schema & Strict Row-Level Security (Stage 2)
-- Currency is strictly NGN (Nigeria Naira) stored as integer minor units (kobo, bigint).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Shared updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. Business Profiles (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.business_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  business_name text NOT NULL CHECK (char_length(trim(business_name)) BETWEEN 1 AND 80),
  currency_code text NOT NULL DEFAULT 'NGN' CHECK (currency_code = 'NGN'),
  onboarding_completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_business_profiles_updated_at
  BEFORE UPDATE ON public.business_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2. Daily Closeouts
CREATE TABLE IF NOT EXISTS public.daily_closeouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  closeout_date date NOT NULL,
  closing_cash_minor bigint NOT NULL CHECK (closing_cash_minor >= 0),
  closing_pos_minor bigint NOT NULL CHECK (closing_pos_minor >= 0),
  opening_cash_minor bigint NULL CHECK (opening_cash_minor IS NULL OR opening_cash_minor >= 0),
  opening_pos_minor bigint NULL CHECK (opening_pos_minor IS NULL OR opening_pos_minor >= 0),
  is_baseline boolean NOT NULL DEFAULT false,
  notes text NULL CHECK (notes IS NULL OR char_length(notes) <= 500),
  client_mutation_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT daily_closeouts_user_date_unique UNIQUE (user_id, closeout_date),
  CONSTRAINT daily_closeouts_user_mutation_unique UNIQUE (user_id, client_mutation_id)
);

CREATE INDEX IF NOT EXISTS idx_daily_closeouts_user_date
  ON public.daily_closeouts (user_id, closeout_date DESC);

CREATE TRIGGER trg_daily_closeouts_updated_at
  BEFORE UPDATE ON public.daily_closeouts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. Outflows
CREATE TABLE IF NOT EXISTS public.outflows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  closeout_id uuid NOT NULL REFERENCES public.daily_closeouts(id) ON DELETE CASCADE,
  outflow_date date NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  tag text NOT NULL CHECK (tag IN ('restock', 'food_personal', 'other')),
  note text NULL CHECK (note IS NULL OR char_length(note) <= 200),
  client_mutation_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT outflows_user_mutation_unique UNIQUE (user_id, client_mutation_id)
);

CREATE INDEX IF NOT EXISTS idx_outflows_user_date
  ON public.outflows (user_id, outflow_date DESC);

CREATE INDEX IF NOT EXISTS idx_outflows_closeout_id
  ON public.outflows (closeout_id);

-- 4. Credit Entries (Goods on Credit vs. Cash Loan)
CREATE TABLE IF NOT EXISTS public.credit_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  closeout_id uuid NOT NULL REFERENCES public.daily_closeouts(id) ON DELETE CASCADE,
  entry_date date NOT NULL,
  customer_name text NOT NULL CHECK (char_length(trim(customer_name)) BETWEEN 1 AND 80),
  customer_key text NOT NULL GENERATED ALWAYS AS (
    lower(regexp_replace(trim(customer_name), '\s+', ' ', 'g'))
  ) STORED,
  credit_type text NOT NULL CHECK (credit_type IN ('goods_on_credit', 'cash_loan')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  note text NULL CHECK (note IS NULL OR char_length(note) <= 200),
  client_mutation_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT credit_entries_user_mutation_unique UNIQUE (user_id, client_mutation_id)
);

CREATE INDEX IF NOT EXISTS idx_credit_entries_user_customer
  ON public.credit_entries (user_id, customer_key);

CREATE INDEX IF NOT EXISTS idx_credit_entries_closeout_id
  ON public.credit_entries (closeout_id);

-- 5. Credit Repayments
CREATE TABLE IF NOT EXISTS public.credit_repayments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  closeout_id uuid NOT NULL REFERENCES public.daily_closeouts(id) ON DELETE CASCADE,
  repayment_date date NOT NULL,
  customer_name text NOT NULL CHECK (char_length(trim(customer_name)) BETWEEN 1 AND 80),
  customer_key text NOT NULL GENERATED ALWAYS AS (
    lower(regexp_replace(trim(customer_name), '\s+', ' ', 'g'))
  ) STORED,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  payment_channel text NOT NULL DEFAULT 'cash' CHECK (payment_channel IN ('cash', 'pos')),
  note text NULL CHECK (note IS NULL OR char_length(note) <= 200),
  client_mutation_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT credit_repayments_user_mutation_unique UNIQUE (user_id, client_mutation_id)
);

CREATE INDEX IF NOT EXISTS idx_credit_repayments_user_customer
  ON public.credit_repayments (user_id, customer_key);

CREATE INDEX IF NOT EXISTS idx_credit_repayments_closeout_id
  ON public.credit_repayments (closeout_id);

-- ============================================================================
-- Row-Level Security (Strict Tenant Isolation via auth.uid())
-- ============================================================================

ALTER TABLE public.business_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_closeouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_repayments ENABLE ROW LEVEL SECURITY;

-- business_profiles policies
CREATE POLICY business_profiles_select_own
  ON public.business_profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY business_profiles_insert_own
  ON public.business_profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

CREATE POLICY business_profiles_update_own
  ON public.business_profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY business_profiles_delete_own
  ON public.business_profiles FOR DELETE
  USING (auth.uid() = id);

-- daily_closeouts policies
CREATE POLICY daily_closeouts_select_own
  ON public.daily_closeouts FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY daily_closeouts_insert_own
  ON public.daily_closeouts FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY daily_closeouts_update_own
  ON public.daily_closeouts FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY daily_closeouts_delete_own
  ON public.daily_closeouts FOR DELETE
  USING (auth.uid() = user_id);

-- outflows policies (verify parent closeout ownership on insert/update)
CREATE POLICY outflows_select_own
  ON public.outflows FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY outflows_insert_own
  ON public.outflows FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.daily_closeouts dc
      WHERE dc.id = closeout_id AND dc.user_id = auth.uid()
    )
  );

CREATE POLICY outflows_update_own
  ON public.outflows FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.daily_closeouts dc
      WHERE dc.id = closeout_id AND dc.user_id = auth.uid()
    )
  );

CREATE POLICY outflows_delete_own
  ON public.outflows FOR DELETE
  USING (auth.uid() = user_id);

-- credit_entries policies (verify parent closeout ownership on insert/update)
CREATE POLICY credit_entries_select_own
  ON public.credit_entries FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY credit_entries_insert_own
  ON public.credit_entries FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.daily_closeouts dc
      WHERE dc.id = closeout_id AND dc.user_id = auth.uid()
    )
  );

CREATE POLICY credit_entries_update_own
  ON public.credit_entries FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.daily_closeouts dc
      WHERE dc.id = closeout_id AND dc.user_id = auth.uid()
    )
  );

CREATE POLICY credit_entries_delete_own
  ON public.credit_entries FOR DELETE
  USING (auth.uid() = user_id);

-- credit_repayments policies (verify parent closeout ownership on insert/update)
CREATE POLICY credit_repayments_select_own
  ON public.credit_repayments FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY credit_repayments_insert_own
  ON public.credit_repayments FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.daily_closeouts dc
      WHERE dc.id = closeout_id AND dc.user_id = auth.uid()
    )
  );

CREATE POLICY credit_repayments_update_own
  ON public.credit_repayments FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.daily_closeouts dc
      WHERE dc.id = closeout_id AND dc.user_id = auth.uid()
    )
  );

CREATE POLICY credit_repayments_delete_own
  ON public.credit_repayments FOR DELETE
  USING (auth.uid() = user_id);
