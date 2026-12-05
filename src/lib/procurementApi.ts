import { query } from "./db";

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

const SERVICE_KEY = process.env.DATA_PORTAL_SERVICE_KEY || "";
const API_URL_BASE = "https://apis.data.go.kr/1230000/as/ScsbidInfoService";
const G2B_TIMEOUT_MS = 6000;
const G2B_DETAIL_URL = "https://www.g2b.go.kr";

const G2B_OPERATIONS = [
  "getScsbidListSttusServc", // 용역
  "getScsbidListSttusThng",  // 물품
  "getScsbidListSttusCnstwk", // 공사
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

function sanitizeCompanyNameForG2b(name: string): string {
  return String(name || "")
    .replace(/\(.*?\)/g, "")
    .replace(/（.*?）/g, "")
    .replace(/주식회사|\(주\)|（주）|㈜|유한회사|\(유\)/g, "")
    .replace(/\s+/g, "")
    .trim()
    .toLowerCase();
}

async function fetchScsbidCategory(
  operation: string,
  bgnDt: string,
  endDt: string,
  numOfRows = 100
): Promise<{ ok: boolean; items: any[] }> {
  if (!SERVICE_KEY) return { ok: false, items: [] };

  const url = `${API_URL_BASE}/${operation}?serviceKey=${SERVICE_KEY}&numOfRows=${numOfRows}&pageNo=1&inqryDiv=1&inqryBgnDt=${bgnDt}&inqryEndDt=${endDt}&type=json`;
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

    if (!response.ok) return { ok: false, items: [] };

    const text = await response.text();
    if (text.includes("Forbidden") || (text.includes("<resultCode>") && !text.includes("NORMAL SERVICE"))) {
      return { ok: false, items: [] };
    }

    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      return { ok: false, items: [] };
    }

    const resultCode = String(json?.response?.header?.resultCode ?? "").trim();
    if (resultCode && resultCode !== "00") {
      console.warn(`[G2B API] ${operation} non-normal resultCode: ${resultCode} ${json?.response?.header?.resultMsg || ""}`);
      return { ok: false, items: [] };
    }

    const items = json?.response?.body?.items?.item ?? json?.response?.body?.items;
    if (Array.isArray(items)) {
      return { ok: true, items };
    }
    if (items && typeof items === "object" && Object.keys(items).length > 0) {
      return { ok: true, items: [items] };
    }
    return { ok: true, items: [] };
  } catch (err) {
    console.error(`Failed to fetch procurement bids for ${operation}:`, err);
    return { ok: false, items: [] };
  } finally {
    clearTimeout(timer);
  }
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

  if (cleanBNo.length !== 10 || !SERVICE_KEY) return false;

  const { bgnDt, endDt } = getKstRecentDateRange(6);

  try {
    const results = await Promise.all(
      G2B_OPERATIONS.map((op) => fetchScsbidCategory(op, bgnDt, endDt, 100))
    );

    const anySucceeded = results.some((r) => r.ok);
    if (!anySucceeded) return false;

    const combinedList = results.flatMap((r) => r.items);
    const targetNmClean = sanitizeCompanyNameForG2b(cleanCompanyNm);

    const filteredList = combinedList.filter((item: any) => {
      const itemBNo = String(item.bidwinnrBizno || "").replace(/[^0-9]/g, "");
      if (itemBNo) {
        return itemBNo === cleanBNo;
      }
      // bidwinnrBizno가 비어 있는 경우에 한해 안전 상호명 정확 일치 폴백
      const itemNmClean = sanitizeCompanyNameForG2b(String(item.bidwinnrNm || ""));
      return Boolean(targetNmClean && targetNmClean.length >= 2 && itemNmClean === targetNmClean);
    });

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

/**
 * 최근 6일간 조달청 나라장터 낙찰 목록(용역·물품·공사 각 300건)을 일괄 수집하여
 * 로컬 DB에 이미 등록된 사업자등록번호와 매칭되는 실낙찰 내역을 대량 적재합니다.
 */
export async function syncRecentG2bBidsForExistingDb(): Promise<G2bBatchSyncSummary> {
  if (!SERVICE_KEY) {
    return { ok: false, fetchedItems: 0, matchedBusinesses: 0, upsertedBids: 0 };
  }

  const { bgnDt, endDt } = getKstRecentDateRange(6);

  try {
    const results = await Promise.all(
      G2B_OPERATIONS.map((op) => fetchScsbidCategory(op, bgnDt, endDt, 300))
    );

    const anySucceeded = results.some((r) => r.ok);
    if (!anySucceeded) {
      return { ok: false, fetchedItems: 0, matchedBusinesses: 0, upsertedBids: 0 };
    }

    const allItems = results.flatMap((r) => r.items);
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
      if (!existingSet.has(bNo)) continue;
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
