import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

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
  console.error("❌ POSTGRES_URL 또는 DATABASE_URL 환경변수가 설정되지 않았습니다.");
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString,
  ssl: { rejectUnauthorized: true },
  max: 3,
  connectionTimeoutMillis: 10000,
});

async function main() {
  console.log("🚀 Corporate Portal DB Migration 시작...\n");

  // 1. 기업 공식 인증 신청 테이블
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.business_verification_requests (
      id SERIAL PRIMARY KEY,
      b_no VARCHAR(10) NOT NULL,
      user_id VARCHAR(120) NOT NULL,
      user_email VARCHAR(200) NOT NULL,
      applicant_name VARCHAR(80) NOT NULL,
      applicant_role VARCHAR(80) NOT NULL,
      applicant_phone VARCHAR(40) NOT NULL,
      submitted_ceo_name VARCHAR(100) NOT NULL,
      submitted_start_dt VARCHAR(16) NOT NULL,
      nts_validate_code VARCHAR(16),
      email_domain_matched BOOLEAN NOT NULL DEFAULT false,
      proof_r2_key VARCHAR(300),
      proof_filename VARCHAR(200),
      note TEXT,
      status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
      reviewer_note TEXT,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_biz_verif_req_status
      ON public.business_verification_requests (status, created_at DESC);
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_biz_verif_req_user
      ON public.business_verification_requests (user_id, created_at DESC);
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_biz_verif_req_bno
      ON public.business_verification_requests (b_no, status);
  `);
  console.log("✅ public.business_verification_requests + 3개 인덱스 준비 완료");

  // 2. 승인된 기업 관리자 매핑 테이블
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.business_owners (
      b_no VARCHAR(10) NOT NULL,
      user_id VARCHAR(120) NOT NULL,
      role VARCHAR(80) NOT NULL DEFAULT '기업 관리자',
      verified_method VARCHAR(60) NOT NULL DEFAULT 'NTS_AND_ADMIN',
      verified_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (b_no, user_id)
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_business_owners_user
      ON public.business_owners (user_id, verified_at DESC);
  `);
  console.log("✅ public.business_owners + PK/인덱스 준비 완료");

  // 3. 기업 공식 커스텀 프로필 & 재무 비공개 설정 테이블
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.business_custom_profiles (
      b_no VARCHAR(10) PRIMARY KEY,
      is_official_verified BOOLEAN NOT NULL DEFAULT true,
      tagline VARCHAR(120),
      custom_intro TEXT,
      logo_data_url TEXT,
      cover_theme VARCHAR(32) NOT NULL DEFAULT 'executive-navy',
      culture_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
      official_phone VARCHAR(40),
      official_website VARCHAR(240),
      hiring_status VARCHAR(20) NOT NULL DEFAULT 'NONE',
      hiring_headline VARCHAR(140),
      hiring_url VARCHAR(300),
      hide_salary BOOLEAN NOT NULL DEFAULT false,
      hide_financials BOOLEAN NOT NULL DEFAULT false,
      hide_valuation BOOLEAN NOT NULL DEFAULT false,
      updated_by VARCHAR(120),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  console.log("✅ public.business_custom_profiles 준비 완료");

  // 4. ANALYZE 및 인덱스/PK 플랜 확인
  await pool.query("ANALYZE public.business_verification_requests;");
  await pool.query("ANALYZE public.business_owners;");
  await pool.query("ANALYZE public.business_custom_profiles;");

  const expProfile = await pool.query(`
    EXPLAIN (ANALYZE, BUFFERS)
    SELECT b_no, is_official_verified, cover_theme, hide_salary, hide_financials, hide_valuation
    FROM public.business_custom_profiles
    WHERE b_no = '1248100998'
    LIMIT 1
  `);
  console.log("\n[EXPLAIN] business_custom_profiles PK lookup:");
  console.log(expProfile.rows.map((r) => r["QUERY PLAN"]).join("\n"));

  const expOwners = await pool.query(`
    EXPLAIN (ANALYZE, BUFFERS)
    SELECT b_no, role, verified_method, verified_at
    FROM public.business_owners
    WHERE user_id = 'sample_user'
    ORDER BY verified_at DESC
    LIMIT 20
  `);
  console.log("\n[EXPLAIN] business_owners user_id lookup:");
  console.log(expOwners.rows.map((r) => r["QUERY PLAN"]).join("\n"));

  await pool.end();
  console.log("\n✅ Corporate Portal DB Migration 완료!");
}

main().catch(async (err) => {
  console.error("❌ Migration failed:", err);
  try {
    await pool.end();
  } catch {
    // ignore
  }
  process.exit(1);
});
