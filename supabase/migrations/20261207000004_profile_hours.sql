-- Add daily shop opening and closing times for reminders (Stage 6)
ALTER TABLE public.business_profiles
  ADD COLUMN IF NOT EXISTS opening_time text NOT NULL DEFAULT '8:00 AM'
    CHECK (char_length(trim(opening_time)) BETWEEN 1 AND 20),
  ADD COLUMN IF NOT EXISTS closing_time text NOT NULL DEFAULT '8:00 PM'
    CHECK (char_length(trim(closing_time)) BETWEEN 1 AND 20);
