import { Pool } from "pg";
import { getKsicName, getPeerSectorGroup } from "./ksicMap";
import {
  resolveRegionHubSlug,
  resolveIndustryHubSlug,
  resolveMarketBoard,
  estimateAnnualSalaryManwon,
} from "./directoryConfig";
import {
  getIndustryStatsSnapshot,
  computeCumeDistAsc,
  computeRankDescFromAsc,
  computeCumeDistLowerIsBetter,
} from "./industryStatsSnapshot";


declare global {
  var pgPool: Pool | undefined;
}

const connectionString = process.env.POSTGRES_URL || process.env.DATABASE_URL;

if (!global.pgPool) {
  global.pgPool = new Pool({
    connectionString,
    ssl: {
      rejectUnauthorized: true,
    },
    max: 10, // 서버리스 환경을 고려한 커넥션 풀 개수 가드
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });
}

export const pool = global.pgPool;

export async function query(text: string, params?: any[]) {
  const start = Date.now();
  const res = await pool.query(text, params);
  const duration = Date.now() - start;
  if (duration >= 500) {
    console.warn(`[DB Slow Query] Executed: ${text.substring(0, 80).replace(/\n/g, " ")}... in ${duration}ms`);
  } else if (process.env.DEBUG_DB_QUERIES === "1") {
    console.log(`[DB Query] Executed: ${text.substring(0, 80).replace(/\n/g, " ")}... in ${duration}ms`);
  }
  return res;
}

export interface BusinessRecord {
  b_no: string;
  b_nm: string;
  p_nm: string;
  start_dt: string;
  b_adr: string;
  b_sector: string;
  b_type: string;
  corp_no: string;
  dart_code: string;
  description: string;
  credit_rating: string;
  industry_rank: string;
  is_sme: string;
  listing_status: string;
  homepage: string;
  main_biz: string;
  is_audited: boolean;
  bStt: string;
  bSttCd: string;
  npsSbscrbNmps: number;
  npsLinked: boolean;
  npsChrgAmt: number;
  corpEnm: string;
  crno: string;
  enpTlno: string;
  enpFxno: string;
  enpPncd: string;
  enpStacNm: string;
  enpMainBizNm: string;
  dataSource: "public" | "local" | "estimated";
  mailOrderNo: string;
  declareOrg: string;
  goodsType: string;
  sellType: string;
  closeDate: string;
  repEmail: string;
  zipCd: string;
  newAcqsNmps: number;
  lossSbscrbNmps: number;
  telNo: string;
  brand_name: string;
  ntsLastSyncAt: any;
  npsLastSyncAt: any;
  patentsLastSyncAt: any;
  bidsLastSyncAt: any;
  dartLastSyncAt: any;
  taxType: string;
  taxTypeCd: string;
  auditorName?: string | null;
  auditOpinion?: string | null;
  mainBank?: string | null;
  fscAvgSalary?: number | null;
  fscAvgTenure?: string | null;
  rbfTaxType?: string | null;
  taxTypeChangeDt?: string | null;
  ntsCloseDate?: string | null;
  fscEmployees?: number | null;
  listingDate?: string | null;
  stockCode?: string | null;
  isinCode?: string | null;
  marketCap?: number | null;
  stockPrice?: number | null;
  stockPriceChange?: number | null;
  stockPriceChangeRate?: number | null;
  stockTradeVolume?: number | null;
  stockListedShares?: number | null;
  stockPriceDate?: string | null;
  totalPatentCount?: number | null;
  ftcChangeHistory?: string | null;
  ftcModifiedDate?: string | null;
  hasDisclosures?: boolean;
  changeLogs?: Array<{
    id: number;
    fieldKey: string;
    oldValue: string;
    newValue: string;
    changedAt: string;
    changeSource: string;
  }>;
  historyTimeline: Array<{
    eventDate: string;
    eventTitle: string;
    eventDescription: string;
  }>;
  employmentHistory: Array<{
    recordMonth: string;
    employees: number;
    newAcquisitions: number;
    losses: number;
    npsChargeAmount: number;
  }>;
  history: Array<{
    year: number;
    revenue: number;
    operatingIncome: number;
    netIncome: number;
    totalAssets: number;
    totalLiabilities: number;
    totalEquity: number;
    employees: number;
  }>;
}

function parseOptionalBigInt(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
}

function parseOptionalNonNegBigInt(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : null;
}

function parseOptionalSignedInt(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) ? Math.round(num) : null;
}

function parseOptionalNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

// 1. 특정 사업자번호로 기업 상세 정보 및 재무이력 조회 (순수 조회 전용 — 조회수 증가 사이드이펙트 분리)
export async function getBusinessByBNo(bNo: string): Promise<BusinessRecord | null> {
  const clean = bNo.replace(/[^0-9]/g, "");
  const bizResult = await query("SELECT * FROM businesses WHERE b_no = $1 LIMIT 1", [clean]);
  if (bizResult.rows.length === 0) return null;

  const business = bizResult.rows[0];

  // 1:N 연도별 재무 이력(최신 50년) · 타임라인 연혁(최신 50건) · 월별 고용 이력(최신 60개월) · 변경 로그(최신 30건) 병렬 조회
  const [histResult, timelineResult, empHistResult, changeLogsResult] = await Promise.all([
    query(
      `SELECT * FROM (
         SELECT year, revenue, operating_income as "operatingIncome", net_income as "netIncome", 
                total_assets as "totalAssets", total_liabilities as "totalLiabilities", 
                total_equity as "totalEquity", employees 
         FROM business_history 
         WHERE b_no = $1 
         ORDER BY year DESC
         LIMIT 50
       ) sub
       ORDER BY year ASC`,
      [clean]
    ),
    query(
      `SELECT event_date as "eventDate", event_title as "eventTitle", event_description as "eventDescription"
       FROM business_timeline
       WHERE b_no = $1
       ORDER BY event_date DESC
       LIMIT 50`,
      [clean]
    ),
    query(
      `SELECT * FROM (
         SELECT record_month as "recordMonth", employees, new_acquisitions as "newAcquisitions", 
                losses, nps_charge_amount as "npsChargeAmount"
         FROM business_employment_history
         WHERE b_no = $1
         ORDER BY record_month DESC
         LIMIT 60
       ) sub
       ORDER BY "recordMonth" ASC`,
      [clean]
    ),
    query(
      `SELECT id, field_key as "fieldKey", old_value as "oldValue", new_value as "newValue",
              changed_at as "changedAt", change_source as "changeSource"
       FROM public.business_change_logs
       WHERE b_no = $1
       ORDER BY changed_at DESC, id DESC
       LIMIT 30`,
      [clean]
    ).catch(() => ({ rows: [] as any[] })),
  ]);

  return {
    b_no: business.b_no,
    b_nm: business.b_nm,
    p_nm: business.p_nm,
    start_dt: business.start_dt,
    b_adr: business.b_adr,
    b_sector: business.b_sector,
    b_type: business.b_type,
    corp_no: business.corp_no || "",
    dart_code: business.dart_code || "",
    description: business.description || "",
    credit_rating: business.credit_rating || "",
    industry_rank: business.industry_rank || "",
    is_sme: business.is_sme || "",
    listing_status: business.listing_status || "",
    homepage: business.homepage || "",
    main_biz: business.main_biz || "",
    is_audited: business.is_audited || false,
    bStt: business.b_stt || "계속사업자",
    bSttCd: business.b_stt_cd || "01",
    npsSbscrbNmps: business.nps_sbscrb_nmps || 0,
    npsLinked: business.nps_linked || false,
    npsChrgAmt: business.nps_chrg_amt ? parseInt(business.nps_chrg_amt, 10) : 0,
    corpEnm: business.corp_enm || "",
    crno: business.crno || "",
    enpTlno: (business.phone_override && String(business.phone_override).trim()) || business.enp_tlno || "",
    enpFxno: business.enp_fxno || "",
    enpPncd: business.enp_pncd || "",
    enpStacNm: business.enp_stac_nm || "",
    enpMainBizNm: business.enp_main_biz_nm || "",
    dataSource: (
      business.data_source === "public" || business.data_source === "estimated"
        ? business.data_source
        : "local"
    ) as "public" | "local" | "estimated",
    mailOrderNo: business.mail_order_no || "",
    declareOrg: business.declare_org || "",
    goodsType: business.goods_type || "",
    sellType: business.sell_type || "",
    closeDate: business.close_date || "",
    repEmail: business.rep_email || "",
    zipCd: business.zip_cd || "",
    newAcqsNmps: business.new_acqs_nmps || 0,
    lossSbscrbNmps: business.loss_sbscrb_nmps || 0,
    telNo: (business.phone_override && String(business.phone_override).trim()) || business.tel_no || "",
    brand_name: business.brand_name || "",
    ntsLastSyncAt: business.nts_last_sync_at,
    npsLastSyncAt: business.nps_last_sync_at,
    patentsLastSyncAt: business.patents_last_sync_at,
    bidsLastSyncAt: business.bids_last_sync_at,
    dartLastSyncAt: business.dart_last_sync_at,
    taxType: business.tax_type || "부가가치세 일반과세자",
    taxTypeCd: business.tax_type_cd || "01",
    auditorName: business.auditor_name || null,
    auditOpinion: business.audit_opinion || null,
    mainBank: business.main_bank || null,
    fscAvgSalary: parseOptionalBigInt(business.fsc_avg_salary),
    fscAvgTenure: business.fsc_avg_tenure || null,
    rbfTaxType: business.rbf_tax_type || null,
    taxTypeChangeDt: business.tax_type_change_dt || null,
    ntsCloseDate: business.nts_close_date || null,
    fscEmployees: parseOptionalBigInt(business.fsc_employees),
    listingDate: business.listing_date || null,
    stockCode: business.stock_code || null,
    isinCode: business.isin_code || null,
    marketCap: parseOptionalBigInt(business.market_cap),
    stockPrice: parseOptionalBigInt(business.stock_price),
    stockPriceChange: parseOptionalSignedInt(business.stock_price_change),
    stockPriceChangeRate: parseOptionalNumber(business.stock_price_change_rate),
    stockTradeVolume: parseOptionalNonNegBigInt(business.stock_trade_volume),
    stockListedShares: parseOptionalBigInt(business.stock_listed_shares),
    stockPriceDate: business.stock_price_date || null,
    totalPatentCount: parseOptionalBigInt(business.total_patent_count),
    ftcChangeHistory: business.ftc_change_history || null,
    ftcModifiedDate: business.ftc_modified_date || null,
    hasDisclosures: Boolean(business.has_disclosures),
    changeLogs: changeLogsResult.rows.map((r: any) => ({
      id: Number(r.id),
      fieldKey: String(r.fieldKey || ""),
      oldValue: String(r.oldValue || ""),
      newValue: String(r.newValue || ""),
      changedAt: r.changedAt ? new Date(r.changedAt).toISOString() : "",
      changeSource: String(r.changeSource || "auto_sync"),
    })),
    historyTimeline: timelineResult.rows.map((r: any) => ({
      eventDate: r.eventDate,
      eventTitle: r.eventTitle,
      eventDescription: r.eventDescription
    })),
    employmentHistory: empHistResult.rows.map((r: any) => ({
      recordMonth: r.recordMonth,
      employees: parseInt(r.employees || "0", 10),
      newAcquisitions: parseInt(r.newAcquisitions || "0", 10),
      losses: parseInt(r.losses || "0", 10),
      npsChargeAmount: parseInt(r.npsChargeAmount || "0", 10)
    })),
    history: histResult.rows.map((r: any) => ({
      year: r.year,
      revenue: parseFloat(r.revenue || "0"),
      operatingIncome: parseFloat(r.operatingIncome || "0"),
      netIncome: parseFloat(r.netIncome || "0"),
      totalAssets: parseFloat(r.totalAssets || "0"),
      totalLiabilities: parseFloat(r.totalLiabilities || "0"),
      totalEquity: parseFloat(r.totalEquity || "0"),
      employees: parseInt(r.employees || "0", 10),
    }))
  };
}

// 2. 기업 기본정보 제한 조회 (전체 무제한 스캔 차단)
export async function getAllBusinesses(limit: number = 500) {
  const safeLimit = Math.min(1000, Math.max(1, limit));
  const result = await query(
    "SELECT b_no, b_nm, p_nm, b_adr, b_sector, is_sme, listing_status, data_source FROM businesses LIMIT $1",
    [safeLimit]
  );
  return result.rows.map((row) => ({
    b_no: row.b_no,
    b_nm: row.b_nm,
    p_nm: row.p_nm,
    b_adr: row.b_adr,
    b_sector: row.b_sector,
    is_sme: row.is_sme,
    listing_status: row.listing_status,
    dataSource: row.data_source || "local",
  }));
}

// 3. 기업명 · 사업자번호 · 13자리 법인등록번호 검색 (전 구간 100% 인덱스 스캔: PK / 법인번호 / 1~2글자 FTS / 3글자+ Trigram MATERIALIZED CTE)
export async function searchBusinesses(q: string, limit: number = 60) {
  const trimmed = q.trim();
  if (!trimmed) return [];

  const cleanQ = trimmed.replace(/[^0-9]/g, "");
  const isPureNumeric = /^[0-9-\s]+$/.test(trimmed);
  const safeLimit = Math.min(200, Math.max(1, limit));

  const mapRows = (rows: any[]) =>
    rows.map((row) => ({
      b_no: row.b_no,
      b_nm: row.b_nm,
      p_nm: row.p_nm,
      b_adr: row.b_adr,
      b_sector: row.b_sector,
      is_sme: row.is_sme,
      listing_status: row.listing_status,
      dataSource: row.data_source || "local",
      brand_name: row.brand_name || "",
      bStt: row.b_stt || "계속사업자",
      bSttCd: row.b_stt_cd || "01",
      npsSbscrbNmps: Number(row.nps_sbscrb_nmps || 0),
      npsChrgAmt: Number(row.nps_chrg_amt || 0),
      latestRevenue:
        row.latest_revenue !== null && row.latest_revenue !== undefined
          ? Number(row.latest_revenue)
          : 0,
      marketBoard:
        (row.market_board as "KOSPI" | "KOSDAQ" | null) ||
        resolveMarketBoard(row.listing_status),
    }));

  // Case 1: 10자리 사업자등록번호 정확 조회 (PK Index Scan ~0.05ms)
  if (isPureNumeric && cleanQ.length === 10) {
    const result = await query(
      `SELECT b_no, b_nm, p_nm, b_adr, b_sector, is_sme, listing_status, data_source, brand_name,
              b_stt, b_stt_cd, COALESCE(nps_sbscrb_nmps, 0) AS nps_sbscrb_nmps,
              COALESCE(nps_chrg_amt, 0) AS nps_chrg_amt,
              COALESCE(latest_revenue, 0) AS latest_revenue,
              market_board
       FROM businesses
       WHERE b_no = $1
         AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
       LIMIT 1`,
      [cleanQ]
    );
    return mapRows(result.rows);
  }

  // Case 2: 13자리 법인등록번호 조회 (idx_businesses_crno_clean / idx_businesses_corp_no_clean Index Scan ~0.1ms)
  if (isPureNumeric && cleanQ.length === 13) {
    const result = await query(
      `WITH matched AS (
         SELECT b_no, b_nm, p_nm, b_adr, b_sector, is_sme, listing_status, data_source, brand_name,
                b_stt, b_stt_cd, COALESCE(nps_sbscrb_nmps, 0) AS nps_sbscrb_nmps,
                COALESCE(nps_chrg_amt, 0) AS nps_chrg_amt,
                COALESCE(latest_revenue, 0) AS latest_revenue,
                market_board,
                COALESCE(nps_sbscrb_nmps, 0) AS emp, COALESCE(view_count, 0) AS views
         FROM businesses
         WHERE crno IS NOT NULL AND crno <> '' AND REPLACE(crno, '-', '') = $1
         UNION
         SELECT b_no, b_nm, p_nm, b_adr, b_sector, is_sme, listing_status, data_source, brand_name,
                b_stt, b_stt_cd, COALESCE(nps_sbscrb_nmps, 0) AS nps_sbscrb_nmps,
                COALESCE(nps_chrg_amt, 0) AS nps_chrg_amt,
                COALESCE(latest_revenue, 0) AS latest_revenue,
                market_board,
                COALESCE(nps_sbscrb_nmps, 0) AS emp, COALESCE(view_count, 0) AS views
         FROM businesses
         WHERE corp_no IS NOT NULL AND corp_no <> '' AND REPLACE(corp_no, '-', '') = $1
       )
       SELECT b_no, b_nm, p_nm, b_adr, b_sector, is_sme, listing_status, data_source, brand_name,
              b_stt, b_stt_cd, nps_sbscrb_nmps, nps_chrg_amt, latest_revenue, market_board
       FROM matched
       WHERE b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
       ORDER BY emp DESC, views DESC
       LIMIT $2`,
      [cleanQ, safeLimit]
    );
    return mapRows(result.rows);
  }

  const searchWord = `%${trimmed}%`;
  const prefixWord = `${trimmed}%`;

  // Case 3: 3글자 미만 짧은 검색어 ('토스', '기아', '삼성' 등) -> Full-Text Search 접두사 GIN 인덱스 (Seq Scan 0건)
  if (trimmed.length < 3) {
    const tokens = trimmed
      .replace(/[&|!():*'\\<>]/g, " ")
      .split(/\s+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (tokens.length === 0) return [];
    const tsQueryStr = tokens.map((t) => `${t}:*`).join(" & ");

    const result = await query(
      `WITH cands AS MATERIALIZED (
         SELECT b_no, b_nm, p_nm, b_adr, b_sector, is_sme, listing_status, data_source, brand_name,
                b_stt, b_stt_cd, COALESCE(nps_sbscrb_nmps, 0) AS nps_sbscrb_nmps,
                COALESCE(nps_chrg_amt, 0) AS nps_chrg_amt,
                COALESCE(latest_revenue, 0) AS latest_revenue,
                market_board,
                COALESCE(nps_sbscrb_nmps, 0) AS emp, COALESCE(view_count, 0) AS views
         FROM businesses
         WHERE to_tsvector(
                 'simple',
                 COALESCE(b_nm, '') || ' ' || COALESCE(brand_name, '') || ' ' || COALESCE(p_nm, '') || ' ' || COALESCE(b_adr, '')
               ) @@ to_tsquery('simple', $1)
         LIMIT 1200
       )
       SELECT b_no, b_nm, p_nm, b_adr, b_sector, is_sme, listing_status, data_source, brand_name,
              b_stt, b_stt_cd, nps_sbscrb_nmps, nps_chrg_amt, latest_revenue, market_board
       FROM cands
       WHERE b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
       ORDER BY
         CASE WHEN b_stt_cd = '01' THEN 0 ELSE 1 END ASC,
         CASE WHEN b_nm ~ '(기업인수목적|유동화|스팩|SPAC|제[0-9일이삼사오육칠팔구십]+차)' THEN 1 ELSE 0 END ASC,
         CASE
           WHEN b_nm = $2 THEN 1
           WHEN b_nm ILIKE $3 THEN 2
           WHEN brand_name ILIKE $3 THEN 3
           WHEN b_nm ILIKE $4 OR brand_name ILIKE $4 THEN 4
           WHEN p_nm ILIKE $4 THEN 5
           ELSE 6
         END ASC,
         emp DESC,
         views DESC
       LIMIT $5`,
      [tsQueryStr, trimmed, prefixWord, searchWord, safeLimit]
    );
    return mapRows(result.rows);
  }

  // Case 4: 3글자 이상 일반 검색어 -> pg_trgm GIN 인덱스 후보 800건 상한(MATERIALIZED CTE) 후 계속사업자·비SPC 우선 정렬
  const result = await query(
    `WITH cands AS MATERIALIZED (
       SELECT b_no, b_nm, p_nm, b_adr, b_sector, is_sme, listing_status, data_source, brand_name,
              b_stt, b_stt_cd, COALESCE(nps_sbscrb_nmps, 0) AS nps_sbscrb_nmps,
              COALESCE(nps_chrg_amt, 0) AS nps_chrg_amt,
              COALESCE(latest_revenue, 0) AS latest_revenue,
              market_board,
              COALESCE(nps_sbscrb_nmps, 0) AS emp, COALESCE(view_count, 0) AS views
       FROM businesses
       WHERE b_nm ILIKE $1
          OR brand_name ILIKE $1
          OR p_nm ILIKE $1
          OR b_adr ILIKE $1
       LIMIT 800
     )
     SELECT b_no, b_nm, p_nm, b_adr, b_sector, is_sme, listing_status, data_source, brand_name,
            b_stt, b_stt_cd, nps_sbscrb_nmps, nps_chrg_amt, latest_revenue, market_board
     FROM cands
     WHERE b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
     ORDER BY
       CASE WHEN b_stt_cd = '01' THEN 0 ELSE 1 END ASC,
       CASE WHEN b_nm ~ '(기업인수목적|유동화|스팩|SPAC|제[0-9일이삼사오육칠팔구십]+차)' THEN 1 ELSE 0 END ASC,
       CASE
         WHEN b_nm = $2 THEN 1
         WHEN b_nm ILIKE $3 THEN 2
         WHEN brand_name ILIKE $3 THEN 3
         WHEN b_nm ILIKE $1 OR brand_name ILIKE $1 THEN 4
         WHEN p_nm ILIKE $1 THEN 5
         ELSE 6
       END ASC,
       emp DESC,
       views DESC
     LIMIT $4`,
    [searchWord, trimmed, prefixWord, safeLimit]
  );
  return mapRows(result.rows);
}

// 상호명 정규화 필터 (법인 수식어 제거)
function extractCoreBrand(name: string): string {
  if (!name) return "";
  return name
    .replace(/\(.*?\)/g, "")
    .replace(/주식회사/g, "")
    .replace(/\(주\)/g, "")
    .replace(/（주）/g, "")
    .replace(/\(유\)/g, "")
    .replace(/유한회사/g, "")
    .replace(/\(사\)/g, "")
    .replace(/사단법인/g, "")
    .trim();
}

// 4. 기업 정보 등록/수정 (DART 및 API 크롤링 캐시용)
export async function upsertBusiness(biz: any) {
  const clean = biz.b_no.replace(/[^0-9]/g, "");
  
  // 업종 자가치유 (KSIC 코드 한글명 변환 및 삼성전자/SK하이닉스 수동 교정)
  const healedSector = getKsicName(biz.b_sector || "", clean);
  biz.b_sector = healedSector;
  
  const uselessSectors = ["상장 법인", "상장법인", "대기업", "중소기업", "일반기업", "중견기업", "기타 서비스업", "기타서비스업", "미등록 업종", "미등록업종", "법인 사업장", "-", ""];
  if (!biz.main_biz || uselessSectors.includes((biz.main_biz || "").trim())) {
    biz.main_biz = healedSector;
  }
  
  const core = extractCoreBrand(biz.b_nm);
  const brandVal = biz.brandName || biz.brand_name || (core ? `${core}, ${biz.b_nm}` : biz.b_nm);
  const regionHubSlug = resolveRegionHubSlug(biz.b_adr);
  const industryHubSlug = resolveIndustryHubSlug(biz.b_sector, biz.main_biz, biz.b_nm);
  const marketBoard = resolveMarketBoard(biz.listing_status);

  let latestFinYear: number | null = null;
  let latestRevenue: number | null = null;
  let latestOperatingIncome: number | null = null;
  if (Array.isArray(biz.history) && biz.history.length > 0) {
    const sortedHist = [...biz.history]
      .filter((h) => h && typeof h.year === "number")
      .sort((a, b) => b.year - a.year);
    if (sortedHist[0]) {
      latestFinYear = sortedHist[0].year;
      latestRevenue =
        sortedHist[0].revenue !== undefined && sortedHist[0].revenue !== null
          ? Number(sortedHist[0].revenue)
          : null;
      latestOperatingIncome =
        sortedHist[0].operatingIncome !== undefined && sortedHist[0].operatingIncome !== null
          ? Number(sortedHist[0].operatingIncome)
          : null;
    }
  }

  const cleanNullableText = (v: unknown): string | null => {
    const s = String(v ?? "").trim();
    if (!s || s === "-" || s === "N/A" || s === "NULL" || s === "null" || s === "해당없음" || s === "없음") {
      return null;
    }
    return s;
  };
  const cleanPositiveBigInt = (v: unknown): number | null => {
    if (v === null || v === undefined || v === "") return null;
    const cleaned = String(v).replace(/[^0-9.-]/g, "").trim();
    if (!cleaned) return null;
    const num = Math.round(Number(cleaned));
    return Number.isFinite(num) && num > 0 ? num : null;
  };

  const cleanPositiveInt = (v: unknown): number | null => {
    const num = cleanPositiveBigInt(v);
    if (num === null || num > 2147483647) return null;
    return num;
  };

  const auditorName = cleanNullableText(biz.auditorName ?? biz.auditor_name);
  const auditOpinion = cleanNullableText(biz.auditOpinion ?? biz.audit_opinion);
  const mainBank = cleanNullableText(biz.mainBank ?? biz.main_bank);
  const fscAvgSalary = cleanPositiveBigInt(biz.fscAvgSalary ?? biz.fsc_avg_salary);
  const fscAvgTenure = cleanNullableText(biz.fscAvgTenure ?? biz.fsc_avg_tenure);
  const rbfTaxType = cleanNullableText(biz.rbfTaxType ?? biz.rbf_tax_type);
  const taxTypeChangeDt = cleanNullableText(biz.taxTypeChangeDt ?? biz.tax_type_change_dt);
  const ntsCloseDate = cleanNullableText(biz.ntsCloseDate ?? biz.nts_close_date);
  const fscEmployees = cleanPositiveInt(biz.fscEmployees ?? biz.fsc_employees);
  const rawListingDate = cleanNullableText(biz.listingDate ?? biz.listing_date);
  const listingDate = rawListingDate ? rawListingDate.slice(0, 20) : null;
  const rawStockCode = cleanNullableText(biz.stockCode ?? biz.stock_code);
  const stockCode = rawStockCode ? rawStockCode.slice(0, 12) : null;
  const totalPatentCount = cleanPositiveInt(biz.totalPatentCount ?? biz.total_patent_count);
  const ftcChangeHistory = cleanNullableText(biz.ftcChangeHistory ?? biz.ftc_change_history);
  const rawFtcModifiedDate = cleanNullableText(biz.ftcModifiedDate ?? biz.ftc_modified_date);
  const ftcModifiedDate = rawFtcModifiedDate ? rawFtcModifiedDate.slice(0, 20) : null;

  // 1. Main Business upsert
  await query(`
    INSERT INTO businesses (
      b_no, b_nm, p_nm, start_dt, b_adr, b_sector, b_type, corp_no, dart_code,
      description, credit_rating, industry_rank, is_sme, listing_status, homepage, main_biz,
      is_audited, nps_sbscrb_nmps, nps_linked, corp_enm, crno, enp_tlno, enp_fxno, enp_pncd,
      enp_stac_nm, enp_main_biz_nm, data_source,
      mail_order_no, declare_org, goods_type, sell_type, close_date, rep_email, zip_cd,
      new_acqs_nmps, loss_sbscrb_nmps, tel_no, brand_name,
      nts_last_sync_at, nps_last_sync_at,
      tax_type, tax_type_cd,
      b_stt, b_stt_cd, nps_chrg_amt,
      region_hub_slug, industry_hub_slug, market_board,
      latest_fin_year, latest_revenue, latest_operating_income,
      auditor_name, audit_opinion, main_bank, fsc_avg_salary, fsc_avg_tenure,
      rbf_tax_type, tax_type_change_dt, nts_close_date,
      fsc_employees, listing_date, stock_code, total_patent_count, ftc_change_history, ftc_modified_date
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27,
      $28, $29, $30, $31, $32, $33, $34, $35, $36, $37, $38, $39, $40,
      $41, $42, $43, $44, $45,
      $46, $47, $48, $49, $50, $51,
      $52, $53, $54, $55, $56,
      $57, $58, $59,
      $60, $61, $62, $63, $64, $65
    ) ON CONFLICT (b_no) DO UPDATE SET
      b_nm = CASE
        WHEN COALESCE(TRIM(EXCLUDED.b_nm), '') IN ('', '상호 정보 없음', '상호 미등록 사업자', '불러오는 중...')
          AND COALESCE(TRIM(businesses.b_nm), '') NOT IN ('', '상호 정보 없음', '상호 미등록 사업자', '불러오는 중...')
        THEN businesses.b_nm
        ELSE EXCLUDED.b_nm
      END,
      p_nm = COALESCE(NULLIF(NULLIF(EXCLUDED.p_nm, ''), '-'), businesses.p_nm),
      start_dt = COALESCE(NULLIF(NULLIF(EXCLUDED.start_dt, ''), '-'), businesses.start_dt),
      b_adr = CASE
        WHEN COALESCE(TRIM(EXCLUDED.b_adr), '') IN ('', '-', '주소 정보 없음 (공시 비대상)')
          AND COALESCE(TRIM(businesses.b_adr), '') NOT IN ('', '-', '주소 정보 없음 (공시 비대상)')
        THEN businesses.b_adr
        ELSE EXCLUDED.b_adr
      END,
      b_sector = CASE
        WHEN COALESCE(TRIM(EXCLUDED.b_sector), '') IN ('', '-', '기타 서비스업', '기타서비스업', '미등록 업종', '미등록업종', '법인 사업장')
          AND COALESCE(TRIM(businesses.b_sector), '') NOT IN ('', '-', '기타 서비스업', '기타서비스업', '미등록 업종', '미등록업종', '법인 사업장')
        THEN businesses.b_sector
        ELSE EXCLUDED.b_sector
      END,
      b_type = COALESCE(NULLIF(NULLIF(EXCLUDED.b_type, ''), '-'), businesses.b_type),
      corp_no = COALESCE(NULLIF(NULLIF(EXCLUDED.corp_no, ''), '-'), businesses.corp_no),
      dart_code = COALESCE(NULLIF(NULLIF(EXCLUDED.dart_code, ''), '-'), businesses.dart_code),
      description = COALESCE(NULLIF(EXCLUDED.description, ''), businesses.description),
      credit_rating = COALESCE(NULLIF(NULLIF(EXCLUDED.credit_rating, ''), '-'), businesses.credit_rating),
      industry_rank = COALESCE(NULLIF(NULLIF(EXCLUDED.industry_rank, ''), '-'), businesses.industry_rank),
      is_sme = COALESCE(NULLIF(NULLIF(EXCLUDED.is_sme, ''), '-'), businesses.is_sme),
      listing_status = CASE
        WHEN COALESCE(TRIM(EXCLUDED.listing_status), '') IN ('', '-', '비상장')
          AND COALESCE(TRIM(businesses.listing_status), '') NOT IN ('', '-', '비상장')
        THEN businesses.listing_status
        ELSE COALESCE(NULLIF(EXCLUDED.listing_status, ''), businesses.listing_status)
      END,
      homepage = COALESCE(NULLIF(NULLIF(EXCLUDED.homepage, ''), '-'), businesses.homepage),
      main_biz = CASE
        WHEN COALESCE(TRIM(EXCLUDED.main_biz), '') IN ('', '-', '기타 서비스업', '기타서비스업', '미등록 업종', '미등록업종', '법인 사업장')
          AND COALESCE(TRIM(businesses.main_biz), '') NOT IN ('', '-', '기타 서비스업', '기타서비스업', '미등록 업종', '미등록업종', '법인 사업장')
        THEN businesses.main_biz
        ELSE EXCLUDED.main_biz
      END,
      is_audited = (COALESCE(businesses.is_audited, false) OR COALESCE(EXCLUDED.is_audited, false)),
      nps_sbscrb_nmps = CASE
        WHEN COALESCE(EXCLUDED.nps_sbscrb_nmps, 0) = 0 AND COALESCE(businesses.nps_sbscrb_nmps, 0) > 0
        THEN businesses.nps_sbscrb_nmps
        ELSE EXCLUDED.nps_sbscrb_nmps
      END,
      nps_linked = CASE
        WHEN COALESCE(EXCLUDED.nps_sbscrb_nmps, 0) = 0 AND COALESCE(businesses.nps_sbscrb_nmps, 0) > 0
        THEN businesses.nps_linked
        ELSE EXCLUDED.nps_linked
      END,
      corp_enm = COALESCE(NULLIF(EXCLUDED.corp_enm, ''), businesses.corp_enm),
      crno = COALESCE(NULLIF(NULLIF(EXCLUDED.crno, ''), '-'), businesses.crno),
      enp_tlno = CASE
        WHEN COALESCE(TRIM(businesses.phone_override), '') <> '' THEN businesses.phone_override
        ELSE COALESCE(NULLIF(NULLIF(EXCLUDED.enp_tlno, ''), '-'), businesses.enp_tlno)
      END,
      enp_fxno = COALESCE(NULLIF(NULLIF(EXCLUDED.enp_fxno, ''), '-'), businesses.enp_fxno),
      enp_pncd = COALESCE(NULLIF(NULLIF(EXCLUDED.enp_pncd, ''), '-'), businesses.enp_pncd),
      enp_stac_nm = COALESCE(NULLIF(NULLIF(EXCLUDED.enp_stac_nm, ''), '-'), businesses.enp_stac_nm),
      enp_main_biz_nm = COALESCE(NULLIF(NULLIF(EXCLUDED.enp_main_biz_nm, ''), '-'), businesses.enp_main_biz_nm),
      data_source = EXCLUDED.data_source,
      mail_order_no = COALESCE(NULLIF(NULLIF(EXCLUDED.mail_order_no, ''), '-'), businesses.mail_order_no),
      declare_org = COALESCE(NULLIF(NULLIF(EXCLUDED.declare_org, ''), '-'), businesses.declare_org),
      goods_type = COALESCE(NULLIF(NULLIF(EXCLUDED.goods_type, ''), '-'), businesses.goods_type),
      sell_type = COALESCE(NULLIF(NULLIF(EXCLUDED.sell_type, ''), '-'), businesses.sell_type),
      close_date = COALESCE(NULLIF(NULLIF(EXCLUDED.close_date, ''), '-'), businesses.close_date),
      rep_email = COALESCE(NULLIF(NULLIF(EXCLUDED.rep_email, ''), '-'), businesses.rep_email),
      zip_cd = COALESCE(NULLIF(NULLIF(EXCLUDED.zip_cd, ''), '-'), businesses.zip_cd),
      new_acqs_nmps = CASE
        WHEN COALESCE(EXCLUDED.nps_sbscrb_nmps, 0) = 0 AND COALESCE(businesses.nps_sbscrb_nmps, 0) > 0
        THEN businesses.new_acqs_nmps
        ELSE EXCLUDED.new_acqs_nmps
      END,
      loss_sbscrb_nmps = CASE
        WHEN COALESCE(EXCLUDED.nps_sbscrb_nmps, 0) = 0 AND COALESCE(businesses.nps_sbscrb_nmps, 0) > 0
        THEN businesses.loss_sbscrb_nmps
        ELSE EXCLUDED.loss_sbscrb_nmps
      END,
      tel_no = CASE
        WHEN COALESCE(TRIM(businesses.phone_override), '') <> '' THEN businesses.phone_override
        ELSE COALESCE(NULLIF(NULLIF(EXCLUDED.tel_no, ''), '-'), businesses.tel_no)
      END,
      brand_name = CASE
        WHEN COALESCE(TRIM(EXCLUDED.brand_name), '') IN ('', '상호 정보 없음', '상호 미등록 사업자')
          AND COALESCE(TRIM(businesses.brand_name), '') NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
        THEN businesses.brand_name
        ELSE COALESCE(NULLIF(EXCLUDED.brand_name, ''), businesses.brand_name)
      END,
      nts_last_sync_at = COALESCE(EXCLUDED.nts_last_sync_at, businesses.nts_last_sync_at),
      nps_last_sync_at = COALESCE(EXCLUDED.nps_last_sync_at, businesses.nps_last_sync_at),
      tax_type = COALESCE(NULLIF(EXCLUDED.tax_type, ''), businesses.tax_type),
      tax_type_cd = COALESCE(NULLIF(EXCLUDED.tax_type_cd, ''), businesses.tax_type_cd),
      b_stt = COALESCE(NULLIF(EXCLUDED.b_stt, ''), businesses.b_stt),
      b_stt_cd = COALESCE(NULLIF(EXCLUDED.b_stt_cd, ''), businesses.b_stt_cd),
      nps_chrg_amt = CASE
        WHEN COALESCE(EXCLUDED.nps_sbscrb_nmps, 0) = 0 AND COALESCE(businesses.nps_sbscrb_nmps, 0) > 0
        THEN businesses.nps_chrg_amt
        ELSE COALESCE(NULLIF(EXCLUDED.nps_chrg_amt, 0), businesses.nps_chrg_amt)
      END,
      region_hub_slug = COALESCE(EXCLUDED.region_hub_slug, businesses.region_hub_slug),
      industry_hub_slug = COALESCE(EXCLUDED.industry_hub_slug, businesses.industry_hub_slug),
      market_board = COALESCE(EXCLUDED.market_board, businesses.market_board),
      latest_fin_year = COALESCE(EXCLUDED.latest_fin_year, businesses.latest_fin_year),
      latest_revenue = COALESCE(EXCLUDED.latest_revenue, businesses.latest_revenue),
      latest_operating_income = COALESCE(EXCLUDED.latest_operating_income, businesses.latest_operating_income),
      auditor_name = COALESCE(NULLIF(EXCLUDED.auditor_name, ''), businesses.auditor_name),
      audit_opinion = COALESCE(NULLIF(EXCLUDED.audit_opinion, ''), businesses.audit_opinion),
      main_bank = COALESCE(NULLIF(EXCLUDED.main_bank, ''), businesses.main_bank),
      fsc_avg_salary = COALESCE(NULLIF(EXCLUDED.fsc_avg_salary, 0), businesses.fsc_avg_salary),
      fsc_avg_tenure = COALESCE(NULLIF(EXCLUDED.fsc_avg_tenure, ''), businesses.fsc_avg_tenure),
      rbf_tax_type = COALESCE(NULLIF(EXCLUDED.rbf_tax_type, ''), businesses.rbf_tax_type),
      tax_type_change_dt = COALESCE(NULLIF(EXCLUDED.tax_type_change_dt, ''), businesses.tax_type_change_dt),
      nts_close_date = COALESCE(NULLIF(EXCLUDED.nts_close_date, ''), businesses.nts_close_date),
      fsc_employees = COALESCE(NULLIF(EXCLUDED.fsc_employees, 0), businesses.fsc_employees),
      listing_date = COALESCE(NULLIF(EXCLUDED.listing_date, ''), businesses.listing_date),
      stock_code = COALESCE(NULLIF(EXCLUDED.stock_code, ''), businesses.stock_code),
      total_patent_count = COALESCE(NULLIF(EXCLUDED.total_patent_count, 0), businesses.total_patent_count),
      ftc_change_history = COALESCE(NULLIF(EXCLUDED.ftc_change_history, ''), businesses.ftc_change_history),
      ftc_modified_date = COALESCE(NULLIF(EXCLUDED.ftc_modified_date, ''), businesses.ftc_modified_date)
  `, [
    clean, biz.b_nm, biz.p_nm, biz.start_dt, biz.b_adr, biz.b_sector, biz.b_type, biz.corp_no || "", biz.dart_code || "",
    biz.description || "", biz.credit_rating || "", biz.industry_rank || "", biz.is_sme || "", biz.listing_status || "",
    biz.homepage || "", biz.main_biz || "", biz.is_audited || false, biz.npsSbscrbNmps || 0, biz.npsLinked || false,
    biz.corpEnm || "", biz.crno || "", biz.enpTlno || "", biz.enpFxno || "", biz.enpPncd || "", biz.enpStacNm || "",
    biz.enpMainBizNm || "", biz.dataSource || "local",
    biz.mailOrderNo || "", biz.declareOrg || "", biz.goodsType || "", biz.sellType || "", biz.closeDate || "", biz.repEmail || "", biz.zipCd || "",
    biz.newAcqsNmps || 0, biz.lossSbscrbNmps || 0, biz.telNo || "", brandVal,
    biz.ntsLastSyncAt || null, biz.npsLastSyncAt || null,
    biz.taxType || "부가가치세 일반과세자", biz.taxTypeCd || "01",
    biz.bStt || biz.b_stt || "계속사업자", biz.bSttCd || biz.b_stt_cd || "01",
    biz.npsChrgAmt || 0,
    regionHubSlug, industryHubSlug, marketBoard,
    latestFinYear, latestRevenue, latestOperatingIncome,
    auditorName, auditOpinion, mainBank, fscAvgSalary, fscAvgTenure,
    rbfTaxType, taxTypeChangeDt, ntsCloseDate,
    fscEmployees, listingDate, stockCode, totalPatentCount, ftcChangeHistory, ftcModifiedDate
  ]);

  // 1.1. 신규 설립일 타임라인 자동 갱신 (YYYYMMDD 8자리 유효 날짜일 때만 적재하여 '-' 오염 차단)
  const cleanStartDt = String(biz.start_dt || "").replace(/[^0-9]/g, "");
  if (/^\d{8}$/.test(cleanStartDt)) {
    await query(`
      INSERT INTO business_timeline (b_no, event_date, event_title, event_description)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (b_no, event_date, event_title) DO NOTHING
    `, [clean, cleanStartDt, "법인 설립", `${biz.b_nm} 설립 및 개업`]);
  }

  // 1.2. 국민연금 월별 고용 이력 적재 (API에서 최근 월별 리스트가 넘어온 경우 전체 적재, 아니면 당월 1건 적재)
  if (biz.employmentHistory && Array.isArray(biz.employmentHistory) && biz.employmentHistory.length > 0) {
    for (const eh of biz.employmentHistory) {
      if (!eh.recordMonth) continue;
      try {
        await query(`
          INSERT INTO business_employment_history (
            b_no, record_month, employees, new_acquisitions, losses, nps_charge_amount
          ) VALUES ($1, $2, $3, $4, $5, $6)
          ON CONFLICT (b_no, record_month) DO UPDATE SET
            employees = EXCLUDED.employees,
            new_acquisitions = EXCLUDED.new_acquisitions,
            losses = EXCLUDED.losses,
            nps_charge_amount = EXCLUDED.nps_charge_amount
        `, [
          clean,
          eh.recordMonth,
          eh.employees || 0,
          eh.newAcquisitions || 0,
          eh.losses || 0,
          eh.npsChargeAmount || 0
        ]);
      } catch (e) {
        console.error("Failed to upsert employmentHistory item:", e);
      }
    }
  } else if (biz.npsLinked && biz.npsSbscrbNmps > 0) {
    let recordMonth = "";
    const cleanBasDt = (biz.npsDataCrtYm || biz.basDt || "").replace(/[^0-9]/g, "");
    if (cleanBasDt.length >= 6) {
      recordMonth = `${cleanBasDt.substring(0, 4)}-${cleanBasDt.substring(4, 6)}`;
    } else {
      const d = new Date();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      recordMonth = `${d.getFullYear()}-${mm}`;
    }

    try {
      await query(`
        INSERT INTO business_employment_history (
          b_no, record_month, employees, new_acquisitions, losses, nps_charge_amount
        ) VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (b_no, record_month) DO UPDATE SET
          employees = EXCLUDED.employees,
          new_acquisitions = EXCLUDED.new_acquisitions,
          losses = EXCLUDED.losses,
          nps_charge_amount = EXCLUDED.nps_charge_amount
      `, [
        clean,
        recordMonth,
        biz.npsSbscrbNmps || 0,
        biz.newAcqsNmps || 0,
        biz.lossSbscrbNmps || 0,
        biz.npsChrgAmt || 0
      ]);
      console.log(`[Employment History Cache] Saved history for ${biz.b_nm} (${clean}) at ${recordMonth}`);
    } catch (e) {
      console.error("Failed to upsert employment history:", e);
    }
  }

  // 2. 재무이력 갱신 (기존 구버전 추정 데이터를 정리하고 실제 수집된 재무 데이터로 교체)
  if (biz.history && Array.isArray(biz.history)) {
    const uniqueHistoryMap = new Map<number, any>();
    for (const h of biz.history) {
      if (h && typeof h.year === "number") {
        uniqueHistoryMap.set(h.year, h);
      }
    }

    if (uniqueHistoryMap.size > 0) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        for (const h of uniqueHistoryMap.values()) {
          await client.query(
            `INSERT INTO business_history (
              b_no, year, revenue, operating_income, net_income, total_assets, total_liabilities, total_equity, employees
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            ON CONFLICT (b_no, year) DO UPDATE SET
              revenue = EXCLUDED.revenue,
              operating_income = EXCLUDED.operating_income,
              net_income = EXCLUDED.net_income,
              total_assets = EXCLUDED.total_assets,
              total_liabilities = EXCLUDED.total_liabilities,
              total_equity = EXCLUDED.total_equity,
              employees = CASE WHEN EXCLUDED.employees > 0 THEN EXCLUDED.employees ELSE business_history.employees END`,
            [
              clean,
              h.year,
              h.revenue || 0,
              h.operatingIncome || 0,
              h.netIncome || 0,
              h.totalAssets || 0,
              h.totalLiabilities || 0,
              h.totalEquity || 0,
              h.employees || 0,
            ]
          );
        }
        await client.query("COMMIT");
      } catch (txErr) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("Failed to transactionally update business_history:", txErr);
      } finally {
        client.release();
      }
    }
  }

  // 실존 기업이 정상 적재/갱신된 경우 과거 잘못 등록된 블랙리스트 항목 자동 해제
  if (clean.length === 10) {
    await query("DELETE FROM invalid_businesses WHERE b_no = $1", [clean]).catch(() => {});
  }
}

// 1-1. 실제 사용자 상세 페이지 진입 시에만 조회수 및 실시간 로그 1회 기록 (프리패치 및 백그라운드 리프레시 제외)
export async function recordBusinessView(bNo: string): Promise<void> {
  const clean = bNo.replace(/[^0-9]/g, "");
  if (clean.length !== 10) return;
  try {
    const res = await query(
      "UPDATE businesses SET view_count = view_count + 1 WHERE b_no = $1 RETURNING b_no",
      [clean]
    );
    if ((res.rowCount ?? 0) > 0) {
      await query("INSERT INTO business_view_logs (b_no) VALUES ($1)", [clean]);
    }
  } catch (err) {
    console.error("Failed to record view metrics:", err);
  }
}

// 5. 미등록/폐업 블랙리스트 제한 조회 (단건 확인은 isInvalidBusiness 사용)
export async function getInvalidBusinesses(limit: number = 500) {
  const safeLimit = Math.min(2000, Math.max(1, limit));
  const result = await query("SELECT b_no FROM invalid_businesses LIMIT $1", [safeLimit]);
  return result.rows.map((r) => r.b_no);
}

// 5-1. 단일 사업자번호 블랙리스트 여부 초고속 단건 확인 (전체 테이블 풀스캔 방지)
export async function isInvalidBusiness(bNo: string): Promise<boolean> {
  const clean = bNo.replace(/[^0-9]/g, "");
  if (clean.length !== 10) return true;
  const result = await query("SELECT 1 FROM invalid_businesses WHERE b_no = $1 LIMIT 1", [clean]);
  return result.rows.length > 0;
}

// 6. 미등록 블랙리스트 등록
export async function addInvalidBusiness(bNo: string) {
  const clean = bNo.replace(/[^0-9]/g, "");
  await query("INSERT INTO invalid_businesses (b_no) VALUES ($1) ON CONFLICT (b_no) DO NOTHING", [clean]);
}

interface PopularQuickLinkItem {
  name: string;
  no: string;
}

let cachedPopularLinks: PopularQuickLinkItem[] | null = null;
let cachedPopularLinksAt = 0;
let inFlightPopularLinks: Promise<PopularQuickLinkItem[]> | null = null;
const POPULAR_LINKS_TTL_MS = 5 * 60 * 1000; // 5분 서버 인메모리 캐시

// 8-1. 24시간 실시간 조회 로그 기반 인기 추천 기업 (전체 테이블 LEFT JOIN + GROUP BY 풀스캔 차단)
export async function getPopularQuickLinks(limit: number = 6): Promise<PopularQuickLinkItem[]> {
  const safeLimit = Math.max(1, Math.min(10, limit));
  const now = Date.now();

  if (cachedPopularLinks && now - cachedPopularLinksAt < POPULAR_LINKS_TTL_MS) {
    return cachedPopularLinks.slice(0, safeLimit);
  }

  const refreshTask = async (): Promise<PopularQuickLinkItem[]> => {
    try {
      const popularBizRes = await query(
        `WITH recent_logs AS (
           SELECT b_no, COUNT(*)::int AS recent_views
           FROM business_view_logs
           WHERE viewed_at >= NOW() - INTERVAL '24 hours'
           GROUP BY b_no
           ORDER BY recent_views DESC
           LIMIT 20
         ),
         ranked AS (
           SELECT b.b_no, b.b_nm, b.brand_name, r.recent_views,
                  COALESCE(b.view_count, 0) AS view_count,
                  COALESCE(b.nps_sbscrb_nmps, 0) AS nps_sbscrb_nmps
           FROM recent_logs r
           JOIN businesses b ON b.b_no = r.b_no
           WHERE b.b_nm IS NOT NULL AND b.b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
           UNION ALL
           (
             SELECT b.b_no, b.b_nm, b.brand_name, 0 AS recent_views,
                    COALESCE(b.view_count, 0) AS view_count,
                    COALESCE(b.nps_sbscrb_nmps, 0) AS nps_sbscrb_nmps
             FROM businesses b
             WHERE b.b_nm IS NOT NULL
               AND b.b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
               AND NOT EXISTS (SELECT 1 FROM recent_logs r2 WHERE r2.b_no = b.b_no)
             ORDER BY b.view_count DESC NULLS LAST, b.nps_sbscrb_nmps DESC NULLS LAST
             LIMIT 10
           )
         )
         SELECT b_no, b_nm, brand_name
         FROM ranked
         ORDER BY recent_views DESC, view_count DESC, nps_sbscrb_nmps DESC
         LIMIT 10`
      );

      const mapped = popularBizRes.rows.map((row: any) => {
        let shortName = row.b_nm;
        if (row.brand_name) {
          const brandPrefix = row.brand_name.split(",")[0].trim();
          if (brandPrefix && brandPrefix !== "상호 미등록 사업자" && brandPrefix !== "상호 정보 없음") {
            shortName = brandPrefix;
          }
        }
        return { name: shortName, no: row.b_no };
      });

      cachedPopularLinks = mapped;
      cachedPopularLinksAt = Date.now();
      return mapped;
    } catch (err) {
      console.error("Failed to fetch popular quick links:", err);
      return cachedPopularLinks || [];
    } finally {
      inFlightPopularLinks = null;
    }
  };

  if (cachedPopularLinks) {
    if (!inFlightPopularLinks) {
      inFlightPopularLinks = refreshTask();
    }
    return cachedPopularLinks.slice(0, safeLimit);
  }

  if (!inFlightPopularLinks) {
    inFlightPopularLinks = refreshTask();
  }
  const fresh = await inFlightPopularLinks;
  return fresh.slice(0, safeLimit);
}

interface RecommendedCacheEntry {
  expiresAt: number;
  items: Array<{
    b_no: string;
    b_nm: string;
    b_adr: string;
    b_sector: string;
    is_sme: string;
    listing_status: string;
    dataSource: "public" | "local" | "estimated";
  }>;
}

const recommendedBizCache = new Map<string, RecommendedCacheEntry>();
const RECOMMENDED_CACHE_TTL_MS = 30 * 60 * 1000; // 30분 지역·업종 허브별 서버 메모리 캐시

// 9. 주변 기업 및 유사 사업자 추천 조회 (100% 부분 복합 B-Tree 인덱스 스캔: LIKE / OR / ORDER BY CASE WHEN 풀스캔 완전 제거)
export async function getRecommendedBusinesses(
  bNo: string,
  bAdr: string,
  bSector: string,
  isSme: string
) {
  const cleanBNo = bNo.replace(/[^0-9]/g, "");
  const regionSlug = resolveRegionHubSlug(bAdr);
  const industrySlug = resolveIndustryHubSlug(bSector);
  const cleanSector = (bSector || "").trim();
  const hasExactSector = Boolean(
    cleanSector && cleanSector !== "-" && cleanSector !== "미등록 업종"
  );

  const cacheKey = `${regionSlug || ""}|${industrySlug || ""}|${!regionSlug && !industrySlug ? cleanSector : ""}|${isSme || ""}`;
  const now = Date.now();
  const cached = recommendedBizCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.items.filter((item) => item.b_no !== cleanBNo).slice(0, 4);
  }

  const queries: Array<Promise<{ rows: any[] }>> = [];

  // 1) 동일 권역/업무지구 허브 인덱스 스캔 (idx_businesses_dir_region_top ~0.15ms)
  if (regionSlug) {
    queries.push(
      query(
        `SELECT b_no, b_nm, b_adr, b_sector, is_sme, listing_status, data_source
         FROM businesses
         WHERE b_stt_cd = '01'
           AND region_hub_slug = $1
           AND b_nm IS NOT NULL
           AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
         ORDER BY nps_sbscrb_nmps DESC NULLS LAST, latest_revenue DESC NULLS LAST, view_count DESC NULLS LAST, b_no ASC
         LIMIT 12`,
        [regionSlug]
      )
    );
  }

  // 2) 동일 산업군 허브 인덱스 스캔 (idx_businesses_dir_industry_top ~0.15ms)
  if (industrySlug) {
    queries.push(
      query(
        `SELECT b_no, b_nm, b_adr, b_sector, is_sme, listing_status, data_source
         FROM businesses
         WHERE b_stt_cd = '01'
           AND industry_hub_slug = $1
           AND b_nm IS NOT NULL
           AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
         ORDER BY nps_sbscrb_nmps DESC NULLS LAST, latest_revenue DESC NULLS LAST, view_count DESC NULLS LAST, b_no ASC
         LIMIT 12`,
        [industrySlug]
      )
    );
  }

  // 3) 허브 미매칭 시 업종 정확일치 부분 복합 인덱스 스캔 (idx_businesses_b_sector_view_top ~0.15ms)
  if (queries.length === 0 && hasExactSector) {
    queries.push(
      query(
        `SELECT b_no, b_nm, b_adr, b_sector, is_sme, listing_status, data_source
         FROM businesses
         WHERE b_stt_cd = '01'
           AND b_sector = $1
           AND b_nm IS NOT NULL
           AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
         ORDER BY view_count DESC NULLS LAST, b_no ASC
         LIMIT 10`,
        [cleanSector]
      )
    );
  }

  const results = await Promise.all(queries);
  const scoreMap = new Map<string, { score: number; row: any }>();

  results.forEach((res, idx) => {
    const baseBonus = idx === 0 && regionSlug ? 50 : 40;
    for (const row of res.rows) {
      const prev = scoreMap.get(row.b_no);
      const smeBonus = isSme && row.is_sme === isSme ? 10 : 0;
      const added = baseBonus + (prev ? 0 : smeBonus);
      if (prev) {
        prev.score += baseBonus;
      } else {
        scoreMap.set(row.b_no, { score: added, row });
      }
    }
  });

  // 4) 최종 보강: 후보가 5개 미만이면 대표 검증기업 인덱스(idx_businesses_dir_emp_top)에서 보충
  if (scoreMap.size < 5) {
    const fallbackRes = await query(
      `SELECT b_no, b_nm, b_adr, b_sector, is_sme, listing_status, data_source
       FROM businesses
       WHERE b_stt_cd = '01'
         AND nps_sbscrb_nmps > 0
         AND b_nm IS NOT NULL
         AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
       ORDER BY nps_sbscrb_nmps DESC NULLS LAST, b_no ASC
       LIMIT 8`
    );
    for (const row of fallbackRes.rows) {
      if (!scoreMap.has(row.b_no)) {
        scoreMap.set(row.b_no, { score: 10, row });
      }
    }
  }

  const items = Array.from(scoreMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
    .map(({ row }) => ({
      b_no: row.b_no,
      b_nm: row.b_nm,
      b_adr: row.b_adr,
      b_sector: row.b_sector,
      is_sme: row.is_sme,
      listing_status: row.listing_status,
      dataSource: row.data_source || "local",
    }));

  if (recommendedBizCache.size > 300) {
    const oldestKey = recommendedBizCache.keys().next().value;
    if (oldestKey) recommendedBizCache.delete(oldestKey);
  }
  recommendedBizCache.set(cacheKey, {
    expiresAt: now + RECOMMENDED_CACHE_TTL_MS,
    items,
  });

  return items.filter((item) => item.b_no !== cleanBNo).slice(0, 4);
}

export interface PeerCompetitorItem {
  b_no: string;
  company_name: string;
  nps_sbscrb_nmps: number | null;
  nps_est_avg_salary: number | null;
  latest_revenue: number | null;
  industry_name: string | null;
}

const peerPoolCache = new Map<string, { expiresAt: number; rows: PeerCompetitorItem[] }>();
const PEER_POOL_CACHE_TTL_MS = 15 * 60 * 1000;

/**
 * 9-1. 동일 지역·업종 주요 경쟁 기업 1:1 비교 후보군 조회
 * - 신규 부분 복합 인덱스 `idx_businesses_region_industry_tier1` 전용 스캔 (`Seq Scan` 및 SQL `ORDER BY ABS(...)` 0건)
 * - 최대 24건을 인덱스 순서로 선조회한 뒤 Node.js 메모리에서 임직원·매출 규모 근접도로 최종 `limit`건 선별
 */
export async function getPeerCompetitorsForBiz(params: {
  bNo: string;
  regionSlug: string | null;
  industrySlug: string | null;
  employees?: number | null;
  revenue?: number | null;
  limit?: number;
}): Promise<PeerCompetitorItem[]> {
  const cleanBNo = String(params.bNo || "").replace(/[^0-9]/g, "");
  const regionSlug = params.regionSlug?.trim() || null;
  const industrySlug = params.industrySlug?.trim() || null;
  const limit = Math.min(8, Math.max(1, params.limit ?? 4));

  if (!regionSlug || !industrySlug || cleanBNo.length !== 10) {
    return [];
  }

  try {
    const cacheKey = `${regionSlug}|${industrySlug}`;
    const now = Date.now();
    let poolRows: PeerCompetitorItem[] | null = null;
    const cached = peerPoolCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      poolRows = cached.rows;
    } else {
      const res = await query(
        `SELECT b_no, b_nm, nps_sbscrb_nmps, nps_chrg_amt, latest_revenue, b_sector
         FROM public.businesses
         WHERE b_stt_cd = '01'
           AND region_hub_slug = $1
           AND industry_hub_slug = $2
           AND b_no <> $3
         ORDER BY nps_sbscrb_nmps DESC NULLS LAST, latest_revenue DESC NULLS LAST, b_no ASC
         LIMIT 24`,
        [regionSlug, industrySlug, cleanBNo]
      );

      poolRows = res.rows
        .filter((r: any) => {
          const nm = String(r.b_nm || "").trim();
          return Boolean(
            nm &&
              nm !== "상호 정보 없음" &&
              nm !== "상호 미등록 사업자" &&
              nm !== "불러오는 중..."
          );
        })
        .map((r: any): PeerCompetitorItem => {
          const emps = r.nps_sbscrb_nmps ? Number(r.nps_sbscrb_nmps) : 0;
          const chrg = r.nps_chrg_amt ? Number(r.nps_chrg_amt) : 0;
          const sal = estimateAnnualSalaryManwon(chrg, emps);
          const rev =
            r.latest_revenue !== null && r.latest_revenue !== undefined
              ? Number(r.latest_revenue)
              : null;
          const rawSector = String(r.b_sector || "").trim();
          const industryName =
            rawSector && rawSector !== "-" && rawSector !== "미등록 업종"
              ? rawSector
              : null;

          return {
            b_no: String(r.b_no),
            company_name: String(r.b_nm).trim(),
            nps_sbscrb_nmps: emps > 0 ? emps : null,
            nps_est_avg_salary: sal ? sal.yearlyManwon : null,
            latest_revenue: rev !== null && Number.isFinite(rev) && rev > 0 ? Math.round(rev * 10) / 10 : null,
            industry_name: industryName,
          };
        });

      if (peerPoolCache.size > 300) {
        const oldest = peerPoolCache.keys().next().value;
        if (oldest) peerPoolCache.delete(oldest);
      }
      peerPoolCache.set(cacheKey, {
        expiresAt: now + PEER_POOL_CACHE_TTL_MS,
        rows: poolRows,
      });
    }

    const candidates = poolRows.filter((item) => item.b_no !== cleanBNo);
    if (candidates.length === 0) return [];

    const targetEmp = params.employees && params.employees > 0 ? Number(params.employees) : null;
    const targetRev = params.revenue && params.revenue > 0 ? Number(params.revenue) : null;

    if (targetEmp === null && targetRev === null) {
      return candidates.slice(0, limit);
    }

    const scored = candidates.map((item, idx) => {
      let dist = 0;
      if (targetEmp !== null) {
        dist +=
          item.nps_sbscrb_nmps && item.nps_sbscrb_nmps > 0
            ? Math.abs(Math.log10(item.nps_sbscrb_nmps + 1) - Math.log10(targetEmp + 1))
            : 3.0;
      }
      if (targetRev !== null) {
        dist +=
          item.latest_revenue && item.latest_revenue > 0
            ? Math.abs(Math.log10(item.latest_revenue + 1) - Math.log10(targetRev + 1))
            : 3.0;
      }
      return { item, dist, idx };
    });

    scored.sort((a, b) => {
      if (Math.abs(a.dist - b.dist) > 0.001) return a.dist - b.dist;
      return a.idx - b.idx;
    });

    return scored.slice(0, limit).map((s) => s.item);
  } catch (err) {
    console.error("[getPeerCompetitorsForBiz] Indexed peer query failed:", err);
    return [];
  }
}

// 10. 수정 요청 등록 (business_edit_requests)
export async function addEditRequest(req: {
  b_no: string;
  requester_type: string;
  requester_email: string;
  proposed_brand_name?: string;
  proposed_homepage?: string;
  proposed_description?: string;
  proposed_timeline?: any;
  proposed_b_nm?: string;
}) {
  const cleanBNo = req.b_no.replace(/[^0-9]/g, "");
  const result = await query(`
    INSERT INTO business_edit_requests (
      b_no, requester_type, requester_email, proposed_brand_name, proposed_homepage, proposed_description, proposed_timeline, proposed_b_nm
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    RETURNING id
  `, [
    cleanBNo,
    req.requester_type,
    req.requester_email,
    req.proposed_brand_name || null,
    req.proposed_homepage || null,
    req.proposed_description || null,
    req.proposed_timeline ? JSON.stringify(req.proposed_timeline) : null,
    req.proposed_b_nm || null
  ]);
  return result.rows[0]?.id;
}

// 11. 대기중인 수정 요청 목록 조회 (businesses 상호명 조인)
export async function getPendingEditRequests() {
  const result = await query(`
    SELECT r.id, r.b_no, b.b_nm, b.brand_name as "currentBrandName", b.homepage as "currentHomepage",
           b.description as "currentDescription", r.requester_type as "requesterType", r.requester_email as "requesterEmail",
           r.proposed_brand_name as "proposedBrandName", r.proposed_homepage as "proposedHomepage",
           r.proposed_description as "proposedDescription", r.proposed_timeline as "proposedTimeline",
           r.status, r.created_at as "createdAt", r.proposed_b_nm as "proposedBusinessName"
    FROM business_edit_requests r
    JOIN businesses b ON r.b_no = b.b_no
    WHERE r.status = 'pending'
    ORDER BY r.created_at DESC
  `);
  return result.rows.map(row => ({
    id: row.id,
    b_no: row.b_no,
    b_nm: row.b_nm,
    currentBrandName: row.currentBrandName || "",
    currentHomepage: row.currentHomepage || "",
    currentDescription: row.currentDescription || "",
    requesterType: row.requesterType,
    requesterEmail: row.requesterEmail,
    proposedBrandName: row.proposedBrandName || "",
    proposedHomepage: row.proposedHomepage || "",
    proposedDescription: row.proposedDescription || "",
    proposedTimeline: typeof row.proposedTimeline === 'string' 
      ? JSON.parse(row.proposedTimeline) 
      : (row.proposedTimeline || []),
    status: row.status,
    createdAt: row.createdAt,
    proposedBusinessName: row.proposedBusinessName || ""
  }));
}

// 12. 특정 ID의 수정 요청 상세 조회
export async function getEditRequestById(id: number) {
  const result = await query(
    "SELECT * FROM business_edit_requests WHERE id = $1 LIMIT 1",
    [id]
  );
  if (result.rows.length === 0) return null;
  const row = result.rows[0];
  return {
    id: row.id,
    b_no: row.b_no,
    requesterType: row.requester_type,
    requesterEmail: row.requester_email,
    proposedBrandName: row.proposed_brand_name || "",
    proposedHomepage: row.proposed_homepage || "",
    proposedDescription: row.proposed_description || "",
    proposedTimeline: typeof row.proposed_timeline === 'string'
      ? JSON.parse(row.proposed_timeline)
      : (row.proposed_timeline || []),
    status: row.status,
    createdAt: row.created_at,
    proposedBusinessName: row.proposed_b_nm || ""
  };
}

// 13. 수정 요청 상태 변경
export async function updateEditRequestStatus(id: number, status: string) {
  await query(
    "UPDATE business_edit_requests SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2",
    [status, id]
  );
}

// 14. 관리자용 종합 통계 조회 (대용량 테이블 전체 Seq Scan 차단 -> pg_class.reltuples 카탈로그 추정치 + 인덱스 필터 병렬 조회)
export async function getAdminStats() {
  const [totalCountResult, noNameCountResult, pendingRequestsResult, totalViewsResult] = await Promise.all([
    query(
      `SELECT GREATEST(0, COALESCE(reltuples, 0)::bigint)::int AS count
       FROM pg_class
       WHERE relname = 'businesses' AND relnamespace = 'public'::regnamespace
       LIMIT 1`
    ),
    query("SELECT COUNT(*)::int AS count FROM businesses WHERE b_nm = '상호 정보 없음'"),
    query("SELECT COUNT(*)::int AS count FROM business_edit_requests WHERE status = 'pending'"),
    query(
      `SELECT GREATEST(0, COALESCE(reltuples, 0)::bigint)::int AS count
       FROM pg_class
       WHERE relname = 'business_view_logs' AND relnamespace = 'public'::regnamespace
       LIMIT 1`
    ),
  ]);

  return {
    totalBusinesses: parseInt(totalCountResult.rows[0]?.count || "0", 10),
    noNameBusinesses: parseInt(noNameCountResult.rows[0]?.count || "0", 10),
    pendingRequests: parseInt(pendingRequestsResult.rows[0]?.count || "0", 10),
    totalViews: parseInt(totalViewsResult.rows[0]?.count || "0", 10),
  };
}

// 15. 상호 정보 없는 기업 리스트 조회 (정렬: b_no DESC)
export async function getNoNameBusinesses(limit = 100, offset = 0) {
  const result = await query(
    `SELECT b_no, b_nm, p_nm, b_adr, b_sector, view_count as "viewCount"
     FROM businesses
     WHERE b_nm = '상호 정보 없음'
     ORDER BY b_no DESC
     LIMIT $1 OFFSET $2`,
    [limit, offset]
  );
  return result.rows.map(row => ({
    b_no: row.b_no,
    b_nm: row.b_nm,
    p_nm: row.p_nm || "",
    b_adr: row.b_adr || "",
    b_sector: row.b_sector || "",
    viewCount: row.viewCount || 0
  }));
}

// 16. 특허 캐시 조회
export async function getPatentsByBNo(bNo: string) {
  const clean = bNo.replace(/[^0-9]/g, "");
  const result = await query(
    `SELECT application_number as "applicationNumber", application_date as "applicationDate",
            invention_title as "inventionTitle", register_number as "registerNumber",
            register_date as "registerDate", applicant_name as "applicantName",
            patent_status as "patentStatus", detail_url as "detailUrl",
            ipc_number as "ipcNumber", abstract_text as "abstractText"
     FROM business_patents
     WHERE b_no = $1
     ORDER BY application_date DESC
     LIMIT 50`,
    [clean]
  );
  return result.rows;
}

// 17. 특허 캐시 저장 (트랜잭션 보장 및 복합키 정합성 일치)
export async function savePatents(bNo: string, patents: any[]) {
  const clean = bNo.replace(/[^0-9]/g, "");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const p of patents) {
      await client.query(
        `INSERT INTO business_patents (
          b_no, application_number, application_date, invention_title,
          register_number, register_date, applicant_name, patent_status, detail_url,
          ipc_number, abstract_text
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        ON CONFLICT (application_number) DO UPDATE SET
          b_no = EXCLUDED.b_no,
          application_date = EXCLUDED.application_date,
          invention_title = EXCLUDED.invention_title,
          register_number = EXCLUDED.register_number,
          register_date = EXCLUDED.register_date,
          applicant_name = EXCLUDED.applicant_name,
          patent_status = EXCLUDED.patent_status,
          detail_url = EXCLUDED.detail_url,
          ipc_number = COALESCE(NULLIF(EXCLUDED.ipc_number, ''), business_patents.ipc_number),
          abstract_text = COALESCE(NULLIF(EXCLUDED.abstract_text, ''), business_patents.abstract_text)`,
        [
          clean,
          p.applicationNumber,
          p.applicationDate,
          p.inventionTitle,
          p.registerNumber || null,
          p.registerDate || null,
          p.applicantName,
          p.patentStatus,
          p.detailUrl || null,
          p.ipcNumber || null,
          p.abstractText || null,
        ]
      );
    }
    await client.query("UPDATE businesses SET patents_last_sync_at = CURRENT_TIMESTAMP WHERE b_no = $1", [clean]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// 18. 입찰/낙찰 캐시 조회
export async function getBidsByBNo(bNo: string) {
  const clean = bNo.replace(/[^0-9]/g, "");
  const result = await query(
    `SELECT bid_ntce_no as "bidNtceNo", bid_ntce_ord as "bidNtceOrd",
            bid_ntce_nm as "bidNtceNm", dminstt_nm as "dminsttNm",
            opng_dt as "opngDt", bid_ntce_dt as "bidNtceDt",
            cntrct_cncl_mthd_nm as "cntrctCnclMthdNm", presmpt_prce as "presmptPrce",
            detail_url as "detailUrl"
     FROM business_bids
     WHERE b_no = $1
     ORDER BY bid_ntce_dt DESC
     LIMIT 50`,
    [clean]
  );
  return result.rows.map((r) => ({
    ...r,
    presmptPrce: parseFloat(r.presmptPrce || "0"),
  }));
}

// 19. 입찰/낙찰 캐시 저장 (트랜잭션 보장 및 복합키 정합성 일치)
export async function saveBids(bNo: string, bids: any[]) {
  const clean = bNo.replace(/[^0-9]/g, "");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const b of bids) {
      await client.query(
        `INSERT INTO business_bids (
          b_no, bid_ntce_no, bid_ntce_ord, bid_ntce_nm, dminstt_nm,
          opng_dt, bid_ntce_dt, cntrct_cncl_mthd_nm, presmpt_prce, detail_url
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
          clean,
          b.bidNtceNo,
          b.bidNtceOrd,
          b.bidNtceNm,
          b.dminsttNm,
          b.opngDt,
          b.bidNtceDt,
          b.cntrctCnclMthdNm,
          b.presmptPrce,
          b.detailUrl,
        ]
      );
    }
    await client.query("UPDATE businesses SET bids_last_sync_at = CURRENT_TIMESTAMP WHERE b_no = $1", [clean]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// 20. 공시 캐시 조회 (OR 서브쿼리 풀스캔 제거 -> b_no / corp_code 2단계 복합 인덱스 조회)
export async function getDisclosuresByBNo(bNo: string) {
  const clean = bNo.replace(/[^0-9]/g, "");

  const [byBNoRes, dartCodeRes] = await Promise.all([
    query(
      `SELECT rcept_no as "rceptNo", corp_code as "corpCode",
              report_nm as "reportNm", flr_nm as "flrNm",
              rcept_dt as "rceptDt", rm, detail_url as "detailUrl",
              is_key_disclosure as "isKeyDisclosure"
       FROM business_disclosures
       WHERE b_no = $1
       ORDER BY rcept_dt DESC
       LIMIT 50`,
      [clean]
    ),
    query(
      `SELECT dart_code FROM businesses WHERE b_no = $1 LIMIT 1`,
      [clean]
    ),
  ]);

  const dartCode = String(dartCodeRes.rows[0]?.dart_code || "").trim();
  if (!dartCode) {
    return byBNoRes.rows;
  }

  const byCorpRes = await query(
    `SELECT rcept_no as "rceptNo", corp_code as "corpCode",
            report_nm as "reportNm", flr_nm as "flrNm",
            rcept_dt as "rceptDt", rm, detail_url as "detailUrl",
            is_key_disclosure as "isKeyDisclosure"
     FROM business_disclosures
     WHERE corp_code = $1
     ORDER BY rcept_dt DESC
     LIMIT 50`,
    [dartCode]
  );

  const merged = new Map<string, any>();
  for (const row of [...byBNoRes.rows, ...byCorpRes.rows]) {
    if (row.rceptNo && !merged.has(row.rceptNo)) {
      merged.set(row.rceptNo, row);
    }
  }

  return Array.from(merged.values())
    .sort((a, b) => String(b.rceptDt || "").localeCompare(String(a.rceptDt || "")))
    .slice(0, 50);
}

// 21. 공시 캐시 저장 (트랜잭션 보장 및 본·지점 공유 corp_code 보존)
export async function saveDisclosures(bNo: string, disclosures: any[]) {
  const clean = bNo.replace(/[^0-9]/g, "");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const d of disclosures) {
      await client.query(
        `
        INSERT INTO business_disclosures (
          b_no, rcept_no, corp_code, report_nm, flr_nm, rcept_dt, rm, detail_url, is_key_disclosure
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (rcept_no) DO UPDATE SET
          corp_code = COALESCE(EXCLUDED.corp_code, business_disclosures.corp_code),
          report_nm = EXCLUDED.report_nm,
          flr_nm = EXCLUDED.flr_nm,
          rcept_dt = EXCLUDED.rcept_dt,
          rm = EXCLUDED.rm,
          detail_url = EXCLUDED.detail_url,
          is_key_disclosure = EXCLUDED.is_key_disclosure
      `,
        [
          clean,
          d.rceptNo,
          d.corpCode || null,
          d.reportNm,
          d.flrNm,
          d.rceptDt,
          d.rm || null,
          d.detailUrl,
          d.isKeyDisclosure || false,
        ]
      );
    }
    await client.query(
      "UPDATE public.businesses SET dart_last_sync_at = CURRENT_TIMESTAMP WHERE b_no = $1",
      [clean]
    );
    if (disclosures.length > 0) {
      await client.query(
        "UPDATE public.businesses SET has_disclosures = true WHERE b_no = $1 AND has_disclosures IS NOT TRUE",
        [clean]
      );
    } else {
      const existingDiscRes = await client.query(
        "SELECT 1 FROM public.business_disclosures WHERE b_no = $1 LIMIT 1",
        [clean]
      );
      if ((existingDiscRes.rowCount ?? 0) === 0) {
        await client.query(
          "UPDATE public.businesses SET has_disclosures = false WHERE b_no = $1 AND has_disclosures IS TRUE",
          [clean]
        );
      }
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

interface CachedIndustryGroupStats {
  expiresAt: number;
  totalCompanies: number;
  closeRate: number;
  avgRevenue: number;
  avgDebtRatio: number;
  avgOperatingMargin: number;
  leaders: Array<{ b_no: string; b_nm: string; revenue: number }>;
}

const industryGroupStatsCache = new Map<string, CachedIndustryGroupStats>();

export interface IndustryAnalysisPreloaded {
  bNm?: string | null;
  bSector?: string | null;
  mainBiz?: string | null;
  industryHubSlug?: string | null;
  npsSbscrbNmps?: number | null;
  latestRevenue?: number | null;
  latestOpIncome?: number | null;
  latestAssets?: number | null;
  latestLiabilities?: number | null;
  latestEquity?: number | null;
}

// 22. 동일 업종 내 통계 및 상대적 위치 연산 (영구 스냅샷 PK 1ms + preloaded 전달 시 중복 PK 조회 0건 + O(log N) 보간 -> 풀스캔 0건)
export async function getIndustryAnalysis(
  bSector: string,
  bNo: string,
  preloaded?: IndustryAnalysisPreloaded
) {
  const cleanBNo = bNo.replace(/[^0-9]/g, "");
  const effectiveSector = (preloaded?.bSector ?? bSector ?? "").trim();
  const uselessSectors = [
    "미등록 업종", "상장 법인", "상장법인", "대기업", "중소기업", "일반기업",
    "중견기업", "기타 서비스업", "기타서비스업", "기타 제조업/금융업", "기타 산업", "법인 사업장", "-", ""
  ];

  if (!effectiveSector || uselessSectors.includes(effectiveSector)) {
    return {
      groupTitle: effectiveSector || "미분류 업종",
      totalCompanies: 0,
      closeRate: 0,
      avgRevenue: 0,
      avgDebtRatio: 0,
      avgOperatingMargin: 0,
      rankings: {
        revenuePercentile: 50,
        operatingMarginPercentile: 50,
        debtRatioPercentile: 50,
        employeePercentile: 50
      },
      leaders: [],
      myRankItem: null
    };
  }

  const clampPct = (v: number) => Math.min(99, Math.max(1, Math.round(v * 100)));

  try {
    let selfBNm: string | null = null;
    let hubSlug: string | null = null;
    let myRev = 0;
    let myOp = 0;
    let myLiab = 0;
    let myEq = 0;
    let myEmp = 0;

    if (preloaded) {
      // 상세 페이지에서 이미 적재한 기업·최신 재무 데이터가 전달되면 중복 PK 쿼리 2건 생략
      selfBNm = preloaded.bNm ? String(preloaded.bNm).trim() : null;
      hubSlug =
        preloaded.industryHubSlug ||
        resolveIndustryHubSlug(effectiveSector, preloaded.mainBiz ?? null, selfBNm);
      const rawRev = Number(preloaded.latestRevenue || 0);
      myRev = Number.isFinite(rawRev) && rawRev > 0 ? Math.round(rawRev * 10) / 10 : 0;
      myOp = Number.isFinite(Number(preloaded.latestOpIncome)) ? Number(preloaded.latestOpIncome || 0) : 0;
      myLiab = Number.isFinite(Number(preloaded.latestLiabilities)) ? Number(preloaded.latestLiabilities || 0) : 0;
      myEq = Number.isFinite(Number(preloaded.latestEquity)) ? Number(preloaded.latestEquity || 0) : 0;
      myEmp = Number.isFinite(Number(preloaded.npsSbscrbNmps)) ? Number(preloaded.npsSbscrbNmps || 0) : 0;
    } else {
      // 1) 대상 기업 본인 단건 지표(PK 조회 ~0.1ms) 병렬 조회
      const [selfBizRes, selfHistRes] = await Promise.all([
        query(
          `SELECT b_no, b_nm, b_sector, main_biz, industry_hub_slug, nps_sbscrb_nmps
           FROM businesses
           WHERE b_no = $1
           LIMIT 1`,
          [cleanBNo]
        ),
        query(
          `SELECT revenue, operating_income, total_liabilities, total_equity
           FROM business_history
           WHERE b_no = $1 AND revenue > 0
           ORDER BY year DESC
           LIMIT 1`,
          [cleanBNo]
        ),
      ]);

      const selfBiz = selfBizRes.rows[0];
      const selfHist = selfHistRes.rows[0];
      selfBNm = selfBiz?.b_nm ? String(selfBiz.b_nm).trim() : null;
      hubSlug =
        selfBiz?.industry_hub_slug ||
        resolveIndustryHubSlug(effectiveSector, selfBiz?.main_biz, selfBiz?.b_nm);
      myRev = selfHist ? Math.round(Number(selfHist.revenue || 0) * 10) / 10 : 0;
      myOp = selfHist ? Number(selfHist.operating_income || 0) : 0;
      myLiab = selfHist ? Number(selfHist.total_liabilities || 0) : 0;
      myEq = selfHist ? Number(selfHist.total_equity || 0) : 0;
      myEmp = Number(selfBiz?.nps_sbscrb_nmps || 0);
    }

    // 2) 12대 핵심 산업군 매칭 시: system_settings 영구 스냅샷(24h SWR) + Node.js 이진탐색/보간 (SQL 풀스캔 0건!)
    if (hubSlug) {
      const snapshot = await getIndustryStatsSnapshot();
      const bucket = snapshot.hubs[hubSlug];
      if (bucket && bucket.totalCompanies > 0) {
        const myMargin = myRev > 0 ? Math.round((myOp / myRev) * 10000) / 100 : null;
        const myDebt = myEq > 0 ? Math.round((myLiab / myEq) * 1000) / 10 : null;

        const rankings = {
          revenuePercentile: myRev > 0 ? clampPct(computeCumeDistAsc(bucket.revenuesAsc, myRev)) : 50,
          operatingMarginPercentile:
            myMargin !== null ? clampPct(computeCumeDistAsc(bucket.marginsAsc, myMargin)) : 50,
          debtRatioPercentile:
            myDebt !== null ? clampPct(computeCumeDistLowerIsBetter(bucket.debtRatiosAsc, myDebt)) : 50,
          employeePercentile: myEmp > 0 ? clampPct(computeCumeDistAsc(bucket.employeesAsc, myEmp)) : 50,
        };

        let myRankItem: { rank: number; b_no: string; b_nm: string; revenue: number } | null = null;
        if (myRev > 0 && selfBNm && !bucket.leaders.some((l) => l.b_no === cleanBNo)) {
          myRankItem = {
            rank: computeRankDescFromAsc(bucket.revenuesAsc, myRev, bucket.sampleCounts?.revenues),
            b_no: cleanBNo,
            b_nm: selfBNm,
            revenue: myRev,
          };
        }

        return {
          groupTitle: bucket.groupTitle,
          totalCompanies: bucket.totalCompanies,
          closeRate: bucket.closeRate,
          avgRevenue: bucket.avgRevenue,
          avgDebtRatio: bucket.avgDebtRatio,
          avgOperatingMargin: bucket.avgOperatingMargin,
          rankings,
          leaders: bucket.leaders,
          myRankItem,
        };
      }
    }

    // 3) 12대 허브 외 희소 세분류 업종: 부분 B-Tree 인덱스(idx_businesses_b_sector_view_top) 직결 조회 (Seq Scan 0건)
    const exactSector = effectiveSector;
    const cacheKey = `exact:${exactSector}`;
    const now = Date.now();
    let cachedGroup = industryGroupStatsCache.get(cacheKey);

    if (!cachedGroup || cachedGroup.expiresAt <= now) {
      const sectorRowsRes = await query(
        `SELECT b_no, b_nm, b_stt_cd, latest_revenue, latest_operating_income, nps_sbscrb_nmps
         FROM businesses
         WHERE b_stt_cd = '01'
           AND b_sector = $1
           AND b_nm IS NOT NULL
           AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
         ORDER BY view_count DESC NULLS LAST, b_no ASC
         LIMIT 500`,
        [exactSector]
      );

      const rows = sectorRowsRes.rows;
      const totalCompanies = rows.length;
      const closedCount = rows.filter((r: any) => r.b_stt_cd === "03").length;
      const finRows = rows
        .filter((r: any) => Number(r.latest_revenue || 0) > 0)
        .map((r: any) => ({
          b_no: r.b_no,
          b_nm: r.b_nm,
          b_stt_cd: r.b_stt_cd,
          revenue: Math.round(Number(r.latest_revenue) * 10) / 10,
          margin:
            Number(r.latest_revenue) > 0
              ? (Number(r.latest_operating_income || 0) / Number(r.latest_revenue)) * 100
              : 0,
        }));

      const avgRevenue =
        finRows.length > 0
          ? Math.round(finRows.reduce((s: number, x: any) => s + x.revenue, 0) / finRows.length)
          : 0;
      const avgOperatingMargin =
        finRows.length > 0
          ? Number((finRows.reduce((s: number, x: any) => s + x.margin, 0) / finRows.length).toFixed(2))
          : 0;

      const leaders = finRows
        .filter((x: any) => x.b_stt_cd === "01")
        .sort((a: any, b: any) => b.revenue - a.revenue)
        .slice(0, 3)
        .map((x: any) => ({ b_no: x.b_no, b_nm: x.b_nm, revenue: x.revenue }));

      cachedGroup = {
        expiresAt: now + 30 * 60 * 1000,
        totalCompanies,
        closeRate: totalCompanies > 0 ? Number(((closedCount / totalCompanies) * 100).toFixed(2)) : 0,
        avgRevenue,
        avgDebtRatio: 0,
        avgOperatingMargin,
        leaders,
      };
      if (industryGroupStatsCache.size > 200) {
        const oldest = industryGroupStatsCache.keys().next().value;
        if (oldest) industryGroupStatsCache.delete(oldest);
      }
      industryGroupStatsCache.set(cacheKey, cachedGroup);
    }

    return {
      groupTitle: getPeerSectorGroup(exactSector).groupTitle,
      totalCompanies: cachedGroup.totalCompanies,
      closeRate: cachedGroup.closeRate,
      avgRevenue: cachedGroup.avgRevenue,
      avgDebtRatio: cachedGroup.avgDebtRatio,
      avgOperatingMargin: cachedGroup.avgOperatingMargin,
      rankings: {
        revenuePercentile: 50,
        operatingMarginPercentile: 50,
        debtRatioPercentile: 50,
        employeePercentile: 50,
      },
      leaders: cachedGroup.leaders,
      myRankItem: null,
    };
  } catch (err) {
    console.error("Failed to compute industry analysis:", err);
    return {
      groupTitle: bSector || "미분류 업종",
      totalCompanies: 0,
      closeRate: 0,
      avgRevenue: 0,
      avgDebtRatio: 0,
      avgOperatingMargin: 0,
      rankings: {
        revenuePercentile: 50,
        operatingMarginPercentile: 50,
        debtRatioPercentile: 50,
        employeePercentile: 50
      },
      leaders: [],
      myRankItem: null
    };
  }
}

// 8. DB 기반 서식 단건 조회
export async function getTemplateByIdFromDB(id: string) {
  try {
    const res = await query(
      `SELECT
         id,
         title,
         category,
         description AS desc,
         popular,
         tags,
         fields,
         initial_values AS "initialValues",
         layout,
         doc_type AS "docType",
         guide_json AS "guideJson"
       FROM document_templates
       WHERE id = $1
       LIMIT 1`,
      [id]
    );
    if (res.rows.length === 0) return null;
    return res.rows[0];
  } catch (err) {
    console.error(`Failed to fetch template by id [${id}] from DB:`, err);
    return null;
  }
}

// 9. DB 기반 서식 검색 및 필터링 (지능형 키워드 확장 및 카테고리 필터 지원)
export async function searchTemplatesFromDB(
  q: string = "",
  tag: string | null = null,
  category: string | null = null,
  limit: number = 150
) {
  try {
    let queryText = "SELECT id, title, category, description as desc, popular, tags FROM document_templates WHERE 1=1";
    const params: any[] = [];
    const safeLimit = Math.min(350, Math.max(1, limit));
    
    // 1. 대분류 카테고리 필터
    if (category && category.trim().length > 0) {
      params.push(category.trim());
      queryText += ` AND category = $${params.length}`;
    }

    // 2. 태그 스마트 매칭 필터
    if (tag && tag.trim().length > 0) {
      const cleanTag = tag.trim();
      const { TAG_RULES } = await import("./tagRules");
      const rule = TAG_RULES[cleanTag];

      if (rule) {
        const orClauses: string[] = [];
        
        // (1) 기본 태그 완전 일치
        params.push(cleanTag);
        orClauses.push(`$${params.length} = ANY(tags)`);

        // (2) 규칙 관련 태그 교집합 매칭
        if (rule.tags && rule.tags.length > 0) {
          params.push(rule.tags);
          orClauses.push(`tags && $${params.length}`);
        }

        // (3) 규칙 키워드 제목/설명 매칭
        if (rule.keywords && rule.keywords.length > 0) {
          rule.keywords.forEach(kw => {
            params.push(`%${kw}%`);
            orClauses.push(`(title ILIKE $${params.length} OR description ILIKE $${params.length})`);
          });
        }

        queryText += ` AND (${orClauses.join(" OR ")})`;
      } else {
        // 정의된 규칙이 없는 경우 기본 태그 일치 및 제목 매칭
        params.push(cleanTag);
        const pTagIdx = params.length;
        params.push(`%${cleanTag}%`);
        const pKwIdx = params.length;
        queryText += ` AND ($${pTagIdx} = ANY(tags) OR title ILIKE $${pKwIdx} OR description ILIKE $${pKwIdx})`;
      }
    }
    
    // 3. 검색어 필터
    if (q && q.trim().length > 0) {
      params.push(`%${q.trim()}%`);
      queryText += ` AND (title ILIKE $${params.length} OR description ILIKE $${params.length})`;
    }
    
    params.push(safeLimit);
    queryText += ` ORDER BY popular DESC, title ASC LIMIT $${params.length}`;
    
    const res = await query(queryText, params);
    return res.rows;
  } catch (err) {
    console.error("Failed to search templates from DB:", err);
    return [];
  }
}

// 10. 모든 DB 기반 서식 ID 조회 (사이트맵 연동용)
export async function getAllTemplatesFromDB() {
  try {
    const res = await query("SELECT id FROM document_templates ORDER BY id ASC", []);
    return res.rows;
  } catch (err) {
    console.error("Failed to fetch all templates from DB:", err);
    return [];
  }
}

// 11. 사용자 피드백(버그신고/제안) 데이터베이스 헬퍼
export interface FeedbackItem {
  id: number;
  message: string;
  url?: string;
  userAgent?: string;
  userId?: string;
  category?: string;
  status: string;
  createdAt: string;
}

export async function createFeedback(data: {
  message: string;
  url?: string;
  userAgent?: string;
  userId?: string;
  category?: string;
}) {
  const res = await query(
    `INSERT INTO feedbacks (message, url, user_agent, user_id, category, status)
     VALUES ($1, $2, $3, $4, $5, 'PENDING')
     RETURNING id, message, url, user_agent as "userAgent", user_id as "userId", category, status, created_at as "createdAt"`,
    [data.message, data.url || null, data.userAgent || null, data.userId || null, data.category || "suggestion"]
  );
  return res.rows[0];
}

export async function getAllFeedbacks(status?: string) {
  let queryText = `SELECT id, message, url, user_agent as "userAgent", user_id as "userId", category, status, created_at as "createdAt"
                   FROM feedbacks`;
  const params: any[] = [];
  if (status && status !== "ALL") {
    params.push(status);
    queryText += ` WHERE status = $1`;
  }
  queryText += ` ORDER BY id DESC LIMIT 200`;
  const res = await query(queryText, params);
  return res.rows;
}

export async function updateFeedbackStatus(id: number, status: string) {
  const res = await query(
    `UPDATE feedbacks SET status = $1 WHERE id = $2 RETURNING id, status`,
    [status, id]
  );
  return res.rows[0];
}

export async function deleteFeedback(id: number) {
  await query(`DELETE FROM feedbacks WHERE id = $1`, [id]);
  return true;
}

// ----------------------------------------------------
// 무료 전자계약 플랫폼 (e-Contract) DB 함수군
// ----------------------------------------------------

let contractsTableEnsuredPromise: Promise<void> | null = null;

export async function ensureContractsTable() {
  if (contractsTableEnsuredPromise) {
    return contractsTableEnsuredPromise;
  }

  contractsTableEnsuredPromise = (async () => {
    try {
      await query(`
        CREATE TABLE IF NOT EXISTS contracts (
          id VARCHAR(64) PRIMARY KEY,
          template_id VARCHAR(64) NOT NULL,
          title VARCHAR(255) NOT NULL,
          status VARCHAR(32) NOT NULL DEFAULT 'WAITING_PARTY_B',
          party_a_name VARCHAR(128),
          party_a_company VARCHAR(128),
          party_a_bno VARCHAR(32),
          party_a_phone VARCHAR(32),
          party_a_signature TEXT,
          party_a_signed_at TIMESTAMPTZ,
          party_a_ip VARCHAR(64),
          party_b_name VARCHAR(128),
          party_b_company VARCHAR(128),
          party_b_bno VARCHAR(32),
          party_b_phone VARCHAR(32),
          party_b_signature TEXT,
          party_b_signed_at TIMESTAMPTZ,
          party_b_ip VARCHAR(64),
          form_data JSONB NOT NULL,
          sign_token VARCHAR(64) UNIQUE NOT NULL,
          access_pin VARCHAR(16),
          party_a_user_id VARCHAR(128),
          party_b_user_id VARCHAR(128),
          r2_key VARCHAR(255),
          deleted_by_a BOOLEAN DEFAULT FALSE,
          deleted_by_b BOOLEAN DEFAULT FALSE,
          pin_fail_count INT DEFAULT 0,
          pin_locked_until TIMESTAMPTZ,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
        ALTER TABLE contracts ADD COLUMN IF NOT EXISTS access_pin VARCHAR(16);
        ALTER TABLE contracts ADD COLUMN IF NOT EXISTS party_a_user_id VARCHAR(128);
        ALTER TABLE contracts ADD COLUMN IF NOT EXISTS party_b_user_id VARCHAR(128);
        ALTER TABLE contracts ADD COLUMN IF NOT EXISTS r2_key VARCHAR(255);
        ALTER TABLE contracts ADD COLUMN IF NOT EXISTS deleted_by_a BOOLEAN DEFAULT FALSE;
        ALTER TABLE contracts ADD COLUMN IF NOT EXISTS deleted_by_b BOOLEAN DEFAULT FALSE;
        ALTER TABLE contracts ADD COLUMN IF NOT EXISTS pin_fail_count INT DEFAULT 0;
        ALTER TABLE contracts ADD COLUMN IF NOT EXISTS pin_locked_until TIMESTAMPTZ;
        CREATE INDEX IF NOT EXISTS idx_contracts_sign_token ON contracts(sign_token);
        CREATE INDEX IF NOT EXISTS idx_contracts_party_a_user ON contracts(party_a_user_id);
        CREATE INDEX IF NOT EXISTS idx_contracts_party_b_user ON contracts(party_b_user_id);

        CREATE TABLE IF NOT EXISTS contract_users (
          id VARCHAR(128) PRIMARY KEY,
          provider VARCHAR(32) NOT NULL DEFAULT 'quick',
          email VARCHAR(255) UNIQUE NOT NULL,
          name VARCHAR(128),
          company VARCHAR(128),
          password_hash VARCHAR(255),
          created_at TIMESTAMPTZ DEFAULT NOW(),
          last_login_at TIMESTAMPTZ
        );
        ALTER TABLE contract_users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
        CREATE INDEX IF NOT EXISTS idx_contract_users_created_at ON contract_users (created_at DESC);
      `);
    } catch (err) {
      contractsTableEnsuredPromise = null;
      throw err;
    }
  })();

  return contractsTableEnsuredPromise;
}

let contractPinLockColsEnsuredPromise: Promise<void> | null = null;

export async function ensureContractPinLockColumns(): Promise<void> {
  if (contractPinLockColsEnsuredPromise) {
    return contractPinLockColsEnsuredPromise;
  }
  contractPinLockColsEnsuredPromise = (async () => {
    try {
      await ensureContractsTable();
      await query(`
        ALTER TABLE public.contracts ADD COLUMN IF NOT EXISTS pin_fail_count INT DEFAULT 0;
        ALTER TABLE public.contracts ADD COLUMN IF NOT EXISTS pin_locked_until TIMESTAMPTZ;
      `);
    } catch (err) {
      contractPinLockColsEnsuredPromise = null;
      throw err;
    }
  })();
  return contractPinLockColsEnsuredPromise;
}

export async function recordContractPinFailure(
  contractId: string
): Promise<{ failCount: number; lockedUntil: string | null }> {
  await ensureContractPinLockColumns();
  const res = await query(
    `UPDATE public.contracts
     SET pin_fail_count = CASE
           WHEN pin_locked_until IS NOT NULL AND pin_locked_until <= NOW() THEN 1
           ELSE COALESCE(pin_fail_count, 0) + 1
         END,
         pin_locked_until = CASE
           WHEN (
             CASE
               WHEN pin_locked_until IS NOT NULL AND pin_locked_until <= NOW() THEN 1
               ELSE COALESCE(pin_fail_count, 0) + 1
             END
           ) >= 10 THEN NOW() + INTERVAL '15 minutes'
           WHEN pin_locked_until IS NOT NULL AND pin_locked_until <= NOW() THEN NULL
           ELSE pin_locked_until
         END,
         updated_at = NOW()
     WHERE id = $1
     RETURNING pin_fail_count, pin_locked_until`,
    [contractId]
  );
  const row = res.rows[0];
  return {
    failCount: Number(row?.pin_fail_count || 0),
    lockedUntil: row?.pin_locked_until ? new Date(row.pin_locked_until).toISOString() : null,
  };
}

export async function resetContractPinFailures(contractId: string): Promise<void> {
  await ensureContractPinLockColumns();
  await query(
    `UPDATE public.contracts
     SET pin_fail_count = 0,
         pin_locked_until = NULL
     WHERE id = $1
       AND (COALESCE(pin_fail_count, 0) > 0 OR pin_locked_until IS NOT NULL)`,
    [contractId]
  );
}

export async function upsertContractUser(data: {
  id: string;
  provider: string;
  email: string;
  name?: string;
  company?: string;
  passwordHash?: string;
  verifiedEmail?: boolean;
}) {
  await ensureContractsTable();
  const isVerifiedOAuth =
    (data.provider === "kakao" || data.provider === "google" || data.provider === "naver") &&
    data.verifiedEmail === true;

  const res = await query(
    `INSERT INTO contract_users (id, provider, email, name, company, password_hash, created_at, last_login_at)
     VALUES ($1, $2, LOWER($3), $4, $5, $6, NOW(), NOW())
     ON CONFLICT (email) DO UPDATE SET
       id = CASE
         WHEN $7::boolean AND contract_users.provider = 'quick' THEN EXCLUDED.id
         ELSE contract_users.id
       END,
       provider = CASE
         WHEN $7::boolean THEN EXCLUDED.provider
         ELSE contract_users.provider
       END,
       name = COALESCE(NULLIF($4, ''), contract_users.name),
       company = COALESCE(NULLIF($5, ''), contract_users.company),
       password_hash = CASE
         WHEN $7::boolean THEN NULL
         WHEN contract_users.provider IN ('kakao', 'google', 'naver') THEN contract_users.password_hash
         ELSE COALESCE(NULLIF($6, ''), contract_users.password_hash)
       END,
       last_login_at = NOW()
     RETURNING id, provider, email, name, company, created_at, last_login_at`,
    [
      data.id,
      data.provider,
      data.email.trim(),
      data.name || "",
      data.company || "",
      isVerifiedOAuth ? null : data.passwordHash || null,
      isVerifiedOAuth,
    ]
  );
  return res.rows[0];
}

export async function getContractUserByEmail(email: string) {
  await ensureContractsTable();
  const res = await query(
    `SELECT * FROM contract_users WHERE email = LOWER($1) LIMIT 1`,
    [email.trim()]
  );
  return res.rows[0] || null;
}

export async function deleteContractUser(
  userId: string,
  email: string,
  options?: { allowEmailMatch?: boolean }
) {
  await ensureContractsTable();
  const allowEmailMatch = options?.allowEmailMatch === true;
  const cleanId = (userId || "").trim();
  const cleanEmail = allowEmailMatch ? (email || "").trim().toLowerCase() : "";
  if (!cleanId && !cleanEmail) return;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (cleanId) {
      await client.query(
        `UPDATE contracts
         SET party_a_user_id = CASE WHEN party_a_user_id = $1 THEN '' ELSE party_a_user_id END,
             party_b_user_id = CASE WHEN party_b_user_id = $1 THEN '' ELSE party_b_user_id END,
             updated_at = NOW()
         WHERE party_a_user_id = $1 OR party_b_user_id = $1`,
        [cleanId]
      );
    }
    await client.query(
      `DELETE FROM contract_users
       WHERE ($1 != '' AND id = $1)
          OR ($3::boolean AND $2 != '' AND LOWER(email) = $2)`,
      [cleanId, cleanEmail, allowEmailMatch]
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export interface AdminUserOwnedBusiness {
  bNo: string;
  companyName: string;
  role: string;
}

export interface AdminUserRecord {
  id: string;
  provider: string;
  email: string;
  name: string;
  company: string;
  createdAt: string;
  lastLoginAt: string | null;
  ownedBusinesses: AdminUserOwnedBusiness[];
  pendingVerifications: number;
  contractsCount: number;
}

export interface AdminUsersSummary {
  total: number;
  naver: number;
  kakao: number;
  google: number;
  quick: number;
  today: number;
  last7Days: number;
  verifiedOwners: number;
}

export interface AdminUsersListResult {
  users: AdminUserRecord[];
  summary: AdminUsersSummary;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export async function listAdminUsers(options?: {
  page?: number;
  limit?: number;
  provider?: string;
  search?: string;
  onlyOwners?: boolean;
}): Promise<AdminUsersListResult> {
  await ensureContractsTable();

  const page = Math.max(1, Math.floor(Number(options?.page) || 1));
  const limit = Math.min(50, Math.max(1, Math.floor(Number(options?.limit) || 30)));
  const offset = (page - 1) * limit;

  const providerRaw = String(options?.provider || "").trim().toLowerCase();
  const providerFilter =
    providerRaw === "naver" ||
    providerRaw === "kakao" ||
    providerRaw === "google" ||
    providerRaw === "quick"
      ? providerRaw
      : "";

  const searchRaw = String(options?.search || "").trim().toLowerCase().slice(0, 80);
  const onlyOwners = options?.onlyOwners === true;

  const [summaryRes, ownersCountRes] = await Promise.all([
    query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE provider = 'naver')::int AS naver,
        COUNT(*) FILTER (WHERE provider = 'kakao')::int AS kakao,
        COUNT(*) FILTER (WHERE provider = 'google')::int AS google,
        COUNT(*) FILTER (WHERE provider NOT IN ('naver', 'kakao', 'google'))::int AS quick,
        COUNT(*) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul')::int AS today,
        COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS last_7_days
      FROM contract_users
    `),
    query(`
      SELECT COUNT(DISTINCT user_id)::int AS verified_owners
      FROM public.business_owners
    `).catch(() => ({ rows: [{ verified_owners: 0 }] })),
  ]);

  const sRow = summaryRes.rows[0] || {};
  const summary: AdminUsersSummary = {
    total: Number(sRow.total || 0),
    naver: Number(sRow.naver || 0),
    kakao: Number(sRow.kakao || 0),
    google: Number(sRow.google || 0),
    quick: Number(sRow.quick || 0),
    today: Number(sRow.today || 0),
    last7Days: Number(sRow.last_7_days || 0),
    verifiedOwners: Number(ownersCountRes.rows[0]?.verified_owners || 0),
  };

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (providerFilter) {
    params.push(providerFilter);
    conditions.push(`u.provider = $${params.length}`);
  }

  if (onlyOwners) {
    conditions.push(
      `EXISTS (SELECT 1 FROM public.business_owners bo WHERE bo.user_id = u.id)`
    );
  }

  if (searchRaw) {
    const escaped = searchRaw.replace(/[\\%_]/g, "\\$&");
    params.push(`%${escaped}%`);
    const pIdx = params.length;
    conditions.push(
      `(LOWER(u.email) LIKE $${pIdx} ESCAPE '\\' OR LOWER(COALESCE(u.name, '')) LIKE $${pIdx} ESCAPE '\\' OR LOWER(COALESCE(u.company, '')) LIKE $${pIdx} ESCAPE '\\')`
    );
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  params.push(limit, offset);
  const limitParam = params.length - 1;
  const offsetParam = params.length;

  const listRes = await query(
    `SELECT
       u.id,
       u.provider,
       u.email,
       COALESCE(u.name, '') AS name,
       COALESCE(u.company, '') AS company,
       u.created_at,
       u.last_login_at,
       COUNT(*) OVER()::int AS filtered_total
     FROM contract_users u
     ${whereClause}
     ORDER BY u.created_at DESC
     LIMIT $${limitParam} OFFSET $${offsetParam}`,
    params
  );

  const filteredTotal = Number(listRes.rows[0]?.filtered_total || 0);
  const totalPages = Math.max(1, Math.ceil(filteredTotal / limit));
  const userIds = listRes.rows.map((r: any) => String(r.id)).filter(Boolean);

  const ownedMap = new Map<string, AdminUserOwnedBusiness[]>();
  const pendingMap = new Map<string, number>();
  const contractsMap = new Map<string, number>();

  if (userIds.length > 0) {
    const [ownersRes, pendingRes, contractsRes] = await Promise.all([
      query(
        `SELECT o.user_id, o.b_no, o.role, COALESCE(b.b_nm, o.b_no) AS company_name
         FROM public.business_owners o
         LEFT JOIN public.businesses b ON b.b_no = o.b_no
         WHERE o.user_id = ANY($1::text[])
         ORDER BY o.verified_at DESC`,
        [userIds]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT user_id, COUNT(*)::int AS cnt
         FROM public.business_verification_requests
         WHERE user_id = ANY($1::text[]) AND status = 'PENDING'
         GROUP BY user_id`,
        [userIds]
      ).catch(() => ({ rows: [] })),
      query(
        `SELECT uid, COUNT(DISTINCT cid)::int AS cnt
         FROM (
           SELECT party_a_user_id AS uid, id AS cid FROM contracts WHERE party_a_user_id = ANY($1::text[])
           UNION ALL
           SELECT party_b_user_id AS uid, id AS cid FROM contracts WHERE party_b_user_id = ANY($1::text[])
         ) sub
         GROUP BY uid`,
        [userIds]
      ).catch(() => ({ rows: [] })),
    ]);

    for (const row of ownersRes.rows) {
      const uid = String(row.user_id);
      const list = ownedMap.get(uid) || [];
      list.push({
        bNo: String(row.b_no),
        companyName: String(row.company_name || row.b_no),
        role: String(row.role || "기업 관리자"),
      });
      ownedMap.set(uid, list);
    }

    for (const row of pendingRes.rows) {
      pendingMap.set(String(row.user_id), Number(row.cnt || 0));
    }

    for (const row of contractsRes.rows) {
      contractsMap.set(String(row.uid), Number(row.cnt || 0));
    }
  }

  const users: AdminUserRecord[] = listRes.rows.map((row: any) => {
    const uid = String(row.id);
    return {
      id: uid,
      provider: String(row.provider || "quick"),
      email: String(row.email || ""),
      name: String(row.name || ""),
      company: String(row.company || ""),
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
      lastLoginAt: row.last_login_at ? new Date(row.last_login_at).toISOString() : null,
      ownedBusinesses: ownedMap.get(uid) || [],
      pendingVerifications: pendingMap.get(uid) || 0,
      contractsCount: contractsMap.get(uid) || 0,
    };
  });

  return {
    users,
    summary,
    pagination: {
      page,
      limit,
      total: filteredTotal,
      totalPages,
    },
  };
}

export async function createContract(data: {
  id: string;
  templateId: string;
  title: string;
  partyAName?: string;
  partyACompany?: string;
  partyABno?: string;
  partyAPhone?: string;
  partyASignature?: string;
  partyAIp?: string;
  partyAUserId?: string;
  partyBName?: string;
  partyBCompany?: string;
  partyBBno?: string;
  partyBPhone?: string;
  formData: any;
  signToken: string;
  accessPin?: string;
  r2Key?: string;
}) {
  await ensureContractsTable();
  const res = await query(
    `INSERT INTO contracts (
      id, template_id, title, status,
      party_a_name, party_a_company, party_a_bno, party_a_phone,
      party_a_signature, party_a_signed_at, party_a_ip, party_a_user_id,
      party_b_name, party_b_company, party_b_bno, party_b_phone,
      form_data, sign_token, access_pin, r2_key, created_at, updated_at
    ) VALUES (
      $1, $2, $3, 'WAITING_PARTY_B',
      $4, $5, $6, $7,
      $8, NOW(), $9, $10,
      $11, $12, $13, $14,
      $15, $16, $17, $18, NOW(), NOW()
    ) RETURNING *`,
    [
      data.id,
      data.templateId,
      data.title,
      data.partyAName || "",
      data.partyACompany || "",
      data.partyABno || "",
      data.partyAPhone || "",
      data.partyASignature || "",
      data.partyAIp || "",
      data.partyAUserId || "",
      data.partyBName || "",
      data.partyBCompany || "",
      data.partyBBno || "",
      data.partyBPhone || "",
      JSON.stringify(data.formData),
      data.signToken,
      data.accessPin || "",
      data.r2Key || "",
    ]
  );
  return res.rows[0];
}

export async function getContractBySignToken(token: string) {
  await ensureContractsTable();
  const res = await query(
    `SELECT * FROM contracts WHERE sign_token = $1 LIMIT 1`,
    [token]
  );
  return res.rows[0] || null;
}

export async function getContractById(id: string) {
  await ensureContractsTable();
  const res = await query(
    `SELECT * FROM contracts WHERE id = $1 LIMIT 1`,
    [id]
  );
  return res.rows[0] || null;
}

export async function completePartyBSignature(
  token: string,
  partyBSignature: string,
  partyBIp: string,
  partyBName?: string,
  partyBUserId?: string,
  r2Key?: string
) {
  await ensureContractsTable();
  const res = await query(
    `UPDATE contracts SET
      party_b_signature = $1,
      party_b_signed_at = NOW(),
      party_b_ip = $2,
      party_b_name = COALESCE(NULLIF($3, ''), party_b_name),
      party_b_user_id = COALESCE(NULLIF($4, ''), party_b_user_id),
      r2_key = COALESCE(NULLIF($5, ''), r2_key),
      status = 'COMPLETED',
      updated_at = NOW()
     WHERE sign_token = $6
       AND status = 'WAITING_PARTY_B'
     RETURNING *`,
    [partyBSignature, partyBIp, partyBName || "", partyBUserId || "", r2Key || "", token]
  );
  return res.rows[0] || null;
}

export async function updateContractR2Key(contractId: string, r2Key: string): Promise<void> {
  if (!contractId || !r2Key) return;
  await ensureContractsTable();
  await query(
    `UPDATE contracts SET r2_key = $2, updated_at = NOW() WHERE id = $1`,
    [contractId, r2Key]
  );
}

export async function bindUserToContract(
  token: string,
  userId: string,
  role: "A" | "B"
): Promise<boolean> {
  await ensureContractsTable();
  if (!userId) return false;
  if (role === "A") {
    const res = await query(
      `UPDATE contracts
       SET party_a_user_id = $1, deleted_by_a = FALSE, updated_at = NOW()
       WHERE sign_token = $2 AND (party_a_user_id IS NULL OR party_a_user_id = '' OR party_a_user_id = $1)`,
      [userId, token]
    );
    return (res.rowCount ?? 0) > 0;
  } else {
    const res = await query(
      `UPDATE contracts
       SET party_b_user_id = $1, deleted_by_b = FALSE, updated_at = NOW()
       WHERE sign_token = $2 AND (party_b_user_id IS NULL OR party_b_user_id = '' OR party_b_user_id = $1)`,
      [userId, token]
    );
    return (res.rowCount ?? 0) > 0;
  }
}

export async function getContractsByUserId(
  userId: string,
  userEmail?: string,
  options?: { allowEmailMatch?: boolean }
) {
  const allowEmailMatch = options?.allowEmailMatch === true;
  const cleanUserId = (userId || "").trim();
  const emailLower = allowEmailMatch ? (userEmail || "").trim().toLowerCase() : "";
  if (!cleanUserId && !emailLower) return [];
  await ensureContractsTable();

  const res = await query(
    `SELECT id, template_id, title, status,
            party_a_name, party_a_company, party_a_bno, party_a_phone, party_a_signed_at, party_a_user_id,
            party_b_name, party_b_company, party_b_bno, party_b_phone, party_b_signed_at, party_b_user_id,
            form_data->>'partyAEmail' AS party_a_email,
            form_data->>'partyBEmail' AS party_b_email,
            sign_token, access_pin, r2_key, created_at, updated_at
     FROM contracts
     WHERE (
       ($1 != '' AND party_a_user_id = $1 AND COALESCE(deleted_by_a, FALSE) = FALSE)
       OR ($1 != '' AND party_b_user_id = $1 AND COALESCE(deleted_by_b, FALSE) = FALSE)
       OR ($3::boolean AND $2 != '' AND LOWER(form_data->>'partyAEmail') = $2 AND COALESCE(deleted_by_a, FALSE) = FALSE)
       OR ($3::boolean AND $2 != '' AND LOWER(form_data->>'partyBEmail') = $2 AND COALESCE(deleted_by_b, FALSE) = FALSE)
     )
     ORDER BY created_at DESC
     LIMIT 100`,
    [cleanUserId, emailLower, allowEmailMatch]
  );
  return res.rows;
}

export async function getContractsByIds(ids: string[]) {
  if (!ids || ids.length === 0) return [];
  await ensureContractsTable();
  const res = await query(
    `SELECT id, template_id, title, status,
            party_a_name, party_a_company, party_a_signed_at, party_a_user_id,
            party_b_name, party_b_company, party_b_signed_at, party_b_user_id,
            sign_token, r2_key, created_at, updated_at
     FROM contracts
     WHERE id = ANY($1::varchar[])
       AND COALESCE(deleted_by_a, FALSE) = FALSE
     ORDER BY created_at DESC
     LIMIT 50`,
    [ids]
  );
  return res.rows;
}

export async function deleteContractForUser(
  contractId: string,
  userId?: string,
  userEmail?: string,
  options?: { allowEmailMatch?: boolean }
) {
  await ensureContractsTable();
  const allowEmailMatch = options?.allowEmailMatch === true;
  const cleanId = (userId || "").trim();
  const cleanEmail = allowEmailMatch ? (userEmail || "").trim().toLowerCase() : "";
  if (!cleanId && !cleanEmail) {
    return false;
  }

  await query(
    `UPDATE contracts SET
      deleted_by_a = CASE
        WHEN ($2 != '' AND party_a_user_id = $2)
          OR ($4::boolean AND $3 != '' AND LOWER(form_data->>'partyAEmail') = $3)
        THEN TRUE
        ELSE deleted_by_a
      END,
      deleted_by_b = CASE
        WHEN ($2 != '' AND party_b_user_id = $2)
          OR ($4::boolean AND $3 != '' AND LOWER(form_data->>'partyBEmail') = $3)
        THEN TRUE
        ELSE deleted_by_b
      END,
      updated_at = NOW()
     WHERE id = $1`,
    [contractId, cleanId, cleanEmail, allowEmailMatch]
  );
  return true;
}




