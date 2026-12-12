import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 외부 의존성 없이 .env.local(.env)을 안전하게 로드합니다.
 */
function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    if (!key || process.env[key] !== undefined) continue;
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

loadEnvFile(path.join(ROOT_DIR, ".env.local"));
loadEnvFile(path.join(ROOT_DIR, ".env"));

const connectionString = process.env.POSTGRES_URL || process.env.DATABASE_URL;
if (!connectionString) {
  console.error("❌ POSTGRES_URL 또는 DATABASE_URL 환경변수가 설정되지 않았습니다 (.env.local 확인 필요).");
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString,
  ssl: { rejectUnauthorized: false },
  max: 3,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

/**
 * src/ 디렉터리 전체를 스캔하여 특정 테이블명 참조 여부를 검증합니다.
 */
function findSrcReferencesForTables(tableNames) {
  const srcDir = path.join(ROOT_DIR, "src");
  const refs = new Map(tableNames.map((t) => [t, []]));

  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (/\.(ts|tsx|js|jsx|mjs|sql)$/.test(entry.name)) {
        const text = fs.readFileSync(fullPath, "utf8");
        const rel = path.relative(ROOT_DIR, fullPath);
        for (const tbl of tableNames) {
          const sqlRefRegex = new RegExp(
            `\\b(?:FROM|INTO|UPDATE|JOIN|TABLE)\\s+(?:public\\.)?"?${tbl}"?\\b`,
            "i"
          );
          const exactUniqueRegex =
            tbl === "project_config" || tbl === "jwks"
              ? new RegExp(`\\b${tbl}\\b`, "i")
              : null;
          if (sqlRefRegex.test(text) || (exactUniqueRegex && exactUniqueRegex.test(text))) {
            refs.get(tbl).push(rel);
          }
        }
      }
    }
  }

  walk(srcDir);
  return refs;
}

async function main() {
  const startedAt = Date.now();
  console.log("🚀 Sprint 2 — Live DB Maintenance, Diet & Index Optimization 시작\n");

  // =========================================================================
  // Step 1: public.contracts PIN 잠금 컬럼 멱등 추가
  // =========================================================================
  console.log("1️⃣  [Step 1] public.contracts PIN 잠금 컬럼 확인 및 추가...");
  const contractsExistsRes = await pool.query(`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'contracts'
    ) AS exists
  `);
  if (contractsExistsRes.rows[0]?.exists) {
    await pool.query(`
      ALTER TABLE public.contracts
        ADD COLUMN IF NOT EXISTS pin_fail_count INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS pin_locked_until TIMESTAMPTZ;
    `);
    await pool.query(`
      UPDATE public.contracts
      SET pin_fail_count = 0
      WHERE pin_fail_count IS NULL;
    `);
    console.log("   ✅ public.contracts (pin_fail_count, pin_locked_until) 준비 완료");
  } else {
    console.log("   ⚠️  public.contracts 테이블이 아직 존재하지 않아 건너뜁니다.");
  }

  // =========================================================================
  // Step 2: public.businesses.has_disclosures 추가 + 배치 백필 + 부분 인덱스
  // =========================================================================
  console.log("\n2️⃣  [Step 2] businesses.has_disclosures 컬럼 추가 · 배치 백필 · 부분 인덱스 생성...");
  await pool.query(`
    ALTER TABLE public.businesses
      ADD COLUMN IF NOT EXISTS has_disclosures BOOLEAN NOT NULL DEFAULT false;
  `);

  let cursorBNo = "";
  let totalDistinctDisclosed = 0;
  let totalUpdatedTrue = 0;
  let backfillBatch = 0;

  while (true) {
    backfillBatch++;
    const batchRes = await pool.query(
      `SELECT DISTINCT b_no
       FROM public.business_disclosures
       WHERE b_no IS NOT NULL AND b_no > $1
       ORDER BY b_no ASC
       LIMIT 2000`,
      [cursorBNo]
    );
    if (batchRes.rows.length === 0) break;

    const bNos = batchRes.rows.map((r) => String(r.b_no));
    cursorBNo = bNos[bNos.length - 1];
    totalDistinctDisclosed += bNos.length;

    const updRes = await pool.query(
      `UPDATE public.businesses
       SET has_disclosures = true
       WHERE b_no = ANY($1::varchar[])
         AND has_disclosures IS NOT TRUE`,
      [bNos]
    );
    totalUpdatedTrue += updRes.rowCount || 0;

    if (backfillBatch <= 3 || backfillBatch % 5 === 0 || bNos.length < 2000) {
      console.log(
        `   batch #${backfillBatch}: scanned=${bNos.length} distinct b_no, updated=${updRes.rowCount || 0} (totalUpdated=${totalUpdatedTrue})`
      );
    }

    if (bNos.length < 2000) break;
    await sleep(50);
  }

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_businesses_has_disclosures
      ON public.businesses (nps_sbscrb_nmps DESC NULLS LAST, b_no ASC)
      WHERE has_disclosures = true;
  `);
  console.log(
    `   ✅ has_disclosures 백필 완료 (공시 보유 고유 사업자=${totalDistinctDisclosed}, 신규 갱신=${totalUpdatedTrue}) & idx_businesses_has_disclosures 준비 완료`
  );

  // =========================================================================
  // Step 3: 누락된 고효율 부분 인덱스 생성 (idx_businesses_p_nm, idx_businesses_no_name)
  // =========================================================================
  console.log("\n3️⃣  [Step 3] 부분 인덱스 생성 (idx_businesses_p_nm, idx_businesses_no_name)...");
  const partialIndexes = [
    {
      name: "idx_businesses_p_nm",
      sql: `CREATE INDEX IF NOT EXISTS idx_businesses_p_nm
              ON public.businesses (p_nm, b_no)
              WHERE p_nm IS NOT NULL AND p_nm <> '' AND p_nm <> '-'`,
    },
    {
      name: "idx_businesses_no_name",
      sql: `CREATE INDEX IF NOT EXISTS idx_businesses_no_name
              ON public.businesses (b_no DESC)
              WHERE b_nm = '상호 정보 없음'`,
    },
  ];

  for (const idx of partialIndexes) {
    const t0 = Date.now();
    await pool.query(idx.sql);
    console.log(`   ✅ ${idx.name} ready (${Date.now() - t0}ms)`);
  }

  // =========================================================================
  // Step 4: 0-scan / 중복 인덱스 제거
  // =========================================================================
  console.log("\n4️⃣  [Step 4] 0-scan · 중복 인덱스 제거...");
  const dropIndexes = [
    "public.idx_businesses_dir_active_base",
    "public.idx_business_disclosures_b_no",
    "public.idx_templates_search",
  ];
  for (const idxName of dropIndexes) {
    await pool.query(`DROP INDEX IF EXISTS ${idxName};`);
    console.log(`   ✅ DROP INDEX IF EXISTS ${idxName}`);
  }

  // =========================================================================
  // Step 5: 만료·구버전 SEO 스냅샷 키 정리 (system_settings)
  // =========================================================================
  console.log("\n5️⃣  [Step 5] system_settings 구버전 스냅샷 키 제거...");
  const delSnapRes = await pool.query(
    `DELETE FROM public.system_settings
     WHERE key IN ('seo_feed_v1:sitemap_companies', 'seo_feed_v1:sitemap_index')
     RETURNING key`
  );
  const removedKeys = delSnapRes.rows.map((r) => r.key);
  console.log(
    `   ✅ 제거된 구버전 스냅샷 키 (${removedKeys.length}건): ${removedKeys.length > 0 ? removedKeys.join(", ") : "(이미 없음)"}`
  );

  // =========================================================================
  // Step 6: 미사용 Better-Auth 고아 테이블 안전 점검 (0행 AND src/ 미참조 시에만 제거)
  // =========================================================================
  console.log("\n6️⃣  [Step 6] Better-Auth 고아 테이블 행수 · 코드 참조 안전 점검...");
  // 자식 테이블 -> 부모 테이블 순으로 배치하여 CASCADE 없이 안전하게 제거
  const orphanCandidates = [
    "session",
    "account",
    "member",
    "invitation",
    "verification",
    "jwks",
    "organization",
    "user",
    "project_config",
  ];
  const candidateSet = new Set(orphanCandidates);
  const srcRefs = findSrcReferencesForTables(orphanCandidates);

  for (const tbl of orphanCandidates) {
    const existsRes = await pool.query(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = $1
       ) AS exists`,
      [tbl]
    );
    if (!existsRes.rows[0]?.exists) {
      console.log(`   ⏭️  public.${tbl}: 이미 존재하지 않음`);
      continue;
    }

    const codeRefs = srcRefs.get(tbl) || [];
    const countRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM public."${tbl}"`);
    const rowCount = Number(countRes.rows[0]?.cnt || 0);

    // 외부(비고아) 테이블이 이 테이블을 FK로 참조 중인지 검사
    const fkRes = await pool.query(
      `SELECT DISTINCT src_tbl.relname AS referencing_table
       FROM pg_constraint c
       JOIN pg_class src_tbl ON src_tbl.oid = c.conrelid
       JOIN pg_class tgt_tbl ON tgt_tbl.oid = c.confrelid
       JOIN pg_namespace n ON n.oid = tgt_tbl.relnamespace
       WHERE c.contype = 'f'
         AND n.nspname = 'public'
         AND tgt_tbl.relname = $1`,
      [tbl]
    );
    const externalFkRefs = fkRes.rows
      .map((r) => String(r.referencing_table))
      .filter((refTbl) => !candidateSet.has(refTbl));

    if (rowCount > 0) {
      console.log(`   🛡️  [KEEP] public.${tbl}: ${rowCount}행 존재 -> 보존`);
      continue;
    }
    if (codeRefs.length > 0) {
      console.log(`   🛡️  [KEEP] public.${tbl}: src/ 참조 발견 (${codeRefs.join(", ")}) -> 보존`);
      continue;
    }
    if (externalFkRefs.length > 0) {
      console.log(`   🛡️  [KEEP] public.${tbl}: 외부 테이블 FK 참조 (${externalFkRefs.join(", ")}) -> 보존`);
      continue;
    }

    try {
      await pool.query(`DROP TABLE IF EXISTS public."${tbl}";`);
      console.log(`   🗑️  [DROPPED] public.${tbl} (0행, src/ 참조 0건, 외부 FK 0건 확인)`);
    } catch (dropErr) {
      console.warn(`   ⚠️  [SKIP] public.${tbl} 삭제 보류 (${dropErr instanceof Error ? dropErr.message : String(dropErr)})`);
    }
  }

  // =========================================================================
  // Step 7: 30일 경과 business_view_logs 25,000행 청크 안전 정리 (100ms 휴지기)
  // =========================================================================
  console.log("\n7️⃣  [Step 7] 30일 경과 business_view_logs 25,000행 청크 정리...");
  const CHUNK_SIZE = 25000;
  const MAX_CHUNKS = 200; // 최대 500만 행 안전 상한
  let totalDeletedLogs = 0;
  let chunkNo = 0;

  while (chunkNo < MAX_CHUNKS) {
    chunkNo++;
    const t0 = Date.now();
    const delRes = await pool.query(
      `DELETE FROM public.business_view_logs
       WHERE id IN (
         SELECT id
         FROM public.business_view_logs
         WHERE viewed_at < NOW() - INTERVAL '30 days'
         ORDER BY viewed_at ASC
         LIMIT $1
       )`,
      [CHUNK_SIZE]
    );
    const deleted = delRes.rowCount || 0;
    totalDeletedLogs += deleted;

    if (deleted > 0) {
      console.log(
        `   chunk #${chunkNo}: deleted ${deleted.toLocaleString()} rows (total=${totalDeletedLogs.toLocaleString()}, ${Date.now() - t0}ms)`
      );
    }
    if (deleted < CHUNK_SIZE) break;
    await sleep(100);
  }
  console.log(`   ✅ business_view_logs 30일 보존정리 완료: 총 ${totalDeletedLogs.toLocaleString()}행 삭제`);

  // =========================================================================
  // Step 8: ANALYZE + EXPLAIN (ANALYZE, BUFFERS) Seq Scan 0건 실증 검증
  // =========================================================================
  console.log("\n8️⃣  [Step 8] ANALYZE 실행 및 EXPLAIN (ANALYZE, BUFFERS) 인덱스 실증 검증...");
  const analyzeTables = [
    "public.businesses",
    "public.business_disclosures",
    "public.business_view_logs",
    "public.system_settings",
  ];
  for (const tbl of analyzeTables) {
    const t0 = Date.now();
    await pool.query(`ANALYZE ${tbl};`);
    console.log(`   ✅ ANALYZE ${tbl} (${Date.now() - t0}ms)`);
  }

  // 실제 DB에 존재하는 유효 샘플값 추출 (가짜 데이터 없이 실데이터 기반 EXPLAIN)
  const samplePNmRes = await pool.query(`
    SELECT p_nm FROM public.businesses
    WHERE p_nm IS NOT NULL AND p_nm <> '' AND p_nm <> '-'
    LIMIT 1
  `);
  const samplePNm = String(samplePNmRes.rows[0]?.p_nm || "이재용");

  const sampleSectorRes = await pool.query(`
    SELECT b_sector FROM public.businesses
    WHERE b_stt_cd = '01'
      AND b_sector IS NOT NULL
      AND b_sector NOT IN ('', '-', '미등록 업종', '상호 정보 없음')
      AND b_nm IS NOT NULL
      AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
    LIMIT 1
  `);
  const sampleSector = String(sampleSectorRes.rows[0]?.b_sector || "소프트웨어 개발 및 공급업");

  const explainChecks = [
    {
      name: "1) WHERE p_nm = $1 (idx_businesses_p_nm)",
      sql: `EXPLAIN (ANALYZE, BUFFERS)
            SELECT b_no, b_nm, p_nm, b_adr, b_sector, listing_status, data_source, dart_code
            FROM public.businesses
            WHERE p_nm = $1
              AND b_no != '0000000000'
              AND b_nm IS NOT NULL
              AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
            LIMIT 25`,
      params: [samplePNm],
    },
    {
      name: "2) WHERE has_disclosures = true (idx_businesses_has_disclosures)",
      sql: `EXPLAIN (ANALYZE, BUFFERS)
            SELECT b_no, b_nm, nps_sbscrb_nmps
            FROM public.businesses
            WHERE has_disclosures = true
            ORDER BY nps_sbscrb_nmps DESC NULLS LAST, b_no ASC
            LIMIT 20`,
      params: [],
    },
    {
      name: "3) getIndustryAnalysis rare sector query (idx_businesses_b_sector_view_top)",
      sql: `EXPLAIN (ANALYZE, BUFFERS)
            SELECT b_no, b_nm, b_stt_cd, latest_revenue, latest_operating_income, nps_sbscrb_nmps
            FROM public.businesses
            WHERE b_stt_cd = '01'
              AND b_sector = $1
              AND b_nm IS NOT NULL
              AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
            ORDER BY view_count DESC NULLS LAST, b_no ASC
            LIMIT 500`,
      params: [sampleSector],
    },
    {
      name: "4) No-name admin list query (idx_businesses_no_name)",
      sql: `EXPLAIN (ANALYZE, BUFFERS)
            SELECT b_no, b_nm
            FROM public.businesses
            WHERE b_nm = '상호 정보 없음'
            ORDER BY b_no DESC
            LIMIT 20`,
      params: [],
    },
    {
      name: "5) statApi topHiringRes (idx_businesses_dir_hiring_top)",
      sql: `EXPLAIN (ANALYZE, BUFFERS)
            SELECT b_no, b_nm, new_acqs_nmps, nps_sbscrb_nmps
            FROM public.businesses
            WHERE b_stt_cd = '01'
              AND new_acqs_nmps > 0
              AND b_nm IS NOT NULL
              AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
            ORDER BY new_acqs_nmps DESC NULLS LAST, nps_sbscrb_nmps DESC NULLS LAST, b_no ASC
            LIMIT 15`,
      params: [],
    },
    {
      name: "6) statApi topEmployerRes (idx_businesses_dir_emp_top)",
      sql: `EXPLAIN (ANALYZE, BUFFERS)
            SELECT b_no, b_nm, nps_sbscrb_nmps
            FROM public.businesses
            WHERE b_stt_cd = '01'
              AND nps_sbscrb_nmps > 0
              AND b_nm IS NOT NULL
              AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
            ORDER BY nps_sbscrb_nmps DESC NULLS LAST, b_no ASC
            LIMIT 12`,
      params: [],
    },
  ];

  const failures = [];
  for (const chk of explainChecks) {
    const res = await pool.query(chk.sql, chk.params);
    const planText = res.rows.map((r) => r["QUERY PLAN"]).join("\n");
    const hasSeqScan = planText.includes("Seq Scan");
    console.log(`\n   [${hasSeqScan ? "FAIL - SEQ SCAN" : "PASS - INDEX SCAN"}] ${chk.name}`);
    console.log(planText);
    if (hasSeqScan) {
      failures.push(chk.name);
    }
  }

  // 최종 테이블 용량 요약 출력
  const sizeRes = await pool.query(`
    SELECT
      relname AS table_name,
      pg_size_pretty(pg_total_relation_size(relid)) AS total_size,
      n_live_tup,
      n_dead_tup
    FROM pg_stat_user_tables
    WHERE relname IN ('businesses', 'business_disclosures', 'business_history', 'business_view_logs', 'system_settings', 'contracts')
    ORDER BY pg_total_relation_size(relid) DESC
  `);
  console.log("\n📊 Table Status After Sprint 2 Optimization:");
  console.table(sizeRes.rows);

  await pool.end();

  if (failures.length > 0) {
    throw new Error(`Seq Scan detected in EXPLAIN verification: ${failures.join(", ")}`);
  }

  console.log(`\n✅ Sprint 2 DB Maintenance & EXPLAIN Verification 완료 (${Date.now() - startedAt}ms)`);
}

main().catch(async (err) => {
  console.error("\n❌ Sprint 2 DB optimization failed:", err);
  try {
    await pool.end();
  } catch {
    // ignore
  }
  process.exit(1);
});
