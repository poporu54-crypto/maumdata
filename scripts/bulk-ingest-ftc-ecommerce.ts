import fs from "fs";
import path from "path";
import { Pool } from "pg";
import { validateBizrNo } from "../src/lib/bizValidation";
import {
  decodeFtcGoodsType,
  decodeFtcSellType,
  normalizeFtcModifiedDate,
  parseFtcDomains,
} from "../src/lib/ftcApi";
import {
  resolveRegionHubSlug,
  resolveIndustryHubSlug,
} from "../src/lib/directoryConfig";

// ---------------------------------------------------------------------------
// 1. 환경변수 수동 로드 (.env.local 우선, 비밀키 평문 출력 절대 금지)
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

const DATA_PORTAL_KEY = (process.env.DATA_PORTAL_SERVICE_KEY || "").trim();
const FTC_SERVICE_KEY = (process.env.FTC_SERVICE_KEY || DATA_PORTAL_KEY).trim();
const DATABASE_URL = (process.env.DATABASE_URL || process.env.POSTGRES_URL || "").trim();

if (!FTC_SERVICE_KEY) {
  console.error("[ABORT] FTC_SERVICE_KEY / DATA_PORTAL_SERVICE_KEY missing.");
  process.exit(1);
}
if (!DATA_PORTAL_KEY) {
  console.error("[ABORT] DATA_PORTAL_SERVICE_KEY missing (needed for NTS batch verification).");
  process.exit(1);
}
if (!DATABASE_URL) {
  console.error("[ABORT] DATABASE_URL missing.");
  process.exit(1);
}

// ---------------------------------------------------------------------------
// 2. CLI 옵션
// ---------------------------------------------------------------------------
function getNumArg(name: string, fallback: number): number {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (!found) return fallback;
  const v = Number(found.split("=")[1]);
  return Number.isFinite(v) && v >= 0 ? v : fallback;
}

const MAX_DB_MB = getNumArg("max-db-mb", 2500);
const TARGET_NEW = Math.floor(getNumArg("target-new", 300000));
const REFRESH_CACHE = process.argv.includes("--refresh-cache");
const SKIP_EXISTING_ENRICH = process.argv.includes("--skip-existing-enrich");

const SCRATCH_DIR = path.join(process.cwd(), "scratch");
const FTC_CACHE_PATH = path.join(SCRATCH_DIR, "ftc_active_cache.json");
const FTC_PROGRESS_PATH = path.join(SCRATCH_DIR, "ftc_scan_progress.json");
const FTC_TOP_BNOS_PATH = path.join(SCRATCH_DIR, "bulk_ingested_ftc_top_bnos.json");
const FTC_REPORT_PATH = path.join(SCRATCH_DIR, "bulk_ingest_ftc_last_report.json");

const FTC_V4_BASE = "https://apis.data.go.kr/1130000/MllBsDtl_4Service/getMllBsInfoDetail_4";
const PAPER_COMPANY_RE =
  /(기업인수목적|유동화|제[일이기삼사오육칠팔구십백0-9]+차|스팩|SPAC|SAMPO FUND|자산관리유한|프로젝트금융투자)/i;
const PLATFORM_DOMAIN_RE =
  /(smartstore\.naver|blog\.naver|instagram\.com|coupang\.com|gmarket|auction\.co\.kr|11st\.co\.kr|interpark|tmon\.co\.kr|wemakeprice|kakaostory|idus\.com|a-bly\.com|ably\.|zigzag\.kr|brandi\.co\.kr|cafe\.naver|band\.us|youtube\.com|pf\.kakao|storefarm|shopping\.naver|smartstore|naver\.me|kakao\.com|tistory\.com|linktr\.ee|facebook\.com|tiktok\.com|mods\.kr|modoo\.at|m\.site\.naver|bunjang|daangn)/i;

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
  if (
    !s ||
    s === "N/A" ||
    s === "NULL" ||
    s === "null" ||
    s === "-" ||
    s === "없음" ||
    s === "해당없음"
  ) {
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

function isCorporateBizNo(bNo: string): boolean {
  if (bNo.length !== 10) return false;
  const mid = Number(bNo.slice(3, 5));
  return mid >= 81 && mid <= 88;
}

function classifyDomain(rawDom: string): {
  domain: string;
  hasAnyDomain: boolean;
  hasCustomDomain: boolean;
} {
  const domains = parseFtcDomains(rawDom);
  const firstValid = domains.find((d) => d.includes(".") && d.length >= 4) || "";
  if (!firstValid) {
    return { domain: "", hasAnyDomain: false, hasCustomDomain: false };
  }
  const customFirst = domains.find(
    (d) => d.includes(".") && d.length >= 4 && !PLATFORM_DOMAIN_RE.test(d.toLowerCase())
  );
  if (customFirst) {
    return { domain: customFirst, hasAnyDomain: true, hasCustomDomain: true };
  }
  return { domain: firstValid, hasAnyDomain: true, hasCustomDomain: false };
}

async function getCurrentDbSizeMb(): Promise<number> {
  const res = await pool.query(`SELECT pg_database_size(current_database())::bigint AS bytes`);
  return Number(res.rows[0]?.bytes || 0) / (1024 * 1024);
}

class QuotaExceededError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "QuotaExceededError";
  }
}

function isStorageLimitError(err: unknown): boolean {
  const code = String((err as any)?.code || "");
  const msg = String((err as any)?.message || err || "").toLowerCase();
  return (
    code === "53100" ||
    msg.includes("disk full") ||
    msg.includes("quota") ||
    msg.includes("storage limit") ||
    msg.includes("exceeded")
  );
}

async function fetchJsonWithRetry(url: string, timeoutMs = 15000, maxRetries = 3): Promise<any> {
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
          throw new QuotaExceededError(`XML quota error: ${text.slice(0, 140)}`);
        }
        throw new Error(`XML error: ${text.slice(0, 140)}`);
      }
      const parsed = JSON.parse(text);
      const rc = String(parsed?.resultCode ?? parsed?.response?.header?.resultCode ?? "").trim();
      if (rc === "22") {
        throw new QuotaExceededError(`JSON quota error resultCode=22`);
      }
      return parsed;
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

interface CompactFtc {
  bNo: string;
  cmpNm: string;
  rprsNm: string;
  repAddr: string;
  rcptDt: string; // YYYYMMDD
  telNo: string;
  zipCd: string;
  domain: string;
  hasAnyDomain: boolean;
  hasCustomDomain: boolean;
  mailOrderNo: string;
  declareOrg: string;
  goodsType: string;
  sellType: string;
  repEmail: string;
  ftcChangeHistory: string;
  ftcModifiedDate: string;
  isCorp: boolean;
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
// Stage 1: FTC MllBsDtl_4Service 전수 스캔 (numOfRows=1000, ~2,803p)
// ---------------------------------------------------------------------------
function mergeFtcIntoMap(
  map: Map<string, CompactFtc>,
  existingDbSet: Set<string>,
  item: any
): void {
  const bNo = cleanStr(item.brno).replace(/[^0-9]/g, "");
  if (bNo.length !== 10 || !validateBizrNo(bNo)) return;

  const opStatus = cleanStr(item.operSttusCdNm);
  const regStatus = cleanStr(item.bzmnRgsSttusSeNm);
  if (opStatus !== "정상영업") return;
  if (regStatus.includes("폐업") || regStatus.includes("휴업")) return;

  const cmpNm = cleanStr(item.bzmnNm);
  if (cmpNm.length < 2 || PAPER_COMPANY_RE.test(cmpNm)) return;

  const repAddr = cleanStr(item.lctnRnAddr) || cleanStr(item.lctnAddr);
  if (repAddr.length < 4) return;

  const isCorp = cleanStr(item.corpYnNm) === "법인" || isCorporateBizNo(bNo);
  const domInfo = classifyDomain(cleanStr(item.domnCn));
  const goodsType =
    decodeFtcGoodsType(item.ntslPrdlstCn) || decodeFtcGoodsType(item.trtmntPrdlstNm);
  const sellType =
    decodeFtcSellType(item.ntslMthdCn) || decodeFtcSellType(item.ntslMthdNm);
  const telNo = cleanStr(item.telno);
  const isExisting = existingDbSet.has(bNo);

  // 저장 대상 선별: 기존 DB 매칭 전량 OR 법인 OR 자체 브랜드 도메인 OR (도메인+취급품목+전화 완비)
  const qualifies =
    isExisting ||
    isCorp ||
    domInfo.hasCustomDomain ||
    (domInfo.hasAnyDomain && Boolean(goodsType) && Boolean(telNo));
  if (!qualifies) return;

  const rcptDtRaw = cleanStr(item.dclrDate).replace(/[^0-9]/g, "");
  const rcptDt = rcptDtRaw.length === 8 ? rcptDtRaw : "";
  const ftcModifiedDate = normalizeFtcModifiedDate(item.opnMdfcnDt);

  const incoming: CompactFtc = {
    bNo,
    cmpNm,
    rprsNm: cleanStr(item.rprsvNm) || "-",
    repAddr,
    rcptDt,
    telNo,
    zipCd: cleanStr(item.lctnRnOzip),
    domain: domInfo.domain,
    hasAnyDomain: domInfo.hasAnyDomain,
    hasCustomDomain: domInfo.hasCustomDomain,
    mailOrderNo: cleanStr(item.prmmiMnno),
    declareOrg: cleanStr(item.dclrInstNm),
    goodsType,
    sellType,
    repEmail: cleanStr(item.rprsvEmladr),
    ftcChangeHistory: cleanStr(item.chgCn),
    ftcModifiedDate,
    isCorp,
  };

  const prev = map.get(bNo);
  if (!prev) {
    map.set(bNo, incoming);
    return;
  }

  // 최신 신고/수정일 행을 기본으로, 도메인은 자체 브랜드 도메인 > 플랫폼 도메인 > 공란 우선
  const incomingKey = `${incoming.ftcModifiedDate || ""}|${incoming.rcptDt || ""}`;
  const prevKey = `${prev.ftcModifiedDate || ""}|${prev.rcptDt || ""}`;
  const primary = incomingKey >= prevKey ? incoming : prev;
  const secondary = primary === incoming ? prev : incoming;

  let bestDomain = primary.domain;
  let bestHasAny = primary.hasAnyDomain;
  let bestHasCustom = primary.hasCustomDomain;
  if (!primary.hasCustomDomain && secondary.hasCustomDomain) {
    bestDomain = secondary.domain;
    bestHasAny = true;
    bestHasCustom = true;
  } else if (!primary.hasAnyDomain && secondary.hasAnyDomain) {
    bestDomain = secondary.domain;
    bestHasAny = true;
    bestHasCustom = secondary.hasCustomDomain;
  }

  map.set(bNo, {
    ...primary,
    rprsNm: primary.rprsNm !== "-" ? primary.rprsNm : secondary.rprsNm,
    rcptDt: primary.rcptDt || secondary.rcptDt,
    telNo: primary.telNo || secondary.telNo,
    zipCd: primary.zipCd || secondary.zipCd,
    domain: bestDomain,
    hasAnyDomain: bestHasAny,
    hasCustomDomain: bestHasCustom,
    mailOrderNo: primary.mailOrderNo || secondary.mailOrderNo,
    declareOrg: primary.declareOrg || secondary.declareOrg,
    goodsType: primary.goodsType || secondary.goodsType,
    sellType: primary.sellType || secondary.sellType,
    repEmail: primary.repEmail || secondary.repEmail,
    ftcChangeHistory: primary.ftcChangeHistory || secondary.ftcChangeHistory,
    ftcModifiedDate: primary.ftcModifiedDate || secondary.ftcModifiedDate,
    isCorp: primary.isCorp || secondary.isCorp,
  });
}

async function runStage1FtcScan(existingDbSet: Set<string>): Promise<{
  ftcMap: Map<string, CompactFtc>;
  totalPages: number;
  scannedPages: number;
  quotaHit: boolean;
}> {
  if (!fs.existsSync(SCRATCH_DIR)) fs.mkdirSync(SCRATCH_DIR, { recursive: true });

  if (!REFRESH_CACHE && fs.existsSync(FTC_CACHE_PATH) && fs.existsSync(FTC_PROGRESS_PATH)) {
    try {
      const prog = JSON.parse(fs.readFileSync(FTC_PROGRESS_PATH, "utf8"));
      if (prog.completed) {
        console.log(`[Stage 1] Reusing complete FTC cache: ${FTC_CACHE_PATH}`);
        const arr = JSON.parse(fs.readFileSync(FTC_CACHE_PATH, "utf8")) as CompactFtc[];
        const map = new Map<string, CompactFtc>();
        for (const c of arr) map.set(c.bNo, c);
        console.log(`[Stage 1] Loaded ${map.size.toLocaleString("ko-KR")} qualified active FTC sellers.`);
        return { ftcMap: map, totalPages: prog.totalPages || 0, scannedPages: prog.lastPage || 0, quotaHit: false };
      }
    } catch {
      // fall through to rescan/resume
    }
  }

  const ftcMap = new Map<string, CompactFtc>();
  let startPage = 1;
  if (!REFRESH_CACHE && fs.existsSync(FTC_CACHE_PATH) && fs.existsSync(FTC_PROGRESS_PATH)) {
    try {
      const prog = JSON.parse(fs.readFileSync(FTC_PROGRESS_PATH, "utf8"));
      const arr = JSON.parse(fs.readFileSync(FTC_CACHE_PATH, "utf8")) as CompactFtc[];
      for (const c of arr) ftcMap.set(c.bNo, c);
      if (Number(prog.lastPage) >= 1) startPage = Number(prog.lastPage) + 1;
      console.log(`[Stage 1] Resuming FTC scan from page ${startPage} (cached=${ftcMap.size.toLocaleString("ko-KR")})`);
    } catch {
      ftcMap.clear();
      startPage = 1;
    }
  }

  const firstUrl = `${FTC_V4_BASE}?serviceKey=${FTC_SERVICE_KEY}&pageNo=1&numOfRows=1000&resultType=json`;
  const firstJson = await fetchJsonWithRetry(firstUrl, 18000, 3);
  const totalCount = Number(firstJson?.totalCount ?? firstJson?.response?.body?.totalCount ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalCount / 1000));

  if (startPage === 1) {
    const items = firstJson?.items ?? firstJson?.response?.body?.items?.item ?? [];
    const list = Array.isArray(items) ? items : items ? [items] : [];
    for (const item of list) mergeFtcIntoMap(ftcMap, existingDbSet, item);
    startPage = 2;
  }

  console.log(
    `[Stage 1] Scanning FTC v4 pages ${startPage}..${totalPages} (totalCount=${totalCount.toLocaleString("ko-KR")}, numOfRows=1000)...`
  );

  let quotaHit = false;
  let scannedPages = startPage - 1;
  let failCount = 0;

  const CHUNK_PAGES = 200;
  for (let blockStart = startPage; blockStart <= totalPages; blockStart += CHUNK_PAGES) {
    if (quotaHit) break;
    const blockEnd = Math.min(totalPages, blockStart + CHUNK_PAGES - 1);
    const pages: number[] = [];
    for (let p = blockStart; p <= blockEnd; p++) pages.push(p);

    await runWithConcurrency(pages, 6, async (pageNo) => {
      if (quotaHit) return;
      await sleep(60);
      const url = `${FTC_V4_BASE}?serviceKey=${FTC_SERVICE_KEY}&pageNo=${pageNo}&numOfRows=1000&resultType=json`;
      try {
        const j = await fetchJsonWithRetry(url, 20000, 3);
        const items = j?.items ?? j?.response?.body?.items?.item ?? [];
        const list = Array.isArray(items) ? items : items ? [items] : [];
        for (const item of list) mergeFtcIntoMap(ftcMap, existingDbSet, item);
      } catch (err) {
        if (err instanceof QuotaExceededError) {
          console.warn(`[Stage 1] Quota exceeded at page=${pageNo}: ${err.message}`);
          quotaHit = true;
        } else {
          failCount++;
          if (failCount <= 10) {
            console.warn(`[Stage 1] Page ${pageNo} failed:`, err instanceof Error ? err.message : err);
          }
        }
      }
    });

    scannedPages = quotaHit ? blockStart - 1 : blockEnd;
    console.log(
      `[Stage 1] Checkpoint page ${blockEnd}/${totalPages} | qualified=${ftcMap.size.toLocaleString("ko-KR")} | fails=${failCount} | quotaHit=${quotaHit}`
    );
    fs.writeFileSync(FTC_CACHE_PATH, JSON.stringify(Array.from(ftcMap.values())), "utf8");
    fs.writeFileSync(
      FTC_PROGRESS_PATH,
      JSON.stringify({
        lastPage: scannedPages,
        totalPages,
        completed: !quotaHit && blockEnd >= totalPages,
        updatedAt: new Date().toISOString(),
      }),
      "utf8"
    );
  }

  return { ftcMap, totalPages, scannedPages, quotaHit };
}

// ---------------------------------------------------------------------------
// Stage 2: 기존 40만 DB 기업 FTC 정보 일괄 보강 (0행 증가)
// ---------------------------------------------------------------------------
async function runStage2ExistingEnrich(
  ftcMap: Map<string, CompactFtc>,
  existingDbSet: Set<string>
): Promise<number> {
  if (SKIP_EXISTING_ENRICH) {
    console.log("[Stage 2] Skipped (--skip-existing-enrich).");
    return 0;
  }

  const matched: CompactFtc[] = [];
  for (const c of ftcMap.values()) {
    if (existingDbSet.has(c.bNo)) matched.push(c);
  }

  console.log(`[Stage 2] Enriching ${matched.length.toLocaleString("ko-KR")} existing DB businesses with FTC data...`);
  const CHUNK = 500;
  for (let i = 0; i < matched.length; i += CHUNK) {
    const chunk = matched.slice(i, i + CHUNK);
    await pool.query(
      `UPDATE public.businesses AS b
       SET mail_order_no = COALESCE(NULLIF(u.mo_no, ''), b.mail_order_no),
           declare_org = COALESCE(NULLIF(u.decl_org, ''), b.declare_org),
           goods_type = COALESCE(NULLIF(u.goods, ''), b.goods_type),
           sell_type = COALESCE(NULLIF(u.sell, ''), b.sell_type),
           rep_email = COALESCE(NULLIF(u.email, ''), b.rep_email),
           ftc_change_history = COALESCE(NULLIF(u.chg, ''), b.ftc_change_history),
           ftc_modified_date = COALESCE(NULLIF(u.mod_dt, ''), b.ftc_modified_date),
           homepage = CASE
             WHEN COALESCE(TRIM(b.homepage), '') IN ('', '-') AND u.dom <> '' THEN u.dom
             ELSE b.homepage
           END,
           tel_no = CASE
             WHEN COALESCE(TRIM(b.phone_override), '') <> '' THEN b.phone_override
             WHEN COALESCE(TRIM(b.tel_no), '') IN ('', '-') AND u.tel <> '' THEN u.tel
             ELSE b.tel_no
           END,
           enp_tlno = CASE
             WHEN COALESCE(TRIM(b.phone_override), '') <> '' THEN b.phone_override
             WHEN COALESCE(TRIM(b.enp_tlno), '') IN ('', '-') AND u.tel <> '' THEN u.tel
             ELSE b.enp_tlno
           END,
           zip_cd = CASE
             WHEN COALESCE(TRIM(b.zip_cd), '') IN ('', '-') AND u.zip <> '' THEN u.zip
             ELSE b.zip_cd
           END
       FROM UNNEST(
         $1::varchar[], $2::varchar[], $3::varchar[], $4::varchar[], $5::varchar[],
         $6::varchar[], $7::text[], $8::varchar[], $9::varchar[], $10::varchar[], $11::varchar[]
       ) AS u(b_no, mo_no, decl_org, goods, sell, email, chg, mod_dt, dom, tel, zip)
       WHERE b.b_no = u.b_no`,
      [
        chunk.map((c) => c.bNo),
        chunk.map((c) => trunc(c.mailOrderNo, 100)),
        chunk.map((c) => trunc(c.declareOrg, 255)),
        chunk.map((c) => trunc(c.goodsType, 255)),
        chunk.map((c) => trunc(c.sellType, 255)),
        chunk.map((c) => trunc(c.repEmail, 255)),
        chunk.map((c) => c.ftcChangeHistory || ""),
        chunk.map((c) => trunc(c.ftcModifiedDate, 20)),
        chunk.map((c) => trunc(c.domain, 255)),
        chunk.map((c) => trunc(c.telNo, 50)),
        chunk.map((c) => trunc(c.zipCd, 10)),
      ]
    );
    if ((i + CHUNK) % 10000 === 0 || i + CHUNK >= matched.length) {
      console.log(`[Stage 2] Progress ${Math.min(i + CHUNK, matched.length).toLocaleString("ko-KR")}/${matched.length.toLocaleString("ko-KR")}`);
    }
  }
  return matched.length;
}

// ---------------------------------------------------------------------------
// Stage 3: 신규 알짜 통신판매사업자 국세청 실시간 검증(01) + 고속 UNNEST 적재
// ---------------------------------------------------------------------------
async function fetchNtsBatch(bNos: string[]): Promise<NtsStatusItem[]> {
  const url = `https://api.odcloud.kr/api/nts-businessman/v1/status?serviceKey=${DATA_PORTAL_KEY}`;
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
    } catch {
      await sleep(300 * Math.pow(2, attempt));
    } finally {
      clearTimeout(timer);
    }
  }
  return [];
}

async function runStage3Ingest(
  ftcMap: Map<string, CompactFtc>,
  existingDbSet: Set<string>,
  invalidDbSet: Set<string>
) {
  interface ScoredFtc {
    c: CompactFtc;
    score: number;
  }

  const candidates: ScoredFtc[] = [];
  for (const c of ftcMap.values()) {
    if (existingDbSet.has(c.bNo) || invalidDbSet.has(c.bNo)) continue;
    let score = 0;
    if (c.isCorp) score += 300;
    if (c.hasCustomDomain && c.goodsType) score += 200;
    else if (c.hasCustomDomain) score += 150;
    else if (c.hasAnyDomain && c.goodsType && c.telNo) score += 100;
    if (c.mailOrderNo) score += 30;
    if (c.telNo) score += 20;
    if (c.repEmail) score += 15;
    if (c.zipCd) score += 5;
    if (c.rcptDt.length === 8) {
      const yr = Number(c.rcptDt.slice(0, 4));
      if (yr >= 2020) score += Math.min(25, (yr - 2019) * 3);
    }
    candidates.push({ c, score });
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.c.rcptDt.localeCompare(a.c.rcptDt);
  });

  const corpCnt = candidates.filter((x) => x.c.isCorp).length;
  const customDomCnt = candidates.filter((x) => x.c.hasCustomDomain).length;
  console.log(
    `[Stage 3] New FTC candidates=${candidates.length.toLocaleString("ko-KR")} (corp=${corpCnt.toLocaleString("ko-KR")}, customDomain=${customDomCnt.toLocaleString("ko-KR")}), targetNew=${TARGET_NEW.toLocaleString("ko-KR")}, maxDbMb=${MAX_DB_MB}`
  );

  let ntsChecked = 0;
  let ntsActive = 0;
  let ntsSkippedInactive = 0;
  let insertedCount = 0;
  let timelineInserted = 0;
  let stoppedByDbCap = false;
  let nextDbCheckAt = 5000;
  const topBNos: string[] = [];
  const samples: Array<{ bNo: string; name: string; isCorp: boolean; domain: string; goodsType: string; rcptDt: string }> = [];

  const startDbMb = await getCurrentDbSizeMb();
  console.log(`[Stage 3] Starting DB size: ${startDbMb.toFixed(1)} MB / cap ${MAX_DB_MB} MB`);
  if (startDbMb >= MAX_DB_MB) {
    return {
      candidatesTotal: candidates.length,
      corpCandidates: corpCnt,
      customDomainCandidates: customDomCnt,
      ntsChecked,
      ntsActive,
      ntsSkippedInactive,
      insertedCount,
      timelineInserted,
      stoppedByDbCap: true,
      samples,
    };
  }

  const activeBuffer: Array<{ c: CompactFtc; nts: NtsStatusItem }> = [];

  const flushBuffer = async (force = false) => {
    while (activeBuffer.length >= 500 || (force && activeBuffer.length > 0)) {
      const remaining = TARGET_NEW - insertedCount;
      if (remaining <= 0) {
        activeBuffer.length = 0;
        return;
      }
      const batch = activeBuffer.splice(0, Math.min(500, remaining));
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
        const description: string[] = [];
        const is_sme: string[] = [];
        const homepage: string[] = [];
        const main_biz: string[] = [];
        const enp_tlno: string[] = [];
        const enp_pncd: string[] = [];
        const mail_order_no: string[] = [];
        const declare_org: string[] = [];
        const goods_type: string[] = [];
        const sell_type: string[] = [];
        const rep_email: string[] = [];
        const zip_cd: string[] = [];
        const tel_no: string[] = [];
        const tax_type: string[] = [];
        const tax_type_cd: string[] = [];
        const b_stt: string[] = [];
        const b_stt_cd: string[] = [];
        const region_hub_slug: Array<string | null> = [];
        const industry_hub_slug: Array<string | null> = [];
        const rbf_tax_type: Array<string | null> = [];
        const tax_type_change_dt: Array<string | null> = [];
        const nts_close_date: Array<string | null> = [];
        const ftc_change_history: Array<string | null> = [];
        const ftc_modified_date: Array<string | null> = [];

        const tlBNo: string[] = [];
        const tlDate: string[] = [];
        const tlTitle: string[] = [];
        const tlDesc: string[] = [];

        for (const { c, nts } of batch) {
          const safeName = trunc(c.cmpNm, 255);
          const safeStartDt = c.rcptDt.length === 8 ? c.rcptDt : "-";
          const sectorLabel = "전자상거래 소매업 (통신판매업)";
          const mainBizLabel = c.goodsType ? `전자상거래 (${c.goodsType})` : "전자상거래업";
          const rcptFmt =
            c.rcptDt.length === 8
              ? c.rcptDt.replace(/(\d{4})(\d{2})(\d{2})/, "$1년 $2월 $3일")
              : "";
          const descText = rcptFmt
            ? `공정거래위원회에 정식 등록된 통신판매사업자(${safeName})입니다. 신고일자: ${rcptFmt}.`
            : `공정거래위원회에 정식 등록된 정상영업 통신판매사업자(${safeName})입니다.`;

          b_no.push(c.bNo);
          b_nm.push(safeName);
          p_nm.push(trunc(c.rprsNm || "-", 255));
          start_dt.push(trunc(safeStartDt, 8));
          b_adr.push(c.repAddr);
          b_sector.push(sectorLabel);
          b_type.push(c.isCorp ? "법인사업자 (통신판매업)" : "소상공인 (통신판매업자)");
          description.push(descText);
          is_sme.push(c.isCorp ? "일반기업" : "소상공인");
          homepage.push(trunc(c.domain || "-", 255));
          main_biz.push(trunc(mainBizLabel, 255));
          enp_tlno.push(trunc(c.telNo, 50));
          enp_pncd.push(trunc(c.zipCd, 10));
          mail_order_no.push(trunc(c.mailOrderNo, 100));
          declare_org.push(trunc(c.declareOrg, 255));
          goods_type.push(trunc(c.goodsType, 255));
          sell_type.push(trunc(c.sellType, 255));
          rep_email.push(trunc(c.repEmail, 255));
          zip_cd.push(trunc(c.zipCd, 10));
          tel_no.push(trunc(c.telNo, 50));
          tax_type.push(nts.tax_type || "부가가치세 일반과세자");
          tax_type_cd.push(trunc(nts.tax_type_cd || "01", 10));
          b_stt.push(trunc(nts.b_stt || "계속사업자", 50));
          b_stt_cd.push(trunc(nts.b_stt_cd || "01", 10));
          region_hub_slug.push(truncNull(resolveRegionHubSlug(c.repAddr), 48));
          industry_hub_slug.push(
            truncNull(resolveIndustryHubSlug(sectorLabel, mainBizLabel, safeName), 48)
          );
          rbf_tax_type.push(truncNull(cleanStr(nts.rbf_tax_type), 120));
          tax_type_change_dt.push(truncNull(cleanStr(nts.tax_type_change_dt), 20));
          nts_close_date.push(truncNull(cleanStr(nts.end_dt), 20));
          ftc_change_history.push(c.ftcChangeHistory || null);
          ftc_modified_date.push(truncNull(c.ftcModifiedDate, 20));

          if (c.rcptDt.length === 8) {
            tlBNo.push(c.bNo);
            tlDate.push(c.rcptDt);
            tlTitle.push("통신판매업 신고");
            tlDesc.push(`${safeName} ${c.declareOrg || "지자체"} 통신판매업 신고 (${c.mailOrderNo || "등록"})`);
          }
        }

        await client.query(
          `INSERT INTO public.businesses (
             b_no, b_nm, p_nm, start_dt, b_adr, b_sector, b_type,
             description, credit_rating, industry_rank, is_sme, listing_status, homepage, main_biz,
             is_audited, nps_sbscrb_nmps, nps_linked, enp_tlno, enp_pncd, data_source,
             mail_order_no, declare_org, goods_type, sell_type, close_date, rep_email, zip_cd,
             new_acqs_nmps, loss_sbscrb_nmps, tel_no, brand_name,
             nts_last_sync_at, tax_type, tax_type_cd, b_stt, b_stt_cd, nps_chrg_amt,
             region_hub_slug, industry_hub_slug,
             rbf_tax_type, tax_type_change_dt, nts_close_date,
             ftc_change_history, ftc_modified_date, has_disclosures
           )
           SELECT
             u.b_no, u.b_nm, u.p_nm, u.start_dt, u.b_adr, u.b_sector, u.b_type,
             u.description, '-', '-', u.is_sme, '비상장', u.homepage, u.main_biz,
             false, 0, false, u.enp_tlno, u.enp_pncd, 'public',
             u.mail_order_no, u.declare_org, u.goods_type, u.sell_type, '', u.rep_email, u.zip_cd,
             0, 0, u.tel_no, '',
             NOW(), u.tax_type, u.tax_type_cd, u.b_stt, u.b_stt_cd, 0,
             u.region_hub_slug, u.industry_hub_slug,
             u.rbf_tax_type, u.tax_type_change_dt, u.nts_close_date,
             u.ftc_change_history, u.ftc_modified_date, false
           FROM UNNEST(
             $1::varchar[], $2::varchar[], $3::varchar[], $4::varchar[], $5::text[],
             $6::varchar[], $7::varchar[], $8::text[], $9::varchar[], $10::varchar[],
             $11::varchar[], $12::varchar[], $13::varchar[],
             $14::varchar[], $15::varchar[], $16::varchar[], $17::varchar[], $18::varchar[],
             $19::varchar[], $20::varchar[],
             $21::text[], $22::varchar[], $23::varchar[], $24::varchar[],
             $25::varchar[], $26::varchar[],
             $27::varchar[], $28::varchar[], $29::varchar[],
             $30::text[], $31::varchar[]
           ) AS u(
             b_no, b_nm, p_nm, start_dt, b_adr,
             b_sector, b_type, description, is_sme, homepage,
             main_biz, enp_tlno, enp_pncd,
             mail_order_no, declare_org, goods_type, sell_type, rep_email,
             zip_cd, tel_no,
             tax_type, tax_type_cd, b_stt, b_stt_cd,
             region_hub_slug, industry_hub_slug,
             rbf_tax_type, tax_type_change_dt, nts_close_date,
             ftc_change_history, ftc_modified_date
           )
           ON CONFLICT (b_no) DO NOTHING`,
          [
            b_no, b_nm, p_nm, start_dt, b_adr,
            b_sector, b_type, description, is_sme, homepage,
            main_biz, enp_tlno, enp_pncd,
            mail_order_no, declare_org, goods_type, sell_type, rep_email,
            zip_cd, tel_no,
            tax_type, tax_type_cd, b_stt, b_stt_cd,
            region_hub_slug, industry_hub_slug,
            rbf_tax_type, tax_type_change_dt, nts_close_date,
            ftc_change_history, ftc_modified_date,
          ]
        );

        if (tlBNo.length > 0) {
          await client.query(
            `INSERT INTO public.business_timeline (b_no, event_date, event_title, event_description)
             SELECT * FROM UNNEST($1::varchar[], $2::varchar[], $3::varchar[], $4::text[])
             ON CONFLICT (b_no, event_date, event_title) DO NOTHING`,
            [tlBNo, tlDate, tlTitle, tlDesc]
          );
          timelineInserted += tlBNo.length;
        }

        await client.query("COMMIT");
        insertedCount += batch.length;
        for (const { c } of batch) {
          if (topBNos.length < 5000) topBNos.push(c.bNo);
          if (samples.length < 10) {
            samples.push({
              bNo: c.bNo,
              name: c.cmpNm,
              isCorp: c.isCorp,
              domain: c.domain,
              goodsType: c.goodsType,
              rcptDt: c.rcptDt,
            });
          }
        }
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        const msg = err instanceof Error ? err.message : String(err);
        if (isStorageLimitError(err)) {
          console.warn(`[Stage 3] Postgres storage/quota limit hit (rolled back safely): ${msg}`);
          stoppedByDbCap = true;
          activeBuffer.length = 0;
          return;
        }
        console.error("[Stage 3] Batch insert failed:", msg);
        throw err;
      } finally {
        client.release();
      }

      if (insertedCount >= nextDbCheckAt) {
        const dbMb = await getCurrentDbSizeMb();
        console.log(
          `[Stage 3] Progress: inserted=${insertedCount.toLocaleString("ko-KR")} | ntsChecked=${ntsChecked.toLocaleString("ko-KR")} | inactiveSkipped=${ntsSkippedInactive.toLocaleString("ko-KR")} | dbSize=${dbMb.toFixed(1)}/${MAX_DB_MB} MB`
        );
        nextDbCheckAt += 5000;
        if (dbMb >= MAX_DB_MB) {
          console.warn(`[Stage 3] DB size cap reached (${dbMb.toFixed(1)} >= ${MAX_DB_MB} MB). Stopping cleanly!`);
          stoppedByDbCap = true;
          activeBuffer.length = 0;
          return;
        }
      }
    }
  };

  const NTS_GROUP_SIZE = 800;
  for (let i = 0; i < candidates.length && insertedCount < TARGET_NEW && !stoppedByDbCap; i += NTS_GROUP_SIZE) {
    const group = candidates.slice(i, i + NTS_GROUP_SIZE);
    const subBatches: ScoredFtc[][] = [];
    for (let j = 0; j < group.length; j += 100) {
      subBatches.push(group.slice(j, j + 100));
    }

    const ntsResults = await runWithConcurrency(subBatches, 8, async (sub) => {
      await sleep(50);
      return fetchNtsBatch(sub.map((x) => x.c.bNo));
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
      const nts = ntsMap.get(sc.c.bNo);
      if (nts && nts.b_stt_cd === "01") {
        ntsActive++;
        activeBuffer.push({ c: sc.c, nts });
      } else {
        ntsSkippedInactive++;
      }
    }

    await flushBuffer(false);
  }

  if (!stoppedByDbCap && insertedCount < TARGET_NEW) {
    await flushBuffer(true);
  }

  fs.writeFileSync(FTC_TOP_BNOS_PATH, JSON.stringify(topBNos), "utf8");
  return {
    candidatesTotal: candidates.length,
    corpCandidates: corpCnt,
    customDomainCandidates: customDomCnt,
    ntsChecked,
    ntsActive,
    ntsSkippedInactive,
    insertedCount,
    timelineInserted,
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
  console.log("=== MAUMDATA BULK FTC E-COMMERCE INGESTION (V4) ===");
  console.log({
    initialDbMb: Number(initialDbMb.toFixed(1)),
    maxDbMb: MAX_DB_MB,
    targetNew: TARGET_NEW,
    refreshCache: REFRESH_CACHE,
    skipExistingEnrich: SKIP_EXISTING_ENRICH,
  });

  const [bizRes, invRes] = await Promise.all([
    pool.query(`SELECT b_no FROM public.businesses`),
    pool.query(`SELECT b_no FROM public.invalid_businesses`),
  ]);
  const existingDbSet = new Set<string>(bizRes.rows.map((r) => String(r.b_no)));
  const invalidDbSet = new Set<string>(invRes.rows.map((r) => String(r.b_no)));
  console.log(
    `[Init] Existing DB businesses=${existingDbSet.size.toLocaleString("ko-KR")}, invalid=${invalidDbSet.size.toLocaleString("ko-KR")}`
  );

  const stage1 = await runStage1FtcScan(existingDbSet);
  const existingEnriched = await runStage2ExistingEnrich(stage1.ftcMap, existingDbSet);
  const stage3 = await runStage3Ingest(stage1.ftcMap, existingDbSet, invalidDbSet);

  const finalDbMb = await getCurrentDbSizeMb();
  const report = {
    finishedAt: new Date().toISOString(),
    durationSec: Math.round((Date.now() - startedAt) / 1000),
    initialDbMb: Number(initialDbMb.toFixed(1)),
    finalDbMb: Number(finalDbMb.toFixed(1)),
    stage1: {
      qualifiedCached: stage1.ftcMap.size,
      scannedPages: stage1.scannedPages,
      totalPages: stage1.totalPages,
      quotaHit: stage1.quotaHit,
    },
    stage2: { existingEnriched },
    stage3,
  };

  fs.writeFileSync(FTC_REPORT_PATH, JSON.stringify(report, null, 2), "utf8");
  console.log("\n=== FINAL REPORT ===");
  console.log(JSON.stringify(report, null, 2));
  await pool.end();
}

main().catch(async (err) => {
  console.error("[FATAL]", err);
  await pool.end().catch(() => {});
  process.exit(1);
});
