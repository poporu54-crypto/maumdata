import fs from "fs";
import path from "path";
import { Pool } from "pg";
import { validateBizrNo } from "../src/lib/bizValidation";
import { getKsicName } from "../src/lib/ksicMap";
import {
  resolveRegionHubSlug,
  resolveIndustryHubSlug,
  resolveMarketBoard,
} from "../src/lib/directoryConfig";
import { extractFscRichFields } from "../src/lib/corpApi";

// ---------------------------------------------------------------------------
// 1. 환경변수 수동 로드 (.env.local 우선, 이미 설정된 값 보존, 평문 출력 절대 금지)
// ---------------------------------------------------------------------------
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
    if (process.env[key] === undefined || process.env[key] === "") {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const SERVICE_KEY = (process.env.DATA_PORTAL_SERVICE_KEY || "").trim();
const DATABASE_URL = (process.env.DATABASE_URL || process.env.POSTGRES_URL || "").trim();

if (!SERVICE_KEY) {
  console.error("[ABORT] DATA_PORTAL_SERVICE_KEY is missing in environment / .env.local.");
  process.exit(1);
}
if (!DATABASE_URL) {
  console.error("[ABORT] DATABASE_URL is missing in environment / .env.local.");
  process.exit(1);
}

// ---------------------------------------------------------------------------
// 2. CLI 옵션 파싱
// ---------------------------------------------------------------------------
function getNumArg(name: string, fallback: number): number {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (!found) return fallback;
  const v = Number(found.split("=")[1]);
  return Number.isFinite(v) && v >= 0 ? v : fallback;
}

const MAX_DB_MB = getNumArg("max-db-mb", 435);
const TARGET_NEW = Math.floor(getNumArg("target-new", 65000));
const SKIP_EXISTING_ENRICH = process.argv.includes("--skip-existing-enrich");
const REFRESH_CACHE = process.argv.includes("--refresh-cache");
const INCLUDE_TIER_B = process.argv.includes("--include-tier-b");
const ONLY_STAGE_1_3 = process.argv.includes("--cache-only");

const SCRATCH_DIR = path.join(process.cwd(), "scratch");
const FIN_CACHE_PATH = path.join(SCRATCH_DIR, "fsc_fin_cache_2023_2025.json");
const OUTLINE_CACHE_PATH = path.join(SCRATCH_DIR, "fsc_outline_cache.json");
const OUTLINE_CHECKPOINT_PATH = path.join(SCRATCH_DIR, "fsc_outline_progress.json");
const TOP_INGESTED_BNOS_PATH = path.join(SCRATCH_DIR, "bulk_ingested_top_bnos.json");
const TOP_TIERA_BNOS_PATH = path.join(SCRATCH_DIR, "bulk_ingested_tierA_top_bnos.json");
const REPORT_PATH = path.join(SCRATCH_DIR, "bulk_ingest_last_report.json");

const FIN_YEARS = [2025, 2024, 2023];
const PAPER_COMPANY_RE =
  /(기업인수목적|유동화|제[일이기삼사오육칠팔구십백0-9]+차|스팩|SPAC|SAMPO FUND|자산관리유한|프로젝트금융투자)/i;

const GENERIC_SECTORS = new Set([
  "",
  "-",
  "기타 서비스업",
  "기타서비스업",
  "미등록 업종",
  "미등록업종",
  "법인 사업장",
]);

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: { rejectUnauthorized: true },
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function cleanStr(v: unknown): string {
  const s = String(v ?? "").trim();
  if (!s || s === "N/A" || s === "NULL" || s === "null" || s === "-" || s === "해당없음" || s === "없음") {
    return "";
  }
  return s;
}

function trunc(v: string | null | undefined, maxLen: number): string {
  if (!v) return "";
  return v.length > maxLen ? v.slice(0, maxLen) : v;
}

function truncNull(v: string | null | undefined, maxLen: number): string | null {
  if (!v) return null;
  const t = v.trim();
  if (!t) return null;
  return t.length > maxLen ? t.slice(0, maxLen) : t;
}

function formatCorpDisplayName(rawName: string, corpDcdNm?: string): string {
  const name = rawName.trim();
  if (!name) return "";
  if (
    corpDcdNm === "주식회사" &&
    !name.includes("주식회사") &&
    !name.includes("(주)") &&
    !name.includes("㈜")
  ) {
    return `${name} 주식회사`;
  }
  return name;
}

function getKoreanTopicParticle(word: string): string {
  const trimmed = word.trim();
  if (!trimmed) return "은";
  const lastCode = trimmed.charCodeAt(trimmed.length - 1);
  if (lastCode >= 0xac00 && lastCode <= 0xd7a3) {
    return (lastCode - 0xac00) % 28 > 0 ? "은" : "는";
  }
  return "은";
}

function toEok(valStr: unknown): number {
  const val = parseFloat(String(valStr ?? "0").replace(/[^0-9.-]/g, ""));
  if (!Number.isFinite(val)) return 0;
  return Math.round((val / 100_000_000) * 10) / 10;
}

async function getCurrentDbSizeMb(): Promise<number> {
  const res = await pool.query(
    `SELECT pg_database_size(current_database())::bigint AS bytes`
  );
  return Number(res.rows[0]?.bytes || 0) / (1024 * 1024);
}

class QuotaExceededError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "QuotaExceededError";
  }
}

async function fetchJsonWithRetry(
  url: string,
  timeoutMs = 12000,
  maxRetries = 3
): Promise<any> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      const text = await res.text();
      if (
        res.status === 429 ||
        text.includes("LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR") ||
        text.includes("LIMITED NUMBER OF SERVICE REQUESTS")
      ) {
        if (text.includes("LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR")) {
          throw new QuotaExceededError("DATA_PORTAL daily quota exceeded");
        }
        await sleep(500 * Math.pow(2, attempt));
        continue;
      }
      if (res.status >= 500) {
        await sleep(400 * Math.pow(2, attempt));
        continue;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${text.slice(0, 120)}`);
      }
      if (text.includes("<resultCode>") && !text.includes("NORMAL SERVICE")) {
        if (text.includes("22") || text.includes("LIMITED")) {
          throw new QuotaExceededError(`DATA_PORTAL XML quota error: ${text.slice(0, 160)}`);
        }
        throw new Error(`XML error: ${text.slice(0, 160)}`);
      }
      return JSON.parse(text);
    } catch (err) {
      if (err instanceof QuotaExceededError) throw err;
      lastErr = err;
      if (attempt < maxRetries) {
        await sleep(350 * Math.pow(2, attempt));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("fetch failed");
}

async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, idx: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}

// ---------------------------------------------------------------------------
// Compact Types
// ---------------------------------------------------------------------------
// [fnclDcdNum(110|120), revenueEok, opIncomeEok, netIncomeEok, totalAssetsEok, totalLiabEok, totalEquityEok]
type FinTuple = [number, number, number, number, number, number, number];
// crno -> { "2025": FinTuple, ... }
type FinCacheMap = Record<string, Record<string, FinTuple>>;

interface CompactCorp {
  bNo: string;
  crno: string;
  corpNm: string;
  corpEnm: string;
  repName: string;
  address: string;
  estbDt: string;
  sector: string;
  sicCd: string;
  fssCorpUnqNo: string;
  scale: string;
  corpDcdNm: string;
  homepage: string;
  telNo: string;
  faxNo: string;
  zipCd: string;
  stacMm: string;
  mainBiz: string;
  basDt: string;
  lastOpegDt: string;
  listingStatus: string; // 유가 | 코스닥 | 코넥스 | 비상장
  auditorName: string | null;
  auditOpinion: string | null;
  mainBank: string | null;
  fscAvgSalary: number | null;
  fscAvgTenure: string | null;
  fscEmployees: number | null;
  listingDate: string | null;
}

interface NtsStatusItem {
  b_no: string;
  b_stt: string;
  b_stt_cd: string;
  tax_type: string;
  tax_type_cd: string;
  end_dt: string;
  tax_type_change_dt: string;
  rbf_tax_type: string;
}

// ---------------------------------------------------------------------------
// Stage 1: 대한민국 2023~2025 요약재무제표 전체 일괄 수집
// ---------------------------------------------------------------------------
async function runStage1FinCache(): Promise<{ finMap: FinCacheMap; quotaHit: boolean; fetchedPages: number }> {
  if (!fs.existsSync(SCRATCH_DIR)) fs.mkdirSync(SCRATCH_DIR, { recursive: true });

  if (!REFRESH_CACHE && fs.existsSync(FIN_CACHE_PATH)) {
    console.log(`[Stage 1] Reusing cached financial data: ${FIN_CACHE_PATH}`);
    const finMap = JSON.parse(fs.readFileSync(FIN_CACHE_PATH, "utf8")) as FinCacheMap;
    console.log(`[Stage 1] Loaded ${Object.keys(finMap).length.toLocaleString("ko-KR")} unique crnos from cache.`);
    return { finMap, quotaHit: false, fetchedPages: 0 };
  }

  console.log(`[Stage 1] Fetching FSC getSummFinaStat_V2 for years ${FIN_YEARS.join(", ")} (numOfRows=1000)...`);
  const finMap: FinCacheMap = {};
  let quotaHit = false;
  let fetchedPages = 0;

  for (const year of FIN_YEARS) {
    if (quotaHit) break;
    const yrStr = String(year);
    const firstUrl = `https://apis.data.go.kr/1160100/service/GetFinaStatInfoService_V2/getSummFinaStat_V2?serviceKey=${SERVICE_KEY}&pageNo=1&numOfRows=1000&resultType=json&bizYear=${year}`;
    const firstJson = await fetchJsonWithRetry(firstUrl, 15000, 3);
    const totalCount = Number(firstJson?.response?.body?.totalCount || 0);
    const totalPages = Math.max(1, Math.ceil(totalCount / 1000));
    fetchedPages++;

    const mergeItems = (itemsRaw: any) => {
      const list = Array.isArray(itemsRaw) ? itemsRaw : itemsRaw ? [itemsRaw] : [];
      for (const item of list) {
        const crno = cleanStr(item.crno).replace(/[^0-9]/g, "");
        if (crno.length !== 13 || /^0+$/.test(crno)) continue;
        const fnclCode = Number(String(item.fnclDcd || "120").trim()) === 110 ? 110 : 120;
        const rev = toEok(item.enpSaleAmt);
        const op = toEok(item.enpBzopPft);
        const net = toEok(item.enpCrtmNpf);
        const assets = toEok(item.enpTastAmt);
        const liab = toEok(item.enpTdbtAmt);
        const eq = toEok(item.enpTcptAmt);
        if (!finMap[crno]) finMap[crno] = {};
        const prev = finMap[crno][yrStr];
        if (!prev) {
          finMap[crno][yrStr] = [fnclCode, rev, op, net, assets, liab, eq];
        } else {
          // 연결(110) 우선, 단 기존 110 매출 <= 0이고 신규 120 매출 > 0이면 120 채택
          const prevCode = prev[0];
          const prevRev = prev[1];
          if (fnclCode === 110 && prevCode !== 110 && (rev > 0 || prevRev <= 0)) {
            finMap[crno][yrStr] = [fnclCode, rev, op, net, assets, liab, eq];
          } else if (fnclCode === 120 && prevCode === 110 && prevRev <= 0 && rev > 0) {
            finMap[crno][yrStr] = [fnclCode, rev, op, net, assets, liab, eq];
          } else if (fnclCode === prevCode && prevRev <= 0 && rev > 0) {
            finMap[crno][yrStr] = [fnclCode, rev, op, net, assets, liab, eq];
          }
        }
      }
    };

    mergeItems(firstJson?.response?.body?.items?.item);
    console.log(`[Stage 1] bizYear=${year}: totalCount=${totalCount.toLocaleString("ko-KR")}, totalPages=${totalPages}`);

    const remainingPages: number[] = [];
    for (let p = 2; p <= totalPages; p++) remainingPages.push(p);

    let failCount = 0;
    let doneCount = 1;
    await runWithConcurrency(remainingPages, 5, async (pageNo) => {
      if (quotaHit) return;
      await sleep(80);
      const url = `https://apis.data.go.kr/1160100/service/GetFinaStatInfoService_V2/getSummFinaStat_V2?serviceKey=${SERVICE_KEY}&pageNo=${pageNo}&numOfRows=1000&resultType=json&bizYear=${year}`;
      try {
        const j = await fetchJsonWithRetry(url, 15000, 3);
        mergeItems(j?.response?.body?.items?.item);
        fetchedPages++;
      } catch (err) {
        if (err instanceof QuotaExceededError) {
          console.warn(`[Stage 1] Quota exceeded at year=${year}, page=${pageNo}: ${err.message}`);
          quotaHit = true;
        } else {
          failCount++;
          if (failCount <= 5) {
            console.warn(`[Stage 1] Failed year=${year} page=${pageNo}:`, err instanceof Error ? err.message : err);
          }
        }
      }
      doneCount++;
      if (doneCount % 30 === 0 || doneCount === totalPages) {
        console.log(
          `[Stage 1] bizYear=${year} progress ${doneCount}/${totalPages} (unique crnos=${Object.keys(finMap).length.toLocaleString("ko-KR")}, fails=${failCount})`
        );
      }
    });
  }

  fs.writeFileSync(FIN_CACHE_PATH, JSON.stringify(finMap), "utf8");
  const sizeMb = (fs.statSync(FIN_CACHE_PATH).size / (1024 * 1024)).toFixed(1);
  console.log(
    `[Stage 1] Saved ${Object.keys(finMap).length.toLocaleString("ko-KR")} unique crnos to ${FIN_CACHE_PATH} (${sizeMb} MB).`
  );
  return { finMap, quotaHit, fetchedPages };
}

// ---------------------------------------------------------------------------
// Stage 2: 기존 DB 활성 계속법인 재무제표 즉시 일괄 보강 (0행 증설, Tier-1 승격)
// ---------------------------------------------------------------------------
async function batchUpsertBusinessHistory(
  rows: Array<{
    bNo: string;
    year: number;
    rev: number;
    op: number;
    net: number;
    assets: number;
    liab: number;
    eq: number;
    emp: number;
  }>
): Promise<number> {
  if (rows.length === 0) return 0;
  let upserted = 0;
  const CHUNK = 500;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    await pool.query(
      `INSERT INTO public.business_history (
         b_no, year, revenue, operating_income, net_income,
         total_assets, total_liabilities, total_equity, employees
       )
       SELECT * FROM UNNEST(
         $1::varchar[], $2::int[], $3::numeric[], $4::numeric[], $5::numeric[],
         $6::numeric[], $7::numeric[], $8::numeric[], $9::int[]
       )
       ON CONFLICT (b_no, year) DO UPDATE SET
         revenue = EXCLUDED.revenue,
         operating_income = EXCLUDED.operating_income,
         net_income = EXCLUDED.net_income,
         total_assets = EXCLUDED.total_assets,
         total_liabilities = EXCLUDED.total_liabilities,
         total_equity = EXCLUDED.total_equity,
         employees = CASE
           WHEN EXCLUDED.employees > 0 THEN EXCLUDED.employees
           ELSE business_history.employees
         END`,
      [
        chunk.map((r) => r.bNo),
        chunk.map((r) => r.year),
        chunk.map((r) => r.rev),
        chunk.map((r) => r.op),
        chunk.map((r) => r.net),
        chunk.map((r) => r.assets),
        chunk.map((r) => r.liab),
        chunk.map((r) => r.eq),
        chunk.map((r) => r.emp),
      ]
    );
    upserted += chunk.length;
  }
  return upserted;
}

async function runStage2ExistingFinEnrich(finMap: FinCacheMap): Promise<{
  matchedCompanies: number;
  historyRowsUpserted: number;
  newlyAddedRevenueCount: number;
}> {
  if (SKIP_EXISTING_ENRICH) {
    console.log("[Stage 2] Skipped (--skip-existing-enrich).");
    return { matchedCompanies: 0, historyRowsUpserted: 0, newlyAddedRevenueCount: 0 };
  }
  console.log("[Stage 2] Enriching existing active DB corporations with 2023~2025 financials...");
  const res = await pool.query(
    `SELECT b_no, REPLACE(crno, '-', '') AS crno, latest_fin_year, latest_revenue, nps_sbscrb_nmps
     FROM public.businesses
     WHERE b_stt_cd = '01'
       AND crno IS NOT NULL
       AND crno <> ''`
  );

  const histRows: Array<{
    bNo: string;
    year: number;
    rev: number;
    op: number;
    net: number;
    assets: number;
    liab: number;
    eq: number;
    emp: number;
  }> = [];

  const bizUpdates: Array<{
    bNo: string;
    year: number;
    rev: number;
    op: number;
    hasExistingRev: boolean;
  }> = [];

  for (const row of res.rows) {
    const crno = String(row.crno || "").replace(/[^0-9]/g, "");
    const byYear = finMap[crno];
    if (!byYear) continue;

    const bNo = String(row.b_no);
    const emp = Number(row.nps_sbscrb_nmps || 0);
    const existingYear = row.latest_fin_year ? Number(row.latest_fin_year) : 0;
    const existingRev =
      row.latest_revenue !== null && row.latest_revenue !== undefined
        ? Number(row.latest_revenue)
        : 0;

    const yearsSorted = Object.keys(byYear)
      .map(Number)
      .sort((a, b) => a - b);
    if (yearsSorted.length === 0) continue;

    for (const yr of yearsSorted) {
      const t = byYear[String(yr)];
      histRows.push({
        bNo,
        year: yr,
        rev: t[1],
        op: t[2],
        net: t[3],
        assets: t[4],
        liab: t[5],
        eq: t[6],
        emp: yr === yearsSorted[yearsSorted.length - 1] ? emp : 0,
      });
    }

    // 최신 유효 매출 연도 우선, 없으면 최신 연도 선택
    let chosenYear = yearsSorted[yearsSorted.length - 1];
    for (let i = yearsSorted.length - 1; i >= 0; i--) {
      if (byYear[String(yearsSorted[i])][1] > 0) {
        chosenYear = yearsSorted[i];
        break;
      }
    }
    const chosen = byYear[String(chosenYear)];

    // 기존에 더 최신 연도이면서 유효 매출이 있는 경우는 덮어쓰지 않고 보존
    const keepExisting = existingYear > chosenYear && existingRev > 0;
    if (!keepExisting) {
      bizUpdates.push({
        bNo,
        year: chosenYear,
        rev: chosen[1],
        op: chosen[2],
        hasExistingRev: existingRev > 0,
      });
    }
  }

  console.log(
    `[Stage 2] Matched ${bizUpdates.length.toLocaleString("ko-KR")} existing active corps (${histRows.length.toLocaleString("ko-KR")} history rows).`
  );

  const historyRowsUpserted = await batchUpsertBusinessHistory(histRows);

  const UPDATE_CHUNK = 500;
  for (let i = 0; i < bizUpdates.length; i += UPDATE_CHUNK) {
    const chunk = bizUpdates.slice(i, i + UPDATE_CHUNK);
    await pool.query(
      `UPDATE public.businesses AS b
       SET latest_fin_year = u.yr,
           latest_revenue = u.rev,
           latest_operating_income = u.op,
           fin_last_sync_at = NOW()
       FROM UNNEST($1::varchar[], $2::int[], $3::numeric[], $4::numeric[]) AS u(b_no, yr, rev, op)
       WHERE b.b_no = u.b_no`,
      [
        chunk.map((x) => x.bNo),
        chunk.map((x) => x.year),
        chunk.map((x) => x.rev),
        chunk.map((x) => x.op),
      ]
    );
  }

  const newlyAddedRevenueCount = bizUpdates.filter((x) => !x.hasExistingRev && x.rev > 0).length;
  const dbMb = await getCurrentDbSizeMb();
  console.log(
    `[Stage 2] Done. matched=${bizUpdates.length}, newlyAddedRevenue=${newlyAddedRevenueCount}, historyUpserted=${historyRowsUpserted}, dbSize=${dbMb.toFixed(1)} MB`
  );
  return { matchedCompanies: bizUpdates.length, historyRowsUpserted, newlyAddedRevenueCount };
}

// ---------------------------------------------------------------------------
// Stage 3: 금융위 기업기본정보 전체 스캔 (1..totalPages, 병합 + 체크포인트)
// ---------------------------------------------------------------------------
function mergeOutlineItemIntoMap(map: Map<string, CompactCorp>, item: any): void {
  const bNo = cleanStr(item.bzno || item.bizrNo).replace(/[^0-9]/g, "");
  const crno = cleanStr(item.crno).replace(/[^0-9]/g, "");
  if (bNo.length !== 10 || !validateBizrNo(bNo)) return;
  if (crno.length !== 13 || /^0+$/.test(crno)) return;

  const rawName = cleanStr(item.enpPbanCmpyNm || item.corpNm);
  if (rawName.length < 2 || PAPER_COMPANY_RE.test(rawName)) return;

  const baseAddr = cleanStr(item.enpBsadr);
  const dtlAddr = cleanStr(item.enpDtadr);
  const fullAddr = dtlAddr && !baseAddr.includes(dtlAddr) ? `${baseAddr} ${dtlAddr}`.trim() : baseAddr;
  if (fullAddr.length < 4) return;

  const corpDcdNm = cleanStr(item.corpDcdNm || item.enpDivNm);
  const mrktDcd = cleanStr(item.corpRegMrktDcd).toUpperCase();
  const mrktDcdNm = cleanStr(item.corpRegMrktDcdNm);
  const isKospi =
    (Boolean(cleanStr(item.enpXchgLstgDt)) && !cleanStr(item.enpXchgLstgAbolDt)) ||
    mrktDcd === "Y" ||
    mrktDcd === "P" ||
    mrktDcdNm.includes("유가");
  const isKosdaq =
    (Boolean(cleanStr(item.enpKosdaqLstgDt)) && !cleanStr(item.enpKosdaqLstgAbolDt)) ||
    mrktDcd === "K" ||
    mrktDcd === "A" ||
    mrktDcdNm.includes("코스닥");
  const isKonex =
    (Boolean(cleanStr(item.enpKrxLstgDt)) && !cleanStr(item.enpKrxLstgAbolDt)) ||
    mrktDcd === "N" ||
    mrktDcdNm.includes("코넥스");
  const listingStatus = isKospi ? "유가" : isKosdaq ? "코스닥" : isKonex ? "코넥스" : "비상장";

  const fscRich = extractFscRichFields(item);
  const rawEstb = cleanStr(item.enpEstbDt).replace(/[^0-9]/g, "");
  const estbDt = rawEstb.length === 8 ? rawEstb : "";
  const sicCd = cleanStr(item.sicCd);
  const rawSectorText = cleanStr(item.sicNm || item.enpIndyNm);
  const resolvedSector = rawSectorText
    ? getKsicName(rawSectorText, bNo)
    : sicCd
      ? getKsicName(sicCd, bNo)
      : "";
  const lastOpegDt = cleanStr(item.lastOpegDt || item.basDt);
  const fssCorpUnqNo = /^\d{8}$/.test(cleanStr(item.fssCorpUnqNo)) ? cleanStr(item.fssCorpUnqNo) : "";
  const stacMm = cleanStr(item.enpStacMm) ? `${cleanStr(item.enpStacMm)}월 결산` : "";

  const incoming: CompactCorp = {
    bNo,
    crno,
    corpNm: formatCorpDisplayName(rawName, corpDcdNm),
    corpEnm: cleanStr(item.corpEnsnNm || item.corpEnm),
    repName: cleanStr(item.enpRprFnm) || "-",
    address: fullAddr,
    estbDt,
    sector: resolvedSector,
    sicCd,
    fssCorpUnqNo,
    scale: item.smenpYn === "Y" ? "중소기업" : "일반기업",
    corpDcdNm: corpDcdNm || "주식회사",
    homepage: cleanStr(item.enpHmpgUrl),
    telNo: cleanStr(item.enpTlno),
    faxNo: cleanStr(item.enpFxno),
    zipCd: cleanStr(item.enpOzpno),
    stacMm,
    mainBiz: cleanStr(item.enpMainBizNm),
    basDt: cleanStr(item.basDt || item.lastOpegDt || item.fssCorpChgDtm),
    lastOpegDt,
    listingStatus,
    auditorName: fscRich.auditorName,
    auditOpinion: fscRich.auditOpinion,
    mainBank: fscRich.mainBank,
    fscAvgSalary: fscRich.fscAvgSalary,
    fscAvgTenure: fscRich.fscAvgTenure,
    fscEmployees: fscRich.fscEmployees,
    listingDate: fscRich.listingDate,
  };

  const prev = map.get(bNo);
  if (!prev) {
    map.set(bNo, incoming);
    return;
  }

  // 최신 lastOpegDt 행을 기본으로 삼고, 비어 있는 알짜 필드는 다른 행에서 보충
  const primary = incoming.lastOpegDt >= prev.lastOpegDt ? incoming : prev;
  const secondary = primary === incoming ? prev : incoming;
  map.set(bNo, {
    ...primary,
    corpEnm: primary.corpEnm || secondary.corpEnm,
    repName: primary.repName !== "-" ? primary.repName : secondary.repName,
    estbDt: primary.estbDt || secondary.estbDt,
    sector: !GENERIC_SECTORS.has(primary.sector) ? primary.sector : secondary.sector,
    sicCd: primary.sicCd || secondary.sicCd,
    fssCorpUnqNo: primary.fssCorpUnqNo || secondary.fssCorpUnqNo,
    homepage: primary.homepage || secondary.homepage,
    telNo: primary.telNo || secondary.telNo,
    faxNo: primary.faxNo || secondary.faxNo,
    zipCd: primary.zipCd || secondary.zipCd,
    stacMm: primary.stacMm || secondary.stacMm,
    mainBiz: primary.mainBiz || secondary.mainBiz,
    listingStatus: primary.listingStatus !== "비상장" ? primary.listingStatus : secondary.listingStatus,
    auditorName: primary.auditorName || secondary.auditorName,
    auditOpinion: primary.auditOpinion || secondary.auditOpinion,
    mainBank: primary.mainBank || secondary.mainBank,
    fscAvgSalary: primary.fscAvgSalary || secondary.fscAvgSalary,
    fscAvgTenure: primary.fscAvgTenure || secondary.fscAvgTenure,
    fscEmployees: primary.fscEmployees || secondary.fscEmployees,
    listingDate: primary.listingDate || secondary.listingDate,
  });
}

async function runStage3OutlineScan(): Promise<{
  outlineMap: Map<string, CompactCorp>;
  quotaHit: boolean;
  scannedPages: number;
  totalPages: number;
}> {
  if (!fs.existsSync(SCRATCH_DIR)) fs.mkdirSync(SCRATCH_DIR, { recursive: true });

  if (!REFRESH_CACHE && fs.existsSync(OUTLINE_CACHE_PATH)) {
    const progressExists = fs.existsSync(OUTLINE_CHECKPOINT_PATH);
    let completed = true;
    if (progressExists) {
      try {
        const prog = JSON.parse(fs.readFileSync(OUTLINE_CHECKPOINT_PATH, "utf8"));
        completed = Boolean(prog.completed);
      } catch {
        completed = false;
      }
    }
    if (completed) {
      console.log(`[Stage 3] Reusing complete outline cache: ${OUTLINE_CACHE_PATH}`);
      const arr = JSON.parse(fs.readFileSync(OUTLINE_CACHE_PATH, "utf8")) as CompactCorp[];
      const map = new Map<string, CompactCorp>();
      for (const c of arr) map.set(c.bNo, c);
      console.log(`[Stage 3] Loaded ${map.size.toLocaleString("ko-KR")} unique valid corporations from cache.`);
      return { outlineMap: map, quotaHit: false, scannedPages: 0, totalPages: 0 };
    }
  }

  const outlineMap = new Map<string, CompactCorp>();
  let startPage = 1;
  if (!REFRESH_CACHE && fs.existsSync(OUTLINE_CACHE_PATH) && fs.existsSync(OUTLINE_CHECKPOINT_PATH)) {
    try {
      const prog = JSON.parse(fs.readFileSync(OUTLINE_CHECKPOINT_PATH, "utf8"));
      const arr = JSON.parse(fs.readFileSync(OUTLINE_CACHE_PATH, "utf8")) as CompactCorp[];
      for (const c of arr) outlineMap.set(c.bNo, c);
      if (Number(prog.lastPage) >= 1) startPage = Number(prog.lastPage) + 1;
      console.log(`[Stage 3] Resuming from page ${startPage} (cached corps=${outlineMap.size.toLocaleString("ko-KR")})`);
    } catch {
      outlineMap.clear();
      startPage = 1;
    }
  }

  const firstUrl = `https://apis.data.go.kr/1160100/service/GetCorpBasicInfoService_V2/getCorpOutline_V2?serviceKey=${SERVICE_KEY}&pageNo=1&numOfRows=1000&resultType=json`;
  const firstJson = await fetchJsonWithRetry(firstUrl, 15000, 3);
  const totalCount = Number(firstJson?.response?.body?.totalCount || 0);
  const totalPages = Math.max(1, Math.ceil(totalCount / 1000));
  if (startPage === 1) {
    const items = firstJson?.response?.body?.items?.item;
    const list = Array.isArray(items) ? items : items ? [items] : [];
    for (const item of list) mergeOutlineItemIntoMap(outlineMap, item);
    startPage = 2;
  }

  console.log(`[Stage 3] Scanning FSC getCorpOutline_V2 pages ${startPage}..${totalPages} (totalCount=${totalCount.toLocaleString("ko-KR")})...`);

  let quotaHit = false;
  let scannedPages = startPage - 1;
  let failCount = 0;

  const CHUNK_PAGES = 100;
  for (let blockStart = startPage; blockStart <= totalPages; blockStart += CHUNK_PAGES) {
    if (quotaHit) break;
    const blockEnd = Math.min(totalPages, blockStart + CHUNK_PAGES - 1);
    const pages: number[] = [];
    for (let p = blockStart; p <= blockEnd; p++) pages.push(p);

    await runWithConcurrency(pages, 5, async (pageNo) => {
      if (quotaHit) return;
      await sleep(80);
      const url = `https://apis.data.go.kr/1160100/service/GetCorpBasicInfoService_V2/getCorpOutline_V2?serviceKey=${SERVICE_KEY}&pageNo=${pageNo}&numOfRows=1000&resultType=json`;
      try {
        const j = await fetchJsonWithRetry(url, 18000, 3);
        const items = j?.response?.body?.items?.item;
        const list = Array.isArray(items) ? items : items ? [items] : [];
        for (const item of list) mergeOutlineItemIntoMap(outlineMap, item);
      } catch (err) {
        if (err instanceof QuotaExceededError) {
          console.warn(`[Stage 3] Quota exceeded at page=${pageNo}: ${err.message}`);
          quotaHit = true;
        } else {
          failCount++;
          if (failCount <= 10) {
            console.warn(`[Stage 3] Page ${pageNo} failed:`, err instanceof Error ? err.message : err);
          }
        }
      }
    });

    scannedPages = blockEnd;
    console.log(
      `[Stage 3] Checkpoint page ${blockEnd}/${totalPages} | unique corps=${outlineMap.size.toLocaleString("ko-KR")} | fails=${failCount} | quotaHit=${quotaHit}`
    );
    fs.writeFileSync(OUTLINE_CACHE_PATH, JSON.stringify(Array.from(outlineMap.values())), "utf8");
    fs.writeFileSync(
      OUTLINE_CHECKPOINT_PATH,
      JSON.stringify({ lastPage: quotaHit ? blockStart - 1 : blockEnd, totalPages, completed: !quotaHit && blockEnd >= totalPages, updatedAt: new Date().toISOString() }),
      "utf8"
    );
  }

  return { outlineMap, quotaHit, scannedPages, totalPages };
}

async function enrichExistingFromOutline(outlineMap: Map<string, CompactCorp>): Promise<number> {
  if (SKIP_EXISTING_ENRICH) return 0;
  console.log("[Stage 3B] Enriching existing active DB corporations with FSC outline rich fields...");
  const existingRes = await pool.query(
    `SELECT b_no
     FROM public.businesses
     WHERE b_stt_cd = '01'
       AND (
         fsc_employees IS NULL
         OR fsc_avg_salary IS NULL
         OR auditor_name IS NULL
         OR main_bank IS NULL
         OR homepage IS NULL OR homepage = '' OR homepage = '-'
       )`
  );

  const updates: CompactCorp[] = [];
  for (const row of existingRes.rows) {
    const c = outlineMap.get(String(row.b_no));
    if (!c) continue;
    if (c.fscEmployees || c.fscAvgSalary || c.auditorName || c.mainBank || c.homepage || c.telNo || c.faxNo) {
      updates.push(c);
    }
  }

  const CHUNK = 500;
  for (let i = 0; i < updates.length; i += CHUNK) {
    const chunk = updates.slice(i, i + CHUNK);
    await pool.query(
      `UPDATE public.businesses AS b
       SET fsc_employees = COALESCE(NULLIF(u.fsc_emp, 0), b.fsc_employees),
           fsc_avg_salary = COALESCE(NULLIF(u.fsc_sal, 0), b.fsc_avg_salary),
           fsc_avg_tenure = COALESCE(NULLIF(u.fsc_ten, ''), b.fsc_avg_tenure),
           auditor_name = COALESCE(NULLIF(u.aud_nm, ''), b.auditor_name),
           audit_opinion = COALESCE(NULLIF(u.aud_op, ''), b.audit_opinion),
           main_bank = COALESCE(NULLIF(u.bank, ''), b.main_bank),
           listing_date = COALESCE(NULLIF(u.lst_dt, ''), b.listing_date),
           homepage = CASE
             WHEN COALESCE(TRIM(b.homepage), '') IN ('', '-') AND u.hp <> '' THEN u.hp
             ELSE b.homepage
           END,
           enp_tlno = CASE
             WHEN COALESCE(TRIM(b.phone_override), '') <> '' THEN b.phone_override
             WHEN COALESCE(TRIM(b.enp_tlno), '') IN ('', '-') AND u.tel <> '' THEN u.tel
             ELSE b.enp_tlno
           END,
           tel_no = CASE
             WHEN COALESCE(TRIM(b.phone_override), '') <> '' THEN b.phone_override
             WHEN COALESCE(TRIM(b.tel_no), '') IN ('', '-') AND u.tel <> '' THEN u.tel
             ELSE b.tel_no
           END,
           enp_fxno = CASE
             WHEN COALESCE(TRIM(b.enp_fxno), '') IN ('', '-') AND u.fax <> '' THEN u.fax
             ELSE b.enp_fxno
           END,
           enp_main_biz_nm = CASE
             WHEN COALESCE(TRIM(b.enp_main_biz_nm), '') IN ('', '-') AND u.mbiz <> '' THEN u.mbiz
             ELSE b.enp_main_biz_nm
           END
       FROM UNNEST(
         $1::varchar[], $2::int[], $3::bigint[], $4::varchar[], $5::varchar[],
         $6::varchar[], $7::varchar[], $8::varchar[], $9::varchar[], $10::varchar[],
         $11::varchar[], $12::varchar[]
       ) AS u(b_no, fsc_emp, fsc_sal, fsc_ten, aud_nm, aud_op, bank, lst_dt, hp, tel, fax, mbiz)
       WHERE b.b_no = u.b_no`,
      [
        chunk.map((c) => c.bNo),
        chunk.map((c) => c.fscEmployees || 0),
        chunk.map((c) => c.fscAvgSalary || 0),
        chunk.map((c) => trunc(c.fscAvgTenure, 60)),
        chunk.map((c) => trunc(c.auditorName, 200)),
        chunk.map((c) => trunc(c.auditOpinion, 100)),
        chunk.map((c) => trunc(c.mainBank, 120)),
        chunk.map((c) => trunc(c.listingDate, 20)),
        chunk.map((c) => trunc(c.homepage, 255)),
        chunk.map((c) => trunc(c.telNo, 50)),
        chunk.map((c) => trunc(c.faxNo, 50)),
        chunk.map((c) => trunc(c.mainBiz, 255)),
      ]
    );
  }
  console.log(`[Stage 3B] Enriched ${updates.length.toLocaleString("ko-KR")} existing active corps with FSC rich fields.`);
  return updates.length;
}

// ---------------------------------------------------------------------------
// Stage 4: 국세청 실시간 계속사업자 배치 검증 + 고속 UNNEST 멀티로우 적재
// ---------------------------------------------------------------------------
async function fetchNtsBatch(bNos: string[]): Promise<NtsStatusItem[]> {
  const url = `https://api.odcloud.kr/api/nts-businessman/v1/status?serviceKey=${SERVICE_KEY}`;
  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ b_no: bNos }),
        signal: controller.signal,
      });
      if (res.status === 429 || res.status >= 500) {
        await sleep(500 * Math.pow(2, attempt));
        continue;
      }
      if (!res.ok) return [];
      const json = await res.json();
      if (json?.status_code === "OK" && Array.isArray(json.data)) {
        return json.data;
      }
      return [];
    } catch (err) {
      lastErr = err;
      await sleep(300 * Math.pow(2, attempt));
    } finally {
      clearTimeout(timer);
    }
  }
  if (lastErr) {
    console.warn("[NTS Batch] Failed after retries:", lastErr instanceof Error ? lastErr.message : lastErr);
  }
  return [];
}

async function runStage4Ingest(
  outlineMap: Map<string, CompactCorp>,
  finMap: FinCacheMap
): Promise<{
  candidatesTotal: number;
  tierATotal: number;
  ntsChecked: number;
  ntsActive: number;
  ntsSkippedInactive: number;
  insertedCount: number;
  historyRowsInserted: number;
  stoppedByDbCap: boolean;
  samples: Array<{ bNo: string; name: string; sector: string; emp: number; rev: number | null; auditor: string | null }>;
}> {
  const [bizRes, invRes] = await Promise.all([
    pool.query(`SELECT b_no FROM public.businesses`),
    pool.query(`SELECT b_no FROM public.invalid_businesses`),
  ]);
  const existingSet = new Set<string>();
  for (const r of bizRes.rows) existingSet.add(String(r.b_no));
  for (const r of invRes.rows) existingSet.add(String(r.b_no));

  interface ScoredCandidate {
    corp: CompactCorp;
    latestFinYear: number | null;
    latestRevenue: number | null;
    latestOpIncome: number | null;
    isTierA: boolean;
    score: number;
  }

  const candidates: ScoredCandidate[] = [];
  for (const corp of outlineMap.values()) {
    if (existingSet.has(corp.bNo)) continue;
    const byYear = finMap[corp.crno];
    let latestFinYear: number | null = null;
    let latestRevenue: number | null = null;
    let latestOpIncome: number | null = null;
    if (byYear) {
      const yrs = Object.keys(byYear)
        .map(Number)
        .sort((a, b) => a - b);
      if (yrs.length > 0) {
        let chosenYr = yrs[yrs.length - 1];
        for (let i = yrs.length - 1; i >= 0; i--) {
          if (byYear[String(yrs[i])][1] > 0) {
            chosenYr = yrs[i];
            break;
          }
        }
        latestFinYear = chosenYr;
        latestRevenue = byYear[String(chosenYr)][1];
        latestOpIncome = byYear[String(chosenYr)][2];
      }
    }

    const hasRev = latestRevenue !== null && latestRevenue > 0;
    const hasEmp = Boolean(corp.fscEmployees && corp.fscEmployees > 0);
    const hasSal = Boolean(corp.fscAvgSalary && corp.fscAvgSalary > 0);
    const hasAud = Boolean(corp.auditorName);
    const isListed = corp.listingStatus !== "비상장";
    const isTierA = hasRev || hasEmp || hasSal || hasAud || isListed;

    if (!isTierA && !INCLUDE_TIER_B) continue;

    let score = 0;
    if (isListed) score += 200;
    if (hasRev) score += 100 + Math.min(50, Math.log10(Math.max(1, latestRevenue!)) * 12);
    if (hasEmp) score += 60 + Math.min(40, Math.log10(Math.max(1, corp.fscEmployees!)) * 12);
    if (hasSal) score += 45;
    if (hasAud) score += 35;
    if (corp.fssCorpUnqNo) score += 15;
    if (corp.homepage) score += 10;
    if (corp.telNo) score += 5;

    candidates.push({
      corp,
      latestFinYear,
      latestRevenue,
      latestOpIncome,
      isTierA,
      score,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  const tierATotal = candidates.filter((c) => c.isTierA).length;
  console.log(
    `[Stage 4] New candidates ready: total=${candidates.length.toLocaleString("ko-KR")}, tierA=${tierATotal.toLocaleString("ko-KR")}, targetNew=${TARGET_NEW.toLocaleString("ko-KR")}, maxDbMb=${MAX_DB_MB}`
  );

  let ntsChecked = 0;
  let ntsActive = 0;
  let ntsSkippedInactive = 0;
  let insertedCount = 0;
  let historyRowsInserted = 0;
  let stoppedByDbCap = false;
  let nextDbCheckAt = 5000;
  const topIngestedBNos: string[] = [];
  const samples: Array<{ bNo: string; name: string; sector: string; emp: number; rev: number | null; auditor: string | null }> = [];

  const startDbMb = await getCurrentDbSizeMb();
  console.log(`[Stage 4] Starting DB size: ${startDbMb.toFixed(1)} MB / cap ${MAX_DB_MB} MB`);
  if (startDbMb >= MAX_DB_MB) {
    console.warn(`[Stage 4] DB already >= cap (${startDbMb.toFixed(1)} >= ${MAX_DB_MB} MB). Stopping safely.`);
    return {
      candidatesTotal: candidates.length,
      tierATotal,
      ntsChecked,
      ntsActive,
      ntsSkippedInactive,
      insertedCount,
      historyRowsInserted,
      stoppedByDbCap: true,
      samples,
    };
  }

  // 국세청 검증은 800건 단위(100건 배치 × 동시성 8, 50ms 간격)로 수행
  const NTS_GROUP_SIZE = 800;
  const activeBuffer: Array<{ sc: ScoredCandidate; nts: NtsStatusItem }> = [];

  const isStorageLimitError = (err: unknown): boolean => {
    const code = String((err as any)?.code || "");
    const msg = String((err as any)?.message || err || "").toLowerCase();
    return (
      code === "53100" ||
      msg.includes("disk full") ||
      msg.includes("quota") ||
      msg.includes("storage limit") ||
      msg.includes("exceeded")
    );
  };

  const flushActiveBuffer = async (force = false) => {
    while (activeBuffer.length >= 500 || (force && activeBuffer.length > 0)) {
      const remainingQuota = TARGET_NEW - insertedCount;
      if (remainingQuota <= 0) {
        activeBuffer.length = 0;
        return;
      }
      const batch = activeBuffer.splice(0, Math.min(500, remainingQuota));
      const client = await pool.connect();
      try {
        await client.query("BEGIN");

        const b_no: string[] = [];
        const b_nm: string[] = [];
        const p_nm: string[] = [];
        const start_dt: string[] = [];
        const b_adr: string[] = [];
        const b_sector: string[] = [];
        const b_type: string[] = [];
        const corp_no: string[] = [];
        const dart_code: string[] = [];
        const description: string[] = [];
        const is_sme: string[] = [];
        const listing_status: string[] = [];
        const homepage: string[] = [];
        const main_biz: string[] = [];
        const is_audited: boolean[] = [];
        const corp_enm: string[] = [];
        const crno: string[] = [];
        const enp_tlno: string[] = [];
        const enp_fxno: string[] = [];
        const enp_pncd: string[] = [];
        const enp_stac_nm: string[] = [];
        const enp_main_biz_nm: string[] = [];
        const tel_no: string[] = [];
        const zip_cd: string[] = [];
        const tax_type: string[] = [];
        const tax_type_cd: string[] = [];
        const b_stt: string[] = [];
        const b_stt_cd: string[] = [];
        const region_hub_slug: Array<string | null> = [];
        const industry_hub_slug: Array<string | null> = [];
        const market_board: Array<string | null> = [];
        const latest_fin_year: Array<number | null> = [];
        const latest_revenue: Array<number | null> = [];
        const latest_operating_income: Array<number | null> = [];
        const auditor_name: Array<string | null> = [];
        const audit_opinion: Array<string | null> = [];
        const main_bank: Array<string | null> = [];
        const fsc_avg_salary: Array<number | null> = [];
        const fsc_avg_tenure: Array<string | null> = [];
        const rbf_tax_type: Array<string | null> = [];
        const tax_type_change_dt: Array<string | null> = [];
        const nts_close_date: Array<string | null> = [];
        const fsc_employees: Array<number | null> = [];
        const listing_date: Array<string | null> = [];

        const histRows: Array<{
          bNo: string;
          year: number;
          rev: number;
          op: number;
          net: number;
          assets: number;
          liab: number;
          eq: number;
          emp: number;
        }> = [];
        const tlBNo: string[] = [];
        const tlDate: string[] = [];
        const tlTitle: string[] = [];
        const tlDesc: string[] = [];

        for (const { sc, nts } of batch) {
          const c = sc.corp;
          const mappedSector = !GENERIC_SECTORS.has(c.sector)
            ? c.sector
            : !GENERIC_SECTORS.has(c.mainBiz)
              ? c.mainBiz
              : "기타 서비스업";
          const safeName = trunc(c.corpNm, 255);
          const safeSector = trunc(mappedSector, 255);
          const safeMainBiz = trunc(c.mainBiz || mappedSector, 255);
          const safeStartDt = /^\d{8}$/.test(c.estbDt) ? c.estbDt : "-";
          const descText = `${safeName}${getKoreanTopicParticle(safeName)} 금융위원회 공시 정보가 등록된 대한민국 공식 ${c.scale}입니다.`;

          b_no.push(c.bNo);
          b_nm.push(safeName);
          p_nm.push(trunc(c.repName || "-", 255));
          start_dt.push(trunc(safeStartDt, 8));
          b_adr.push(c.address);
          b_sector.push(safeSector);
          b_type.push(trunc(c.corpDcdNm || c.scale, 255));
          corp_no.push(trunc(c.crno, 13));
          dart_code.push(trunc(c.fssCorpUnqNo, 8));
          description.push(descText);
          is_sme.push(trunc(c.scale, 100));
          listing_status.push(trunc(c.listingStatus, 100));
          homepage.push(trunc(c.homepage || "-", 255));
          main_biz.push(safeMainBiz);
          is_audited.push(Boolean(c.fssCorpUnqNo || c.auditorName));
          corp_enm.push(trunc(c.corpEnm, 255));
          crno.push(trunc(c.crno, 13));
          enp_tlno.push(trunc(c.telNo, 50));
          enp_fxno.push(trunc(c.faxNo, 50));
          enp_pncd.push(trunc(c.zipCd, 10));
          enp_stac_nm.push(trunc(c.stacMm, 100));
          enp_main_biz_nm.push(trunc(c.mainBiz, 255));
          tel_no.push(trunc(c.telNo, 50));
          zip_cd.push(trunc(c.zipCd, 10));
          tax_type.push(nts.tax_type || "부가가치세 일반과세자");
          tax_type_cd.push(trunc(nts.tax_type_cd || "01", 10));
          b_stt.push(trunc(nts.b_stt || "계속사업자", 50));
          b_stt_cd.push(trunc(nts.b_stt_cd || "01", 10));
          region_hub_slug.push(truncNull(resolveRegionHubSlug(c.address), 48));
          industry_hub_slug.push(truncNull(resolveIndustryHubSlug(safeSector, safeMainBiz, safeName), 48));
          market_board.push(truncNull(resolveMarketBoard(c.listingStatus), 16));
          latest_fin_year.push(sc.latestFinYear);
          latest_revenue.push(sc.latestRevenue);
          latest_operating_income.push(sc.latestOpIncome);
          auditor_name.push(truncNull(c.auditorName, 200));
          audit_opinion.push(truncNull(c.auditOpinion, 100));
          main_bank.push(truncNull(c.mainBank, 120));
          fsc_avg_salary.push(c.fscAvgSalary);
          fsc_avg_tenure.push(truncNull(c.fscAvgTenure, 60));
          rbf_tax_type.push(truncNull(cleanStr(nts.rbf_tax_type), 120));
          tax_type_change_dt.push(truncNull(cleanStr(nts.tax_type_change_dt), 20));
          nts_close_date.push(truncNull(cleanStr(nts.end_dt), 20));
          fsc_employees.push(c.fscEmployees);
          listing_date.push(truncNull(c.listingDate, 20));

          const byYear = finMap[c.crno];
          if (byYear) {
            for (const yrStr of Object.keys(byYear)) {
              const t = byYear[yrStr];
              histRows.push({
                bNo: c.bNo,
                year: Number(yrStr),
                rev: t[1],
                op: t[2],
                net: t[3],
                assets: t[4],
                liab: t[5],
                eq: t[6],
                emp: 0,
              });
            }
          }

          if (/^\d{8}$/.test(c.estbDt)) {
            tlBNo.push(c.bNo);
            tlDate.push(c.estbDt);
            tlTitle.push("법인 설립");
            tlDesc.push(`${safeName} 설립 및 개업`);
          }
        }

        await client.query(
          `INSERT INTO public.businesses (
             b_no, b_nm, p_nm, start_dt, b_adr, b_sector, b_type, corp_no, dart_code,
             description, credit_rating, industry_rank, is_sme, listing_status, homepage, main_biz,
             is_audited, nps_sbscrb_nmps, nps_linked, corp_enm, crno, enp_tlno, enp_fxno, enp_pncd,
             enp_stac_nm, enp_main_biz_nm, data_source,
             mail_order_no, declare_org, goods_type, sell_type, close_date, rep_email, zip_cd,
             new_acqs_nmps, loss_sbscrb_nmps, tel_no, brand_name,
             nts_last_sync_at, fin_last_sync_at,
             tax_type, tax_type_cd, b_stt, b_stt_cd, nps_chrg_amt,
             region_hub_slug, industry_hub_slug, market_board,
             latest_fin_year, latest_revenue, latest_operating_income,
             auditor_name, audit_opinion, main_bank, fsc_avg_salary, fsc_avg_tenure,
             rbf_tax_type, tax_type_change_dt, nts_close_date,
             fsc_employees, listing_date, has_disclosures
           )
           SELECT
             u.b_no, u.b_nm, u.p_nm, u.start_dt, u.b_adr, u.b_sector, u.b_type, u.corp_no, u.dart_code,
             u.description, '-', '-', u.is_sme, u.listing_status, u.homepage, u.main_biz,
             u.is_audited, 0, false, u.corp_enm, u.crno, u.enp_tlno, u.enp_fxno, u.enp_pncd,
             u.enp_stac_nm, u.enp_main_biz_nm, 'public',
             '', '', '', '', '', '', u.zip_cd,
             0, 0, u.tel_no, '',
             NOW(), NOW(),
             u.tax_type, u.tax_type_cd, u.b_stt, u.b_stt_cd, 0,
             u.region_hub_slug, u.industry_hub_slug, u.market_board,
             u.latest_fin_year, u.latest_revenue, u.latest_operating_income,
             u.auditor_name, u.audit_opinion, u.main_bank, u.fsc_avg_salary, u.fsc_avg_tenure,
             u.rbf_tax_type, u.tax_type_change_dt, u.nts_close_date,
             u.fsc_employees, u.listing_date, false
           FROM UNNEST(
             $1::varchar[], $2::varchar[], $3::varchar[], $4::varchar[], $5::text[],
             $6::varchar[], $7::varchar[], $8::varchar[], $9::varchar[], $10::text[],
             $11::varchar[], $12::varchar[], $13::varchar[], $14::varchar[], $15::boolean[],
             $16::varchar[], $17::varchar[], $18::varchar[], $19::varchar[], $20::varchar[],
             $21::varchar[], $22::varchar[], $23::varchar[], $24::varchar[],
             $25::text[], $26::varchar[], $27::varchar[], $28::varchar[],
             $29::varchar[], $30::varchar[], $31::varchar[],
             $32::int[], $33::numeric[], $34::numeric[],
             $35::varchar[], $36::varchar[], $37::varchar[], $38::bigint[], $39::varchar[],
             $40::varchar[], $41::varchar[], $42::varchar[],
             $43::int[], $44::varchar[]
           ) AS u(
             b_no, b_nm, p_nm, start_dt, b_adr,
             b_sector, b_type, corp_no, dart_code, description,
             is_sme, listing_status, homepage, main_biz, is_audited,
             corp_enm, crno, enp_tlno, enp_fxno, enp_pncd,
             enp_stac_nm, enp_main_biz_nm, tel_no, zip_cd,
             tax_type, tax_type_cd, b_stt, b_stt_cd,
             region_hub_slug, industry_hub_slug, market_board,
             latest_fin_year, latest_revenue, latest_operating_income,
             auditor_name, audit_opinion, main_bank, fsc_avg_salary, fsc_avg_tenure,
             rbf_tax_type, tax_type_change_dt, nts_close_date,
             fsc_employees, listing_date
           )
           ON CONFLICT (b_no) DO NOTHING`,
          [
            b_no, b_nm, p_nm, start_dt, b_adr,
            b_sector, b_type, corp_no, dart_code, description,
            is_sme, listing_status, homepage, main_biz, is_audited,
            corp_enm, crno, enp_tlno, enp_fxno, enp_pncd,
            enp_stac_nm, enp_main_biz_nm, tel_no, zip_cd,
            tax_type, tax_type_cd, b_stt, b_stt_cd,
            region_hub_slug, industry_hub_slug, market_board,
            latest_fin_year, latest_revenue, latest_operating_income,
            auditor_name, audit_opinion, main_bank, fsc_avg_salary, fsc_avg_tenure,
            rbf_tax_type, tax_type_change_dt, nts_close_date,
            fsc_employees, listing_date,
          ]
        );

        if (histRows.length > 0) {
          for (let h = 0; h < histRows.length; h += 500) {
            const hc = histRows.slice(h, h + 500);
            await client.query(
              `INSERT INTO public.business_history (
                 b_no, year, revenue, operating_income, net_income,
                 total_assets, total_liabilities, total_equity, employees
               )
               SELECT * FROM UNNEST(
                 $1::varchar[], $2::int[], $3::numeric[], $4::numeric[], $5::numeric[],
                 $6::numeric[], $7::numeric[], $8::numeric[], $9::int[]
               )
               ON CONFLICT (b_no, year) DO UPDATE SET
                 revenue = EXCLUDED.revenue,
                 operating_income = EXCLUDED.operating_income,
                 net_income = EXCLUDED.net_income,
                 total_assets = EXCLUDED.total_assets,
                 total_liabilities = EXCLUDED.total_liabilities,
                 total_equity = EXCLUDED.total_equity`,
              [
                hc.map((r) => r.bNo),
                hc.map((r) => r.year),
                hc.map((r) => r.rev),
                hc.map((r) => r.op),
                hc.map((r) => r.net),
                hc.map((r) => r.assets),
                hc.map((r) => r.liab),
                hc.map((r) => r.eq),
                hc.map((r) => r.emp),
              ]
            );
          }
          historyRowsInserted += histRows.length;
        }

        if (tlBNo.length > 0) {
          await client.query(
            `INSERT INTO public.business_timeline (b_no, event_date, event_title, event_description)
             SELECT * FROM UNNEST($1::varchar[], $2::varchar[], $3::varchar[], $4::text[])
             ON CONFLICT (b_no, event_date, event_title) DO NOTHING`,
            [tlBNo, tlDate, tlTitle, tlDesc]
          );
        }

        await client.query("COMMIT");

        insertedCount += batch.length;
        for (const { sc } of batch) {
          if (topIngestedBNos.length < 5000) topIngestedBNos.push(sc.corp.bNo);
          if (samples.length < 10) {
            samples.push({
              bNo: sc.corp.bNo,
              name: sc.corp.corpNm,
              sector: sc.corp.sector || sc.corp.mainBiz || "기타 서비스업",
              emp: sc.corp.fscEmployees || 0,
              rev: sc.latestRevenue,
              auditor: sc.corp.auditorName,
            });
          }
        }
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        const msg = err instanceof Error ? err.message : String(err);
        if (isStorageLimitError(err)) {
          console.warn(`[Stage 4] Postgres storage/quota limit hit (rolled back batch safely): ${msg}`);
          stoppedByDbCap = true;
          activeBuffer.length = 0;
          return;
        }
        console.error("[Stage 4] Batch insert failed (rolled back):", msg);
        throw err;
      } finally {
        client.release();
      }

      if (insertedCount >= nextDbCheckAt) {
        const dbMb = await getCurrentDbSizeMb();
        console.log(
          `[Stage 4] Progress: inserted=${insertedCount.toLocaleString("ko-KR")} | ntsChecked=${ntsChecked.toLocaleString("ko-KR")} | inactiveSkipped=${ntsSkippedInactive.toLocaleString("ko-KR")} | dbSize=${dbMb.toFixed(1)}/${MAX_DB_MB} MB`
        );
        nextDbCheckAt += 5000;
        if (dbMb >= MAX_DB_MB) {
          console.warn(`[Stage 4] DB size cap reached (${dbMb.toFixed(1)} >= ${MAX_DB_MB} MB). Stopping cleanly!`);
          stoppedByDbCap = true;
          activeBuffer.length = 0;
          return;
        }
      }
    }
  };

  for (let i = 0; i < candidates.length && insertedCount < TARGET_NEW && !stoppedByDbCap; i += NTS_GROUP_SIZE) {
    const group = candidates.slice(i, i + NTS_GROUP_SIZE);
    const subBatches: ScoredCandidate[][] = [];
    for (let j = 0; j < group.length; j += 100) {
      subBatches.push(group.slice(j, j + 100));
    }

    const ntsResults = await runWithConcurrency(subBatches, 8, async (sub) => {
      await sleep(50);
      return fetchNtsBatch(sub.map((x) => x.corp.bNo));
    });

    const ntsMap = new Map<string, NtsStatusItem>();
    for (const arr of ntsResults) {
      for (const item of arr) {
        const clean = String(item.b_no || "").replace(/[^0-9]/g, "");
        if (clean) ntsMap.set(clean, item);
      }
    }

    ntsChecked += group.length;
    for (const sc of group) {
      const nts = ntsMap.get(sc.corp.bNo);
      if (nts && nts.b_stt_cd === "01") {
        ntsActive++;
        activeBuffer.push({ sc, nts });
      } else {
        ntsSkippedInactive++;
      }
    }

    await flushActiveBuffer(false);
  }

  if (!stoppedByDbCap && insertedCount < TARGET_NEW) {
    await flushActiveBuffer(true);
  }

  fs.writeFileSync(TOP_INGESTED_BNOS_PATH, JSON.stringify(topIngestedBNos), "utf8");
  if (!INCLUDE_TIER_B && topIngestedBNos.length > 0) {
    fs.writeFileSync(TOP_TIERA_BNOS_PATH, JSON.stringify(topIngestedBNos), "utf8");
  }
  return {
    candidatesTotal: candidates.length,
    tierATotal,
    ntsChecked,
    ntsActive,
    ntsSkippedInactive,
    insertedCount,
    historyRowsInserted,
    stoppedByDbCap,
    samples,
  };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const startedAt = Date.now();
  const initialDbMb = await getCurrentDbSizeMb();
  console.log("=== MAUMDATA BULK FSC CORPORATION INGESTION ===");
  console.log({
    initialDbMb: Number(initialDbMb.toFixed(1)),
    maxDbMb: MAX_DB_MB,
    targetNew: TARGET_NEW,
    skipExistingEnrich: SKIP_EXISTING_ENRICH,
    refreshCache: REFRESH_CACHE,
    includeTierB: INCLUDE_TIER_B,
  });

  const stage1 = await runStage1FinCache();
  const stage2 = await runStage2ExistingFinEnrich(stage1.finMap);
  const stage3 = await runStage3OutlineScan();

  if (ONLY_STAGE_1_3) {
    console.log("[DONE] --cache-only specified. Exiting after Stage 1~3.");
    await pool.end();
    return;
  }

  const stage3bEnriched = await enrichExistingFromOutline(stage3.outlineMap);
  const stage4 = await runStage4Ingest(stage3.outlineMap, stage1.finMap);

  const finalDbMb = await getCurrentDbSizeMb();
  const report = {
    finishedAt: new Date().toISOString(),
    durationSec: Math.round((Date.now() - startedAt) / 1000),
    initialDbMb: Number(initialDbMb.toFixed(1)),
    finalDbMb: Number(finalDbMb.toFixed(1)),
    stage1: {
      uniqueCrnos: Object.keys(stage1.finMap).length,
      fetchedPages: stage1.fetchedPages,
      quotaHit: stage1.quotaHit,
    },
    stage2,
    stage3: {
      uniqueValidCorps: stage3.outlineMap.size,
      scannedPages: stage3.scannedPages,
      totalPages: stage3.totalPages,
      quotaHit: stage3.quotaHit,
      existingRichEnriched: stage3bEnriched,
    },
    stage4,
  };

  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), "utf8");
  console.log("\n=== FINAL REPORT ===");
  console.log(JSON.stringify(report, null, 2));

  await pool.end();
}

main().catch(async (err) => {
  console.error("[FATAL]", err);
  await pool.end().catch(() => {});
  process.exit(1);
});
