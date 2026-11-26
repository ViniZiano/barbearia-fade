CREATE TABLE IF NOT EXISTS client_accounts (
 id text PRIMARY KEY,
 name text NOT NULL,
 phone text UNIQUE,
 email text,
 communication boolean NOT NULL DEFAULT false,
 password_hash text NOT NULL,
 recovery_hash text,
 deleted_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS client_sessions (
 id text PRIMARY KEY,
 account_id text NOT NULL REFERENCES client_accounts(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS client_session_account_idx ON client_sessions(account_id);
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS client_account_id text REFERENCES client_accounts(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS appointment_client_account_idx ON appointments(client_account_id,start_at);
INSERT INTO schema_migrations(version) VALUES(6) ON CONFLICT DO NOTHING;
