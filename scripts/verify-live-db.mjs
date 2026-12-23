import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Client } = require('../apps/api/node_modules/pg');

const line = fs
  .readFileSync('.env', 'utf8')
  .split(/\r?\n/)
  .find((l) => l.startsWith('DATABASE_URL='));
const url = line.slice('DATABASE_URL='.length).trim();

const client = new Client({
  connectionString: url,
  ssl: { rejectUnauthorized: false },
});

async function main() {
  await client.connect();
  const shops = await client.query(`select slug, status, category from public.shops order by slug`);
  const pubShops = await client.query(
    `select slug, distance_km, min_price_paise from public.find_nearby_approved_shops(17.4156, 78.4482, 25, null, null, null)`,
  );
  const gist = await client.query(
    `select conname from pg_constraint where conname = 'allocations_no_overlap'`,
  );
  const counts = await client.query(`
    select
      (select count(*)::int from public.profiles) as profiles,
      (select count(*)::int from public.resources) as resources,
      (select count(*)::int from public.staff) as staff,
      (select count(*)::int from public.services) as services,
      (select count(*)::int from public.plans) as plans,
      (select count(*)::int from public.feature_flags) as feature_flags
  `);

  console.log(
    JSON.stringify(
      {
        shops: shops.rows,
        postgisNearbyApprovedOnly: pubShops.rows,
        gistConstraint: gist.rows[0]?.conname ?? null,
        counts: counts.rows[0],
      },
      null,
      2,
    ),
  );
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  })
  .finally(async () => {
    await client.end().catch(() => {});
  });

