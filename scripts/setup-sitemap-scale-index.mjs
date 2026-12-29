import fs from "fs";
import path from "path";
import pg from "pg";

const { Pool } = pg;

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || process.env.POSTGRES_URL,
  ssl: { rejectUnauthorized: true },
});

const TIER1_PREDICATE = `
  b_stt_cd = '01'
  AND b_nm IS NOT NULL
  AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자', '불러오는 중...', '정보 조회 중...')
  AND (
    nps_sbscrb_nmps > 0
    OR fsc_employees > 0
    OR fsc_avg_salary > 0
    OR (auditor_name IS NOT NULL AND auditor_name <> '')
    OR market_board IN ('KOSPI', 'KOSDAQ')
    OR listing_status IN ('유가', '코스닥', '코넥스', '상장')
    OR latest_revenue > 0
    OR has_disclosures = true
    OR total_patent_count > 0
    OR (
      mail_order_no IS NOT NULL AND mail_order_no <> ''
      AND homepage IS NOT NULL AND homepage NOT IN ('', '-')
      AND goods_type IS NOT NULL AND goods_type <> ''
    )
  )
`;

async function main() {
  console.log("[1/3] Rebuilding partial B-Tree index idx_businesses_sitemap_tier1 (with FTC rich e-commerce)...");
  const t0 = Date.now();
  await pool.query(`DROP INDEX IF EXISTS public.idx_businesses_sitemap_tier1`);
  await pool.query(`
    CREATE INDEX idx_businesses_sitemap_tier1
    ON public.businesses (nps_sbscrb_nmps DESC NULLS LAST, latest_revenue DESC NULLS LAST, b_no ASC)
    WHERE ${TIER1_PREDICATE}
  `);
  console.log(`  Done in ${Date.now() - t0}ms.`);

  console.log("[2/3] Running ANALYZE on public.businesses, business_history, business_timeline...");
  await pool.query(`ANALYZE public.businesses`);
  await pool.query(`ANALYZE public.business_history`);
  await pool.query(`ANALYZE public.business_timeline`);

  console.log("[3/3] Verifying index & EXPLAIN ANALYZE...");
  const idxInfo = await pool.query(`
    SELECT indexname, pg_size_pretty(pg_relation_size(indexname::regclass)) AS idx_size
    FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'businesses' AND indexname = 'idx_businesses_sitemap_tier1'
  `);
  console.table(idxInfo.rows);

  const exp = await pool.query(`
    EXPLAIN (ANALYZE, BUFFERS)
    SELECT b.b_no, b.nts_last_sync_at
    FROM public.businesses b
    WHERE ${TIER1_PREDICATE}
      AND NOT EXISTS (SELECT 1 FROM public.invalid_businesses inv WHERE inv.b_no = b.b_no)
    ORDER BY b.nps_sbscrb_nmps DESC NULLS LAST, b.latest_revenue DESC NULLS LAST, b.b_no ASC
    LIMIT 25000
  `);
  console.log("\n=== EXPLAIN (ANALYZE, BUFFERS) ===");
  console.log(exp.rows.map((r) => r["QUERY PLAN"]).join("\n"));

  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end().catch(() => {});
  process.exit(1);
});
