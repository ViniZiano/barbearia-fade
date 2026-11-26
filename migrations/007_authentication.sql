CREATE TABLE IF NOT EXISTS google_identities (
 id text PRIMARY KEY,
 subject text NOT NULL,
 audience text NOT NULL CHECK(audience IN ('admin','client')),
 user_id text REFERENCES users(id) ON DELETE CASCADE,
 account_id text REFERENCES client_accounts(id) ON DELETE CASCADE,
 email text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((audience='admin' AND user_id IS NOT NULL AND account_id IS NULL) OR (audience='client' AND account_id IS NOT NULL AND user_id IS NULL)),
 UNIQUE(subject,audience), UNIQUE(user_id), UNIQUE(account_id)
);
CREATE TABLE IF NOT EXISTS google_flows (
 state_hash text PRIMARY KEY,
 browser_hash text NOT NULL,
 nonce text NOT NULL,
 verifier text NOT NULL,
 intent text NOT NULL CHECK(intent IN ('admin-login','admin-link','client-login','client-link')),
 target_id text,
 session_hash text,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes'
);
CREATE INDEX IF NOT EXISTS google_flow_expiry_idx ON google_flows(expires_at);
CREATE TABLE IF NOT EXISTS password_resets (
 token_hash text PRIMARY KEY,
 audience text NOT NULL CHECK(audience IN ('admin','client')),
 target_id text NOT NULL,
 password_snapshot text NOT NULL,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '15 minutes'
);
CREATE INDEX IF NOT EXISTS password_reset_expiry_idx ON password_resets(expires_at);
ALTER TABLE client_accounts ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS absolute_expires_at timestamptz;
UPDATE sessions SET absolute_expires_at=expires_at WHERE absolute_expires_at IS NULL;
ALTER TABLE client_sessions ADD COLUMN IF NOT EXISTS absolute_expires_at timestamptz;
UPDATE client_sessions SET absolute_expires_at=expires_at WHERE absolute_expires_at IS NULL;
CREATE INDEX IF NOT EXISTS client_email_login_idx ON client_accounts(lower(email)) WHERE deleted_at IS NULL;
INSERT INTO schema_migrations(version) VALUES(7) ON CONFLICT DO NOTHING;
