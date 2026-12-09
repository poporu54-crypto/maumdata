import React, { Suspense, cache } from "react";
import { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import Link from "next/link";

// 외부 공통 컴포넌트 임포트
import AdBanner from "@/components/AdBanner";
import EditRequestTrigger from "@/components/EditRequestTrigger";
import B2BColorStatus from "@/components/B2BColorStatus";

// 분리한 유틸 헬퍼 및 데이터 로더 임포트
import { 
  formatDate, 
  formatCrno, 
  formatSyncTime, 
  formatJosa,
  formatMoney,
} from "./utils/helpers";
import { 
  getUnifiedBusinessData,
} from "./utils/dataLoader";
import { getPeerCompetitorsForBiz, query } from "@/lib/db";
import { getBusinessDartProfile } from "@/lib/dartGoldmine";
import { FEATURED_RIVALRIES } from "@/lib/compareConfig";

// 분리한 서브 컴포넌트 임포트
import { 
  SectionSkeleton, 
  TableSkeleton, 
  RecommendedSkeleton 
} from "./components/Skeletons";
import { 
  DartDisclosuresSection, 
  DartKeyDisclosuresSection, 
  TimelineSection,
  RecommendedSection,
  PublicRecordsAndSummarySection,
  getCachedBidsByCompany,
  getCachedPatentsByCompany,
  type PublicContractRecord,
} from "./components/DetailSections";
import { 
  SalarySection, 
  IndustrySection,
  InsightSection,
  FinancialTableSection
} from "./components/AnalysisSections";
import SyncTrigger from "./components/SyncTrigger";
import BizViewBeacon from "./components/BizViewBeacon";
import EmploymentHealthSection from "./components/EmploymentHealthSection";
import BizStickyNav from "./components/BizStickyNav";
import QuickContractModal from "./components/QuickContractModal";
import BizQuickActions from "./components/BizQuickActions";
import B2BDueDiligenceCard from "./components/B2BDueDiligenceCard";
import StockValuationCard from "./components/StockValuationCard";
import DartGoldmineSection from "./components/DartGoldmineSection";
import NearbyDiningMapSection from "@/components/NearbyDiningMapSection";
import JsonLd from "@/components/JsonLd";
import { buildBusinessDetailJsonLd, type FaqItem } from "@/lib/structuredData";
import {
  resolveRegionHubSlug,
  getRegionHubBySlug,
  resolveIndustryHubSlug,
  getIndustryHubBySlug,
  resolveMarketBoard,
  estimateAnnualSalaryManwon,
} from "@/lib/directoryConfig";

export const revalidate = 604800;
export const dynamicParams = true;

export async function generateStaticParams() {
  return [];
}

const getCachedDartProfile = cache((bNo: string) => getBusinessDartProfile(bNo));

const getCachedPublicContracts = cache(
  async (bNo: string): Promise<PublicContractRecord[]> => {
    try {
      const clean = String(bNo || "").replace(/[^0-9]/g, "");
      if (clean.length !== 10) return [];
      const res = await query(
        `SELECT
           unty_cntrct_no, bsns_div_nm, cntrct_nm, cntrct_cncls_date,
           tot_cntrct_amt, thtm_cntrct_amt, cntrct_instt_nm, dminstt_nm,
           cntrct_prd, cntrct_mthd_nm, detail_url
         FROM public.business_contracts
         WHERE b_no = $1
         ORDER BY cntrct_cncls_date DESC NULLS LAST, tot_cntrct_amt DESC NULLS LAST
         LIMIT 15`,
        [clean]
      );
      return res.rows.map((r: any) => ({
        untyCntrctNo: String(r.unty_cntrct_no || ""),
        bsnsDivNm: r.bsns_div_nm ? String(r.bsns_div_nm).trim() : null,
        cntrctNm: String(r.cntrct_nm || "").trim() || "-",
        cntrctCnclsDate: r.cntrct_cncls_date ? String(r.cntrct_cncls_date).trim() : null,
        totCntrctAmt:
          r.tot_cntrct_amt != null && Number.isFinite(Number(r.tot_cntrct_amt))
            ? Number(r.tot_cntrct_amt)
            : null,
        thtmCntrctAmt:
          r.thtm_cntrct_amt != null && Number.isFinite(Number(r.thtm_cntrct_amt))
            ? Number(r.thtm_cntrct_amt)
            : null,
        cntrctInsttNm: r.cntrct_instt_nm ? String(r.cntrct_instt_nm).trim() : null,
        dminsttNm: r.dminstt_nm ? String(r.dminstt_nm).trim() : null,
        cntrctPrd: r.cntrct_prd ? String(r.cntrct_prd).trim() : null,
        cntrctMthdNm: r.cntrct_mthd_nm ? String(r.cntrct_mthd_nm).trim() : null,
        detailUrl: r.detail_url ? String(r.detail_url).trim() : null,
      }));
    } catch (err) {
      console.warn("[getCachedPublicContracts] Query skipped:", err);
      return [];
    }
  }
);

const FTC_GOODS_TYPE_MAP: Record<string, string> = {
  "01": "종합몰",
  "02": "가전",
  "03": "컴퓨터/사무용품",
  "04": "의류/패션",
  "05": "레저/여행/티켓",
  "06": "건강/식품",
  "07": "화장품/미용",
  "08": "교육/도서/완구",
  "09": "가구/수납용품",
  "10": "자동차/자동차용품",
  "11": "유아/출산용품",
  "12": "기타",
};

const FTC_SELL_TYPE_MAP: Record<string, string> = {
  "01": "방문판매",
  "02": "인터넷",
  "03": "TV홈쇼핑",
  "04": "카탈로그",
  "05": "기타",
};

function decodeFtcCodeText(
  raw: string | null | undefined,
  codeMap: Record<string, string>
): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-") return "";
  const parts = trimmed
    .split(/[,/|;]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return trimmed;
  const decoded = parts.map((token) => {
    if (/^\d{1,2}$/.test(token)) {
      const padded = token.padStart(2, "0");
      return codeMap[padded] || token;
    }
    return token;
  });
  return Array.from(new Set(decoded)).join(", ");
}

function decodeMainBizText(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.replace(/전자상거래\s*\(([\d,\s/|;]+)\)/g, (_, inner) => {
    const label = decodeFtcCodeText(inner, FTC_GOODS_TYPE_MAP);
    return label ? `전자상거래 (${label})` : `전자상거래 (${inner})`;
  });
}

const INVALID_ADDR_TOKENS = new Set([
  "",
  "-",
  "주소 정보 없음",
  "소재지 정보 없음",
  "주소 정보 없음 (공시 비대상)",
  "불러오는 중...",
  "정보 조회 중...",
  "정보 없음",
]);

const INVALID_SECTOR_TOKENS = new Set([
  "",
  "-",
  "미등록 업종",
  "미등록업종",
  "불러오는 중...",
  "정보 조회 중...",
  "정보 없음",
  "BIZ_NO미존재사업장",
]);

function isValidAddr(addr?: string | null): boolean {
  if (!addr) return false;
  return !INVALID_ADDR_TOKENS.has(addr.trim());
}

function isValidSector(sector?: string | null): boolean {
  if (!sector) return false;
  return !INVALID_SECTOR_TOKENS.has(sector.trim());
}

function formatKoreanPhone(raw?: string | null): string {
  if (!raw) return "-";
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-") return "-";
  let normalized = trimmed.replace(/^\+?82[\s-]?/, "");
  if (normalized !== trimmed) {
    if (/^(2|[3-6][1-5]|10|70)[\s-]/.test(normalized)) {
      normalized = `0${normalized}`;
    } else if (!/^0\d/.test(normalized)) {
      const digits = normalized.replace(/[^0-9]/g, "");
      if (/^(2\d{7,8}|[3-6][1-5]\d{7,8}|10\d{8}|70\d{8})$/.test(digits)) {
        normalized = `0${normalized}`;
      }
    }
  }
  return normalized.replace(/\s+/g, "-").replace(/-+/g, "-");
}

function isMeaningfulNtsMeta(val?: string | null): val is string {
  if (!val) return false;
  const t = val.trim();
  return Boolean(t && t !== "-" && t !== "해당없음" && t !== "없음" && t !== "불러오는 중..." && t !== "정보 조회 중...");
}

function formatDotDate(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits.length === 8) {
    return `${digits.slice(0, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 8)}`;
  }
  return null;
}

function formatWonToKoreanSalary(won?: number | null): string | null {
  if (!won || !Number.isFinite(won) || won <= 0) return null;
  if (won < 10_000) {
    return `${Math.round(won).toLocaleString("ko-KR")}원`;
  }
  const manwon = Math.round(won / 10_000);
  if (manwon >= 10_000) {
    const eok = Math.floor(manwon / 10_000);
    const rem = manwon % 10_000;
    return rem > 0 ? `${eok}억 ${rem.toLocaleString("ko-KR")}만원` : `${eok}억원`;
  }
  return `${manwon.toLocaleString("ko-KR")}만원`;
}

function formatTenureLabel(raw?: string | null): string | null {
  if (!raw) return null;
  const t = raw.trim();
  if (!t || t === "-" || t === "0" || t === "0.0" || t === "해당없음" || t === "없음") return null;
  if (/^\d+(?:\.\d+)?$/.test(t)) {
    return `${t}년`;
  }
  return t;
}

function buildCanonicalCompareHref(bNoA: string, bNoB: string): string {
  const matched = FEATURED_RIVALRIES.find(
    (rv) =>
      (rv.bNoA === bNoA && rv.bNoB === bNoB) ||
      (rv.bNoA === bNoB && rv.bNoB === bNoA)
  );
  if (matched) {
    return `/compare/${matched.pairSlug}`;
  }
  const sorted = [bNoA, bNoB].sort();
  return `/compare/${sorted[0]}-vs-${sorted[1]}`;
}

// 1. 동적 SEO 메타데이터 생성
export async function generateMetadata({ params }: { params: any }): Promise<Metadata> {
  const resolvedParams = await params;
  const bNo = resolvedParams.b_no;
  
  const cleanBNo = String(bNo || "").replace(/[^0-9]/g, "");
  if (cleanBNo.length !== 10) {
    notFound();
  }
  if (bNo !== cleanBNo) {
    permanentRedirect(`/biz/${cleanBNo}`);
  }

  const { apiStatus, business, isInvalid, isNew } = await getUnifiedBusinessData(cleanBNo);
  const formattedBNo = cleanBNo.replace(/(\d{3})(\d{2})(\d{5})/, "$1-$2-$3");
  const canonicalPath = `/biz/${cleanBNo}`;

  if (isInvalid || !business) {
    const title = `미등록 사업자번호 ${formattedBNo} 조회 결과`;
    const description = `사업자등록번호 ${formattedBNo}는 현재 국세청에 등록되지 않았거나 삭제된 유효하지 않은 사업자 번호입니다.`;
    return {
      title,
      description,
      alternates: {
        canonical: canonicalPath,
      },
      robots: {
        index: false,
        follow: true,
      },
      openGraph: {
        title,
        description,
        url: `https://www.maumdata.com${canonicalPath}`,
        siteName: "마음데이타",
        locale: "ko_KR",
        type: "website",
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
      },
    };
  }

  const name = (business.b_nm || "").trim();
  const isLoadingPlaceholder =
    Boolean(isNew) || name === "불러오는 중..." || name === "정보 조회 중...";

  if (isLoadingPlaceholder) {
    const title = `사업자등록번호 ${formattedBNo} 실시간 상태 조회`;
    const description = `사업자등록번호 ${formattedBNo}의 국세청 실시간 납세자 상태 및 공공데이터 기업 정보를 조회하고 있습니다.`;
    return {
      title,
      description,
      alternates: {
        canonical: canonicalPath,
      },
      robots: {
        index: false,
        follow: true,
      },
      openGraph: {
        title,
        description,
        url: `https://www.maumdata.com${canonicalPath}`,
        siteName: "마음데이타",
        locale: "ko_KR",
        type: "website",
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
      },
    };
  }

  const isUnnamed = !name || name === "상호 정보 없음" || name === "상호 미등록 사업자";
  const status = apiStatus?.b_stt || "계속사업자";
  const taxType = apiStatus?.tax_type || "부가가치세 일반과세자";
  const hasValidAddrFlag = isValidAddr(business.b_adr);
  const hasValidSectorFlag = isValidSector(business.b_sector);
  const hasValidCrno = (business.corp_no || business.crno || "").replace(/[^0-9]/g, "").length === 13;
  const latestRev =
    business.history && business.history.length > 0
      ? Number(business.history[business.history.length - 1]?.revenue || 0)
      : 0;
  const isListed = Boolean(
    (business.listing_status &&
      !business.listing_status.includes("비상장") &&
      business.listing_status !== "-" &&
      business.listing_status !== "불러오는 중...") ||
      business.enpPbncYn === "Y" ||
      business.enpKoseYn === "Y" ||
      business.enpKosdaqYn === "Y" ||
      business.enpKonexYn === "Y"
  );

  let hasBids = Boolean(business.bids && business.bids.length > 0);
  let hasPatents = Boolean(business.patents && business.patents.length > 0);
  let hasPublicContracts = false;

  const passesFastGate =
    (business.npsSbscrbNmps || 0) > 0 ||
    latestRev > 0 ||
    (business.marketCap || 0) > 0 ||
    isListed ||
    Boolean(business.dart_code) ||
    hasBids ||
    hasPatents ||
    (hasValidCrno && hasValidAddrFlag && hasValidSectorFlag);

  if (!isUnnamed && !passesFastGate && cleanBNo.length === 10) {
    const [bids, patents, contracts] = await Promise.all([
      getCachedBidsByCompany(name, cleanBNo),
      getCachedPatentsByCompany(name, business.p_nm || "", cleanBNo),
      getCachedPublicContracts(cleanBNo),
    ]);
    hasBids = bids.length > 0;
    hasPatents = patents.length > 0;
    hasPublicContracts = contracts.length > 0;
  }

  const passesQualityGate =
    !isUnnamed && (passesFastGate || hasBids || hasPatents || hasPublicContracts);

  const descParts = [
    `${name}(사업자번호 ${formattedBNo})의 현재 상태는 ${status}(${taxType})입니다.`,
  ];
  if (hasValidAddrFlag) descParts.push(`주소: ${business.b_adr.trim()}.`);
  if (hasValidSectorFlag) descParts.push(`업종: ${business.b_sector.trim()}.`);
  descParts.push("마음데이타 민간 기업 정보 포털");
  const cleanDescription = descParts.join(" ");

  const ogTitle = `${name} (${formattedBNo}) 실시간 사업자 조회`;
  const ogDescription = `${name}의 국세청 실시간 납세자 상태(${status}), 기업 개요, 재무·고용 분석 정보를 제공합니다.`;

  return {
    title: `${name} | 사업자등록번호 ${formattedBNo} 실시간 상태 및 기업정보`,
    description: cleanDescription,
    alternates: {
      canonical: canonicalPath,
    },
    ...(!passesQualityGate
      ? {
          robots: {
            index: false,
            follow: true,
          },
        }
      : {}),
    openGraph: {
      title: ogTitle,
      description: ogDescription,
      url: `https://www.maumdata.com${canonicalPath}`,
      siteName: "마음데이타",
      locale: "ko_KR",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description: ogDescription,
    },
  };
}

export default async function BusinessDetailPage({ params }: { params: any }) {
  const resolvedParams = await params;
  const bNo = resolvedParams.b_no;

  const cleanBNo = String(bNo || "").replace(/[^0-9]/g, "");
  if (cleanBNo.length !== 10) {
    notFound();
  }
  if (bNo !== cleanBNo) {
    permanentRedirect(`/biz/${cleanBNo}`);
  }

  const { apiStatus, business, isInvalid, isNew, relatedBusinesses = [] } = await getUnifiedBusinessData(cleanBNo);
  const formattedBNo = cleanBNo.replace(/(\d{3})(\d{2})(\d{5})/, "$1-$2-$3");

  const renderSourceBadge = () => {
    if (!business) return null;
    const sources = {
      public: { text: "금융위원회 공시 정보", color: "#3182f6", bg: "rgba(49, 130, 246, 0.1)" },
      local: { text: "마음데이타 파트너 정보", color: "#2dca73", bg: "rgba(45, 202, 115, 0.1)" },
      estimated: { text: "추정 데이터 분석치", color: "#8b95a1", bg: "var(--bg-color-main)" }
    };
    const badge = sources[business.dataSource];
    return (
      <span style={{
        backgroundColor: badge.bg,
        color: badge.color,
        padding: "4px 8px",
        borderRadius: "6px",
        fontSize: "0.75rem",
        fontWeight: 700,
        border: `1px solid ${badge.color}22`
      }}>
        {badge.text}
      </span>
    );
  };

  const dartCodeToUse = business?.dart_code || relatedBusinesses?.find((r: any) => r.dart_code)?.dart_code;
  const relatedDartBizName = !business?.dart_code && dartCodeToUse
    ? relatedBusinesses?.find((r: any) => r.dart_code)?.b_nm
    : null;

  const latestFinance = business?.history && business.history.length > 0
    ? business.history[business.history.length - 1]
    : null;
  const latestEmployees =
    business?.npsSbscrbNmps && business.npsSbscrbNmps > 0
      ? business.npsSbscrbNmps
      : (latestFinance?.employees || 0);

  const hasNpsData = Boolean(business?.npsLinked && (business?.npsSbscrbNmps || 0) > 0);
  const hasSalaryData = Boolean(hasNpsData && (business?.npsChrgAmt || 0) > 0);
  const hasEmploymentData = Boolean(
    (business?.npsSbscrbNmps || 0) > 0 ||
      (business?.employmentHistory &&
        business.employmentHistory.length > 0 &&
        business.employmentHistory[business.employmentHistory.length - 1].employees > 0)
  );
  const hasFinanceData = Boolean(business?.history && business.history.length > 0);
  const hasDartData = Boolean(dartCodeToUse);
  const hasValidSectorForAnalysis = isValidSector(business?.b_sector);

  const cleanFoundingDt = business?.start_dt ? business.start_dt.replace(/[^0-9]/g, "") : "";
  const formattedFoundingDt =
    cleanFoundingDt.length === 8
      ? cleanFoundingDt.replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3")
      : undefined;

  // Phase 4-A: 금융위 거버넌스·신용·공시 지표 및 국세청 과세유형 전환/폐업 실데이터 정제
  const resolvedAuditorName = !isNew && business?.auditorName ? business.auditorName.trim() : null;
  const resolvedAuditOpinion = !isNew && business?.auditOpinion ? business.auditOpinion.trim() : null;
  const resolvedMainBank = !isNew && business?.mainBank ? business.mainBank.trim() : null;
  const resolvedFscAvgSalaryLabel = !isNew ? formatWonToKoreanSalary(business?.fscAvgSalary) : null;
  const resolvedFscAvgTenureLabel = !isNew ? formatTenureLabel(business?.fscAvgTenure) : null;
  const hasGovernanceData = Boolean(
    resolvedAuditOpinion ||
      resolvedAuditorName ||
      resolvedMainBank ||
      resolvedFscAvgSalaryLabel ||
      resolvedFscAvgTenureLabel
  );

  const isClosedBusiness = (apiStatus?.b_stt_cd || business?.bSttCd) === "03";
  const resolvedNtsCloseDateDot = !isNew
    ? formatDotDate(business?.ntsCloseDate || apiStatus?.end_dt || (isClosedBusiness ? business?.closeDate : null))
    : null;
  const resolvedRbfTaxType = !isNew
    ? (isMeaningfulNtsMeta(business?.rbfTaxType)
        ? business.rbfTaxType.trim()
        : isMeaningfulNtsMeta(apiStatus?.rbf_tax_type)
          ? apiStatus.rbf_tax_type.trim()
          : null)
    : null;
  const resolvedTaxTypeChangeDtDot = !isNew
    ? formatDotDate(business?.taxTypeChangeDt || apiStatus?.tax_type_change_dt)
    : null;

  // 동일 지역·업종 경쟁 기업 1:1 비교 후보군 (신규 복합 부분 인덱스 전용 스캔)
  const regionSlug = business ? resolveRegionHubSlug(business.b_adr) : null;
  const industrySlug = business
    ? resolveIndustryHubSlug(business.b_sector, business.main_biz, business.b_nm)
    : null;
  const isActiveBiz = (apiStatus?.b_stt_cd || business?.bSttCd || "01") === "01";
  const [peerCompetitors, cachedBids, cachedPatents, dartProfile, publicContracts] = await Promise.all([
    !isInvalid && !isNew && business && isActiveBiz && regionSlug && industrySlug
      ? getPeerCompetitorsForBiz({
          bNo: cleanBNo,
          regionSlug,
          industrySlug,
          employees: latestEmployees > 0 ? latestEmployees : null,
          revenue: latestFinance && latestFinance.revenue > 0 ? latestFinance.revenue : null,
          limit: 4,
        })
      : Promise.resolve([]),
    !isInvalid && !isNew && business
      ? getCachedBidsByCompany(business.b_nm || "", cleanBNo)
      : Promise.resolve([]),
    !isInvalid && !isNew && business
      ? getCachedPatentsByCompany(business.b_nm || "", business.p_nm || "", cleanBNo)
      : Promise.resolve([]),
    !isInvalid && !isNew && business
      ? getCachedDartProfile(cleanBNo)
      : Promise.resolve(null),
    !isInvalid && !isNew && business
      ? getCachedPublicContracts(cleanBNo)
      : Promise.resolve([]),
  ]);

  const effectiveTotalPatentCount = Math.max(
    Number(business?.totalPatentCount || 0),
    cachedPatents.length
  );

  const rawStockCodeCandidate =
    business?.stockCode ||
    dartProfile?.stockCode ||
    (business?.listing_status?.match(/\((\d{6})\)/)?.[1] ?? null);
  const effectiveStockCode =
    rawStockCodeCandidate && /^\d{6}$/.test(rawStockCodeCandidate.trim())
      ? rawStockCodeCandidate.trim()
      : null;

  const decodedGoodsType = decodeFtcCodeText(business?.goodsType, FTC_GOODS_TYPE_MAP);
  const decodedSellType = decodeFtcCodeText(business?.sellType, FTC_SELL_TYPE_MAP);

  const canClaimFscPublicDesc = Boolean(
    business && (business.dataSource === "public" || hasDartData || hasFinanceData)
  );
  const heroDescription = (() => {
    if (!business) return "";
    if (isNew) return formatJosa(business.description);
    const rawDesc = formatJosa(business.description || "").trim();
    if (rawDesc.includes("금융위원회 공시 정보가 등록된") && !canClaimFscPublicDesc) {
      return "국세청 실시간 검증이 완료된 대한민국 사업자입니다.";
    }
    if (!rawDesc) {
      return canClaimFscPublicDesc
        ? "금융위원회 공시 정보가 등록된 대한민국 공식 기업입니다."
        : "국세청 실시간 검증이 완료된 대한민국 사업자입니다.";
    }
    return rawDesc;
  })();

  const heroMarketBoard = business ? resolveMarketBoard(business.listing_status) : null;
  const resolvedListingDate = !isNew && business?.listingDate ? business.listingDate.trim() : null;
  const resolvedFscEmployees =
    !isNew && business?.fscEmployees && business.fscEmployees > 0 ? business.fscEmployees : null;
  const resolvedFtcChangeHistory =
    !isNew && business?.ftcChangeHistory && business.ftcChangeHistory.trim() && business.ftcChangeHistory.trim() !== "-"
      ? business.ftcChangeHistory.trim()
      : null;
  const resolvedFtcModifiedDate =
    !isNew && business?.ftcModifiedDate && business.ftcModifiedDate.trim() && business.ftcModifiedDate.trim() !== "-"
      ? business.ftcModifiedDate.trim()
      : null;

  // 실제 DB 검증 데이터만으로 구성한 FAQ (화면 노출 텍스트와 FAQPage JSON-LD 1:1 일치)
  const bizFaqs: FaqItem[] = [];
  const validBizName =
    !isInvalid &&
    !isNew &&
    business?.b_nm &&
    business.b_nm !== "상호 정보 없음" &&
    business.b_nm !== "상호 미등록 사업자" &&
    business.b_nm !== "불러오는 중..."
      ? business.b_nm.trim()
      : null;

  if (validBizName && business) {
    const statusText = apiStatus?.b_stt || business.bStt;
    const taxText = apiStatus?.tax_type || business.taxType;
    if (statusText) {
      const parts: string[] = [
        `${validBizName}(사업자등록번호 ${formattedBNo})의 국세청 조회 기준 사업자 상태는 '${statusText}'${taxText ? `이며, 현재 과세유형은 ${taxText}` : ""}입니다.`,
      ];
      if (isClosedBusiness && resolvedNtsCloseDateDot) {
        parts.push(`국세청 등록 폐업일자는 ${resolvedNtsCloseDateDot}입니다.`);
      }
      if (resolvedRbfTaxType) {
        parts.push(
          `직전 과세유형은 ${resolvedRbfTaxType}${resolvedTaxTypeChangeDtDot ? `(전환일 ${resolvedTaxTypeChangeDtDot})` : ""}으로 확인됩니다.`
        );
      }
      bizFaqs.push({
        q: `${validBizName}의 사업자 상태와 과세유형은 무엇인가요?`,
        a: parts.join(" "),
      });
    }

    const npsSalaryInfo = estimateAnnualSalaryManwon(business.npsChrgAmt, business.npsSbscrbNmps);
    if (latestEmployees > 0 || npsSalaryInfo || resolvedFscAvgSalaryLabel) {
      const parts: string[] = [];
      if (latestEmployees > 0) {
        parts.push(
          `국민연금 사업장 가입 기준 상시 임직원 수는 ${latestEmployees.toLocaleString("ko-KR")}명입니다.`
        );
      }
      if (npsSalaryInfo) {
        parts.push(
          `당월 국민연금 고지금액(9% 요율) 역산 기준 추정 평균연봉은 ${npsSalaryInfo.label}입니다.`
        );
      }
      if (resolvedFscAvgSalaryLabel) {
        parts.push(
          `금융위원회 기업기본정보 공시 기준 1인 평균급여액은 ${resolvedFscAvgSalaryLabel}${resolvedFscAvgTenureLabel ? `(평균 근속연수 ${resolvedFscAvgTenureLabel})` : ""}입니다.`
        );
      }
      bizFaqs.push({
        q: `${validBizName}의 임직원 수와 평균연봉 수준은 어느 정도인가요?`,
        a: parts.join(" "),
      });
    }

    const hasRealRevenue = Boolean(
      business.dataSource !== "estimated" && latestFinance && latestFinance.revenue > 0
    );
    if (hasRealRevenue || resolvedAuditOpinion || resolvedAuditorName) {
      const parts: string[] = [];
      if (hasRealRevenue && latestFinance) {
        parts.push(
          `${latestFinance.year}년 공식 결산 재무제표 기준 매출액은 ${formatMoney(latestFinance.revenue)}, 영업이익은 ${formatMoney(latestFinance.operatingIncome)}입니다.`
        );
      }
      if (resolvedAuditorName || resolvedAuditOpinion) {
        const auditSegments: string[] = [];
        if (resolvedAuditorName) auditSegments.push(`외부감사인은 ${resolvedAuditorName}`);
        if (resolvedAuditOpinion) auditSegments.push(`감사의견은 '${resolvedAuditOpinion}'`);
        parts.push(`금융위원회 공시 기준 ${auditSegments.join(", ")}으로 등록되어 있습니다.`);
      }
      bizFaqs.push({
        q: `${validBizName}의 최근 매출액·영업이익 및 외부감사 정보는 어떻게 되나요?`,
        a: parts.join(" "),
      });
    }

    const validAddrFlag = isValidAddr(business.b_adr);
    const validSectorFlag = isValidSector(business.b_sector);
    if (validAddrFlag || validSectorFlag) {
      const parts: string[] = [];
      if (validAddrFlag) {
        parts.push(`${validBizName}의 등록 본사 소재지는 ${business.b_adr.trim()}입니다.`);
      }
      if (validSectorFlag) {
        parts.push(`주요 업종은 ${business.b_sector.trim()}입니다.`);
      }
      if (cleanFoundingDt.length === 8) {
        parts.push(`설립(개업)일은 ${formatDate(cleanFoundingDt)}입니다.`);
      }
      bizFaqs.push({
        q: `${validBizName}의 본사 소재지와 주요 업종은 어디인가요?`,
        a: parts.join(" "),
      });
    }
  }

  const publishedFaqs = bizFaqs.length >= 2 ? bizFaqs : [];

  const jsonLd = buildBusinessDetailJsonLd({
    cleanBNo,
    formattedBNo,
    business,
    apiStatus,
    isInvalid,
    latestEmployees,
    formattedFoundingDt,
    dartCode: dartCodeToUse,
    faqs: publishedFaqs,
  });

  return (
    <div className="animate-fade-in" style={{ padding: "24px 0 80px 0" }}>
      <JsonLd data={jsonLd} />

      <div className="container" style={{ maxWidth: "800px" }}>
        {/* 인쇄·PDF 전용 A4 기업 실사 리포트 헤더 (화면에서는 숨김) */}
        {!isInvalid && !isNew && business && (
          <div className="biz-print-report-header">
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <span style={{ fontSize: "0.75rem", fontWeight: 800, letterSpacing: "0.04em", color: "#1d4ed8" }}>
                마음데이타 B2B 기업 실사 리포트
              </span>
              <strong style={{ fontSize: "1.35rem", fontWeight: 900, color: "#111827", lineHeight: 1.25 }}>
                {business.b_nm || formattedBNo}
              </strong>
              <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "#374151" }}>
                사업자등록번호 {formattedBNo} · 상태: {apiStatus?.b_stt || business.bStt || "계속사업자"}
              </span>
            </div>
            <div style={{ textAlign: "right", fontSize: "0.75rem", color: "#4b5563", lineHeight: 1.5 }}>
              <div>공식 조회 URL</div>
              <div style={{ fontWeight: 700, color: "#111827" }}>
                https://www.maumdata.com/biz/{cleanBNo}
              </div>
            </div>
          </div>
        )}

        {/* 1시간 ISR 호환 클라이언트 조회수·유지보수 비콘 */}
        <BizViewBeacon bNo={cleanBNo} enabled={!isInvalid && !isNew && !!business} />
        {/* 비동기 동기화 트리거 컴포넌트 장착 */}
        <SyncTrigger bNo={cleanBNo} isNew={isNew} />

        {isInvalid ? (
          <div className="card" style={{
            textAlign: "center",
            padding: "48px 24px",
            borderColor: "var(--color-danger)"
          }}>
            <div style={{ fontSize: "3rem", marginBottom: "16px" }}>⚠️</div>
            <h1 style={{ fontSize: "1.6rem", fontWeight: 800, marginBottom: "12px", color: "var(--color-danger)" }}>
              등록되지 않은 사업자등록번호
            </h1>
            <p style={{
              color: "var(--color-text-sub)",
              lineHeight: 1.6,
              maxWidth: "500px",
              margin: "0 auto 24px auto"
            }}>
              입력하신 <strong>{formattedBNo}</strong> 번호는 국세청에 등록되지 않았거나, 당사 시스템 DB에 사전 수집 및 적재되어 있지 않은 미등록 사업자 번호입니다.
            </p>
            <div style={{
              backgroundColor: "var(--bg-color-main)",
              padding: "16px",
              borderRadius: "12px",
              display: "inline-flex",
              flexDirection: "column",
              gap: "8px",
              textAlign: "left",
              fontSize: "0.85rem",
              color: "var(--color-text-desc)"
            }}>
              <div>• 국세청 API 응답 메시지: {apiStatus?.tax_type || "확인 불가"}</div>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
            {/* 모바일/PC 스티키 섹션 바로가기 네비게이션 */}
            <BizStickyNav />
            
            {/* 기업 요약 헤더 카드 */}
            <div id="section-overview" className="card" style={{ padding: "32px", display: "flex", flexDirection: "column", gap: "16px", scrollMarginTop: "120px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px" }}>

                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "8px" }}>
                    <span style={{ fontSize: "0.95rem", color: "var(--color-text-desc)", fontWeight: 700 }}>
                      사업자등록번호 {formattedBNo}
                    </span>
                    {isNew ? (
                      <span style={{
                        backgroundColor: "rgba(245, 158, 11, 0.1)",
                        color: "rgb(245, 158, 11)",
                        padding: "4px 8px",
                        borderRadius: "6px",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        animation: "pulse 1.5s infinite"
                      }}>
                        ⚡ 실시간 정보 불러오는 중
                      </span>
                    ) : (
                      <span style={{
                        backgroundColor: "var(--color-primary-light)",
                        color: "var(--color-primary)",
                        padding: "4px 8px",
                        borderRadius: "6px",
                        fontSize: "0.75rem",
                        fontWeight: 700
                      }}>
                        ✓ 실시간 검증 완료
                      </span>
                    )}
                    {!isNew && renderSourceBadge()}
                    {!isNew && heroMarketBoard && (
                      <span style={{
                        backgroundColor: heroMarketBoard === "KOSPI"
                          ? "rgba(37, 99, 235, 0.1)"
                          : heroMarketBoard === "KOSDAQ"
                            ? "rgba(16, 185, 129, 0.1)"
                            : "rgba(107, 114, 128, 0.12)",
                        color: heroMarketBoard === "KOSPI"
                          ? "#2563eb"
                          : heroMarketBoard === "KOSDAQ"
                            ? "#059669"
                            : "var(--color-text-sub)",
                        padding: "4px 8px",
                        borderRadius: "6px",
                        fontSize: "0.75rem",
                        fontWeight: 800,
                      }}>
                        {heroMarketBoard}
                      </span>
                    )}
                    {!isNew && effectiveStockCode && (
                      <span style={{
                        backgroundColor: "var(--bg-color-main)",
                        color: "var(--color-text-main)",
                        border: "1px solid var(--color-border)",
                        padding: "4px 8px",
                        borderRadius: "6px",
                        fontSize: "0.75rem",
                        fontWeight: 800,
                        fontVariantNumeric: "tabular-nums",
                      }}>
                        KRX {effectiveStockCode}
                      </span>
                    )}
                  </div>
                  <h1 style={{ fontSize: "2.2rem", fontWeight: 800, color: "var(--color-text-main)", letterSpacing: "-0.02em" }}>
                    {isNew ? "불러오는 중..." : business?.b_nm}
                    {!isNew && (() => {
                      const brandPrefix = business?.brand_name?.split(",")[0].trim() || "";
                      const hasValidBrand = brandPrefix && 
                                            brandPrefix !== business?.b_nm && 
                                            brandPrefix !== "상호 미등록 사업자" && 
                                            brandPrefix !== "상호 정보 없음";
                      return hasValidBrand ? (
                        <span style={{ fontSize: "1.3rem", fontWeight: 600, color: "var(--color-text-desc)", marginLeft: "12px", display: "inline-block", verticalAlign: "middle" }}>
                          ({brandPrefix})
                        </span>
                      ) : null;
                    })()}
                  </h1>
                </div>

                <div style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  backgroundColor: isNew 
                    ? "rgba(245, 158, 11, 0.1)" 
                    : (apiStatus?.b_stt_cd === "01" ? "rgba(45, 202, 115, 0.1)" : "rgba(240, 68, 56, 0.1)"),
                  color: isNew 
                    ? "rgb(245, 158, 11)" 
                    : (apiStatus?.b_stt_cd === "01" ? "var(--color-success)" : "var(--color-danger)"),
                  padding: "10px 18px",
                  borderRadius: "30px",
                  fontWeight: 700,
                  fontSize: "1rem"
                }}>
                  <span style={{
                    width: "8px",
                    height: "8px",
                    borderRadius: "50%",
                    backgroundColor: isNew 
                      ? "rgb(245, 158, 11)" 
                      : (apiStatus?.b_stt_cd === "01" ? "var(--color-success)" : "var(--color-danger)"),
                    display: "inline-block"
                  }}></span>
                  <span>{isNew ? "불러오는 중..." : (apiStatus?.b_stt || "계속사업자")}</span>
                </div>
              </div>

              <p style={{
                color: "var(--color-text-sub)",
                fontSize: "1.05rem",
                lineHeight: 1.6,
                fontWeight: 500,
                borderLeft: "4px solid var(--color-primary)",
                paddingLeft: "16px",
                margin: 0
              }}>
                {heroDescription}
              </p>

              {!isInvalid && !isNew && business && (
                <BizQuickActions
                  bNo={cleanBNo}
                  formattedBNo={formattedBNo}
                  companyName={business.b_nm || ""}
                  representative={business.p_nm}
                  bStt={apiStatus?.b_stt || business.bStt}
                  taxType={apiStatus?.tax_type || business.taxType}
                  address={business.b_adr}
                  sector={business.b_sector}
                />
              )}

              {!isNew && business?.b_nm === "상호 정보 없음" && (
                <div style={{ borderTop: "1px solid var(--color-border)", paddingTop: "12px", marginTop: "12px" }}>
                  <EditRequestTrigger
                    bNo={cleanBNo}
                    currentBusinessName={business.b_nm}
                    currentBrandName={business.brand_name || ""}
                    currentHomepage={business.homepage || ""}
                    currentDescription={business.description || ""}
                  />
                </div>
              )}
            </div>

            {/* 실시간 거래처 휴폐업 리스크 신호등 위젯 */}
            <B2BColorStatus
              bNo={cleanBNo}
              initialTaxType={apiStatus?.tax_type || "부가가치세 일반과세자"}
              initialTaxTypeCd={apiStatus?.tax_type_cd || "01"}
              initialBStt={apiStatus?.b_stt || "계속사업자"}
              initialBSttCd={apiStatus?.b_stt_cd || "01"}
              ntsLastSyncAt={business?.ntsLastSyncAt}
              isLoading={isNew}
            />

            {/* KRX 상장사 주가 · 시가총액 · PER/PBR 밸류에이션 카드 (실데이터 보유 시에만 노출) */}
            {!isNew &&
              business &&
              ((business.marketCap && business.marketCap > 0) ||
                (business.stockPrice && business.stockPrice > 0)) && (
                <StockValuationCard
                  companyName={business.b_nm || formattedBNo}
                  stockCode={effectiveStockCode}
                  isinCode={business.isinCode}
                  marketBoard={heroMarketBoard}
                  stockPrice={business.stockPrice}
                  stockPriceChange={business.stockPriceChange}
                  stockPriceChangeRate={business.stockPriceChangeRate}
                  marketCap={business.marketCap}
                  stockTradeVolume={business.stockTradeVolume}
                  stockListedShares={business.stockListedShares}
                  stockPriceDate={business.stockPriceDate}
                  latestNetIncomeEok={
                    business.dataSource !== "estimated" &&
                    latestFinance &&
                    latestFinance.netIncome > 0
                      ? latestFinance.netIncome
                      : null
                  }
                  latestEquityEok={
                    business.dataSource !== "estimated" &&
                    latestFinance &&
                    latestFinance.totalEquity > 0
                      ? latestFinance.totalEquity
                      : null
                  }
                  latestFinanceYear={
                    business.dataSource !== "estimated" && latestFinance
                      ? latestFinance.year
                      : null
                  }
                />
              )}

            {/* 기업 맞춤 서식 1초 생성 모달 */}
            {!isNew && business && (
              <div className="no-print">
                <QuickContractModal
                  business={{
                    b_no: cleanBNo,
                    b_nm: business.b_nm || "",
                    b_owner: business.p_nm || "",
                    b_adr: business.b_adr || "",
                    b_sector: business.b_sector || ""
                  }}
                />
              </div>
            )}

            {/* 기본 정보 그리드 */}
            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(350px, 1fr))",
              gap: "24px"
            }}>
              
              <div className="card" style={{ padding: "28px" }}>
                <h3 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "20px" }}>
                  실시간 기업 납세 상태 지표
                </h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>현재 사업자 상태</span>
                    <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                      {isNew ? "불러오는 중..." : (apiStatus?.b_stt || "계속사업자")}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>현재 과세 유형</span>
                    <span style={{ fontWeight: 700, color: "var(--color-text-main)", textAlign: "right" }}>
                      {isNew ? "불러오는 중..." : (apiStatus?.tax_type || "일반과세자")}
                    </span>
                  </div>
                  {!isNew && isClosedBusiness && resolvedNtsCloseDateDot && (
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>폐업일자</span>
                      <span style={{ fontWeight: 700, color: "var(--color-danger)" }}>
                        {resolvedNtsCloseDateDot}
                      </span>
                    </div>
                  )}
                  {!isNew && resolvedRbfTaxType && (
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>직전 과세 유형</span>
                      <span style={{ fontWeight: 700, color: "var(--color-text-main)", textAlign: "right" }}>
                        {resolvedRbfTaxType}
                      </span>
                    </div>
                  )}
                  {!isNew && resolvedTaxTypeChangeDtDot && (
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>과세유형 전환일자</span>
                      <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                        {resolvedTaxTypeChangeDtDot}
                      </span>
                    </div>
                  )}
                  <div style={{ display: "flex", justifyContent: "space-between", paddingBottom: "2px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>검증 시각</span>
                    <span style={{ fontWeight: 600, color: "var(--color-text-desc)" }}>
                      {isNew ? "불러오는 중..." : (business ? formatSyncTime(business.ntsLastSyncAt) : "공공데이터 공시 기준")}
                    </span>
                  </div>
                </div>
              </div>

              <div className="card" style={{ padding: "28px" }}>
                <h3 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "20px" }}>
                  기업 종합 법적/기본 개요
                </h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>상호명</span>
                    <span style={{ fontWeight: 700, color: "var(--color-text-main)", textAlign: "right" }}>
                      {isNew ? "불러오는 중..." : `${business?.b_nm || "-"} ${business?.corpEnm ? `(${business.corpEnm})` : ""}`}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>대표자 성명</span>
                    <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                      {isNew ? "불러오는 중..." : (business?.p_nm || "-")}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>개업/설립 연월일</span>
                    <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                      {isNew ? "불러오는 중..." : formatDate(business?.start_dt || "")}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>법인등록번호</span>
                    <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                      {isNew ? "불러오는 중..." : formatCrno(business?.corp_no || business?.crno || "")}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>기업구분</span>
                    <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                      {isNew ? "불러오는 중..." : (business?.enpDivNm || business?.b_type || "-")}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>중소기업 여부</span>
                    <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                      {isNew ? "불러오는 중..." : (business?.is_sme || "-")}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px", alignItems: "center", gap: "8px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>국내 증시 상장 여부</span>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                      <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                        {isNew ? "불러오는 중..." : (business?.listing_status || (business?.enpPbncYn === "Y" ? "상장" : "국내 비상장"))}
                      </span>
                      {!isNew && effectiveStockCode && !business?.listing_status?.includes(effectiveStockCode) && (
                        <span style={{
                          fontSize: "0.72rem",
                          fontWeight: 800,
                          padding: "2px 6px",
                          borderRadius: "5px",
                          backgroundColor: "var(--bg-color-main)",
                          border: "1px solid var(--color-border)",
                          color: "var(--color-primary)",
                          fontVariantNumeric: "tabular-nums",
                        }}>
                          KRX {effectiveStockCode}
                        </span>
                      )}
                    </div>
                  </div>
                  {resolvedListingDate && (
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>상장일</span>
                      <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                        {formatDate(resolvedListingDate.replace(/[^0-9]/g, "") || resolvedListingDate)}
                      </span>
                    </div>
                  )}
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>주업종</span>
                    <span style={{ fontWeight: 700, color: "var(--color-text-main)", textAlign: "right" }}>
                      {isNew ? "불러오는 중..." : (decodeMainBizText(business?.main_biz) || (decodedGoodsType ? `전자상거래 (${decodedGoodsType})` : business?.b_sector) || "-")}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", paddingBottom: "2px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>홈페이지</span>
                    {isNew ? (
                      <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>불러오는 중...</span>
                    ) : business?.homepage && business.homepage !== "-" ? (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", justifyContent: "flex-end", maxWidth: "250px", textAlign: "right" }}>
                        {business.homepage.split(",").map((url, idx, arr) => {
                          const cleanUrl = url.trim();
                          if (!cleanUrl) return null;
                          const href = cleanUrl.startsWith("http://") || cleanUrl.startsWith("https://") 
                            ? cleanUrl 
                            : `https://${cleanUrl}`;
                          return (
                            <React.Fragment key={idx}>
                              <a href={href} target="_blank" rel="noopener noreferrer nofollow ugc" style={{
                                fontWeight: 700,
                                color: "var(--color-primary)",
                                textDecoration: "underline",
                                wordBreak: "break-all"
                              }}>
                                {cleanUrl}
                              </a>
                              {idx < arr.length - 1 && <span style={{ color: "var(--color-text-desc)" }}>,</span>}
                            </React.Fragment>
                          );
                        })}
                      </div>
                    ) : (
                      <span style={{ fontWeight: 600, color: "var(--color-text-desc)" }}>-</span>
                    )}
                  </div>
                </div>
              </div>

              {/* 연계 기관 상세 정보 카드 */}
              <div className="card" style={{ padding: "28px" }}>
                <h3 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "20px" }}>
                  연계 기관 상세 정보 및 실시간 연동 지표
                </h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>결산월</span>
                    <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                      {isNew ? "불러오는 중..." : (business?.enpStacNm || "-")}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>대표 전화번호</span>
                    <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                      {isNew ? "불러오는 중..." : formatKoreanPhone(business?.enpTlno || business?.telNo)}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>팩스 번호</span>
                    <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                      {isNew ? "불러오는 중..." : formatKoreanPhone(business?.enpFxno)}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>우편번호</span>
                    <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                      {isNew ? "불러오는 중..." : (business?.enpPncd || business?.zipCd || "-")}
                    </span>
                  </div>
                  {!isNew && business?.enpMainBizNm && (
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>주요 사업 내용</span>
                      <span style={{ fontWeight: 600, color: "var(--color-text-main)", textAlign: "right", maxWidth: "250px", wordBreak: "break-all" }}>
                        {business.enpMainBizNm}
                      </span>
                    </div>
                  )}
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px", alignItems: "center" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>종업원 수</span>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", whiteSpace: "nowrap", flexShrink: 0 }}>
                      <span style={{ fontWeight: 700, color: "var(--color-primary)", whiteSpace: "nowrap" }}>
                        {isNew
                          ? "불러오는 중..."
                          : latestEmployees > 0
                            ? `${latestEmployees.toLocaleString()}명`
                            : resolvedFscEmployees
                              ? `${resolvedFscEmployees.toLocaleString()}명`
                              : "-"}
                      </span>
                      {!isNew && business?.npsLinked && latestEmployees > 0 && (
                        <span style={{
                          backgroundColor: "rgba(45, 202, 115, 0.1)",
                          color: "var(--color-success)",
                          padding: "2px 6px",
                          borderRadius: "4px",
                          fontSize: "0.7rem",
                          fontWeight: 700,
                          border: "1px solid rgba(45, 202, 115, 0.2)",
                          whiteSpace: "nowrap"
                        }}>
                          국민연금 연동
                        </span>
                      )}
                      {!isNew && latestEmployees === 0 && resolvedFscEmployees && (
                        <span style={{
                          backgroundColor: "var(--color-primary-light)",
                          color: "var(--color-primary)",
                          padding: "2px 6px",
                          borderRadius: "4px",
                          fontSize: "0.7rem",
                          fontWeight: 700,
                          whiteSpace: "nowrap"
                        }}>
                          금융위 공시
                        </span>
                      )}
                    </div>
                  </div>
                  {!isNew && latestEmployees > 0 && resolvedFscEmployees && (
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px", alignItems: "center" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>금융위 공시 임직원</span>
                      <span style={{ fontWeight: 700, color: "var(--color-text-main)", fontVariantNumeric: "tabular-nums" }}>
                        {resolvedFscEmployees.toLocaleString("ko-KR")}명
                      </span>
                    </div>
                  )}
                  {!isNew && business?.npsLinked && (
                    <>
                      <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                        <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>당월 국민연금 신규 취득</span>
                        <span style={{ fontWeight: 700, color: "var(--color-success)" }}>
                          +{business.newAcqsNmps?.toLocaleString() || 0}명
                        </span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                        <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>당월 국민연금 상실</span>
                        <span style={{ fontWeight: 700, color: "var(--color-danger)" }}>
                          -{business.lossSbscrbNmps?.toLocaleString() || 0}명
                        </span>
                      </div>
                    </>
                  )}
                  {!isNew && business?.basDt && (
                    <div style={{ display: "flex", justifyContent: "space-between", paddingBottom: "2px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>공공 데이터 기준일자</span>
                      <span style={{ fontWeight: 600, color: "var(--color-text-desc)" }}>
                        {formatDate(business.basDt)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* 통신판매업자 신고 정보 또는 기업 평가 및 신용 지표 */}
              {!isNew && business?.mailOrderNo ? (
                <div className="card" style={{ padding: "28px" }}>
                  <h3 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "20px" }}>
                    🛍️ 통신판매업 신고 상세 정보
                  </h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>통신판매번호</span>
                      <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                        {business.mailOrderNo}
                      </span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>신고 기관</span>
                      <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                        {business.declareOrg || "-"}
                      </span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>취급 품목</span>
                      <span style={{ fontWeight: 700, color: "var(--color-text-main)", textAlign: "right" }}>
                        {decodedGoodsType || "-"}
                      </span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>판매 방식</span>
                      <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                        {decodedSellType || "-"}
                      </span>
                    </div>
                    {business.repEmail && (
                      <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                        <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>대표 이메일</span>
                        <span style={{ fontWeight: 700, color: "var(--color-text-main)", wordBreak: "break-all" }}>
                          {business.repEmail}
                        </span>
                      </div>
                    )}
                    {resolvedFtcChangeHistory && (
                      <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px", gap: "12px" }}>
                        <span style={{ color: "var(--color-text-sub)", fontWeight: 500, whiteSpace: "nowrap" }}>신고 변경이력</span>
                        <span style={{ fontWeight: 600, color: "var(--color-text-main)", textAlign: "right", fontSize: "0.86rem", wordBreak: "keep-all" }}>
                          {resolvedFtcChangeHistory}
                        </span>
                      </div>
                    )}
                    {resolvedFtcModifiedDate && (
                      <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                        <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>최종 정보 갱신일</span>
                        <span style={{ fontWeight: 600, color: "var(--color-text-desc)" }}>
                          {formatDate(resolvedFtcModifiedDate.replace(/[^0-9]/g, "") || resolvedFtcModifiedDate)}
                        </span>
                      </div>
                    )}
                    {business.closeDate && business.closeDate !== "-" && (
                      <div style={{ display: "flex", justifyContent: "space-between", paddingBottom: "2px" }}>
                        <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>통신판매 폐업일</span>
                        <span style={{ fontWeight: 700, color: "var(--color-danger)" }}>
                          {formatDate(business.closeDate)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="card" style={{ padding: "28px" }}>
                  <h3 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "20px" }}>
                    🛡️ 기업 신용 평가 및 시장 지표
                  </h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>기업 신용등급</span>
                      <span style={{
                        fontWeight: 700,
                        color: !isNew && business?.credit_rating && business.credit_rating !== "-" ? "var(--color-primary)" : "var(--color-text-desc)"
                      }}>
                        {isNew ? "불러오는 중..." : (business?.credit_rating && business.credit_rating !== "-" ? business.credit_rating : "평가 보류/일반 관리")}
                      </span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>업계 시장 점유율</span>
                      <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                        {isNew ? "불러오는 중..." : (business?.industry_rank && business.industry_rank !== "-" ? business.industry_rank : "순위 정보 없음")}
                      </span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>외부 감사 여부</span>
                      <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                        {isNew ? "불러오는 중..." : (business?.is_audited ? "외부감사 대상 법인 (외감)" : "일반 관리 대상")}
                      </span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>국내 증시 상장 구분</span>
                      <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                        {isNew ? "불러오는 중..." : (business?.listing_status || (business?.enpPbncYn === "Y" ? "상장" : "국내 비상장"))}
                      </span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", paddingBottom: "2px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>정합성 상태</span>
                      <span style={{
                        fontWeight: 700,
                        color: isNew ? "rgb(245, 158, 11)" : "var(--color-success)",
                        backgroundColor: isNew ? "rgba(245, 158, 11, 0.1)" : "rgba(45, 202, 115, 0.1)",
                        padding: "2px 6px",
                        borderRadius: "4px",
                        fontSize: "0.78rem"
                      }}>
                        {isNew ? "실시간 연동 중..." : "실시간 검증 완료"}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 금융위원회 공식 공시 거버넌스·신용·급여 요약 카드 (실제 공시 데이터 존재 항목만 노출) */}
            {!isNew && hasGovernanceData && (
              <section
                aria-label="거버넌스·신용·공시 요약"
                className="card"
                style={{ padding: "28px", display: "flex", flexDirection: "column", gap: "18px" }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ fontSize: "1.2rem" }}>🏛️</span>
                    <h3 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0 }}>
                      거버넌스 · 신용 · 공시 요약
                    </h3>
                  </div>
                  <span style={{
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    color: "var(--color-primary)",
                    backgroundColor: "var(--color-primary-light)",
                    padding: "4px 10px",
                    borderRadius: "999px",
                  }}>
                    금융위원회 기업기본정보 공식 공시
                  </span>
                </div>

                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                  gap: "12px",
                }}>
                  {resolvedAuditOpinion && (
                    <div style={{
                      padding: "14px 16px",
                      borderRadius: "12px",
                      backgroundColor: "var(--bg-color-main)",
                      border: "1px solid var(--color-border)",
                    }}>
                      <div style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", fontWeight: 600, marginBottom: "6px" }}>
                        외부감사 의견
                      </div>
                      <div style={{
                        fontSize: "1.02rem",
                        fontWeight: 800,
                        color: resolvedAuditOpinion.includes("부적정") || resolvedAuditOpinion.includes("한정") || resolvedAuditOpinion.includes("거절")
                          ? "var(--color-danger)"
                          : resolvedAuditOpinion.includes("적정")
                            ? "var(--color-success)"
                            : "var(--color-text-main)",
                      }}>
                        {resolvedAuditOpinion}
                      </div>
                    </div>
                  )}

                  {resolvedAuditorName && (
                    <div style={{
                      padding: "14px 16px",
                      borderRadius: "12px",
                      backgroundColor: "var(--bg-color-main)",
                      border: "1px solid var(--color-border)",
                    }}>
                      <div style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", fontWeight: 600, marginBottom: "6px" }}>
                        외부감사인 (회계법인)
                      </div>
                      <div style={{ fontSize: "1.02rem", fontWeight: 800, color: "var(--color-text-main)" }}>
                        {resolvedAuditorName}
                      </div>
                    </div>
                  )}

                  {resolvedMainBank && (
                    <div style={{
                      padding: "14px 16px",
                      borderRadius: "12px",
                      backgroundColor: "var(--bg-color-main)",
                      border: "1px solid var(--color-border)",
                    }}>
                      <div style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", fontWeight: 600, marginBottom: "6px" }}>
                        주거래은행
                      </div>
                      <div style={{ fontSize: "1.02rem", fontWeight: 800, color: "var(--color-text-main)" }}>
                        {resolvedMainBank}
                      </div>
                    </div>
                  )}

                  {resolvedFscAvgSalaryLabel && (
                    <div style={{
                      padding: "14px 16px",
                      borderRadius: "12px",
                      backgroundColor: "var(--bg-color-main)",
                      border: "1px solid var(--color-border)",
                    }}>
                      <div style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", fontWeight: 600, marginBottom: "6px" }}>
                        공시 1인 평균급여
                      </div>
                      <div style={{ fontSize: "1.02rem", fontWeight: 800, color: "var(--color-primary)" }}>
                        {resolvedFscAvgSalaryLabel}
                      </div>
                    </div>
                  )}

                  {resolvedFscAvgTenureLabel && (
                    <div style={{
                      padding: "14px 16px",
                      borderRadius: "12px",
                      backgroundColor: "var(--bg-color-main)",
                      border: "1px solid var(--color-border)",
                    }}>
                      <div style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", fontWeight: 600, marginBottom: "6px" }}>
                        평균 근속연수
                      </div>
                      <div style={{ fontSize: "1.02rem", fontWeight: 800, color: "var(--color-text-main)" }}>
                        {resolvedFscAvgTenureLabel}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* B2B 거래처 실사 (Due Diligence) 실데이터 체크리스트 */}
            {!isInvalid && !isNew && business && (
              <B2BDueDiligenceCard
                companyName={business.b_nm || formattedBNo}
                bStt={apiStatus?.b_stt || business.bStt}
                bSttCd={apiStatus?.b_stt_cd || business.bSttCd}
                ntsCloseDate={
                  business.ntsCloseDate ||
                  apiStatus?.end_dt ||
                  (isClosedBusiness ? business.closeDate : null)
                }
                taxType={apiStatus?.tax_type || business.taxType}
                rbfTaxType={resolvedRbfTaxType}
                taxTypeChangeDt={business.taxTypeChangeDt || apiStatus?.tax_type_change_dt}
                auditOpinion={resolvedAuditOpinion}
                auditorName={resolvedAuditorName}
                dataSource={business.dataSource}
                latestFinance={latestFinance}
                npsLinked={business.npsLinked}
                npsSbscrbNmps={business.npsSbscrbNmps}
                newAcqsNmps={business.newAcqsNmps}
                lossSbscrbNmps={business.lossSbscrbNmps}
                npsChrgAmt={business.npsChrgAmt}
                fscAvgSalaryLabel={resolvedFscAvgSalaryLabel}
                fscEmployees={resolvedFscEmployees}
                bidsCount={cachedBids.length}
                publicContractsCount={publicContracts.length}
                patentsCount={effectiveTotalPatentCount}
                totalPatentCount={effectiveTotalPatentCount}
                marketCap={business.marketCap}
              />
            )}

            <AdBanner />

            {/* 소재지 주소 */}
            <div className="card" style={{ padding: "28px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "12px" }}>
                <span style={{ fontSize: "1.2rem" }}>📍</span>
                <h4 style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--color-text-main)" }}>
                  사업장 소재지 주소
                </h4>
              </div>
              <p style={{
                fontSize: "1.1rem",
                color: "var(--color-text-sub)",
                fontWeight: 600,
                lineHeight: 1.5,
                backgroundColor: "var(--bg-color-main)",
                padding: "16px 20px",
                borderRadius: "12px",
                border: "1px solid var(--color-border)"
              }}>
                {isNew ? "불러오는 중..." : (business?.b_adr || "-")}
              </p>
            </div>

            {isNew ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
                <SectionSkeleton />
                <TableSkeleton />
              </div>
            ) : (
              <>
                {/* 예상 평균 연봉/HR 지표 (국민연금 연동 시에만 노출) */}
                {business && hasSalaryData && (
                  <SalarySection business={business} hideWhenEmpty={true} />
                )}

                {/* 실시간 조직 건강도 대시보드 (고용 데이터 존재 시에만 노출) */}
                {business && hasEmploymentData && (
                  <div id="section-employment" style={{ scrollMarginTop: "136px" }}>
                    <EmploymentHealthSection business={business} />
                  </div>
                )}

                {business && hasValidSectorForAnalysis && (
                  <Suspense fallback={<SectionSkeleton />}>
                    <IndustrySection
                      bSector={business.b_sector}
                      bNo={cleanBNo}
                      employees={latestEmployees}
                      latestFinanceYear={latestFinance?.year ?? null}
                      hasFinanceData={hasFinanceData}
                    />
                  </Suspense>
                )}

                {/* 재무/고용 요약 대시보드 및 3개년 공식 재무제표 요약 테이블 */}
                {business && (hasFinanceData || hasNpsData) && (
                  <div id="section-finance" style={{ scrollMarginTop: "136px", display: "flex", flexDirection: "column", gap: "24px" }}>
                    <div className="biz-insight-section-wrap">
                      <InsightSection business={business} />
                    </div>
                    <FinancialTableSection business={business} hideWhenEmpty={true} />
                  </div>
                )}

                {/* DART 사업보고서 정밀 분석 (임직원·4대 재무지표·최대주주·배당·임원·보수·출자·종속기업) */}
                {business && dartProfile && (
                  <DartGoldmineSection
                    profile={dartProfile}
                    companyName={business.b_nm || formattedBNo}
                  />
                )}

                {/* 금융감독원 DART 실시간 공시 및 정기 보고서 (DART 고유번호 연동 시) */}
                {dartCodeToUse && (
                  <>
                    <div id="dart-disclosures-section" style={{ marginTop: "24px", marginBottom: "12px", scrollMarginTop: "136px" }}>
                      <h4 style={{ fontSize: "1.2rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "12px" }}>
                        🏛️ 금융감독원 DART 실시간 공시 내역
                        {relatedDartBizName && (
                          <span style={{ fontSize: "0.85rem", fontWeight: 500, color: "var(--color-text-desc)", marginLeft: "8px" }}>
                            - 관련사업자 ({relatedDartBizName}) 기준
                          </span>
                        )}
                      </h4>
                      <Suspense fallback={<TableSkeleton />}>
                        <DartDisclosuresSection dartCode={dartCodeToUse} />
                      </Suspense>
                    </div>

                    <div style={{ marginTop: "16px", marginBottom: "12px" }}>
                      <h4 style={{ fontSize: "1.2rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "12px" }}>
                        📊 금융감독원 DART 분기별 실적/정기 보고서
                        {relatedDartBizName && (
                          <span style={{ fontSize: "0.85rem", fontWeight: 500, color: "var(--color-text-desc)", marginLeft: "8px" }}>
                            - 관련사업자 ({relatedDartBizName}) 기준
                          </span>
                        )}
                      </h4>
                      <Suspense fallback={<TableSkeleton />}>
                        <DartKeyDisclosuresSection dartCode={dartCodeToUse} />
                      </Suspense>
                    </div>
                  </>
                )}

                {/* 조달청 입찰 · 특허(IP) (데이터 존재 시 상세 노출) + 미제공 공공데이터 통합 컴팩트 요약 */}
                {business && (
                  <Suspense fallback={<SectionSkeleton />}>
                    <PublicRecordsAndSummarySection
                      companyNm={business.b_nm || ""}
                      pNm={business.p_nm || ""}
                      bNo={cleanBNo}
                      hasNpsData={hasNpsData}
                      hasFinanceData={hasFinanceData}
                      hasDartData={hasDartData}
                      totalPatentCount={business.totalPatentCount}
                      publicContracts={publicContracts}
                    />
                  </Suspense>
                )}

                {/* 기업 연혁 및 상호 변경 히스토리 */}
                {(() => {
                  const timelineData = (business?.historyTimeline && business.historyTimeline.length > 0)
                    ? business.historyTimeline
                    : (business?.start_dt && business.start_dt !== "-" && business.start_dt.replace(/[^0-9]/g, "").length === 8
                      ? [{ eventDate: business.start_dt, eventTitle: "법인 설립", eventDescription: `${business.b_nm} 설립 및 개업` }]
                      : []);
                  return (
                    <TimelineSection
                      timeline={timelineData}
                      bNo={cleanBNo}
                      currentBusinessName={business?.b_nm || ""}
                      brandName={business?.brand_name || ""}
                      homepage={business?.homepage || ""}
                      description={business?.description || ""}
                    />
                  );
                })()}

                {/* 기업 주변 도보권 점심 맛집 · 비즈니스 미팅 카페 지도 (7일 unstable_cache + 1시간 ISR) */}
                {isValidAddr(business?.b_adr) && (
                  <Suspense fallback={<SectionSkeleton />}>
                    <NearbyDiningMapSection
                      targetAddress={business!.b_adr}
                      anchorTitle={business?.b_nm || "사업장"}
                      radiusMeters={550}
                      variant="company"
                    />
                  </Suspense>
                )}

                {/* 동일 지역·업종 주요 기업 1:1 비교 바로가기 */}
                {business && peerCompetitors.length > 0 && (
                  <section
                    aria-label="동일 지역·업종 주요 기업과 1:1 비교"
                    className="card"
                    style={{
                      marginTop: "24px",
                      padding: "24px",
                      border: "1px solid var(--color-border)",
                      backgroundColor: "var(--bg-color-card)",
                    }}
                  >
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "8px",
                      marginBottom: "14px",
                    }}>
                      <div>
                        <h3 style={{ fontSize: "1.08rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0 }}>
                          ⚖️ 동일 지역·업종 주요 기업과 1:1 비교
                        </h3>
                        <p style={{ fontSize: "0.82rem", color: "var(--color-text-desc)", margin: "4px 0 0 0" }}>
                          규모가 유사한 동종 계속사업자와의 연봉·임직원·결산 매출 맞대결 리포트
                        </p>
                      </div>
                      <Link
                        href={`/compare?a=${cleanBNo}&nameA=${encodeURIComponent(business.b_nm || "")}`}
                        prefetch={false}
                        rel="nofollow"
                        style={{
                          fontSize: "0.8rem",
                          fontWeight: 700,
                          color: "var(--color-primary)",
                          textDecoration: "none",
                        }}
                      >
                        직접 비교 대상 고르기 ➔
                      </Link>
                    </div>

                    <div style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                      gap: "12px",
                    }}>
                      {peerCompetitors.map((peer) => {
                        const compareHref = buildCanonicalCompareHref(cleanBNo, peer.b_no);
                        return (
                          <Link
                            key={peer.b_no}
                            href={compareHref}
                            prefetch={false}
                            className="related-card"
                            style={{
                              textDecoration: "none",
                              display: "flex",
                              flexDirection: "column",
                              gap: "8px",
                              padding: "16px",
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                              <span style={{
                                fontSize: "0.72rem",
                                fontWeight: 800,
                                color: "var(--color-primary)",
                                backgroundColor: "var(--color-primary-light)",
                                padding: "2px 8px",
                                borderRadius: "999px",
                                whiteSpace: "nowrap",
                              }}>
                                1:1 VS 비교
                              </span>
                              <span style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--color-primary)" }}>
                                비교 보기 ➔
                              </span>
                            </div>

                            <div style={{ fontWeight: 800, fontSize: "0.98rem", color: "var(--color-text-main)", lineHeight: 1.35, wordBreak: "keep-all" }}>
                              {business.b_nm} <span style={{ color: "var(--color-text-desc)", fontWeight: 700 }}>vs</span> {peer.company_name}
                            </div>

                            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "2px" }}>
                              {peer.nps_sbscrb_nmps && peer.nps_sbscrb_nmps > 0 && (
                                <span style={{
                                  fontSize: "0.74rem",
                                  fontWeight: 600,
                                  color: "var(--color-text-sub)",
                                  backgroundColor: "var(--bg-color-main)",
                                  border: "1px solid var(--color-border)",
                                  padding: "3px 8px",
                                  borderRadius: "6px",
                                  whiteSpace: "nowrap",
                                }}>
                                  임직원 {peer.nps_sbscrb_nmps.toLocaleString("ko-KR")}명
                                </span>
                              )}
                              {peer.nps_est_avg_salary && peer.nps_est_avg_salary > 0 && (
                                <span style={{
                                  fontSize: "0.74rem",
                                  fontWeight: 600,
                                  color: "var(--color-text-sub)",
                                  backgroundColor: "var(--bg-color-main)",
                                  border: "1px solid var(--color-border)",
                                  padding: "3px 8px",
                                  borderRadius: "6px",
                                  whiteSpace: "nowrap",
                                }}>
                                  추정연봉 {peer.nps_est_avg_salary >= 7400 ? "7,400만원+" : `${peer.nps_est_avg_salary.toLocaleString("ko-KR")}만원`}
                                </span>
                              )}
                              {peer.latest_revenue && peer.latest_revenue > 0 && (
                                <span style={{
                                  fontSize: "0.74rem",
                                  fontWeight: 600,
                                  color: "var(--color-text-sub)",
                                  backgroundColor: "var(--bg-color-main)",
                                  border: "1px solid var(--color-border)",
                                  padding: "3px 8px",
                                  borderRadius: "6px",
                                  whiteSpace: "nowrap",
                                }}>
                                  매출 {formatMoney(peer.latest_revenue)}
                                </span>
                              )}
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* 실제 검증 데이터 기반 자주 묻는 질문 (FAQPage JSON-LD 1:1 일치) */}
                {publishedFaqs.length >= 2 && validBizName && (
                  <section
                    aria-label={`${validBizName} 자주 묻는 질문`}
                    className="card"
                    style={{
                      marginTop: "24px",
                      padding: "24px",
                      border: "1px solid var(--color-border)",
                      backgroundColor: "var(--bg-color-card)",
                    }}
                  >
                    <h3 style={{ fontSize: "1.08rem", fontWeight: 800, color: "var(--color-text-main)", margin: "0 0 14px 0" }}>
                      ❓ {validBizName} 자주 묻는 질문 (FAQ)
                    </h3>
                    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                      {publishedFaqs.map((faq) => (
                        <details
                          key={faq.q}
                          style={{
                            borderRadius: "12px",
                            border: "1px solid var(--color-border)",
                            backgroundColor: "var(--bg-color-main)",
                            padding: "14px 16px",
                          }}
                        >
                          <summary style={{
                            cursor: "pointer",
                            fontSize: "0.94rem",
                            fontWeight: 800,
                            color: "var(--color-text-main)",
                            lineHeight: 1.45,
                            listStylePosition: "outside",
                          }}>
                            {faq.q}
                          </summary>
                          <p style={{
                            margin: "10px 0 0 0",
                            fontSize: "0.88rem",
                            color: "var(--color-text-sub)",
                            lineHeight: 1.6,
                            wordBreak: "keep-all",
                          }}>
                            {faq.a}
                          </p>
                        </details>
                      ))}
                    </div>
                  </section>
                )}

                {/* 동일 대표자 관련 사업자 */}
                {relatedBusinesses && relatedBusinesses.length > 0 && (
                  <div style={{ marginTop: "32px" }}>
                    <h4 style={{ fontSize: "1.2rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "12px" }}>
                      🔗 동일 대표자 관련 사업자
                    </h4>
                    <div style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                      gap: "16px"
                    }}>
                      {relatedBusinesses.map((rb: any) => (
                        <Link href={`/biz/${rb.b_no}`} key={rb.b_no} prefetch={false} className="related-card" style={{ textDecoration: "none" }}>
                          <div style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "8px"
                          }}>
                            <div style={{ fontWeight: 700, fontSize: "1.05rem", color: "var(--color-text-main)" }}>
                              {rb.b_nm}
                            </div>
                            <div style={{ fontSize: "0.85rem", color: "var(--color-text-desc)" }}>
                              대표자: {rb.p_nm}
                            </div>
                            <div style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              소재지: {rb.b_adr}
                            </div>
                            <div style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              marginTop: "8px",
                              fontSize: "0.8rem"
                            }}>
                              <span style={{
                                backgroundColor: "var(--color-primary-light)",
                                color: "var(--color-primary)",
                                padding: "2px 6px",
                                borderRadius: "4px",
                                fontWeight: 600
                              }}>
                                {rb.b_sector || "업종 미등록"}
                              </span>
                              {rb.dart_code && (
                                <span style={{
                                  backgroundColor: "rgba(49, 130, 246, 0.1)",
                                  color: "#3182f6",
                                  padding: "2px 6px",
                                  borderRadius: "4px",
                                  fontWeight: 600
                                }}>
                                  DART 연동
                                </span>
                              )}
                            </div>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                {/* 소속 권역 · 업종 · 리더보드 비교 연결망 */}
                {business && (() => {
                  const regionHub = getRegionHubBySlug(resolveRegionHubSlug(business.b_adr));
                  const industryHub = getIndustryHubBySlug(
                    resolveIndustryHubSlug(business.b_sector, business.main_biz, business.b_nm)
                  );
                  const marketBoard = resolveMarketBoard(business.listing_status);

                  return (
                    <section
                      aria-label="소속 권역 및 동종 산업 기업 리더보드"
                      className="card"
                      style={{
                        marginTop: "28px",
                        padding: "22px 24px",
                        border: "1px solid var(--color-border)",
                        backgroundColor: "var(--bg-color-card)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: "8px",
                          marginBottom: "12px",
                        }}
                      >
                        <h3 style={{ fontSize: "1rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0 }}>
                          🏆 {business.b_nm} 소속 권역 · 동종 산업 순위 비교하기
                        </h3>
                        <Link
                          href="/directory"
                          prefetch={false}
                          style={{
                            fontSize: "0.82rem",
                            fontWeight: 700,
                            color: "var(--color-primary)",
                            textDecoration: "none",
                          }}
                        >
                          전체 랭킹 디렉토리 ➔
                        </Link>
                      </div>

                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                        <Link
                          href={`/compare?a=${cleanBNo}&nameA=${encodeURIComponent(business.b_nm || "")}`}
                          prefetch={false}
                          rel="nofollow"
                          style={{
                            padding: "7px 14px",
                            borderRadius: "999px",
                            border: "1px solid var(--color-primary)",
                            backgroundColor: "var(--color-primary)",
                            color: "#ffffff",
                            fontSize: "0.82rem",
                            fontWeight: 800,
                            textDecoration: "none",
                          }}
                        >
                          ⚖️ 이 기업과 타 기업 1:1 연봉·실적 비교
                        </Link>
                        {regionHub && (
                          <Link
                            href={`/directory/region/${regionHub.slug}`}
                            prefetch={false}
                            style={{
                              padding: "7px 13px",
                              borderRadius: "999px",
                              border: "1px solid var(--color-border)",
                              backgroundColor: "var(--bg-color-main)",
                              color: "var(--color-text-main)",
                              fontSize: "0.82rem",
                              fontWeight: 700,
                              textDecoration: "none",
                            }}
                          >
                            {regionHub.emoji} {regionHub.shortTitle} 주요 기업 순위
                          </Link>
                        )}
                        {industryHub && (
                          <Link
                            href={`/directory/industry/${industryHub.slug}`}
                            prefetch={false}
                            style={{
                              padding: "7px 13px",
                              borderRadius: "999px",
                              border: "1px solid var(--color-border)",
                              backgroundColor: "var(--bg-color-main)",
                              color: "var(--color-text-main)",
                              fontSize: "0.82rem",
                              fontWeight: 700,
                              textDecoration: "none",
                            }}
                          >
                            {industryHub.emoji} {industryHub.shortTitle} 기업 랭킹
                          </Link>
                        )}
                        {marketBoard === "KOSPI" && (
                          <Link
                            href="/directory/ranking/kospi-leaders"
                            prefetch={false}
                            style={{
                              padding: "7px 13px",
                              borderRadius: "999px",
                              border: "1px solid rgba(37, 99, 235, 0.3)",
                              backgroundColor: "rgba(37, 99, 235, 0.08)",
                              color: "#2563eb",
                              fontSize: "0.82rem",
                              fontWeight: 700,
                              textDecoration: "none",
                            }}
                          >
                            🏛️ 코스피(KOSPI) 상장사 리더보드
                          </Link>
                        )}
                        {marketBoard === "KOSDAQ" && (
                          <Link
                            href="/directory/ranking/kosdaq-leaders"
                            prefetch={false}
                            style={{
                              padding: "7px 13px",
                              borderRadius: "999px",
                              border: "1px solid rgba(16, 185, 129, 0.3)",
                              backgroundColor: "rgba(16, 185, 129, 0.08)",
                              color: "#059669",
                              fontSize: "0.82rem",
                              fontWeight: 700,
                              textDecoration: "none",
                            }}
                          >
                            ⚡ 코스닥(KOSDAQ) 상장사 리더보드
                          </Link>
                        )}
                        <Link
                          href="/directory/ranking/top-salary"
                          prefetch={false}
                          style={{
                            padding: "7px 13px",
                            borderRadius: "999px",
                            border: "1px solid var(--color-border)",
                            backgroundColor: "var(--bg-color-main)",
                            color: "var(--color-text-sub)",
                            fontSize: "0.82rem",
                            fontWeight: 600,
                            textDecoration: "none",
                          }}
                        >
                          💰 국민연금 평균연봉 상위 기업
                        </Link>
                        <Link
                          href="/directory/ranking/hiring-surge"
                          prefetch={false}
                          style={{
                            padding: "7px 13px",
                            borderRadius: "999px",
                            border: "1px solid var(--color-border)",
                            backgroundColor: "var(--bg-color-main)",
                            color: "var(--color-text-sub)",
                            fontSize: "0.82rem",
                            fontWeight: 600,
                            textDecoration: "none",
                          }}
                        >
                          🚀 신규채용 급증 기업
                        </Link>
                        <Link
                          href={`/partners?type=claim_profile&b_no=${cleanBNo}&company=${encodeURIComponent(business.b_nm || "")}`}
                          prefetch={false}
                          rel="nofollow"
                          style={{
                            padding: "7px 13px",
                            borderRadius: "999px",
                            border: "1px solid var(--color-border)",
                            backgroundColor: "var(--bg-color-main)",
                            color: "var(--color-text-sub)",
                            fontSize: "0.82rem",
                            fontWeight: 600,
                            textDecoration: "none",
                          }}
                        >
                          🛡️ 공식 기업 프로필 인증 신청
                        </Link>
                      </div>
                    </section>
                  );
                })()}

                {/* 연관 사업자 추천 */}
                <div style={{ marginTop: "16px" }}>
                  <h3 style={{
                    fontSize: "0.95rem",
                    color: "var(--color-text-desc)",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    marginBottom: "14px",
                    paddingLeft: "4px"
                  }}>
                    주변 기업 및 추천 관련 사업자
                  </h3>
                  <Suspense fallback={<RecommendedSkeleton />}>
                    <RecommendedSection
                      cleanBNo={cleanBNo}
                      bAdr={business?.b_adr || ""}
                      bSector={business?.b_sector || ""}
                      isSme={business?.is_sme || ""}
                    />
                  </Suspense>
                </div>
              </>
            )}

          </div>
        )}
      </div>
    </div>
  );
}
