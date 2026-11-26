DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version=10) THEN
    UPDATE settings SET value=jsonb_set(value,'{name}','"Fade"'::jsonb) WHERE id=1;
    INSERT INTO schema_migrations(version) VALUES(10);
  END IF;
END $$;
