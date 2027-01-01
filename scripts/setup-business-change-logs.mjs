import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;

// Load .env and .env.local without printing secret values
for (const fname of [".env", ".env.local"]) {
  const fpath = path.join(process.cwd(), fname);
  if (!fs.existsSync(fpath)) continue;
  for (const line of fs.readFileSync(fpath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let val = m[2].trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[m[1]]) {
      process.env[m[1]] = val;
    }
  }
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const DDL_SQL = `
CREATE TABLE IF NOT EXISTS public.business_change_logs (
  id BIGSERIAL PRIMARY KEY,
  b_no VARCHAR(10) NOT NULL,
  field_key VARCHAR(40) NOT NULL,
  old_value TEXT NOT NULL,
  new_value TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  change_source VARCHAR(32) NOT NULL DEFAULT 'auto_sync'
);

CREATE INDEX IF NOT EXISTS idx_business_change_logs_b_no_at
  ON public.business_change_logs (b_no, changed_at DESC, id DESC);

CREATE OR REPLACE FUNCTION public.normalize_biz_audit_val(p_field TEXT, p_val TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v TEXT;
BEGIN
  v := btrim(regexp_replace(COALESCE(p_val, ''), '\\s+', ' ', 'g'));
  IF v = '' THEN
    RETURN NULL;
  END IF;
  IF lower(v) IN (
    '-', '--', 'n/a', 'null', 'undefined',
    '해당없음', '없음', '미상', '미등록',
    '상호 정보 없음', '상호 미등록 사업자', '불러오는 중...', '정보 조회 중...', '정보 없음',
    '주소 정보 없음', '소재지 정보 없음', '주소 정보 없음 (공시 비대상)',
    '대표자 정보 없음', '대표자 미상',
    '미등록 업종', '미등록업종', '기타 업종', '업종 정보 없음', '업종 미분류',
    'biz_no미존재사업장'
  ) THEN
    RETURN NULL;
  END IF;
  RETURN left(v, 300);
END;
$$;

CREATE OR REPLACE FUNCTION public.biz_audit_compare_key(p_field TEXT, p_val TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v TEXT;
BEGIN
  IF p_val IS NULL THEN
    RETURN NULL;
  END IF;
  v := lower(btrim(regexp_replace(p_val, '\\s+', ' ', 'g')));
  IF p_field = 'homepage' THEN
    v := regexp_replace(v, '^https?://', '');
    v := regexp_replace(v, '^www\\.', '');
    v := regexp_replace(v, '/+$', '');
    RETURN v;
  ELSIF p_field = 'tel_no' THEN
    RETURN regexp_replace(v, '[^0-9]', '', 'g');
  END IF;
  RETURN v;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_log_business_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_source TEXT;
  v_pair RECORD;
  v_old_norm TEXT;
  v_new_norm TEXT;
  v_old_key TEXT;
  v_new_key TEXT;
  v_dup_old TEXT;
  v_dup_new TEXT;
BEGIN
  v_source := COALESCE(NULLIF(current_setting('maumdata.change_source', true), ''), 'auto_sync');

  FOR v_pair IN
    SELECT * FROM (VALUES
      ('b_nm', OLD.b_nm::text, NEW.b_nm::text),
      ('p_nm', OLD.p_nm::text, NEW.p_nm::text),
      ('b_stt', OLD.b_stt::text, NEW.b_stt::text),
      ('tax_type', OLD.tax_type::text, NEW.tax_type::text),
      ('b_adr', OLD.b_adr::text, NEW.b_adr::text),
      ('b_sector', OLD.b_sector::text, NEW.b_sector::text),
      ('b_type', OLD.b_type::text, NEW.b_type::text),
      ('is_sme', OLD.is_sme::text, NEW.is_sme::text),
      ('listing_status', OLD.listing_status::text, NEW.listing_status::text),
      ('stock_code', OLD.stock_code::text, NEW.stock_code::text),
      ('homepage', OLD.homepage::text, NEW.homepage::text),
      ('tel_no', OLD.tel_no::text, NEW.tel_no::text),
      ('auditor_name', OLD.auditor_name::text, NEW.auditor_name::text),
      ('audit_opinion', OLD.audit_opinion::text, NEW.audit_opinion::text),
      ('main_bank', OLD.main_bank::text, NEW.main_bank::text)
    ) AS t(field_key, old_raw, new_raw)
  LOOP
    v_old_norm := public.normalize_biz_audit_val(v_pair.field_key, v_pair.old_raw);
    v_new_norm := public.normalize_biz_audit_val(v_pair.field_key, v_pair.new_raw);

    IF v_old_norm IS NULL OR v_new_norm IS NULL THEN
      CONTINUE;
    END IF;

    v_old_key := public.biz_audit_compare_key(v_pair.field_key, v_old_norm);
    v_new_key := public.biz_audit_compare_key(v_pair.field_key, v_new_norm);

    IF v_old_key = v_new_key THEN
      CONTINUE;
    END IF;

    -- Skip duplicate identical transition recorded for the same field within 24h
    SELECT old_value, new_value
      INTO v_dup_old, v_dup_new
      FROM public.business_change_logs
     WHERE b_no = NEW.b_no
       AND field_key = v_pair.field_key
       AND changed_at >= NOW() - INTERVAL '24 hours'
     ORDER BY changed_at DESC, id DESC
     LIMIT 1;

    IF FOUND AND v_dup_old = v_old_norm AND v_dup_new = v_new_norm THEN
      CONTINUE;
    END IF;

    INSERT INTO public.business_change_logs (
      b_no, field_key, old_value, new_value, changed_at, change_source
    ) VALUES (
      NEW.b_no, v_pair.field_key, v_old_norm, v_new_norm, NOW(), v_source
    );
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_businesses_track_changes ON public.businesses;

CREATE TRIGGER trg_businesses_track_changes
AFTER UPDATE ON public.businesses
FOR EACH ROW
WHEN (
  OLD.b_nm IS DISTINCT FROM NEW.b_nm OR
  OLD.p_nm IS DISTINCT FROM NEW.p_nm OR
  OLD.b_stt IS DISTINCT FROM NEW.b_stt OR
  OLD.tax_type IS DISTINCT FROM NEW.tax_type OR
  OLD.b_adr IS DISTINCT FROM NEW.b_adr OR
  OLD.b_sector IS DISTINCT FROM NEW.b_sector OR
  OLD.b_type IS DISTINCT FROM NEW.b_type OR
  OLD.is_sme IS DISTINCT FROM NEW.is_sme OR
  OLD.listing_status IS DISTINCT FROM NEW.listing_status OR
  OLD.stock_code IS DISTINCT FROM NEW.stock_code OR
  OLD.homepage IS DISTINCT FROM NEW.homepage OR
  OLD.tel_no IS DISTINCT FROM NEW.tel_no OR
  OLD.auditor_name IS DISTINCT FROM NEW.auditor_name OR
  OLD.audit_opinion IS DISTINCT FROM NEW.audit_opinion OR
  OLD.main_bank IS DISTINCT FROM NEW.main_bank
)
EXECUTE FUNCTION public.fn_log_business_changes();
`;

async function main() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });

  try {
    console.log("Applying business_change_logs schema and trigger...");
    await pool.query(DDL_SQL);
    await pool.query("ANALYZE public.business_change_logs;");
    console.log("DDL applied successfully.");

    // Verify trigger inside ROLLBACK transaction (0 persistent test pollution)
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const before = await client.query(
        "SELECT count(*)::int AS cnt FROM public.business_change_logs WHERE b_no = '1248100998'"
      );
      await client.query(
        "SELECT set_config('maumdata.change_source', 'admin_edit', true)"
      );
      await client.query(
        "UPDATE public.businesses SET b_nm = '테스트변경상호_롤백검증' WHERE b_no = '1248100998'"
      );
      const afterNameChange = await client.query(
        "SELECT field_key, old_value, new_value, change_source FROM public.business_change_logs WHERE b_no = '1248100998' ORDER BY id DESC LIMIT 3"
      );
      const countAfterName = await client.query(
        "SELECT count(*)::int AS cnt FROM public.business_change_logs WHERE b_no = '1248100998'"
      );
      // High-frequency update test (view_count) should NOT fire trigger
      await client.query(
        "UPDATE public.businesses SET view_count = view_count + 1 WHERE b_no = '1248100998'"
      );
      const countAfterView = await client.query(
        "SELECT count(*)::int AS cnt FROM public.business_change_logs WHERE b_no = '1248100998'"
      );
      // No-op formatting update on homepage should NOT log a row
      await client.query(
        "UPDATE public.businesses SET homepage = 'http://www.samsung.com/' WHERE b_no = '1248100998'"
      );
      await client.query(
        "UPDATE public.businesses SET homepage = 'https://samsung.com' WHERE b_no = '1248100998'"
      );
      const countAfterHpNorm = await client.query(
        "SELECT count(*)::int AS cnt FROM public.business_change_logs WHERE b_no = '1248100998'"
      );
      await client.query("ROLLBACK");

      console.log("TRIGGER_TEST_RESULT:", JSON.stringify({
        before: before.rows[0].cnt,
        afterNameChange: countAfterName.rows[0].cnt,
        afterViewCountUpdate: countAfterView.rows[0].cnt,
        afterHomepageNormalizeTest: countAfterHpNorm.rows[0].cnt,
        loggedSample: afterNameChange.rows,
      }));
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    // Confirm rollback left 0 test rows
    const postRollback = await pool.query(
      "SELECT count(*)::int AS cnt FROM public.business_change_logs WHERE b_no = '1248100998'"
    );
    console.log("POST_ROLLBACK_COUNT:", postRollback.rows[0].cnt);

    // Confirm Index Scan via EXPLAIN (ANALYZE, BUFFERS)
    const explain = await pool.query(`
      EXPLAIN (ANALYZE, BUFFERS)
      SELECT id, field_key, old_value, new_value, changed_at, change_source
      FROM public.business_change_logs
      WHERE b_no = '1248100998'
      ORDER BY changed_at DESC, id DESC
      LIMIT 30
    `);
    console.log("EXPLAIN_PLAN:\n" + explain.rows.map((r) => r["QUERY PLAN"]).join("\n"));

    const triggerCheck = await pool.query(`
      SELECT trigger_name, event_manipulation, action_timing
      FROM information_schema.triggers
      WHERE trigger_schema = 'public' AND event_object_table = 'businesses'
    `);
    console.log("TRIGGERS_ON_BUSINESSES:", JSON.stringify(triggerCheck.rows));
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Setup failed:", err.message);
  process.exit(1);
});
