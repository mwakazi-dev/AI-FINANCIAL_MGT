-- Add country column to profiles
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS country text;
