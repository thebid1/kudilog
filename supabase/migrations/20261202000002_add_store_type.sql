-- Add store type to business_profiles
ALTER TABLE public.business_profiles
  ADD COLUMN IF NOT EXISTS business_type text NOT NULL DEFAULT 'provisions_retail'
  CHECK (business_type IN (
    'provisions_retail',
    'pos_agent',
    'food_drinks',
    'beauty_pharmacy',
    'other'
  ));
