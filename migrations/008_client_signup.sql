CREATE TABLE IF NOT EXISTS client_signups (
  token_hash text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL,
  password_hash text NOT NULL,
  claim_hash text,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 minutes'
);
CREATE INDEX IF NOT EXISTS client_signups_expiry ON client_signups(expires_at);
ALTER TABLE client_accounts ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;
INSERT INTO schema_migrations(version) VALUES(8) ON CONFLICT DO NOTHING;
