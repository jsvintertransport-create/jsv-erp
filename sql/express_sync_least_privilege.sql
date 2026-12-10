-- JSV ERP: Least-Privilege Neon PostgreSQL Role for Express DBF Sync Agent
-- Run once as Neon database owner (neondb_owner) in Neon SQL Editor, then set:
--   SYNC_DATABASE_URL=postgresql://express_sync_writer:<STRONG_PASSWORD>@<NEON_POOLER_HOST>/neondb?sslmode=require
-- in Cloud Run Environment Variables.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'express_sync_writer') THEN
    CREATE ROLE express_sync_writer WITH LOGIN PASSWORD 'CHANGE_ME_STRONG_SYNC_PASSWORD_2026';
  END IF;
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM express_sync_writer;
GRANT USAGE ON SCHEMA public TO express_sync_writer;

-- Allow SELECT / INSERT / UPDATE ONLY on Express Sync destination tables & sequence
GRANT SELECT, INSERT, UPDATE ON TABLE
  customers,
  ar_invoices,
  express_stock_snapshots,
  express_sync_logs
TO express_sync_writer;

GRANT USAGE, SELECT ON SEQUENCE express_sync_logs_log_id_seq TO express_sync_writer;

-- Explicitly block sensitive auth, security, and full workbook backup tables
REVOKE ALL ON TABLE
  users,
  system_settings,
  gas_backups
FROM express_sync_writer;
