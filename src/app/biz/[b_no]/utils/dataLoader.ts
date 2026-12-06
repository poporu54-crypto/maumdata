import { cache } from "react";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
import { getNtsCompanyStatus, NtsCompanyStatus } from "@/lib/ntsApi";
import { getCorpBasicOutline, getCorpFinanceInfo } from "@/lib/corpApi";
import { getNpsBplcInfoDetailed } from "@/lib/npsApi";
import { getFtcMailOrderInfo } from "@/lib/ftcApi";
import { syncRecentBidsByCompany } from "@/lib/procurementApi";
import { syncPatentsByCompany } from "@/lib/patentApi";
import { syncDisclosuresByCompany } from "@/lib/dartApi";
import {
  getBusinessDartProfile,
  syncBusinessDartProfile,
  syncDartFinancialsForBiz,
} from "@/lib/dartGoldmine";
import { 
  getBusinessByBNo, 
  isInvalidBusiness, 
  addInvalidBusiness, 
  upsertBusiness, 
  query 
} from "@/lib/db";
import { validateBizrNo } from "@/lib/bizValidation";
import { findDartCode } from "@/lib/dartMap";
import { getJosa } from "./helpers";

export interface BusinessData {
  b_no: string;
  b_nm: string;
  p_nm: string;
  start_dt: string;
  b_adr: string;
  b_sector: string;
  b_type: string;
  corp_no?: string;
  dart_code?: string;
  description: string;
  credit_rating: string;
  industry_rank: string;
  dataSource: "public" | "local" | "estimated";
  is_sme: string;
  listing_status: string;
  homepage: string;
  main_biz: string;
  is_audited: boolean;
  npsLinked?: boolean;
  npsSbscrbNmps?: number;
  
  corpEnm?: string;
  crno?: string;
  basDt?: string;
  enpPbncYn?: string;
  enpDivNm?: string;
  enpTlno?: string;
  enpFxno?: string;
  enpPncd?: string;
  enpStacNm?: string;
  enpMainBizNm?: string;
  enpKosdaqYn?: string;
  enpKoseYn?: string;
  enpKonexYn?: string;
  
  mailOrderNo?: string;
  declareOrg?: string;
  goodsType?: string;
  sellType?: string;
  closeDate?: string;
  repEmail?: string;
  telNo?: string;
  zipCd?: string;
  
  newAcqsNmps?: number;
  lossSbscrbNmps?: number;
  npsChrgAmt?: number;

  history: Array<{
    year: number;
    revenue: number;         // 매출액 (억 원)
    employees: number;       // 직원 수 (명)
    operatingIncome: number; // 영업이익 (억 원)
    netIncome: number;       // 당기순이익 (억 원)
    totalAssets: number;     // 자산총계 (억 원)
    totalLiabilities: number;// 부채총계 (억 원)
    totalEquity: number;     // 자본총계 (억 원)
  }>;
  brand_name?: string;
  historyTimeline?: Array<{
    eventDate: string;
    eventTitle: string;
    eventDescription: string;
  }>;
  employmentHistory?: Array<{
    recordMonth: string;
    employees: number;
    newAcquisitions: number;
    losses: number;
    npsChargeAmount: number;
  }>;
  bids?: Array<any>;
  patents?: Array<any>;
  ntsLastSyncAt?: any;
  npsLastSyncAt?: any;
  patentsLastSyncAt?: any;
  bidsLastSyncAt?: any;
  dartLastSyncAt?: any;
  taxType?: string;
  taxTypeCd?: string;
  bStt?: string;
  bSttCd?: string;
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
  totalPatentCount?: number | null;
  ftcChangeHistory?: string | null;
  ftcModifiedDate?: string | null;
  isinCode?: string | null;
  marketCap?: number | null;
  stockPrice?: number | null;
  stockPriceChange?: number | null;
  stockPriceChangeRate?: number | null;
  stockTradeVolume?: number | null;
  stockListedShares?: number | null;
  stockPriceDate?: string | null;
}

const BOT_OR_PREVIEW_UA_REGEX =
  /bot|crawl|spider|slurp|yeti|kakaotalk-scrap|facebookexternalhit|preview|lighthouse|headlesschrome|whatsapp|telegrambot|discordbot|slackbot|gptbot|oai-searchbot|claudebot|perplexity|amazonbot|applebot|bytespider|petalbot|semrush|ahrefs|mj12|curl\/|wget\/|python-|httpx|axios\/|go-http-client/i;

/**
 * 현재 요청이 브라우저/Next.js 라우터의 백그라운드 프리패치 요청 또는 봇/크롤러/미리보기 요청인지 판별합니다.
 * 프리패치·봇 요청일 때는 조회수 증가 및 외부 공공 API 백그라운드 동기화를 일체 실행하지 않습니다.
 */
export async function isPrefetchRequest(): Promise<boolean> {
  try {
    const hdrs = await headers();
    const routerPrefetch = hdrs.get("next-router-prefetch");
    const middlewarePrefetch = hdrs.get("x-middleware-prefetch");
    const purpose = (hdrs.get("purpose") || "").toLowerCase();
    const secPurpose = (hdrs.get("sec-purpose") || "").toLowerCase();
    const moz = (hdrs.get("x-moz") || "").toLowerCase();
    const userAgent = hdrs.get("user-agent") || "";

    return (
      routerPrefetch === "1" ||
      middlewarePrefetch === "1" ||
      purpose.includes("prefetch") ||
      secPurpose.includes("prefetch") ||
      moz === "prefetch" ||
      BOT_OR_PREVIEW_UA_REGEX.test(userAgent)
    );
  } catch {
    return false;
  }
}

export const isBotOrPrefetchRequest = isPrefetchRequest;

function parsePositiveFinite(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parseSignedFinite(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

// 로컬 Neon DB에서 사업자 번호로 기업 조회
export async function getLocalBusiness(bNo: string): Promise<BusinessData | null> {
  try {
    const found = await getBusinessByBNo(bNo);
    if (found) {
      const f = found as any;
      let fscEmployees: number | null = f.fscEmployees ?? f.fsc_employees ?? null;
      let listingDate: string | null = f.listingDate ?? f.listing_date ?? null;
      let stockCode: string | null = f.stockCode ?? f.stock_code ?? null;
      let totalPatentCount: number | null = f.totalPatentCount ?? f.total_patent_count ?? null;
      let ftcChangeHistory: string | null = f.ftcChangeHistory ?? f.ftc_change_history ?? null;
      let ftcModifiedDate: string | null = f.ftcModifiedDate ?? f.ftc_modified_date ?? null;
      let isinCode: string | null = f.isinCode ?? f.isin_code ?? null;
      let marketCap: number | null = parsePositiveFinite(f.marketCap ?? f.market_cap);
      let stockPrice: number | null = parsePositiveFinite(f.stockPrice ?? f.stock_price);
      let stockPriceChange: number | null = parseSignedFinite(
        f.stockPriceChange ?? f.stock_price_change
      );
      let stockPriceChangeRate: number | null = parseSignedFinite(
        f.stockPriceChangeRate ?? f.stock_price_change_rate
      );
      let stockTradeVolume: number | null = parsePositiveFinite(
        f.stockTradeVolume ?? f.stock_trade_volume
      );
      let stockListedShares: number | null = parsePositiveFinite(
        f.stockListedShares ?? f.stock_listed_shares
      );
      let stockPriceDate: string | null = f.stockPriceDate ?? f.stock_price_date ?? null;

      const needsLegacyExtraLookup = !("fscEmployees" in f) && !("stockCode" in f);
      const needsStockLookup =
        !("marketCap" in f) &&
        !("market_cap" in f) &&
        !("stockPrice" in f) &&
        !("stock_price" in f);

      // db.ts getBusinessByBNo가 신규 확장/시세 컬럼을 아직 매핑하지 않은 경우에만 단건 PK 보조 조회 수행
      if (needsLegacyExtraLookup || needsStockLookup) {
        try {
          const clean = String(bNo || "").replace(/[^0-9]/g, "");
          if (clean.length === 10) {
            const extraRes = await query(
              `SELECT fsc_employees, listing_date, stock_code, total_patent_count, ftc_change_history, ftc_modified_date,
                      isin_code, market_cap, stock_price, stock_price_change, stock_price_change_rate,
                      stock_trade_volume, stock_listed_shares, stock_price_date
               FROM businesses
               WHERE b_no = $1
               LIMIT 1`,
              [clean]
            );
            const ex = extraRes.rows[0];
            if (ex) {
              if (needsLegacyExtraLookup) {
                fscEmployees = ex.fsc_employees != null ? Number(ex.fsc_employees) : null;
                listingDate = ex.listing_date || null;
                stockCode = ex.stock_code || null;
                totalPatentCount = ex.total_patent_count != null ? Number(ex.total_patent_count) : null;
                ftcChangeHistory = ex.ftc_change_history || null;
                ftcModifiedDate = ex.ftc_modified_date || null;
              } else if (!stockCode && ex.stock_code) {
                stockCode = ex.stock_code;
              }
              if (needsStockLookup) {
                isinCode = ex.isin_code || null;
                marketCap = parsePositiveFinite(ex.market_cap);
                stockPrice = parsePositiveFinite(ex.stock_price);
                stockPriceChange = parseSignedFinite(ex.stock_price_change);
                stockPriceChangeRate = parseSignedFinite(ex.stock_price_change_rate);
                stockTradeVolume = parsePositiveFinite(ex.stock_trade_volume);
                stockListedShares = parsePositiveFinite(ex.stock_listed_shares);
                stockPriceDate = ex.stock_price_date || null;
              }
            }
          }
        } catch (extraErr) {
          console.warn("[getLocalBusiness] Extra/stock columns PK lookup skipped:", extraErr);
        }
      }

      return {
        ...found,
        fscEmployees: fscEmployees && Number.isFinite(Number(fscEmployees)) && Number(fscEmployees) > 0 ? Number(fscEmployees) : null,
        listingDate: listingDate || null,
        stockCode: stockCode || null,
        totalPatentCount:
          totalPatentCount != null && Number.isFinite(Number(totalPatentCount)) && Number(totalPatentCount) > 0
            ? Number(totalPatentCount)
            : null,
        ftcChangeHistory: ftcChangeHistory || null,
        ftcModifiedDate: ftcModifiedDate || null,
        isinCode: isinCode || null,
        marketCap,
        stockPrice,
        stockPriceChange,
        stockPriceChangeRate,
        stockTradeVolume,
        stockListedShares,
        stockPriceDate: stockPriceDate || null,
        dataSource: "local",
      } as BusinessData;
    }
    return null;
  } catch (error) {
    console.error("Local DB read error from Neon DB:", error);
    return null;
  }
}

// 로컬 DB에 없는 새로운 사업자 최초 조회 시 실시간 연동 완료 전까지 표시할 로딩 플레이스홀더
export function generateVirtualBusiness(bNo: string): BusinessData {
  const cleanBNo = bNo.replace(/[^0-9]/g, "");

  return {
    b_no: cleanBNo,
    b_nm: "불러오는 중...",
    p_nm: "불러오는 중...",
    start_dt: "불러오는 중...",
    b_adr: "불러오는 중...",
    b_sector: "불러오는 중...",
    b_type: "불러오는 중...",
    description: "국세청 및 공공기관 데이터베이스에서 실시간 기업 정보를 불러오는 중입니다. 잠시만 기다려 주세요.",
    credit_rating: "-",
    industry_rank: "-",
    dataSource: "public",
    is_sme: "불러오는 중...",
    listing_status: "불러오는 중...",
    homepage: "-",
    main_biz: "불러오는 중...",
    is_audited: false,
    history: [],
    brand_name: "",
    historyTimeline: [],
    employmentHistory: []
  };
}

interface UnifiedBusinessResult {
  apiStatus: NtsCompanyStatus | null;
  business: BusinessData | null;
  isInvalid: boolean;
  isNew?: boolean;
  relatedBusinesses?: any[];
}

const healingInProgress = new Set<string>();
const detailSyncInProgress = new Set<string>();
const STALE_DETAIL_SYNC_DAYS = 60;
const STALE_DART_PROFILE_DAYS = 30;

function isStaleSync(lastSync: unknown, days = STALE_DETAIL_SYNC_DAYS): boolean {
  if (!lastSync) return true;
  const ms = new Date(lastSync as string | number | Date).getTime();
  if (Number.isNaN(ms)) return true;
  return Date.now() - ms > days * 24 * 60 * 60 * 1000;
}

function scheduleBackgroundWork(fn: () => Promise<void>): void {
  const safeRun = async () => {
    try {
      await fn();
    } catch (err) {
      console.error("[Background Detail Sync Error]", err);
    }
  };
  try {
    after(safeRun);
  } catch {
    void safeRun();
  }
}

/**
 * 단일 ISR/SSR 렌더링 패스 내에서 generateMetadata()와 BusinessDetailPage()가
 * 동일한 DB 쿼리를 2번 중복 실행하지 않도록 React.cache()로 요청 단위 메모이제이션합니다.
 * (순수 읽기 전용: headers()/cookies()/조회수 기록/외부 API 백그라운드 동기화를 일체 실행하지 않아 1시간 ISR 캐싱을 보장합니다.)
 */
const loadUnifiedBusinessCached = cache(async (cleanBNo: string): Promise<UnifiedBusinessResult> => {
  // 0. 체크섬 수학적 검증 (1차 방어)
  if (!validateBizrNo(cleanBNo)) {
    return {
      apiStatus: {
        b_no: cleanBNo,
        b_stt: "형식 오류",
        b_stt_cd: "",
        tax_type: "올바른 형식의 사업자등록번호가 아닙니다 (체크섬 오류)",
        tax_type_cd: "",
        rbf_tax_type: "",
        rbf_tax_type_cd: "",
        tax_type_change_dt: "",
        end_dt: "",
        utcc_yn: "",
        invoice_apply_dt: ""
      },
      business: null,
      isInvalid: true
    };
  }

  // 1. 로컬 DB 선조회 (순수 읽기 전용)
  const localBiz = await getLocalBusiness(cleanBNo);
  
  if (localBiz) {
    const hasValidCompanyName = Boolean(
      localBiz.b_nm &&
      localBiz.b_nm !== "상호 정보 없음" &&
      localBiz.b_nm !== "불러오는 중..." &&
      localBiz.b_nm !== "정보 조회 중..."
    );

    console.log(`[Database Hit] Serving from DB cache (Pure Read-Only for ISR): ${localBiz.b_nm} (${cleanBNo})`);
    
    // 관련 사업자 조회 (동일 대표자 후보군 먼저 경량 추출 후 상호명 유사 매칭 — 양방향 SQL 문자열 연산 제거)
    let relatedBusinesses: any[] = [];
    if (hasValidCompanyName && localBiz.p_nm && localBiz.p_nm !== "-") {
      try {
        const cleanName = localBiz.b_nm.replace(/\(.*?\)/g, "").replace(/주식회사/g, "").replace(/\(주\)/g, "").trim();
        if (cleanName.length >= 2) {
          const sameCeoRes = await query(
            `SELECT b_no, b_nm, p_nm, b_adr, b_sector, listing_status, data_source, dart_code
             FROM businesses
             WHERE p_nm = $1
               AND b_no != $2
               AND b_nm IS NOT NULL
               AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
             LIMIT 25`,
            [localBiz.p_nm, cleanBNo]
          );
          relatedBusinesses = sameCeoRes.rows
            .filter((row: any) => {
              const target = String(row.b_nm || "").replace(/\(.*?\)/g, "").replace(/주식회사/g, "").replace(/\(주\)/g, "").trim();
              return target.length >= 2 && (target.includes(cleanName) || cleanName.includes(target));
            })
            .slice(0, 5);
        }
      } catch (err) {
        console.error("Failed to query related businesses in dataLoader:", err);
      }
    }

    const mockApiStatus: NtsCompanyStatus = {
      b_no: cleanBNo,
      b_stt: localBiz.bStt || (localBiz as any).b_stt || (localBiz.b_type?.includes("폐업") ? "폐업자" : "계속사업자"),
      b_stt_cd: localBiz.bSttCd || (localBiz as any).b_stt_cd || (localBiz.b_type?.includes("폐업") ? "03" : "01"),
      tax_type: localBiz.taxType || (localBiz as any).tax_type || "부가가치세 일반과세자",
      tax_type_cd: localBiz.taxTypeCd || (localBiz as any).tax_type_cd || "01",
      end_dt: localBiz.ntsCloseDate || localBiz.closeDate || (localBiz as any).close_date || "",
      utcc_yn: "N",
      tax_type_change_dt: localBiz.taxTypeChangeDt || "",
      invoice_apply_dt: "",
      rbf_tax_type: localBiz.rbfTaxType || "",
      rbf_tax_type_cd: ""
    };

    return { apiStatus: mockApiStatus, business: localBiz, isInvalid: false, isNew: false, relatedBusinesses };
  }

  // 2. DB 캐시가 없는 경우 ➔ [최초 등록 시점]으로 식별하고 "불러오는 중..." 로딩 플레이스홀더 반환 (Non-blocking)
  console.log(`[Non-blocking ISR/SSR Serving] Unregistered business detected: ${cleanBNo}`);

  // 2.1. 미등록 블랙리스트 캐시 단건 PK 조회 (전체 테이블 스캔 방지)
  let blacklisted = false;
  try {
    blacklisted = await isInvalidBusiness(cleanBNo);
  } catch (e) {
    console.error("Failed to check invalid business in Neon DB:", e);
  }

  if (blacklisted) {
    return {
      apiStatus: {
        b_no: cleanBNo,
        b_stt: "조회 불가",
        b_stt_cd: "",
        tax_type: "국세청에 등록되지 않은 사업자등록번호입니다 (블랙리스트 캐시)",
        tax_type_cd: "",
        rbf_tax_type: "",
        rbf_tax_type_cd: "",
        tax_type_change_dt: "",
        end_dt: "",
        utcc_yn: "",
        invoice_apply_dt: ""
      },
      business: null,
      isInvalid: true
    };
  }

  const loadingBiz = generateVirtualBusiness(cleanBNo);
  
  const tempApiStatus: NtsCompanyStatus = {
    b_no: cleanBNo,
    b_stt: "불러오는 중...",
    b_stt_cd: "01",
    tax_type: "불러오는 중...",
    tax_type_cd: "01",
    end_dt: "",
    utcc_yn: "N",
    tax_type_change_dt: "",
    invoice_apply_dt: "",
    rbf_tax_type: "불러오는 중...",
    rbf_tax_type_cd: ""
  };

  return {
    apiStatus: tempApiStatus,
    business: loadingBiz,
    isInvalid: false,
    isNew: true,
    relatedBusinesses: []
  };
});

/**
 * 국세청 API, 금융위 API, 로컬 DB 통합 코어 헬퍼 함수 (순수 읽기 전용 — ISR 호환)
 */
export async function getUnifiedBusinessData(
  bNo: string,
  _options?: { skipViewRecord?: boolean }
): Promise<UnifiedBusinessResult> {
  const cleanBNo = bNo.replace(/[^0-9]/g, "");
  return loadUnifiedBusinessCached(cleanBNo);
}

/**
 * 클라이언트 뷰 비콘(`/api/biz/[b_no]/view`)의 `after()`에서 호출되는 비동기 백그라운드 유지보수 엔진:
 * - 기존 등록 기업의 만료(stale)된 NPS/NTS/DART/조달청/특허 동기화 타임스탬프만 점검하여 필요한 항목만 지연 보강합니다.
 * - DB 갱신이 실제로 발생한 경우에만 `revalidatePath('/biz/' + cleanBNo)`로 ISR 캐시를 즉시 최신화합니다.
 */
export async function triggerBackgroundBizMaintenance(bNo: string): Promise<boolean> {
  const cleanBNo = String(bNo || "").replace(/[^0-9]/g, "");
  if (cleanBNo.length !== 10 || !validateBizrNo(cleanBNo)) {
    return false;
  }

  const localBiz = await getLocalBusiness(cleanBNo);
  if (!localBiz) {
    return false;
  }

  const hasValidCompanyName = Boolean(
    localBiz.b_nm &&
    localBiz.b_nm !== "상호 정보 없음" &&
    localBiz.b_nm !== "상호 미등록 사업자" &&
    localBiz.b_nm !== "불러오는 중..." &&
    localBiz.b_nm !== "정보 조회 중..."
  );

  let anyUpdated = false;
  const tasks: Array<Promise<void>> = [];

  const ntsLastSync = localBiz.ntsLastSyncAt ?? (localBiz as any).nts_last_sync_at;
  const npsLastSync = localBiz.npsLastSyncAt ?? (localBiz as any).nps_last_sync_at;
  const needsBackgroundHeal = Boolean(
    (localBiz.npsLinked && !npsLastSync && (!localBiz.npsChrgAmt || !localBiz.employmentHistory || localBiz.employmentHistory.length === 0)) ||
    isStaleSync(ntsLastSync, STALE_DETAIL_SYNC_DAYS)
  );

  if (needsBackgroundHeal && !healingInProgress.has(cleanBNo)) {
    healingInProgress.add(cleanBNo);
    tasks.push(
      (async () => {
        try {
          console.log(`[Background Maintenance] Refreshing stale core data for ${localBiz.b_nm} (${cleanBNo})`);
          const synced = await syncAndCacheBusinessData(cleanBNo, { skipDetailAfter: true });
          if (synced.apiStatus) {
            anyUpdated = true;
          }
        } catch (healErr) {
          console.error("[Background Maintenance - Core Heal Failed]", healErr);
        } finally {
          healingInProgress.delete(cleanBNo);
        }
      })()
    );
  }

  const dartCode = localBiz.dart_code || "";
  const dartLastSync = localBiz.dartLastSyncAt ?? (localBiz as any).dart_last_sync_at;
  const patentsLastSync = localBiz.patentsLastSyncAt ?? (localBiz as any).patents_last_sync_at;
  const bidsLastSync = localBiz.bidsLastSyncAt ?? (localBiz as any).bids_last_sync_at;

  let stockCode = localBiz.stockCode || "";
  if (!/^\d{6}$/.test(stockCode)) {
    const listingStatus = localBiz.listing_status || "";
    const stockMatch = listingStatus.match(/\((\d{6})\)/);
    if (stockMatch) {
      stockCode = stockMatch[1];
    }
  }

  const cleanCorpNo = (localBiz.corp_no || "").replace(/[^0-9]/g, "");
  const cleanCrno = (localBiz.crno || "").replace(/[^0-9]/g, "");
  const effectiveCrno =
    cleanCrno.length === 13 && !/^0+$/.test(cleanCrno)
      ? cleanCrno
      : cleanCorpNo.length === 13 && !/^0+$/.test(cleanCorpNo)
        ? cleanCorpNo
        : null;
  const hasCorpNo = Boolean(effectiveCrno);

  const runDartProfileMaintenance = async (targetDartCode: string) => {
    const profileKey = `dart-profile:${cleanBNo}`;
    if (!/^\d{8}$/.test(targetDartCode) || detailSyncInProgress.has(profileKey)) return;
    detailSyncInProgress.add(profileKey);
    try {
      const existingProfile = await getBusinessDartProfile(cleanBNo);
      if (!existingProfile || isStaleSync(existingProfile.syncedAt, STALE_DART_PROFILE_DAYS)) {
        console.log(
          `[Background Maintenance] Syncing DART goldmine profile for ${localBiz.b_nm} (${cleanBNo}) with code ${targetDartCode}`
        );
        const syncedProfile = await syncBusinessDartProfile({
          bNo: cleanBNo,
          dartCode: targetDartCode,
          crno: effectiveCrno,
        });
        if (syncedProfile) {
          anyUpdated = true;
        }
      }
    } catch (err) {
      console.error("[Background Maintenance - DART Profile Sync Failed]", err);
    } finally {
      detailSyncInProgress.delete(profileKey);
    }
  };

  const runDartFinancialsMaintenance = async (targetDartCode: string) => {
    const finKey = `dart-fin:${cleanBNo}`;
    if (
      !/^\d{8}$/.test(targetDartCode) ||
      (localBiz.history && localBiz.history.length > 0) ||
      detailSyncInProgress.has(finKey)
    ) {
      return;
    }
    detailSyncInProgress.add(finKey);
    try {
      console.log(
        `[Background Maintenance] Syncing DART financials (0-row FSC fallback) for ${localBiz.b_nm} (${cleanBNo})`
      );
      const syncedYears = await syncDartFinancialsForBiz(cleanBNo, targetDartCode);
      if (syncedYears > 0) {
        anyUpdated = true;
      }
    } catch (err) {
      console.error("[Background Maintenance - DART Financials Sync Failed]", err);
    } finally {
      detailSyncInProgress.delete(finKey);
    }
  };

  const needsDartSync = isStaleSync(dartLastSync, STALE_DETAIL_SYNC_DAYS);
  const dartSyncKey = `dart:${cleanBNo}`;
  if (hasValidCompanyName && (hasCorpNo || stockCode) && needsDartSync && !detailSyncInProgress.has(dartSyncKey)) {
    detailSyncInProgress.add(dartSyncKey);
    tasks.push(
      (async () => {
        try {
          let resolvedDartCode = dartCode;
          const correctDartCode = await findDartCode(localBiz.b_nm, stockCode);
          if (correctDartCode && correctDartCode !== resolvedDartCode) {
            console.log(`[DART Self-Healing] Correcting DART code for ${localBiz.b_nm}: ${resolvedDartCode} -> ${correctDartCode}`);
            await query(
              "UPDATE businesses SET dart_code = $1, dart_last_sync_at = NULL WHERE b_no = $2",
              [correctDartCode, cleanBNo]
            );
            resolvedDartCode = correctDartCode;
            anyUpdated = true;
          }

          if (resolvedDartCode) {
            console.log(`[Background Maintenance] Syncing DART disclosures for ${localBiz.b_nm} (${cleanBNo}) with code ${resolvedDartCode}`);
            const synced = await syncDisclosuresByCompany(cleanBNo, resolvedDartCode);
            if (synced) {
              await query("UPDATE businesses SET dart_last_sync_at = CURRENT_TIMESTAMP WHERE b_no = $1", [cleanBNo]);
              anyUpdated = true;
            }
            await Promise.allSettled([
              runDartProfileMaintenance(resolvedDartCode),
              runDartFinancialsMaintenance(resolvedDartCode),
            ]);
          } else {
            await query("UPDATE businesses SET dart_last_sync_at = CURRENT_TIMESTAMP WHERE b_no = $1", [cleanBNo]);
          }
        } catch (err) {
          console.error("[Background Maintenance - DART Sync Failed]", err);
        } finally {
          detailSyncInProgress.delete(dartSyncKey);
        }
      })()
    );
  } else if (!hasCorpNo && !stockCode && dartCode) {
    tasks.push(
      (async () => {
        try {
          console.log(`[DART Self-Healing] Removing invalid DART code for individual business ${localBiz.b_nm}: ${dartCode}`);
          await query("UPDATE businesses SET dart_code = NULL, dart_last_sync_at = NULL WHERE b_no = $1", [cleanBNo]);
          anyUpdated = true;
        } catch (err) {
          console.error("[Background Maintenance - Invalid DART cleanup failed]", err);
        }
      })()
    );
  } else if (hasValidCompanyName && /^\d{8}$/.test(dartCode)) {
    // 공시 타임스탬프가 최신이더라도 DART 사업보고서 정밀 프로필(30일 주기) 또는 0건 재무 보강 점검
    tasks.push(runDartProfileMaintenance(dartCode));
    if (!localBiz.history || localBiz.history.length === 0) {
      tasks.push(runDartFinancialsMaintenance(dartCode));
    }
  }

  const bidsSyncKey = `bids:${cleanBNo}`;
  if (hasValidCompanyName && isStaleSync(bidsLastSync, STALE_DETAIL_SYNC_DAYS) && !detailSyncInProgress.has(bidsSyncKey)) {
    detailSyncInProgress.add(bidsSyncKey);
    tasks.push(
      (async () => {
        try {
          console.log(`[Background Maintenance] Syncing recent bids for ${localBiz.b_nm} (${cleanBNo})`);
          const synced = await syncRecentBidsByCompany(localBiz.b_nm, cleanBNo);
          if (synced) {
            await query("UPDATE businesses SET bids_last_sync_at = CURRENT_TIMESTAMP WHERE b_no = $1", [cleanBNo]);
            anyUpdated = true;
          }
        } catch (err) {
          console.error("[Background Maintenance - Bids Sync Failed]", err);
        } finally {
          detailSyncInProgress.delete(bidsSyncKey);
        }
      })()
    );
  }

  const patentsSyncKey = `patents:${cleanBNo}`;
  if (hasValidCompanyName && isStaleSync(patentsLastSync, STALE_DETAIL_SYNC_DAYS) && !detailSyncInProgress.has(patentsSyncKey)) {
    detailSyncInProgress.add(patentsSyncKey);
    tasks.push(
      (async () => {
        try {
          console.log(`[Background Maintenance] Syncing patents for ${localBiz.b_nm} (${cleanBNo})`);
          const synced = await syncPatentsByCompany(localBiz.b_nm, cleanBNo);
          if (synced) {
            await query("UPDATE businesses SET patents_last_sync_at = CURRENT_TIMESTAMP WHERE b_no = $1", [cleanBNo]);
            anyUpdated = true;
          }
        } catch (err) {
          console.error("[Background Maintenance - Patents Sync Failed]", err);
        } finally {
          detailSyncInProgress.delete(patentsSyncKey);
        }
      })()
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }

  if (anyUpdated) {
    try {
      revalidatePath(`/biz/${cleanBNo}`);
    } catch (err) {
      console.warn(`[Background Maintenance] revalidatePath failed for /biz/${cleanBNo}:`, err);
    }
  }

  return anyUpdated;
}

/**
 * 외부 API(국세청, 금융위, 공정위, 국민연금 등)로부터 실시간 기업 데이터를 수집하여 DB에 적재하는 비동기 서비스 엔진
 */
export async function syncAndCacheBusinessData(
  bNo: string,
  options?: { skipDetailAfter?: boolean }
): Promise<{
  apiStatus: NtsCompanyStatus | null;
  business: BusinessData | null;
  isInvalid: boolean;
}> {
  const cleanBNo = bNo.replace(/[^0-9]/g, "");

  // 1. 국세청 실시간 조회 (일시적 네트워크 장애 시 블랙리스트 등록 절대 금지)
  const apiStatus = await getNtsCompanyStatus(cleanBNo);
  if (!apiStatus) {
    console.warn(`[Sync] Transient NTS lookup failure for ${cleanBNo}; skipping blacklist.`);
    const existingLocal = await getLocalBusiness(cleanBNo);
    return { apiStatus: null, business: existingLocal, isInvalid: false };
  }

  const isInvalid =
    apiStatus.b_stt_cd === "" ||
    Boolean(apiStatus.tax_type?.includes("등록되지 않은"));

  if (isInvalid) {
    try {
      await addInvalidBusiness(cleanBNo);
      console.log(`Added invalid business number to blacklist in Neon DB: ${cleanBNo}`);
    } catch (e) {
      console.error("Failed to write invalid business to Neon DB:", e);
    }
    return { apiStatus, business: null, isInvalid: true };
  }

  // 2. 공공 API 동시(병렬) 호출로 수집 속도 극대화
  const basicInfoPromise = getCorpBasicOutline(cleanBNo, undefined);
  const ftcInfoPromise = getFtcMailOrderInfo(cleanBNo);
  
  const [basicInfo, ftcInfo] = await Promise.all([basicInfoPromise, ftcInfoPromise]);
  
  let business: BusinessData | null = null;
  let npsSyncSucceeded = false;
  const localBizVal = await getBusinessByBNo(cleanBNo);

  const resolvedBStt = apiStatus.b_stt || "계속사업자";
  const resolvedBSttCd = apiStatus.b_stt_cd || "01";
  const resolvedCloseDate = apiStatus.end_dt || ftcInfo?.closeDate || localBizVal?.closeDate || "";
  const cleanNtsMeta = (v: unknown): string | null => {
    const s = String(v ?? "").trim();
    return !s || s === "-" || s === "해당없음" || s === "없음" ? null : s;
  };
  const resolvedRbfTaxType = cleanNtsMeta(apiStatus.rbf_tax_type) ?? localBizVal?.rbfTaxType ?? null;
  const resolvedTaxTypeChangeDt = cleanNtsMeta(apiStatus.tax_type_change_dt) ?? localBizVal?.taxTypeChangeDt ?? null;
  const resolvedNtsCloseDate = cleanNtsMeta(apiStatus.end_dt) ?? localBizVal?.ntsCloseDate ?? null;

  if (basicInfo) {
    const financeDetailPromise = getCorpFinanceInfo(basicInfo.crno);
    const npsInfoPromise = getNpsBplcInfoDetailed(cleanBNo, basicInfo.corpNm);
    const [financeDetail, npsRes] = await Promise.all([financeDetailPromise, npsInfoPromise]);
    npsSyncSucceeded = npsRes.ok;
    const npsInfo = npsRes.data;
    
    let dartCode =
      localBizVal?.dart_code ||
      (basicInfo.fssCorpUnqNo && /^\d{8}$/.test(basicInfo.fssCorpUnqNo) ? basicInfo.fssCorpUnqNo : "");
    if (!dartCode) {
      let stockCode = "";
      const listingStatus = localBizVal?.listing_status || "";
      const stockMatch = listingStatus.match(/\((\d{6})\)/);
      if (stockMatch) {
        stockCode = stockMatch[1];
      }
      dartCode = await findDartCode(basicInfo.corpNm, stockCode);
    }
    
    const scale = basicInfo.enpEntprScaleNm || "일반기업";
    const credit_rating = localBizVal?.credit_rating || "-";
    const industry_rank = localBizVal?.industry_rank || "-";

    let history: BusinessData["history"] = [];
    if (financeDetail && financeDetail.length > 0) {
      history = financeDetail.map((fd) => ({
        year: fd.year,
        revenue: fd.revenue,
        employees: 0,
        operatingIncome: fd.operatingIncome,
        netIncome: fd.netIncome,
        totalAssets: fd.totalAssets,
        totalLiabilities: fd.totalLiabilities,
        totalEquity: fd.totalEquity
      }));
    }

    const resolvedCorpName =
      (ftcInfo?.cmpNm && ftcInfo.cmpNm.includes(basicInfo.corpNm) && ftcInfo.cmpNm.length > basicInfo.corpNm.length)
        ? ftcInfo.cmpNm
        : (basicInfo.corpNm && !basicInfo.corpNm.includes("SAMPO FUND")
            ? (basicInfo.enpDivNm === "주식회사" && !basicInfo.corpNm.includes("주식회사") && !basicInfo.corpNm.includes("(주)")
                ? `${basicInfo.corpNm} 주식회사`
                : basicInfo.corpNm)
            : (localBizVal?.b_nm || basicInfo.corpNm));

    const validExistingSector =
      localBizVal?.b_sector &&
      !["기타 서비스업", "기타 제조업/금융업", "상장 법인", "미등록 업종", "법인 사업장", "-", ""].includes(localBizVal.b_sector)
        ? localBizVal.b_sector
        : "";

    const derivedListingStatus =
      localBizVal?.listing_status ||
      (basicInfo.enpKoseYn === "Y"
        ? "유가"
        : basicInfo.enpKosdaqYn === "Y"
          ? "코스닥"
          : basicInfo.enpKonexYn === "Y"
            ? "코넥스"
            : scale.includes("대기업")
              ? "코스피 상장"
              : "비상장");

    business = {
      b_no: cleanBNo,
      b_nm: resolvedCorpName,
      p_nm: basicInfo.enpRprFnm || ftcInfo?.rprsNm || "-",
      start_dt: basicInfo.enpEstbDt || ftcInfo?.rcptDt || "-",
      b_adr: basicInfo.enpBsadr || ftcInfo?.repAddr || "-",
      b_sector: basicInfo.enpIndyNm || validExistingSector || (ftcInfo ? "전자상거래 소매업 (통신판매업)" : "기타 서비스업"),
      b_type: basicInfo.enpDivNm || scale,
      corp_no: basicInfo.crno,
      dart_code: dartCode,
      description: `${resolvedCorpName}${getJosa(resolvedCorpName, "은는")} 금융위원회 공시 정보가 등록된 대한민국 공식 ${scale}입니다.`,
      credit_rating,
      industry_rank,
      dataSource: "public",
      is_sme: scale,
      listing_status: derivedListingStatus,
      homepage: basicInfo.enpHpaddr || ftcInfo?.wbsitAddr || localBizVal?.homepage || "-",
      main_biz: basicInfo.enpMainBizNm || basicInfo.enpIndyNm || (ftcInfo?.goodsType ? `전자상거래 (${ftcInfo.goodsType})` : "기타 서비스업"),
      is_audited: !!dartCode,
      
      corpEnm: basicInfo.corpEnm || localBizVal?.corpEnm || "",
      crno: basicInfo.crno,
      basDt: npsInfo?.dataCrtYm || basicInfo.basDt,
      enpPbncYn: basicInfo.enpPbncYn,
      enpDivNm: basicInfo.enpDivNm,
      enpTlno: basicInfo.enpTlno || ftcInfo?.telNo || "",
      enpFxno: basicInfo.enpFxno && basicInfo.enpFxno !== "N/A" ? basicInfo.enpFxno : "",
      enpPncd: basicInfo.enpPncd || ftcInfo?.zipCd || "",
      enpStacNm: basicInfo.enpStacNm || "",
      enpMainBizNm: basicInfo.enpMainBizNm || "",
      enpKosdaqYn: basicInfo.enpKosdaqYn,
      enpKoseYn: basicInfo.enpKoseYn,
      enpKonexYn: basicInfo.enpKonexYn,

      mailOrderNo: ftcInfo?.mailOrderNo || localBizVal?.mailOrderNo || "",
      declareOrg: ftcInfo?.declareOrg || localBizVal?.declareOrg || "",
      goodsType: ftcInfo?.goodsType || localBizVal?.goodsType || "",
      sellType: ftcInfo?.sellType || localBizVal?.sellType || "",
      closeDate: resolvedCloseDate,
      repEmail: ftcInfo?.repEmail || localBizVal?.repEmail || "",
      telNo: ftcInfo?.telNo || basicInfo.enpTlno || "",
      zipCd: ftcInfo?.zipCd || basicInfo.enpPncd || "",
      
      history,
      bStt: resolvedBStt,
      bSttCd: resolvedBSttCd,
      taxType: apiStatus.tax_type || "부가가치세 일반과세자",
      taxTypeCd: apiStatus.tax_type_cd || "01",
      auditorName: basicInfo.auditorName ?? localBizVal?.auditorName ?? null,
      auditOpinion: basicInfo.auditOpinion ?? localBizVal?.auditOpinion ?? null,
      mainBank: basicInfo.mainBank ?? localBizVal?.mainBank ?? null,
      fscAvgSalary: basicInfo.fscAvgSalary ?? localBizVal?.fscAvgSalary ?? null,
      fscAvgTenure: basicInfo.fscAvgTenure ?? localBizVal?.fscAvgTenure ?? null,
      rbfTaxType: resolvedRbfTaxType,
      taxTypeChangeDt: resolvedTaxTypeChangeDt,
      ntsCloseDate: resolvedNtsCloseDate,
      fscEmployees: (basicInfo as any).fscEmployees ?? (localBizVal as any)?.fscEmployees ?? null,
      listingDate: (basicInfo as any).listingDate ?? (localBizVal as any)?.listingDate ?? null,
      stockCode: (basicInfo as any).stockCode ?? (localBizVal as any)?.stockCode ?? null,
      totalPatentCount: (localBizVal as any)?.totalPatentCount ?? null,
      ftcChangeHistory: (ftcInfo as any)?.changeHistory ?? (localBizVal as any)?.ftcChangeHistory ?? null,
      ftcModifiedDate: (ftcInfo as any)?.modifiedDate ?? (localBizVal as any)?.ftcModifiedDate ?? null,
      isinCode: (localBizVal as any)?.isinCode ?? (localBizVal as any)?.isin_code ?? null,
      marketCap: parsePositiveFinite((localBizVal as any)?.marketCap ?? (localBizVal as any)?.market_cap),
      stockPrice: parsePositiveFinite((localBizVal as any)?.stockPrice ?? (localBizVal as any)?.stock_price),
      stockPriceChange: parseSignedFinite((localBizVal as any)?.stockPriceChange ?? (localBizVal as any)?.stock_price_change),
      stockPriceChangeRate: parseSignedFinite((localBizVal as any)?.stockPriceChangeRate ?? (localBizVal as any)?.stock_price_change_rate),
      stockTradeVolume: parsePositiveFinite((localBizVal as any)?.stockTradeVolume ?? (localBizVal as any)?.stock_trade_volume),
      stockListedShares: parsePositiveFinite((localBizVal as any)?.stockListedShares ?? (localBizVal as any)?.stock_listed_shares),
      stockPriceDate: (localBizVal as any)?.stockPriceDate ?? (localBizVal as any)?.stock_price_date ?? null,
    };

    if (npsInfo && npsInfo.npsSbscrbNmps > 0) {
      business.npsLinked = true;
      business.npsSbscrbNmps = npsInfo.npsSbscrbNmps;
      business.newAcqsNmps = npsInfo.newAcqsNmps;
      business.lossSbscrbNmps = npsInfo.lossSbscrbNmps;
      business.npsChrgAmt = npsInfo.npsChrgAmt;
      if (npsInfo.monthlyHistory && npsInfo.monthlyHistory.length > 0) {
        business.employmentHistory = npsInfo.monthlyHistory;
      }
      
      const uselessSectors = ["상장 법인", "상장법인", "대기업", "중소기업", "일반기업", "중견기업", "기타 서비스업", "기타서비스업", "미등록 업종", "미등록업종", "법인 사업장", "전자상거래 소매업 (통신판매업)", "-", ""];
      const currentSector = (business.b_sector || "").trim();
      
      if (npsInfo.npsSector && (!currentSector || uselessSectors.includes(currentSector))) {
        business.b_sector = npsInfo.npsSector;
        if (business.main_biz === currentSector || !business.main_biz || uselessSectors.includes((business.main_biz || "").trim())) {
          business.main_biz = npsInfo.npsSector;
        }
      }
      
      const latestHist = business.history[business.history.length - 1];
      if (latestHist) latestHist.employees = npsInfo.npsSbscrbNmps;
    }
  } else if (ftcInfo) {
    const npsRes = await getNpsBplcInfoDetailed(cleanBNo, ftcInfo.cmpNm);
    npsSyncSucceeded = npsRes.ok;
    const npsInfo = npsRes.data;
    business = {
      b_no: cleanBNo,
      b_nm: ftcInfo.cmpNm,
      p_nm: ftcInfo.rprsNm,
      start_dt: ftcInfo.rcptDt,
      b_adr: ftcInfo.repAddr || "주소 정보 없음 (공시 비대상)",
      b_sector: "전자상거래 소매업 (통신판매업)",
      b_type: "소상공인 (통신판매업자)",
      description: `공정거래위원회에 정식 등록된 통신판매사업자(${ftcInfo.cmpNm})입니다. 신고일자: ${ftcInfo.rcptDt.replace(/(\d{4})(\d{2})(\d{2})/, "$1년 $2월 $3일")}.`,
      credit_rating: "-",
      industry_rank: "-",
      dataSource: "public",
      is_sme: "소상공인",
      listing_status: "비상장",
      homepage: ftcInfo.wbsitAddr && ftcInfo.wbsitAddr !== "-" ? ftcInfo.wbsitAddr : "-",
      main_biz: "전자상거래업",
      is_audited: false,
      basDt: npsInfo?.dataCrtYm || "",
      
      enpTlno: ftcInfo.telNo,
      enpPncd: ftcInfo.zipCd,
      mailOrderNo: ftcInfo.mailOrderNo,
      declareOrg: ftcInfo.declareOrg,
      goodsType: ftcInfo.goodsType,
      sellType: ftcInfo.sellType,
      closeDate: resolvedCloseDate,
      repEmail: ftcInfo.repEmail,
      telNo: ftcInfo.telNo,
      zipCd: ftcInfo.zipCd,
      
      history: [],
      bStt: resolvedBStt,
      bSttCd: resolvedBSttCd,
      taxType: apiStatus.tax_type || "부가가치세 일반과세자",
      taxTypeCd: apiStatus.tax_type_cd || "01",
      rbfTaxType: resolvedRbfTaxType,
      taxTypeChangeDt: resolvedTaxTypeChangeDt,
      ntsCloseDate: resolvedNtsCloseDate,
      ftcChangeHistory: (ftcInfo as any)?.changeHistory ?? (localBizVal as any)?.ftcChangeHistory ?? null,
      ftcModifiedDate: (ftcInfo as any)?.modifiedDate ?? (localBizVal as any)?.ftcModifiedDate ?? null,
    };
    
    if (npsInfo && npsInfo.npsSbscrbNmps > 0) {
      business.npsLinked = true;
      business.npsSbscrbNmps = npsInfo.npsSbscrbNmps;
      business.newAcqsNmps = npsInfo.newAcqsNmps;
      business.lossSbscrbNmps = npsInfo.lossSbscrbNmps;
      business.npsChrgAmt = npsInfo.npsChrgAmt;
      if (npsInfo.monthlyHistory && npsInfo.monthlyHistory.length > 0) {
        business.employmentHistory = npsInfo.monthlyHistory;
      }
      if (npsInfo.npsSector) {
        business.b_sector = npsInfo.npsSector;
      }
    }
  } else if (localBizVal) {
    const hasLocalValidName = Boolean(
      localBizVal.b_nm &&
      localBizVal.b_nm !== "상호 정보 없음" &&
      localBizVal.b_nm !== "상호 미등록 사업자"
    );
    if (hasLocalValidName) {
      const npsRes = await getNpsBplcInfoDetailed(cleanBNo, localBizVal.b_nm);
      npsSyncSucceeded = npsRes.ok;
      const npsInfo = npsRes.data;
      if (npsInfo && npsInfo.npsSbscrbNmps > 0) {
        localBizVal.npsLinked = true;
        localBizVal.npsSbscrbNmps = npsInfo.npsSbscrbNmps;
        localBizVal.newAcqsNmps = npsInfo.newAcqsNmps ?? 0;
        localBizVal.lossSbscrbNmps = npsInfo.lossSbscrbNmps ?? 0;
        localBizVal.npsChrgAmt = npsInfo.npsChrgAmt ?? 0;
        if (npsInfo.monthlyHistory && npsInfo.monthlyHistory.length > 0) {
          localBizVal.employmentHistory = npsInfo.monthlyHistory;
        }
        
        if (
          npsInfo.npsSector &&
          (!localBizVal.b_sector ||
            ["기타 서비스업", "기타서비스업", "상장 법인", "미등록 업종", "법인 사업장", "-"].includes(localBizVal.b_sector.trim()))
        ) {
          localBizVal.b_sector = npsInfo.npsSector;
        }
        
        const latestHist = localBizVal.history[localBizVal.history.length - 1];
        if (latestHist) latestHist.employees = npsInfo.npsSbscrbNmps;
      }
    }
    localBizVal.bStt = resolvedBStt;
    localBizVal.bSttCd = resolvedBSttCd;
    localBizVal.closeDate = resolvedCloseDate;
    localBizVal.taxType = apiStatus.tax_type || localBizVal.taxType;
    localBizVal.taxTypeCd = apiStatus.tax_type_cd || localBizVal.taxTypeCd;
    localBizVal.rbfTaxType = resolvedRbfTaxType;
    localBizVal.taxTypeChangeDt = resolvedTaxTypeChangeDt;
    localBizVal.ntsCloseDate = resolvedNtsCloseDate;
    business = localBizVal;
  } else {
    // 상호명이 확인되지 않은 개인사업자는 불필요한 NPS("상호 정보 없음") 호출 생략
    const realBiz: BusinessData = {
      b_no: cleanBNo,
      b_nm: "상호 정보 없음",
      p_nm: "-",
      start_dt: "-",
      b_adr: "주소 정보 없음 (공시 비대상)",
      b_sector: "미등록 업종",
      b_type: resolvedBSttCd === "03" ? "폐업자" : "소상공인/개인사업자",
      description: `국세청 실시간 사업자 상태(${resolvedBStt})가 확인되었으나 상호명이 공시되지 않은 사업자등록번호(${cleanBNo})입니다.`,
      credit_rating: "-",
      industry_rank: "-",
      dataSource: "estimated",
      is_sme: "소상공인",
      listing_status: "비상장",
      homepage: "-",
      main_biz: "-",
      is_audited: false,
      history: [],
      bStt: resolvedBStt,
      bSttCd: resolvedBSttCd,
      closeDate: resolvedCloseDate,
      taxType: apiStatus.tax_type || "부가가치세 일반과세자",
      taxTypeCd: apiStatus.tax_type_cd || "01",
      rbfTaxType: resolvedRbfTaxType,
      taxTypeChangeDt: resolvedTaxTypeChangeDt,
      ntsCloseDate: resolvedNtsCloseDate,
    };
    business = realBiz;
  }

  // 3. Neon DB 마스터 테이블 적재
  if (business) {
    const cachedBiz = {
      ...business,
      dataSource: "local",
      ntsLastSyncAt: new Date(),
      npsLastSyncAt: npsSyncSucceeded ? new Date() : null,
    };
    await upsertBusiness(cachedBiz);
    console.log(`[Cache Write - Async] Cached newly registered business: ${business.b_nm} (${cleanBNo})`);
    business.dataSource = "local";
  }

  // 4. 최초 등록 상황에 한해 조달청, 특허청, DART 공시 정보 1회성 실시간 수집 및 DB 적재 진행 (after() 안전 실행 + 성공 시에만 timestamp 갱신)
  if (!options?.skipDetailAfter && business && business.b_nm !== "상호 정보 없음") {
    const bizName = business.b_nm;
    const dartCode = business.dart_code || "";
    console.log(`[First-Time Detail Sync - Async] Crawling bids, patents, disclosures for ${bizName} (${cleanBNo})`);

    scheduleBackgroundWork(async () => {
      await Promise.all([
        syncRecentBidsByCompany(bizName, cleanBNo)
          .then((synced) =>
            synced
              ? query("UPDATE businesses SET bids_last_sync_at = CURRENT_TIMESTAMP WHERE b_no = $1", [cleanBNo])
              : undefined
          )
          .catch((err) => console.error("[Initial bids sync error]", err)),
        syncPatentsByCompany(bizName, cleanBNo)
          .then((synced) =>
            synced
              ? query("UPDATE businesses SET patents_last_sync_at = CURRENT_TIMESTAMP WHERE b_no = $1", [cleanBNo])
              : undefined
          )
          .catch((err) => console.error("[Initial patents sync error]", err)),
        dartCode
          ? Promise.allSettled([
              syncDisclosuresByCompany(cleanBNo, dartCode)
                .then((synced) =>
                  synced
                    ? query("UPDATE businesses SET dart_last_sync_at = CURRENT_TIMESTAMP WHERE b_no = $1", [cleanBNo])
                    : undefined
                )
                .catch((err) => console.error("[Initial DART sync error]", err)),
              syncBusinessDartProfile({
                bNo: cleanBNo,
                dartCode,
                crno: business.crno || business.corp_no || null,
              }).catch((err) => console.error("[Initial DART profile sync error]", err)),
              !business.history || business.history.length === 0
                ? syncDartFinancialsForBiz(cleanBNo, dartCode).catch((err) =>
                    console.error("[Initial DART financials sync error]", err)
                  )
                : Promise.resolve(),
            ])
          : Promise.resolve(),
      ]);
    });
  }

  const finalBiz = await getLocalBusiness(cleanBNo);

  return { 
    apiStatus, 
    business: finalBiz || business, 
    isInvalid: false 
  };
}
