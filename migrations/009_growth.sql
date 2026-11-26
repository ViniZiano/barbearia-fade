ALTER TABLE professionals ADD COLUMN IF NOT EXISTS commission_basis_points integer NOT NULL DEFAULT 0 CHECK (commission_basis_points BETWEEN 0 AND 10000);
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS specialty text NOT NULL DEFAULT '';
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS commission_basis_points integer NOT NULL DEFAULT 0 CHECK (commission_basis_points BETWEEN 0 AND 10000);
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS recurrence_id text;
CREATE TABLE IF NOT EXISTS weekly_hours (
  professional_id text NOT NULL REFERENCES professionals(id), weekday integer NOT NULL CHECK(weekday BETWEEN 0 AND 6),
  closed boolean NOT NULL DEFAULT false, opening integer NOT NULL CHECK(opening BETWEEN 0 AND 1439), closing integer NOT NULL CHECK(closing BETWEEN 1 AND 1440),
  break_start integer NOT NULL, break_end integer NOT NULL,
  PRIMARY KEY(professional_id,weekday), CHECK(closing>opening), CHECK(break_end>=break_start AND break_start>=0 AND break_end<=1440)
);
CREATE TABLE IF NOT EXISTS customer_preferences (
  customer_id text PRIMARY KEY REFERENCES customers(id), clipper text NOT NULL DEFAULT '', finish text NOT NULL DEFAULT '',
  preferences text NOT NULL DEFAULT '', photo_ids jsonb NOT NULL DEFAULT '[]', updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS contact_history (
  id text PRIMARY KEY, customer_id text NOT NULL REFERENCES customers(id), channel text NOT NULL CHECK(channel IN ('whatsapp','phone','email')),
  note text NOT NULL, user_id text NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS packages (
  id text PRIMARY KEY, name text NOT NULL, service_id text NOT NULL REFERENCES services(id), credits integer NOT NULL CHECK(credits BETWEEN 1 AND 100),
  price integer NOT NULL CHECK(price>0), validity_days integer NOT NULL CHECK(validity_days BETWEEN 1 AND 730), active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS package_purchases (
  id text PRIMARY KEY, package_id text NOT NULL REFERENCES packages(id), customer_id text NOT NULL REFERENCES customers(id),
  name text NOT NULL, service_id text NOT NULL REFERENCES services(id), credits integer NOT NULL CHECK(credits>0),
  amount integer NOT NULL CHECK(amount>0), expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  idempotency_key text UNIQUE NOT NULL, user_id text NOT NULL REFERENCES users(id), revoked_at timestamptz
);
ALTER TABLE payments ALTER COLUMN appointment_id DROP NOT NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS package_purchase_id text UNIQUE REFERENCES package_purchases(id);
CREATE TABLE IF NOT EXISTS package_redemptions (
  id text PRIMARY KEY, purchase_id text NOT NULL REFERENCES package_purchases(id), appointment_id text NOT NULL REFERENCES appointments(id),
  appointment_service_id text NOT NULL UNIQUE REFERENCES appointment_services(id), amount integer NOT NULL CHECK(amount>0),
  user_id text NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS automation_settings (
  id integer PRIMARY KEY CHECK(id=1), reminders boolean NOT NULL DEFAULT false, reminder_hours integer NOT NULL DEFAULT 24 CHECK(reminder_hours BETWEEN 1 AND 72),
  channel text NOT NULL DEFAULT 'email' CHECK(channel IN ('email','whatsapp')), waitlist boolean NOT NULL DEFAULT false,
  deposit_percent integer NOT NULL DEFAULT 0 CHECK(deposit_percent BETWEEN 0 AND 100), last_run_at timestamptz
);
INSERT INTO automation_settings(id) VALUES(1) ON CONFLICT DO NOTHING;
ALTER TABLE automation_settings ADD COLUMN IF NOT EXISTS last_run_at timestamptz;
CREATE TABLE IF NOT EXISTS outbound_messages (
  id text PRIMARY KEY, dedupe_key text UNIQUE NOT NULL, appointment_id text REFERENCES appointments(id), waitlist_id text REFERENCES waitlist(id),
  channel text NOT NULL CHECK(channel IN ('email','whatsapp')), destination text NOT NULL, body text NOT NULL, due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','sending','sent','failed','cancelled')), attempts integer NOT NULL DEFAULT 0,
  sent_at timestamptz, last_error text, payload jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS outbound_due_idx ON outbound_messages(status,due_at);
ALTER TABLE outbound_messages ADD COLUMN IF NOT EXISTS payload jsonb NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS reminder_links (token_hash text PRIMARY KEY, appointment_id text NOT NULL REFERENCES appointments(id), expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS waitlist_offers (
  id text PRIMARY KEY, waitlist_id text NOT NULL REFERENCES waitlist(id), professional_id text NOT NULL REFERENCES professionals(id),
  start_at timestamptz NOT NULL, token_hash text UNIQUE NOT NULL, expires_at timestamptz NOT NULL,
  accepted_at timestamptz, appointment_id text REFERENCES appointments(id), UNIQUE(waitlist_id,start_at)
);
CREATE TABLE IF NOT EXISTS deposit_orders (
  id text PRIMARY KEY, appointment_id text NOT NULL REFERENCES appointments(id), amount integer NOT NULL CHECK(amount>0),
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','expired')), provider_id text UNIQUE,
  checkout_url text, created_at timestamptz NOT NULL DEFAULT now(), paid_at timestamptz
);
CREATE INDEX IF NOT EXISTS package_customer_idx ON package_purchases(customer_id);
CREATE INDEX IF NOT EXISTS contact_customer_idx ON contact_history(customer_id,created_at DESC);
CREATE INDEX IF NOT EXISTS audit_revision_idx ON audit_logs(created_at DESC,id DESC);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='payments_target_check' AND conrelid='payments'::regclass) THEN
    ALTER TABLE payments ADD CONSTRAINT payments_target_check CHECK ((appointment_id IS NULL) <> (package_purchase_id IS NULL));
  END IF;
END $$;
INSERT INTO schema_migrations(version) VALUES(9) ON CONFLICT DO NOTHING;
