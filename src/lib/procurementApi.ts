import { query } from "./db";
import { validateBizrNo } from "./bizValidation";

export interface BidNotice {
  bidNtceNo: string;      // 입찰공고번호
  bidNtceOrd: string;     // 입찰공고차수
  bidNtceNm: string;      // 입찰공고명
  dminsttNm: string;      // 수요기관명
  opngDt: string;         // 개찰일시
  bidNtceDt: string;      // 등록일시
  cntrctCnclMthdNm: string;// 계약체결방법 (수의계약, 제한경쟁 등)
  presmptPrce: number;    // 추정가격 (원)
  detailUrl: string;      // 공고상세URL
}

const API_URL_BASE = "https://apis.data.go.kr/1230000/as/ScsbidInfoService";
const G2B_CONTRACT_API_BASE = "https://apis.data.go.kr/1230000/ao/CntrctInfoService";
const G2B_TIMEOUT_MS = 6000;
const G2B_CONTRACT_TIMEOUT_MS = 8000;
const G2B_DETAIL_URL = "https://www.g2b.go.kr";

function getServiceKey(): string {
  return (process.env.DATA_PORTAL_SERVICE_KEY || "").trim();
}

const G2B_OPERATIONS = [
  "getScsbidListSttusServc", // 용역
  "getScsbidListSttusThng",  // 물품
  "getScsbidListSttusCnstwk", // 공사
] as const;

const G2B_CONTRACT_OPERATIONS = [
  { operation: "getCntrctInfoListThng", divLabel: "물품" },
  { operation: "getCntrctInfoListServc", divLabel: "용역" },
  { operation: "getCntrctInfoListCnstwk", divLabel: "공사" },
] as const;

function getKstRecentDateRange(daysBack = 6): { bgnDt: string; endDt: string } {
  const kstOffsetMs = 9 * 60 * 60 * 1000;
  const nowKst = new Date(Date.now() + kstOffsetMs);
  const pastKst = new Date(nowKst.getTime() - Math.min(6, Math.max(1, daysBack)) * 24 * 60 * 60 * 1000);

  const fmt = (d: Date, hhmm: string) => {
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    return `${y}${m}${day}${hhmm}`;
  };

  return {
    bgnDt: fmt(pastKst, "0000"),
    endDt: fmt(nowKst, "2359"),
  };
}

/**
 * 나라장터 낙찰업체명 엄격 정규화:
 * 법인 형태 접미사(`주식회사`, `(주)`, `유한회사` 등)만 제거하고 지점·대리점 괄호 표기(예: `(부산판매점)`)는 보존하여
 * 지역 대리점/설치업체가 본사(예: `삼성전자(주)`)로 오매칭되는 현상을 원천 차단합니다.
 */
function sanitizeCompanyNameForG2b(name: string): string {
  return String(name || "")
    .replace(/주식회사|유한회사|유한책임회사|합자회사|합명회사|사단법인|재단법인/g, "")
    .replace(/[\(（]\s*(?:주|유|합|명|사|재|자)\s*[\)）]/g, "")
    .replace(/[㈜㈲]/g, "")
    .replace(/\s+/g, "")
    .trim()
    .toLowerCase();
}

function isExactG2bCompanyMatch(item: any, cleanBNo: string, targetNmClean: string): boolean {
  const itemBNo = String(item?.bidwinnrBizno || "").replace(/[^0-9]/g, "");
  if (itemBNo.length > 0) {
    return itemBNo.length === 10 && itemBNo === cleanBNo;
  }
  // bidwinnrBizno가 완전히 비어 있는 경우에 한해 정규화 법인명 100% 정확 일치만 허용 (부분일치 includes 금지)
  const itemNmClean = sanitizeCompanyNameForG2b(String(item?.bidwinnrNm || ""));
  return Boolean(targetNmClean && targetNmClean.length >= 2 && itemNmClean === targetNmClean);
}

async function fetchScsbidCategory(
  operation: string,
  bgnDt: string,
  endDt: string,
  numOfRows = 100,
  pageNo = 1
): Promise<{ ok: boolean; items: any[]; totalCount: number }> {
  const serviceKey = getServiceKey();
  if (!serviceKey) return { ok: false, items: [], totalCount: 0 };

  const url = `${API_URL_BASE}/${operation}?serviceKey=${serviceKey}&numOfRows=${numOfRows}&pageNo=${pageNo}&inqryDiv=1&inqryBgnDt=${bgnDt}&inqryEndDt=${endDt}&type=json`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), G2B_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) return { ok: false, items: [], totalCount: 0 };

    const text = await response.text();
    if (text.includes("Forbidden") || (text.includes("<resultCode>") && !text.includes("NORMAL SERVICE"))) {
      return { ok: false, items: [], totalCount: 0 };
    }

    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      return { ok: false, items: [], totalCount: 0 };
    }

    const resultCode = String(json?.response?.header?.resultCode ?? "").trim();
    if (resultCode && resultCode !== "00") {
      console.warn(`[G2B API] ${operation} non-normal resultCode: ${resultCode} ${json?.response?.header?.resultMsg || ""}`);
      return { ok: false, items: [], totalCount: 0 };
    }

    const totalCount = Number(json?.response?.body?.totalCount ?? 0) || 0;
    const items = json?.response?.body?.items?.item ?? json?.response?.body?.items;
    if (Array.isArray(items)) {
      return { ok: true, items, totalCount };
    }
    if (items && typeof items === "object" && Object.keys(items).length > 0) {
      return { ok: true, items: [items], totalCount };
    }
    return { ok: true, items: [], totalCount };
  } catch (err) {
    console.error(`Failed to fetch procurement bids for ${operation} (page ${pageNo}):`, err);
    return { ok: false, items: [], totalCount: 0 };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchScsbidCategoryPages(
  operation: string,
  bgnDt: string,
  endDt: string,
  options: { numOfRows: number; maxPages: number; deadlineMs: number }
): Promise<{ ok: boolean; items: any[] }> {
  const { numOfRows, maxPages, deadlineMs } = options;
  const collected: any[] = [];
  let anyOk = false;

  for (let pageNo = 1; pageNo <= maxPages; pageNo++) {
    if (pageNo > 1 && Date.now() >= deadlineMs) {
      break;
    }
    const res = await fetchScsbidCategory(operation, bgnDt, endDt, numOfRows, pageNo);
    if (!res.ok) {
      if (pageNo === 1) return { ok: false, items: [] };
      break;
    }
    anyOk = true;
    if (res.items.length > 0) {
      collected.push(...res.items);
    }
    if (res.items.length < numOfRows) {
      break;
    }
    if (res.totalCount > 0 && pageNo * numOfRows >= res.totalCount) {
      break;
    }
  }

  return { ok: anyOk, items: collected };
}

async function upsertG2bBidItem(cleanBNo: string, item: any): Promise<boolean> {
  const bidNtceNo = String(item.bidNtceNo || "").trim();
  if (!bidNtceNo) return false;

  const bidNtceOrd = String(item.bidNtceOrd || "00").trim() || "00";
  const bidNtceNm = String(item.bidNtceNm || "").trim();
  const dminsttNm = String(item.dminsttNm || item.dmndInsttNm || item.ntceInsttNm || "").trim();
  const opngDt = String(item.rlOpengDt || item.fnlSucsfDate || item.opengDate || "").trim();
  const bidNtceDt = String(item.fnlSucsfDate || item.rgstDt || item.rlOpengDt || "-").trim();
  const sucsfbidRate = String(item.sucsfbidRate || "").trim();
  const prtcptCnum = String(item.prtcptCnum || "").trim();
  const cntrctCnclMthdNm =
    String(item.cntrctCnclsMthdNm || "").trim() ||
    (sucsfbidRate
      ? `낙찰률 ${sucsfbidRate}%${prtcptCnum ? ` (${prtcptCnum}개사)` : ""}`
      : "나라장터 낙찰");
  const rawAmt = String(item.sucsfbidAmt ?? item.scsbidAmt ?? "0").replace(/[^0-9.-]/g, "");
  const presmptPrce = parseFloat(rawAmt) || 0;

  await query(
    `INSERT INTO business_bids (
      b_no, bid_ntce_no, bid_ntce_ord, bid_ntce_nm, dminstt_nm, opng_dt, bid_ntce_dt, cntrct_cncl_mthd_nm, presmpt_prce, detail_url
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    ON CONFLICT (bid_ntce_no, bid_ntce_ord) DO UPDATE SET
      b_no = EXCLUDED.b_no,
      bid_ntce_nm = EXCLUDED.bid_ntce_nm,
      dminstt_nm = EXCLUDED.dminstt_nm,
      opng_dt = EXCLUDED.opng_dt,
      bid_ntce_dt = EXCLUDED.bid_ntce_dt,
      cntrct_cncl_mthd_nm = EXCLUDED.cntrct_cncl_mthd_nm,
      presmpt_prce = EXCLUDED.presmpt_prce,
      detail_url = EXCLUDED.detail_url`,
    [
      cleanBNo,
      bidNtceNo,
      bidNtceOrd,
      bidNtceNm,
      dminsttNm,
      opngDt,
      bidNtceDt,
      cntrctCnclMthdNm,
      presmptPrce,
      G2B_DETAIL_URL,
    ]
  );

  return true;
}

/**
 * 1. 로컬 DB에서 해당 기업의 낙찰정보를 즉시 로드합니다. (실시간 외부 API 호출 차단)
 */
export async function getRecentBidsByCompany(companyNm: string, bNo: string): Promise<BidNotice[]> {
  const cleanBNo = (bNo || "").replace(/[^0-9]/g, "");
  if (cleanBNo.length !== 10) return [];
  try {
    const res = await query(
      `SELECT bid_ntce_no as "bidNtceNo", 
              bid_ntce_ord as "bidNtceOrd", 
              bid_ntce_nm as "bidNtceNm", 
              dminstt_nm as "dminsttNm", 
              opng_dt as "opngDt", 
              bid_ntce_dt as "bidNtceDt", 
              cntrct_cncl_mthd_nm as "cntrctCnclMthdNm", 
              presmpt_prce as "presmptPrce", 
              detail_url as "detailUrl"
       FROM business_bids
       WHERE b_no = $1
       ORDER BY bid_ntce_dt DESC
       LIMIT 10`,
      [cleanBNo]
    );
    
    return res.rows.map(r => ({
      bidNtceNo: r.bidNtceNo || "",
      bidNtceOrd: r.bidNtceOrd || "00",
      bidNtceNm: r.bidNtceNm || "",
      dminsttNm: r.dminsttNm || "",
      opngDt: r.opngDt || "",
      bidNtceDt: r.bidNtceDt || "",
      cntrctCnclMthdNm: r.cntrctCnclMthdNm || "제한경쟁",
      presmptPrce: parseFloat(r.presmptPrce || "0"),
      detailUrl: r.detailUrl || G2B_DETAIL_URL
    }));
  } catch (err) {
    console.error("Failed to query business bids from DB:", err);
    return [];
  }
}

/**
 * 2. 백그라운드에서 실시간 조달청 나라장터 API(최근 6일 구간)를 연동하여 DB에 캐싱합니다.
 * @returns 3개 업종 중 1개 이상 정상 응답 시 true, API/네트워크 오류 시 false
 */
export async function syncRecentBidsByCompany(companyNm: string, bNo: string): Promise<boolean> {
  const cleanCompanyNm = (companyNm || "").trim();
  const cleanBNo = (bNo || "").replace(/[^0-9]/g, "");

  if (cleanBNo.length !== 10 || !getServiceKey()) return false;

  const { bgnDt, endDt } = getKstRecentDateRange(6);

  try {
    const results = await Promise.all(
      G2B_OPERATIONS.map((op) => fetchScsbidCategory(op, bgnDt, endDt, 100))
    );

    const anySucceeded = results.some((r) => r.ok);
    if (!anySucceeded) return false;

    const combinedList = results.flatMap((r) => r.items);
    const targetNmClean = sanitizeCompanyNameForG2b(cleanCompanyNm);

    const filteredList = combinedList.filter((item: any) =>
      isExactG2bCompanyMatch(item, cleanBNo, targetNmClean)
    );

    for (const item of filteredList) {
      await upsertG2bBidItem(cleanBNo, item);
    }

    return true;
  } catch (err) {
    console.error("Failed to sync procurement bids:", err);
    return false;
  }
}

export interface G2bBatchSyncSummary {
  ok: boolean;
  fetchedItems: number;
  matchedBusinesses: number;
  upsertedBids: number;
}

export interface G2bBatchSyncOptions {
  maxPages?: number;
  numOfRows?: number;
  timeBudgetMs?: number;
}

/**
 * 최근 6일간 조달청 나라장터 낙찰 목록(용역·물품·공사 각 최대 4페이지 × 300건 = 최대 3,600건)을 일괄 수집하여
 * 로컬 DB에 이미 등록된 사업자등록번호(10자리 정확 일치)와 매칭되는 실낙찰 내역을 대량 적재합니다.
 */
export async function syncRecentG2bBidsForExistingDb(
  options: G2bBatchSyncOptions = {}
): Promise<G2bBatchSyncSummary> {
  if (!getServiceKey()) {
    return { ok: false, fetchedItems: 0, matchedBusinesses: 0, upsertedBids: 0 };
  }

  const numOfRows = Math.min(300, Math.max(50, options.numOfRows ?? 300));
  const maxPages = Math.min(6, Math.max(1, options.maxPages ?? 4));
  const timeBudgetMs = Math.max(3000, options.timeBudgetMs ?? 9000);
  const deadlineMs = Date.now() + timeBudgetMs;

  const { bgnDt, endDt } = getKstRecentDateRange(6);

  try {
    const results = await Promise.all(
      G2B_OPERATIONS.map((op) =>
        fetchScsbidCategoryPages(op, bgnDt, endDt, { numOfRows, maxPages, deadlineMs })
      )
    );

    const anySucceeded = results.some((r) => r.ok);
    if (!anySucceeded) {
      return { ok: false, fetchedItems: 0, matchedBusinesses: 0, upsertedBids: 0 };
    }

    const rawItems = results.flatMap((r) => r.items);
    const dedupedItemsMap = new Map<string, any>();
    for (const item of rawItems) {
      const bidNo = String(item?.bidNtceNo || "").trim();
      if (!bidNo) continue;
      const bidOrd = String(item?.bidNtceOrd || "00").trim() || "00";
      const key = `${bidNo}:${bidOrd}`;
      if (!dedupedItemsMap.has(key)) {
        dedupedItemsMap.set(key, item);
      }
    }
    const allItems = Array.from(dedupedItemsMap.values());

    const uniqueBizNos = Array.from(
      new Set(
        allItems
          .map((item: any) => String(item.bidwinnrBizno || "").replace(/[^0-9]/g, ""))
          .filter((bNo) => bNo.length === 10)
      )
    );

    if (uniqueBizNos.length === 0) {
      return { ok: true, fetchedItems: allItems.length, matchedBusinesses: 0, upsertedBids: 0 };
    }

    const existingRes = await query(
      `SELECT b_no FROM public.businesses WHERE b_no = ANY($1::varchar[])`,
      [uniqueBizNos]
    );
    const existingSet = new Set<string>(existingRes.rows.map((r: any) => String(r.b_no)));

    if (existingSet.size === 0) {
      return { ok: true, fetchedItems: allItems.length, matchedBusinesses: 0, upsertedBids: 0 };
    }

    let upsertedBids = 0;
    const matchedBNos = new Set<string>();
    for (const item of allItems) {
      const bNo = String(item.bidwinnrBizno || "").replace(/[^0-9]/g, "");
      if (bNo.length !== 10 || !existingSet.has(bNo)) continue;
      const inserted = await upsertG2bBidItem(bNo, item).catch((err) => {
        console.warn("[G2B Batch] Upsert failed:", bNo, err);
        return false;
      });
      if (inserted) {
        upsertedBids++;
        matchedBNos.add(bNo);
      }
    }

    if (matchedBNos.size > 0) {
      await query(
        `UPDATE public.businesses SET bids_last_sync_at = NOW() WHERE b_no = ANY($1::varchar[])`,
        [Array.from(matchedBNos)]
      ).catch((err) => console.warn("[G2B Batch] Failed to update bids_last_sync_at:", err));
    }

    return {
      ok: true,
      fetchedItems: allItems.length,
      matchedBusinesses: matchedBNos.size,
      upsertedBids,
    };
  } catch (err) {
    console.error("Failed to batch sync recent G2B bids:", err);
    return { ok: false, fetchedItems: 0, matchedBusinesses: 0, upsertedBids: 0 };
  }
}

/**
 * 3. 특정 기업의 실제 수주/입찰 매칭을 재현하기 위한 정교한 공공 입찰 Mock 발전기
 */
export function getMockBids(keyword: string): BidNotice[] {
  return []; // 가짜 데이터 방지 정책에 따라 Mock 리스트 완전 차단
}

// ============================================================================
// 조달청 나라장터 공공조달 계약정보서비스 (CntrctInfoService)
// ============================================================================

export interface PublicContractRecord {
  untyCntrctNo: string;
  bsnsDivNm: string | null;
  cntrctNm: string;
  cntrctCnclsDate: string | null;
  totCntrctAmt: number | null;
  thtmCntrctAmt: number | null;
  cntrctInsttNm: string | null;
  dminsttNm: string | null;
  cntrctPrd: string | null;
  cntrctMthdNm: string | null;
  detailUrl: string | null;
}

export interface G2bContractSyncOptions {
  lookbackDays?: number;
  maxPagesPerCategory?: number;
  timeBudgetMs?: number;
}

export interface G2bContractSyncSummary {
  fetchedRows: number;
  matchedBizCount: number;
  upsertedContracts: number;
}

function unescapeG2bText(raw: unknown): string {
  const s = String(raw ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
  if (!s || s === "-" || s === "null" || s === "NULL") return "";
  return s;
}

function parsePositiveAmount(raw: unknown): number | null {
  const s = String(raw ?? "").replace(/[^0-9.-]/g, "").trim();
  if (!s) return null;
  const n = Math.round(Number(s));
  if (!Number.isFinite(n) || n <= 0 || n > Number.MAX_SAFE_INTEGER) return null;
  return n;
}

function getKstContractDateRange(lookbackDays = 5): { bgnDt: string; endDt: string } {
  // 조달청 CntrctInfoService는 월 경계 초과 또는 6일 이상 범위 시 resultCode "07"(입력범위값 초과 에러)을 반환합니다.
  const safeDays = Math.min(5, Math.max(1, Math.floor(lookbackDays)));
  const kstOffsetMs = 9 * 60 * 60 * 1000;
  const nowKst = new Date(Date.now() + kstOffsetMs);
  const targetEndKst =
    nowKst.getUTCDate() === 1
      ? new Date(nowKst.getTime() - 24 * 60 * 60 * 1000)
      : nowKst;
  const monthStartKst = new Date(
    Date.UTC(targetEndKst.getUTCFullYear(), targetEndKst.getUTCMonth(), 1)
  );
  const rawPastKst = new Date(targetEndKst.getTime() - safeDays * 24 * 60 * 60 * 1000);
  const pastKst = rawPastKst.getTime() < monthStartKst.getTime() ? monthStartKst : rawPastKst;

  const fmt = (d: Date, hhmm: string) => {
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    return `${y}${m}${day}${hhmm}`;
  };

  return {
    bgnDt: fmt(pastKst, "0000"),
    endDt: fmt(targetEndKst, "2359"),
  };
}

/**
 * 나라장터 `corpList` 필드에서 단독/공동수급 계약업체의 유효한 10자리 사업자등록번호를 모두 추출합니다.
 * 예: `"[1^주계약업체^단독^주식회사 마루라이팅^유대익^대한민국^100^주식회사 마루라이팅^^7828101041]"`
 * 공동도급 예: `"[1^주계약업체^분담^A사^...^^1234567890][2^부계약업체^분담^B사^...^^0987654321]"`
 */
function extractContractCorpBizNos(corpList: unknown): string[] {
  const raw = String(corpList ?? "").trim();
  if (!raw) return [];

  const bracketMatches = Array.from(raw.matchAll(/\[([^\]]+)\]/g)).map((m) => m[1]);
  const segments = bracketMatches.length > 0 ? bracketMatches : [raw];
  const validBizNos = new Set<string>();

  for (const seg of segments) {
    const parts = seg.split("^").map((p) => p.trim());

    // 1차: 공식 스펙 10번째 컬럼(index 9) 우선 검사
    if (parts.length > 9) {
      const idx9 = parts[9].replace(/[^0-9]/g, "");
      if (idx9.length === 10 && validateBizrNo(idx9)) {
        validBizNos.add(idx9);
        continue;
      }
    }

    // 2차: 뒤쪽 컬럼부터 10자리 사업자등록번호 패턴 및 체크섬 검증
    for (let i = parts.length - 1; i >= 0; i--) {
      const token = parts[i];
      if (!/^\d{3}-?\d{2}-?\d{5}$/.test(token)) continue;
      const digits = token.replace(/[^0-9]/g, "");
      if (digits.length === 10 && validateBizrNo(digits)) {
        validBizNos.add(digits);
        break;
      }
    }
  }

  return Array.from(validBizNos);
}

/**
 * 나라장터 `dminsttList` 필드(`"[1^ZZ99999^각 수요기관^기타기관^^^]"`)에서 수요기관명(index 2)을 추출합니다.
 */
function extractContractDminsttName(
  dminsttList: unknown,
  fallbackInsttNm?: unknown
): string | null {
  const raw = String(dminsttList ?? "").trim();
  if (raw) {
    const bracketMatches = Array.from(raw.matchAll(/\[([^\]]+)\]/g)).map((m) => m[1]);
    const segments = bracketMatches.length > 0 ? bracketMatches : [raw];
    const names = new Set<string>();

    for (const seg of segments) {
      const parts = seg.split("^");
      const candidate = unescapeG2bText(parts[2]);
      if (candidate) names.add(candidate);
    }

    if (names.size > 0) {
      return Array.from(names).join(", ").slice(0, 300);
    }
  }

  const fallback = unescapeG2bText(fallbackInsttNm);
  return fallback || null;
}

async function fetchContractCategoryPage(
  operation: string,
  bgnDt: string,
  endDt: string,
  numOfRows: number,
  pageNo: number
): Promise<{ ok: boolean; items: any[]; totalCount: number }> {
  const serviceKey = getServiceKey();
  if (!serviceKey) return { ok: false, items: [], totalCount: 0 };

  const url = `${G2B_CONTRACT_API_BASE}/${operation}?serviceKey=${serviceKey}&numOfRows=${numOfRows}&pageNo=${pageNo}&type=json&inqryDiv=1&inqryBgnDt=${bgnDt}&inqryEndDt=${endDt}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), G2B_CONTRACT_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) return { ok: false, items: [], totalCount: 0 };

    const text = await response.text();
    if (
      text.includes("Forbidden") ||
      (text.includes("<resultCode>") && !text.includes("NORMAL SERVICE"))
    ) {
      return { ok: false, items: [], totalCount: 0 };
    }

    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      return { ok: false, items: [], totalCount: 0 };
    }

    const resultCode = String(json?.response?.header?.resultCode ?? "").trim();
    if (resultCode && resultCode !== "00") {
      console.warn(
        `[G2B Contract API] ${operation} non-normal resultCode: ${resultCode} ${json?.response?.header?.resultMsg || ""}`
      );
      return { ok: false, items: [], totalCount: 0 };
    }

    const totalCount = Number(json?.response?.body?.totalCount ?? 0) || 0;
    const rawItems = json?.response?.body?.items?.item ?? json?.response?.body?.items;
    if (Array.isArray(rawItems)) {
      return { ok: true, items: rawItems, totalCount };
    }
    if (rawItems && typeof rawItems === "object" && Object.keys(rawItems).length > 0) {
      return { ok: true, items: [rawItems], totalCount };
    }
    return { ok: true, items: [], totalCount };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown error";
    console.warn(`[G2B Contract API] ${operation} (page ${pageNo}) failed: ${msg}`);
    return { ok: false, items: [], totalCount: 0 };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchContractCategoryPages(
  operation: string,
  divLabel: string,
  bgnDt: string,
  endDt: string,
  options: { numOfRows: number; maxPages: number; deadlineMs: number }
): Promise<{ ok: boolean; items: Array<{ item: any; divLabel: string }> }> {
  const { numOfRows, maxPages, deadlineMs } = options;
  const collected: Array<{ item: any; divLabel: string }> = [];
  let anyOk = false;

  for (let pageNo = 1; pageNo <= maxPages; pageNo++) {
    if (pageNo > 1 && Date.now() >= deadlineMs) break;

    const res = await fetchContractCategoryPage(operation, bgnDt, endDt, numOfRows, pageNo);
    if (!res.ok) {
      if (pageNo === 1) return { ok: false, items: [] };
      break;
    }

    anyOk = true;
    for (const item of res.items) {
      collected.push({ item, divLabel });
    }

    if (res.items.length < numOfRows) break;
    if (res.totalCount > 0 && pageNo * numOfRows >= res.totalCount) break;
  }

  return { ok: anyOk, items: collected };
}

/**
 * 로컬 DB(`public.business_contracts`)에서 해당 기업의 공공조달 계약 이력을 인덱스 조회합니다.
 * (`idx_business_contracts_bno_date` 전용 인덱스 스캔)
 */
export async function getPublicContractsByBNo(
  bNo: string,
  limit = 20
): Promise<PublicContractRecord[]> {
  const cleanBNo = (bNo || "").replace(/[^0-9]/g, "");
  if (cleanBNo.length !== 10) return [];
  const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));

  try {
    const res = await query(
      `SELECT unty_cntrct_no as "untyCntrctNo",
              bsns_div_nm as "bsnsDivNm",
              cntrct_nm as "cntrctNm",
              cntrct_cncls_date as "cntrctCnclsDate",
              tot_cntrct_amt as "totCntrctAmt",
              thtm_cntrct_amt as "thtmCntrctAmt",
              cntrct_instt_nm as "cntrctInsttNm",
              dminstt_nm as "dminsttNm",
              cntrct_prd as "cntrctPrd",
              cntrct_mthd_nm as "cntrctMthdNm",
              detail_url as "detailUrl"
       FROM public.business_contracts
       WHERE b_no = $1
       ORDER BY cntrct_cncls_date DESC NULLS LAST, tot_cntrct_amt DESC NULLS LAST
       LIMIT $2`,
      [cleanBNo, safeLimit]
    );

    return res.rows.map((r: any) => ({
      untyCntrctNo: String(r.untyCntrctNo || ""),
      bsnsDivNm: r.bsnsDivNm ? String(r.bsnsDivNm) : null,
      cntrctNm: String(r.cntrctNm || ""),
      cntrctCnclsDate: r.cntrctCnclsDate ? String(r.cntrctCnclsDate) : null,
      totCntrctAmt: parsePositiveAmount(r.totCntrctAmt),
      thtmCntrctAmt: parsePositiveAmount(r.thtmCntrctAmt),
      cntrctInsttNm: r.cntrctInsttNm ? String(r.cntrctInsttNm) : null,
      dminsttNm: r.dminsttNm ? String(r.dminsttNm) : null,
      cntrctPrd: r.cntrctPrd ? String(r.cntrctPrd) : null,
      cntrctMthdNm: r.cntrctMthdNm ? String(r.cntrctMthdNm) : null,
      detailUrl: r.detailUrl ? String(r.detailUrl) : null,
    }));
  } catch (err) {
    console.error("[G2B Contract] Failed to query public.business_contracts:", err);
    return [];
  }
}

interface ParsedContractRow {
  bNo: string;
  untyCntrctNo: string;
  bsnsDivNm: string | null;
  cntrctNm: string;
  cntrctCnclsDate: string | null;
  totCntrctAmt: number | null;
  thtmCntrctAmt: number | null;
  cntrctInsttNm: string | null;
  dminsttNm: string | null;
  cntrctPrd: string | null;
  cntrctMthdNm: string | null;
  detailUrl: string | null;
}

/**
 * 최근 조달청 나라장터 공공계약(물품·용역·공사) 목록을 수집하여
 * `public.businesses`에 등록된 사업자등록번호(PK 인덱스 조회)와 일치하는 계약만 대량 `UNNEST` 업서트합니다.
 */
export async function syncRecentG2bContractsForExistingDb(
  options: G2bContractSyncOptions = {}
): Promise<G2bContractSyncSummary> {
  if (!getServiceKey()) {
    return { fetchedRows: 0, matchedBizCount: 0, upsertedContracts: 0 };
  }

  const lookbackDays = Math.min(30, Math.max(1, Math.floor(options.lookbackDays ?? 5)));
  const maxPagesPerCategory = Math.min(
    10,
    Math.max(1, Math.floor(options.maxPagesPerCategory ?? 3))
  );
  const timeBudgetMs = Math.max(4000, options.timeBudgetMs ?? 15_000);
  const deadlineMs = Date.now() + timeBudgetMs;
  const numOfRows = 300;

  const { bgnDt, endDt } = getKstContractDateRange(lookbackDays);

  try {
    const categoryResults = await Promise.all(
      G2B_CONTRACT_OPERATIONS.map(({ operation, divLabel }) =>
        fetchContractCategoryPages(operation, divLabel, bgnDt, endDt, {
          numOfRows,
          maxPages: maxPagesPerCategory,
          deadlineMs,
        })
      )
    );

    const allFetched = categoryResults.flatMap((r) => r.items);
    const fetchedRows = allFetched.length;
    if (fetchedRows === 0) {
      return { fetchedRows: 0, matchedBizCount: 0, upsertedContracts: 0 };
    }

    const candidateBizNos = new Set<string>();
    const rawContractPairs: ParsedContractRow[] = [];

    for (const { item, divLabel } of allFetched) {
      const untyCntrctNo = unescapeG2bText(item?.untyCntrctNo || item?.cntrctRefNo).slice(0, 64);
      if (!untyCntrctNo) continue;

      const bizNos = extractContractCorpBizNos(item?.corpList);
      if (bizNos.length === 0) continue;

      const cntrctNm = unescapeG2bText(item?.cntrctNm || item?.cnstwkNm);
      if (!cntrctNm) continue;

      const bsnsDivNm = (unescapeG2bText(item?.bsnsDivNm) || divLabel).slice(0, 40);
      const rawDate =
        unescapeG2bText(item?.cntrctCnclsDate) ||
        unescapeG2bText(item?.cntrctDate) ||
        unescapeG2bText(item?.rgstDt).slice(0, 10);
      const cntrctCnclsDate = rawDate ? rawDate.slice(0, 20) : null;

      const rawTotAmt = parsePositiveAmount(item?.totCntrctAmt);
      const rawThtmAmt = parsePositiveAmount(item?.thtmCntrctAmt);
      const totCntrctAmt = rawTotAmt ?? rawThtmAmt;
      const thtmCntrctAmt = rawThtmAmt;

      const cntrctInsttNm = unescapeG2bText(item?.cntrctInsttNm) || null;
      const dminsttNm = extractContractDminsttName(item?.dminsttList, cntrctInsttNm);
      const cntrctPrd = unescapeG2bText(item?.cntrctPrd) || null;
      const cntrctMthdNm =
        unescapeG2bText(item?.cntrctCnclsMthdNm || item?.cntrctMthdNm) || null;
      const detailUrl =
        unescapeG2bText(item?.cntrctDtlInfoUrl) ||
        unescapeG2bText(item?.cntrctInfoUrl) ||
        G2B_DETAIL_URL;

      for (const bNo of bizNos) {
        candidateBizNos.add(bNo);
        rawContractPairs.push({
          bNo,
          untyCntrctNo,
          bsnsDivNm,
          cntrctNm,
          cntrctCnclsDate,
          totCntrctAmt,
          thtmCntrctAmt,
          cntrctInsttNm,
          dminsttNm,
          cntrctPrd,
          cntrctMthdNm,
          detailUrl,
        });
      }
    }

    if (candidateBizNos.size === 0) {
      return { fetchedRows, matchedBizCount: 0, upsertedContracts: 0 };
    }

    // PK 인덱스 청크 조회 (businesses_pkey, Seq Scan 0건)
    const uniqueBizArr = Array.from(candidateBizNos);
    const existingSet = new Set<string>();
    const LOOKUP_CHUNK = 500;
    for (let i = 0; i < uniqueBizArr.length; i += LOOKUP_CHUNK) {
      const chunk = uniqueBizArr.slice(i, i + LOOKUP_CHUNK);
      const existingRes = await query(
        `SELECT b_no FROM public.businesses WHERE b_no = ANY($1::varchar[])`,
        [chunk]
      );
      for (const row of existingRes.rows) {
        existingSet.add(String(row.b_no));
      }
    }

    if (existingSet.size === 0) {
      return { fetchedRows, matchedBizCount: 0, upsertedContracts: 0 };
    }

    // 동일 (b_no, unty_cntrct_no) 중복 제거 (UNNEST ON CONFLICT 충돌 방지)
    const dedupedContracts = new Map<string, ParsedContractRow>();
    const matchedBizSet = new Set<string>();

    for (const row of rawContractPairs) {
      if (!existingSet.has(row.bNo)) continue;
      matchedBizSet.add(row.bNo);
      const key = `${row.bNo}:${row.untyCntrctNo}`;
      const prev = dedupedContracts.get(key);
      if (!prev || (row.totCntrctAmt ?? 0) > (prev.totCntrctAmt ?? 0)) {
        dedupedContracts.set(key, row);
      }
    }

    const toUpsert = Array.from(dedupedContracts.values());
    let upsertedContracts = 0;
    const UPSERT_CHUNK = 300;

    for (let i = 0; i < toUpsert.length; i += UPSERT_CHUNK) {
      const chunk = toUpsert.slice(i, i + UPSERT_CHUNK);
      const res = await query(
        `INSERT INTO public.business_contracts (
           b_no,
           unty_cntrct_no,
           bsns_div_nm,
           cntrct_nm,
           cntrct_cncls_date,
           tot_cntrct_amt,
           thtm_cntrct_amt,
           cntrct_instt_nm,
           dminstt_nm,
           cntrct_prd,
           cntrct_mthd_nm,
           detail_url
         )
         SELECT * FROM UNNEST(
           $1::varchar[],
           $2::varchar[],
           $3::varchar[],
           $4::text[],
           $5::varchar[],
           $6::bigint[],
           $7::bigint[],
           $8::text[],
           $9::text[],
           $10::text[],
           $11::text[],
           $12::text[]
         )
         ON CONFLICT (b_no, unty_cntrct_no) DO UPDATE SET
           bsns_div_nm = COALESCE(NULLIF(EXCLUDED.bsns_div_nm, ''), business_contracts.bsns_div_nm),
           cntrct_nm = COALESCE(NULLIF(EXCLUDED.cntrct_nm, ''), business_contracts.cntrct_nm),
           cntrct_cncls_date = COALESCE(NULLIF(EXCLUDED.cntrct_cncls_date, ''), business_contracts.cntrct_cncls_date),
           tot_cntrct_amt = COALESCE(NULLIF(EXCLUDED.tot_cntrct_amt, 0), business_contracts.tot_cntrct_amt),
           thtm_cntrct_amt = COALESCE(NULLIF(EXCLUDED.thtm_cntrct_amt, 0), business_contracts.thtm_cntrct_amt),
           cntrct_instt_nm = COALESCE(NULLIF(EXCLUDED.cntrct_instt_nm, ''), business_contracts.cntrct_instt_nm),
           dminstt_nm = COALESCE(NULLIF(EXCLUDED.dminstt_nm, ''), business_contracts.dminstt_nm),
           cntrct_prd = COALESCE(NULLIF(EXCLUDED.cntrct_prd, ''), business_contracts.cntrct_prd),
           cntrct_mthd_nm = COALESCE(NULLIF(EXCLUDED.cntrct_mthd_nm, ''), business_contracts.cntrct_mthd_nm),
           detail_url = COALESCE(NULLIF(EXCLUDED.detail_url, ''), business_contracts.detail_url)`,
        [
          chunk.map((r) => r.bNo),
          chunk.map((r) => r.untyCntrctNo),
          chunk.map((r) => r.bsnsDivNm),
          chunk.map((r) => r.cntrctNm),
          chunk.map((r) => r.cntrctCnclsDate),
          chunk.map((r) => r.totCntrctAmt),
          chunk.map((r) => r.thtmCntrctAmt),
          chunk.map((r) => r.cntrctInsttNm),
          chunk.map((r) => r.dminsttNm),
          chunk.map((r) => r.cntrctPrd),
          chunk.map((r) => r.cntrctMthdNm),
          chunk.map((r) => r.detailUrl),
        ]
      );
      upsertedContracts += res.rowCount ?? chunk.length;
    }

    return {
      fetchedRows,
      matchedBizCount: matchedBizSet.size,
      upsertedContracts,
    };
  } catch (err) {
    console.error("[G2B Contract] Failed to batch sync recent G2B contracts:", err);
    return { fetchedRows: 0, matchedBizCount: 0, upsertedContracts: 0 };
  }
}
