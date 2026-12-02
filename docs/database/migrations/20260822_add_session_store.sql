-- ============================================================================
-- Migration: add persistent session store (connect-pg-simple)
-- Date: 2026-08-22
-- Apply with an administrative identity BEFORE deploying backend code that
-- enables the store, for example:
--   psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 \
--     -f docs/database/migrations/20260822_add_session_store.sql
-- Idempotent: safe to run repeatedly. The runtime jauntdetour_app role needs
-- only DML (SELECT, INSERT, UPDATE, DELETE) on "session"; it must NOT hold
-- CREATE. This is a mirror of the session block in docs/database/schema.sql —
-- keep the table, constraint, and index definitions identical.
-- ============================================================================

CREATE TABLE IF NOT EXISTS "session" (
    "sid"    varchar NOT NULL COLLATE "default",
    "sess"   jsonb NOT NULL,
    "expire" timestamp(6) NOT NULL,
    CONSTRAINT "session_pkey" PRIMARY KEY ("sid") NOT DEFERRABLE INITIALLY IMMEDIATE
);

CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire");

-- A prior GRANT ... ON ALL TABLES covers only tables that existed when it ran,
-- so existing databases need an explicit DML grant after this table is created
-- (unless default privileges for the creating role already grant access):
--   GRANT SELECT, INSERT, UPDATE, DELETE ON "session" TO jauntdetour_app;
