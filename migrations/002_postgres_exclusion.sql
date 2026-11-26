CREATE EXTENSION IF NOT EXISTS btree_gist;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='no_schedule_overlap') THEN
  ALTER TABLE schedule_occupancy ADD CONSTRAINT no_schedule_overlap EXCLUDE USING gist (professional_id WITH =, tstzrange(start_at,end_at,'[)') WITH &&);
 END IF;
END $$;
INSERT INTO schema_migrations(version) VALUES(2) ON CONFLICT DO NOTHING;
