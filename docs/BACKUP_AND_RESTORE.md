# SlotSync — Backup & Restore Runbook

## Daily Backups
- **Supabase Cloud (recommended):** Enable automated daily backups and Point-in-Time Recovery (PITR) on the production Supabase project (**Database → Backups**).
- **Manual / CI snapshot (`pg_dump`):**
  ```bash
  pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL" -f "slotsync-$(date +%Y-%m-%d).dump"
  ```
  Store encrypted backups outside the primary database host (retain 30 days daily, 12 months monthly).

## Restore Procedure
1. Provision a clean PostgreSQL 15 database with `pgcrypto`, `btree_gist`, and `postgis` enabled.
2. Restore the dump:
   ```bash
   pg_restore --clean --if-exists --no-owner --no-privileges -d "$TARGET_DATABASE_URL" slotsync-YYYY-MM-DD.dump
   ```
3. Verify schema integrity and row counts:
   ```sql
   select table_name, (xpath('/row/cnt/text()', query_to_xml(format('select count(*) as cnt from %I.%I', table_schema, table_name), false, true, '')))[1]::text::int as row_count
   from information_schema.tables
   where table_schema = 'public'
   order by table_name;
   ```
4. Confirm critical GiST exclusion constraint is present:
   ```sql
   select conname from pg_constraint where conname = 'allocations_no_overlap';
   ```
5. Run pgTAP verification suite against the restored staging clone:
   ```bash
   supabase test db
   ```
6. Record the completed restore drill date, duration, and verifier name in your ops log. (Perform at least once before launch and quarterly thereafter.)

