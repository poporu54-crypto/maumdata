import { query } from "./db";

const KRX_LISTED_ENDPOINT =
  "https://apis.data.go.kr/1160100/GetKrxListedInfoService_V2/getItemInfo_V2";
const STOCK_PRICE_ENDPOINT =
  "https://apis.data.go.kr/1160100/GetStockSecuritiesInfoService_V2/getStockPriceInfo_V2";

const API_TIMEOUT_MS = 10_000;
const PAGE_SIZE = 1000;
const MAX_PAGES = 8;
const DB_BATCH_SIZE = 500;
const MAX_INT32 = 2_147_483_647;

export interface KrxListedItem {
  basDt: string;
  srtnCd: string;
  isinCd: string;
  mrktCtg: string;
  itmsNm: string;
  crno: string;
  corpNm: string;
}

export interface StockPriceItem {
  basDt: string;
  srtnCd: string;
  isinCd: string;
  itmsNm: string;
  mrktCtg: string;
  clpr: number | null;
  vs: number | null;
  fltRt: number | null;
  trqu: number | null;
  lstgStCnt: number | null;
  mrktTotAmt: number | null;
}

export interface StockSyncReport {
  basDt: string;
  krxFetched: number;
  pricesFetched: number;
  codesUpdated: number;
  pricesUpdated: number;
}

function getServiceKey(): string {
  return (process.env.DATA_PORTAL_SERVICE_KEY || "").trim();
}

function cleanStr(val: unknown): string {
  const s = String(val ?? "").trim();
  if (!s || s === "-" || s === "null" || s === "NULL" || s === "N/A") return "";
  return s;
}

function normalizeShortCode(raw: unknown): string {
  const s = cleanStr(raw).toUpperCase().replace(/^A/, "");
  if (s.length < 6 || s.length > 12) return "";
  return s;
}

function normalizeCrno(raw: unknown): string {
  const digits = String(raw ?? "").replace(/[^0-9]/g, "");
  if (digits.length !== 13 || /^0+$/.test(digits)) return "";
  return digits;
}

function parsePositiveInt32(raw: unknown): number | null {
  const s = String(raw ?? "").replace(/[^0-9.-]/g, "").trim();
  if (!s) return null;
  const n = Math.round(Number(s));
  if (!Number.isFinite(n) || n <= 0 || n > MAX_INT32) return null;
  return n;
}

function parseSignedInt32(raw: unknown): number | null {
  const s = String(raw ?? "").replace(/[^0-9.-]/g, "").trim();
  if (!s) return null;
  const n = Math.round(Number(s));
  if (!Number.isFinite(n) || Math.abs(n) > MAX_INT32) return null;
  return n;
}

function parsePositiveBigIntNum(raw: unknown): number | null {
  const s = String(raw ?? "").replace(/[^0-9.-]/g, "").trim();
  if (!s) return null;
  const n = Math.round(Number(s));
  if (!Number.isFinite(n) || n <= 0 || n > Number.MAX_SAFE_INTEGER) return null;
  return n;
}

function parseNonNegBigIntNum(raw: unknown): number | null {
  const s = String(raw ?? "").replace(/[^0-9.-]/g, "").trim();
  if (!s) return null;
  const n = Math.round(Number(s));
  if (!Number.isFinite(n) || n < 0 || n > Number.MAX_SAFE_INTEGER) return null;
  return n;
}

function parseSignedRate(raw: unknown): number | null {
  const s = String(raw ?? "").replace(/[^0-9.-]/g, "").trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || Math.abs(n) >= 1_000_000) return null;
  return Math.round(n * 100) / 100;
}

function marketBoardRank(mrktCtg: string): number {
  const up = mrktCtg.toUpperCase();
  if (up === "KOSPI") return 3;
  if (up === "KOSDAQ") return 2;
  if (up === "KONEX") return 1;
  return 0;
}

function toDbMarketBoard(mrktCtg: string): "KOSPI" | "KOSDAQ" | null {
  const up = mrktCtg.toUpperCase();
  if (up === "KOSPI") return "KOSPI";
  if (up === "KOSDAQ") return "KOSDAQ";
  return null;
}

function toDbListingStatus(mrktCtg: string): string | null {
  const up = mrktCtg.toUpperCase();
  if (up === "KOSPI") return "코스피 상장";
  if (up === "KOSDAQ") return "코스닥 상장";
  if (up === "KONEX") return "코넥스 상장";
  return null;
}

function isPreferredName(itmsNm: string): boolean {
  return /(?:[0-9]*우[A-Z0-9]*|우\(전환\))$/.test(itmsNm.trim());
}

/**
 * 동일 법인등록번호(crno)에 보통주(`005930`)와 우선주(`005935`, `00088K` 등)가 공존할 때
 * 항상 보통주(단축코드 끝자리 `0` 최우선, 동률 시 시가총액 최대)를 선택합니다.
 */
function shouldPreferKrxCandidate(
  candidate: KrxListedItem,
  existing: KrxListedItem,
  priceByCode?: Map<string, StockPriceItem>
): boolean {
  const candCommon = candidate.srtnCd.endsWith("0") ? 1 : 0;
  const existCommon = existing.srtnCd.endsWith("0") ? 1 : 0;
  if (candCommon !== existCommon) return candCommon > existCommon;

  if (priceByCode) {
    const candCap = priceByCode.get(candidate.srtnCd)?.mrktTotAmt ?? 0;
    const existCap = priceByCode.get(existing.srtnCd)?.mrktTotAmt ?? 0;
    if (candCap !== existCap) return candCap > existCap;
  }

  const candNonPref = isPreferredName(candidate.itmsNm) ? 0 : 1;
  const existNonPref = isPreferredName(existing.itmsNm) ? 0 : 1;
  if (candNonPref !== existNonPref) return candNonPref > existNonPref;

  const candBoard = marketBoardRank(candidate.mrktCtg);
  const existBoard = marketBoardRank(existing.mrktCtg);
  if (candBoard !== existBoard) return candBoard > existBoard;

  return candidate.srtnCd < existing.srtnCd;
}

function deduplicateKrxByCrno(
  rawItems: KrxListedItem[],
  priceByCode?: Map<string, StockPriceItem>
): KrxListedItem[] {
  const byCrno = new Map<string, KrxListedItem>();
  for (const item of rawItems) {
    const prev = byCrno.get(item.crno);
    if (!prev || shouldPreferKrxCandidate(item, prev, priceByCode)) {
      byCrno.set(item.crno, item);
    }
  }
  return Array.from(byCrno.values());
}

async function fetchDataGoKrPage(
  endpoint: string,
  params: { numOfRows: number; pageNo: number; basDt?: string },
  label: string
): Promise<{ ok: boolean; items: any[]; totalCount: number }> {
  const serviceKey = getServiceKey();
  if (!serviceKey) return { ok: false, items: [], totalCount: 0 };

  const basDtParam = params.basDt ? `&basDt=${encodeURIComponent(params.basDt)}` : "";
  const url = `${endpoint}?serviceKey=${serviceKey}&numOfRows=${params.numOfRows}&pageNo=${params.pageNo}&resultType=json${basDtParam}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: controller.signal,
    });

    if (!res.ok) {
      console.warn(`[stockApi] ${label} HTTP ${res.status} (page ${params.pageNo})`);
      return { ok: false, items: [], totalCount: 0 };
    }

    const text = await res.text();
    if (
      text.includes("Forbidden") ||
      (text.includes("<resultCode>") && !text.includes("NORMAL SERVICE"))
    ) {
      console.warn(`[stockApi] ${label} rejected response (page ${params.pageNo})`);
      return { ok: false, items: [], totalCount: 0 };
    }

    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      console.warn(`[stockApi] ${label} non-JSON response (page ${params.pageNo})`);
      return { ok: false, items: [], totalCount: 0 };
    }

    const resultCode = String(json?.response?.header?.resultCode ?? "").trim();
    if (resultCode && resultCode !== "00") {
      console.warn(
        `[stockApi] ${label} resultCode=${resultCode} (${json?.response?.header?.resultMsg || ""})`
      );
      return { ok: false, items: [], totalCount: 0 };
    }

    const body = json?.response?.body;
    const totalCount = Number(body?.totalCount ?? 0) || 0;
    const raw = body?.items?.item ?? body?.items;
    const items = Array.isArray(raw)
      ? raw
      : raw && typeof raw === "object" && Object.keys(raw).length > 0
        ? [raw]
        : [];

    return { ok: true, items, totalCount };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown error";
    console.warn(`[stockApi] ${label} fetch failed (page ${params.pageNo}): ${msg}`);
    return { ok: false, items: [], totalCount: 0 };
  } finally {
    clearTimeout(timer);
  }
}

async function discoverLatestBasDt(endpoint: string, label: string): Promise<string> {
  const probe = await fetchDataGoKrPage(endpoint, { numOfRows: 1, pageNo: 1 }, `${label}:latest`);
  if (!probe.ok || probe.items.length === 0) return "";
  const dt = cleanStr(probe.items[0]?.basDt).replace(/[^0-9]/g, "");
  return /^\d{8}$/.test(dt) ? dt : "";
}

async function fetchAllPagesForBasDt(
  endpoint: string,
  basDt: string,
  label: string
): Promise<any[]> {
  const firstPage = await fetchDataGoKrPage(
    endpoint,
    { numOfRows: PAGE_SIZE, pageNo: 1, basDt },
    label
  );
  if (!firstPage.ok) return [];

  const collected = [...firstPage.items];
  const totalPages = Math.min(
    MAX_PAGES,
    Math.max(1, Math.ceil((firstPage.totalCount || firstPage.items.length) / PAGE_SIZE))
  );

  if (totalPages > 1) {
    const restPages = Array.from({ length: totalPages - 1 }, (_, i) => i + 2);
    const results = await Promise.all(
      restPages.map((pageNo) =>
        fetchDataGoKrPage(endpoint, { numOfRows: PAGE_SIZE, pageNo, basDt }, label)
      )
    );
    for (const r of results) {
      if (r.ok && r.items.length > 0) {
        collected.push(...r.items);
      }
    }
  }

  return collected;
}

async function fetchLatestKrxListedRaw(): Promise<{ basDt: string; rawItems: KrxListedItem[] }> {
  if (!getServiceKey()) return { basDt: "", rawItems: [] };

  const basDt = await discoverLatestBasDt(KRX_LISTED_ENDPOINT, "KRX_V2");
  if (!basDt) return { basDt: "", rawItems: [] };

  const rows = await fetchAllPagesForBasDt(KRX_LISTED_ENDPOINT, basDt, "KRX_V2");
  const rawItems: KrxListedItem[] = [];

  for (const row of rows) {
    const srtnCd = normalizeShortCode(row?.srtnCd);
    const crno = normalizeCrno(row?.crno);
    if (!srtnCd || !crno) continue;

    const mrktCtg = cleanStr(row?.mrktCtg).toUpperCase();
    if (marketBoardRank(mrktCtg) === 0) continue;

    rawItems.push({
      basDt: cleanStr(row?.basDt) || basDt,
      srtnCd,
      isinCd: cleanStr(row?.isinCd).slice(0, 20),
      mrktCtg,
      itmsNm: cleanStr(row?.itmsNm),
      crno,
      corpNm: cleanStr(row?.corpNm),
    });
  }

  return { basDt, rawItems };
}

/**
 * 1. 금융위원회 KRX 상장종목정보 V2에서 최근 거래일 전체 상장종목을 조회하고
 * 법인등록번호(crno) 기준으로 보통주(끝자리 `0`)를 우선 선별하여 반환합니다.
 */
export async function fetchLatestKrxListedAll(): Promise<{
  basDt: string;
  items: KrxListedItem[];
}> {
  const { basDt, rawItems } = await fetchLatestKrxListedRaw();
  if (!basDt || rawItems.length === 0) {
    return { basDt, items: [] };
  }
  return {
    basDt,
    items: deduplicateKrxByCrno(rawItems),
  };
}

/**
 * 2. 금융위원회 주식시세정보 V2에서 최근 거래일(또는 지정 basDt) 전체 종목 시세·시가총액을 조회하여
 * 6자리 단축코드(`srtnCd`) 기준 Map으로 반환합니다.
 */
export async function fetchLatestStockPricesAll(basDt?: string): Promise<{
  basDt: string;
  byCode: Map<string, StockPriceItem>;
}> {
  const byCode = new Map<string, StockPriceItem>();
  if (!getServiceKey()) return { basDt: "", byCode };

  const cleanRequested = cleanStr(basDt).replace(/[^0-9]/g, "");
  const targetBasDt =
    /^\d{8}$/.test(cleanRequested)
      ? cleanRequested
      : await discoverLatestBasDt(STOCK_PRICE_ENDPOINT, "STOCK_PRICE_V2");

  if (!targetBasDt) return { basDt: "", byCode };

  const rows = await fetchAllPagesForBasDt(STOCK_PRICE_ENDPOINT, targetBasDt, "STOCK_PRICE_V2");

  for (const row of rows) {
    const srtnCd = normalizeShortCode(row?.srtnCd);
    if (!srtnCd) continue;

    const parsed: StockPriceItem = {
      basDt: cleanStr(row?.basDt) || targetBasDt,
      srtnCd,
      isinCd: cleanStr(row?.isinCd).slice(0, 20),
      itmsNm: cleanStr(row?.itmsNm),
      mrktCtg: cleanStr(row?.mrktCtg).toUpperCase(),
      clpr: parsePositiveInt32(row?.clpr),
      vs: parseSignedInt32(row?.vs),
      fltRt: parseSignedRate(row?.fltRt),
      trqu: parseNonNegBigIntNum(row?.trqu),
      lstgStCnt: parsePositiveBigIntNum(row?.lstgStCnt),
      mrktTotAmt: parsePositiveBigIntNum(row?.mrktTotAmt),
    };

    const existing = byCode.get(srtnCd);
    if (!existing || (parsed.mrktTotAmt ?? 0) > (existing.mrktTotAmt ?? 0)) {
      byCode.set(srtnCd, parsed);
    }
  }

  return { basDt: targetBasDt, byCode };
}

/**
 * 3. KRX 상장종목(crno → stock_code/isin_code/market_board) + 일일 주식시세/시가총액(stock_code → 시세 7대 컬럼)을
 * `CROSS JOIN LATERAL (... LIMIT 50)` 기반 인덱스 스캔(Seq Scan 0건) 배치 `UNNEST`로 `public.businesses`에 동기화합니다.
 */
export async function syncAllListedStocksAndMarketCaps(): Promise<StockSyncReport> {
  if (!getServiceKey()) {
    return {
      basDt: "",
      krxFetched: 0,
      pricesFetched: 0,
      codesUpdated: 0,
      pricesUpdated: 0,
    };
  }

  const [krxRaw, pricesRes] = await Promise.all([
    fetchLatestKrxListedRaw(),
    fetchLatestStockPricesAll(),
  ]);

  const krxItems = deduplicateKrxByCrno(krxRaw.rawItems, pricesRes.byCode);
  let codesUpdated = 0;
  let pricesUpdated = 0;

  // Step A: KRX crno → stock_code, isin_code, market_board (idx_businesses_crno_clean + idx_businesses_corp_no_clean)
  for (let i = 0; i < krxItems.length; i += DB_BATCH_SIZE) {
    const chunk = krxItems.slice(i, i + DB_BATCH_SIZE);
    const crnos = chunk.map((it) => it.crno);
    const stockCodes = chunk.map((it) => it.srtnCd);
    const isinCodes = chunk.map((it) => it.isinCd || null);
    const marketBoards = chunk.map((it) => toDbMarketBoard(it.mrktCtg));
    const listingStatuses = chunk.map((it) => toDbListingStatus(it.mrktCtg));

    const crnoRes = await query(
      `WITH matched AS (
         SELECT DISTINCT ON (m.b_no)
           m.b_no, u.stock_code, u.isin_code, u.market_board, u.listing_status
         FROM UNNEST(
           $1::text[],
           $2::varchar[],
           $3::varchar[],
           $4::varchar[],
           $5::varchar[]
         ) AS u(crno, stock_code, isin_code, market_board, listing_status)
         CROSS JOIN LATERAL (
           SELECT b_no
           FROM public.businesses b
           WHERE b.crno IS NOT NULL
             AND b.crno <> ''
             AND REPLACE(b.crno, '-', '') = u.crno
             AND b.b_stt_cd = '01'
           LIMIT 50
         ) m
         ORDER BY m.b_no
       )
       UPDATE public.businesses b
       SET
         stock_code = matched.stock_code,
         isin_code = COALESCE(matched.isin_code, b.isin_code),
         market_board = COALESCE(matched.market_board, b.market_board),
         listing_status = CASE
           WHEN COALESCE(TRIM(b.listing_status), '') IN ('', '-', '비상장')
             AND matched.listing_status IS NOT NULL
           THEN matched.listing_status
           ELSE b.listing_status
         END
       FROM matched
       WHERE b.b_no = matched.b_no
         AND (
           b.stock_code IS DISTINCT FROM matched.stock_code
           OR (matched.isin_code IS NOT NULL AND b.isin_code IS DISTINCT FROM matched.isin_code)
           OR (matched.market_board IS NOT NULL AND b.market_board IS DISTINCT FROM matched.market_board)
           OR (
             COALESCE(TRIM(b.listing_status), '') IN ('', '-', '비상장')
             AND matched.listing_status IS NOT NULL
           )
         )`,
      [crnos, stockCodes, isinCodes, marketBoards, listingStatuses]
    );
    codesUpdated += crnoRes.rowCount ?? 0;

    // 보조 패스: crno가 비어 있고 corp_no에만 법인등록번호가 적재된 활성 상장법인 보완 (idx_businesses_corp_no_clean)
    const corpNoRes = await query(
      `WITH matched AS (
         SELECT DISTINCT ON (m.b_no)
           m.b_no, u.stock_code, u.isin_code, u.market_board, u.listing_status
         FROM UNNEST(
           $1::text[],
           $2::varchar[],
           $3::varchar[],
           $4::varchar[],
           $5::varchar[]
         ) AS u(crno, stock_code, isin_code, market_board, listing_status)
         CROSS JOIN LATERAL (
           SELECT b_no
           FROM public.businesses b
           WHERE b.corp_no IS NOT NULL
             AND b.corp_no <> ''
             AND REPLACE(b.corp_no, '-', '') = u.crno
             AND (b.stock_code IS NULL OR b.stock_code = '')
             AND b.b_stt_cd = '01'
           LIMIT 50
         ) m
         ORDER BY m.b_no
       )
       UPDATE public.businesses b
       SET
         stock_code = matched.stock_code,
         isin_code = COALESCE(matched.isin_code, b.isin_code),
         market_board = COALESCE(matched.market_board, b.market_board),
         listing_status = CASE
           WHEN COALESCE(TRIM(b.listing_status), '') IN ('', '-', '비상장')
             AND matched.listing_status IS NOT NULL
           THEN matched.listing_status
           ELSE b.listing_status
         END
       FROM matched
       WHERE b.b_no = matched.b_no`,
      [crnos, stockCodes, isinCodes, marketBoards, listingStatuses]
    );
    codesUpdated += corpNoRes.rowCount ?? 0;
  }

  // Step B: stock_code → 시가총액·종가·전일대비·등락률·거래량·상장주식수·기준일 (idx_businesses_stock_code)
  const priceItems = Array.from(pricesRes.byCode.values());
  for (let i = 0; i < priceItems.length; i += DB_BATCH_SIZE) {
    const chunk = priceItems.slice(i, i + DB_BATCH_SIZE);
    const stockCodes = chunk.map((p) => p.srtnCd);
    const marketCaps = chunk.map((p) => p.mrktTotAmt);
    const stockPrices = chunk.map((p) => p.clpr);
    const priceChanges = chunk.map((p) => p.vs);
    const changeRates = chunk.map((p) => p.fltRt);
    const tradeVolumes = chunk.map((p) => p.trqu);
    const listedShares = chunk.map((p) => p.lstgStCnt);
    const priceDates = chunk.map((p) => p.basDt.slice(0, 12));

    const priceRes = await query(
      `WITH matched AS (
         SELECT DISTINCT ON (m.b_no)
           m.b_no,
           u.market_cap,
           u.stock_price,
           u.stock_price_change,
           u.stock_price_change_rate,
           u.stock_trade_volume,
           u.stock_listed_shares,
           u.stock_price_date
         FROM UNNEST(
           $1::varchar[],
           $2::bigint[],
           $3::integer[],
           $4::integer[],
           $5::numeric[],
           $6::bigint[],
           $7::bigint[],
           $8::varchar[]
         ) AS u(
           stock_code,
           market_cap,
           stock_price,
           stock_price_change,
           stock_price_change_rate,
           stock_trade_volume,
           stock_listed_shares,
           stock_price_date
         )
         CROSS JOIN LATERAL (
           SELECT b_no
           FROM public.businesses b
           WHERE b.stock_code IS NOT NULL
             AND b.stock_code <> ''
             AND b.stock_code = u.stock_code
             AND b.b_stt_cd = '01'
           LIMIT 50
         ) m
         ORDER BY m.b_no
       )
       UPDATE public.businesses b
       SET
         market_cap = matched.market_cap,
         stock_price = matched.stock_price,
         stock_price_change = matched.stock_price_change,
         stock_price_change_rate = matched.stock_price_change_rate,
         stock_trade_volume = matched.stock_trade_volume,
         stock_listed_shares = matched.stock_listed_shares,
         stock_price_date = matched.stock_price_date
       FROM matched
       WHERE b.b_no = matched.b_no
         AND (
           b.stock_price_date IS DISTINCT FROM matched.stock_price_date
           OR b.market_cap IS DISTINCT FROM matched.market_cap
           OR b.stock_price IS DISTINCT FROM matched.stock_price
           OR b.stock_price_change IS DISTINCT FROM matched.stock_price_change
           OR b.stock_price_change_rate IS DISTINCT FROM matched.stock_price_change_rate
           OR b.stock_trade_volume IS DISTINCT FROM matched.stock_trade_volume
           OR b.stock_listed_shares IS DISTINCT FROM matched.stock_listed_shares
         )`,
      [
        stockCodes,
        marketCaps,
        stockPrices,
        priceChanges,
        changeRates,
        tradeVolumes,
        listedShares,
        priceDates,
      ]
    );
    pricesUpdated += priceRes.rowCount ?? 0;
  }

  return {
    basDt: pricesRes.basDt || krxRaw.basDt,
    krxFetched: krxItems.length,
    pricesFetched: pricesRes.byCode.size,
    codesUpdated,
    pricesUpdated,
  };
}
