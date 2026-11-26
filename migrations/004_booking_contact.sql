ALTER TABLE appointments ADD COLUMN IF NOT EXISTS booking_contact jsonb NOT NULL DEFAULT '{}';
INSERT INTO schema_migrations(version) VALUES(4) ON CONFLICT DO NOTHING;
