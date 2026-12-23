import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Client } = require('../apps/api/node_modules/pg');

// Minimal .env loader (never logs secret values).
function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadDotEnv(path.resolve('.env'));

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || databaseUrl.includes('127.0.0.1:54322') || databaseUrl.includes('replace-with')) {
  console.error('Please set your Supabase Cloud DATABASE_URL in .env first.');
  process.exit(1);
}

const withSeed = process.argv.includes('--seed');
const isLocal = databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');

const client = new Client({
  connectionString: databaseUrl,
  ssl: isLocal ? undefined : { rejectUnauthorized: false },
});

async function main() {
  await client.connect();
  console.log('Connected to PostgreSQL.');

  await client.query(`
    create table if not exists public._slotsync_migrations (
      filename text primary key,
      applied_at timestamptz not null default now()
    );
  `);

  const appliedRes = await client.query(`select filename from public._slotsync_migrations`);
  const applied = new Set(appliedRes.rows.map((r) => String(r.filename)));

  const migDir = path.resolve('supabase/migrations');
  const files = fs
    .readdirSync(migDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    if (applied.has(file)) {
      console.log(`SKIP  ${file} (already applied)`);
      continue;
    }
    const sql = fs.readFileSync(path.join(migDir, file), 'utf8');
    console.log(`APPLY ${file} ...`);
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query(`insert into public._slotsync_migrations (filename) values ($1)`, [file]);
      await client.query('COMMIT');
      console.log(`DONE  ${file}`);
    } catch (err) {
      await client.query('ROLLBACK');
      console.error(`FAIL  ${file}:`, err.message);
      throw err;
    }
  }

  if (withSeed) {
    const seedPath = path.resolve('supabase/seed.sql');
    console.log('APPLY seed.sql ...');
    await client.query(fs.readFileSync(seedPath, 'utf8'));
    console.log('DONE  seed.sql');
  }

  console.log('All migrations completed successfully!');
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  })
  .finally(async () => {
    await client.end().catch(() => {});
  });

