ALTER TABLE notifications ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'legacy';
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS payload jsonb NOT NULL DEFAULT '{}';
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS event_count integer NOT NULL DEFAULT 1;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS dedupe_key text;
CREATE UNIQUE INDEX IF NOT EXISTS notification_dedupe_idx ON notifications(dedupe_key);
CREATE INDEX IF NOT EXISTS notification_recent_idx ON notifications(created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS notification_appointment_idx ON notifications(appointment_id,created_at DESC);
CREATE TABLE IF NOT EXISTS notification_recipients (
 notification_id text NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
 user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 read_at timestamptz,
 archived_at timestamptz,
 PRIMARY KEY(notification_id,user_id)
);
CREATE INDEX IF NOT EXISTS notification_recipient_user_idx ON notification_recipients(user_id,archived_at,read_at);
CREATE TABLE IF NOT EXISTS notification_events (
 id text PRIMARY KEY,
 notification_id text NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
 kind text NOT NULL,
 detail text NOT NULL,
 payload jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notification_event_history_idx ON notification_events(notification_id,created_at DESC);
CREATE TABLE IF NOT EXISTS notification_preferences (
 user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 upcoming_minutes integer NOT NULL DEFAULT 0 CHECK(upcoming_minutes IN (0,10,15,30))
);
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version=5) THEN
  INSERT INTO notification_recipients(notification_id,user_id,read_at)
   SELECT n.id,u.id,CASE WHEN n.read THEN n.created_at ELSE NULL END
   FROM notifications n CROSS JOIN users u WHERE u.role='admin'
   ON CONFLICT DO NOTHING;
  INSERT INTO notification_events(id,notification_id,kind,detail,payload,created_at)
   SELECT id,id,kind,detail,payload,created_at FROM notifications ON CONFLICT DO NOTHING;
  INSERT INTO schema_migrations(version) VALUES(5);
 END IF;
END $$;

CREATE INDEX IF NOT EXISTS notification_upcoming_idx ON appointments(start_at) WHERE status='confirmed' AND attendance='not_started';
CREATE INDEX IF NOT EXISTS notification_completion_idx ON audit_logs(entity_id,created_at) WHERE action='booking.complete';
CREATE INDEX IF NOT EXISTS notification_payment_idx ON payments(appointment_id);
CREATE INDEX IF NOT EXISTS notification_refund_idx ON refunds(payment_id);
