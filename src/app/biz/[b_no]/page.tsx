import React, { Suspense } from "react";
import { Metadata } from "next";
import { notFound } from "next/navigation";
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
} from "./utils/helpers";
import { 
  getUnifiedBusinessData, 
  isPrefetchRequest,
} from "./utils/dataLoader";
import { recordBusinessView } from "@/lib/db";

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
} from "./components/DetailSections";
import { 
  SalarySection, 
  IndustrySection,
  InsightSection,
  FinancialTableSection
} from "./components/AnalysisSections";
import SyncTrigger from "./components/SyncTrigger";
import EmploymentHealthSection from "./components/EmploymentHealthSection";
import BizStickyNav from "./components/BizStickyNav";
import QuickContractModal from "./components/QuickContractModal";
import NearbyDiningMapSection from "@/components/NearbyDiningMapSection";
import JsonLd from "@/components/JsonLd";
import { buildBusinessDetailJsonLd } from "@/lib/structuredData";
import {
  resolveRegionHubSlug,
  getRegionHubBySlug,
  resolveIndustryHubSlug,
  getIndustryHubBySlug,
  resolveMarketBoard,
} from "@/lib/directoryConfig";

export const dynamic = "force-dynamic";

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

// 1. 동적 SEO 메타데이터 생성
export async function generateMetadata({ params }: { params: any }): Promise<Metadata> {
  const resolvedParams = await params;
  const bNo = resolvedParams.b_no;
  
  const cleanBNo = bNo.replace(/[^0-9]/g, "");
  const { apiStatus, business, isInvalid, isNew } = await getUnifiedBusinessData(bNo);
  const formattedBNo = cleanBNo.replace(/(\d{3})(\d{2})(\d{5})/, "$1-$2-$3");
  const canonicalPath = `/biz/${cleanBNo || bNo}`;
  const ogImages = [
    {
      url: "/og-image.png",
      width: 1200,
      height: 630,
      alt: "마음데이타 실시간 사업자 조회 및 기업 분석",
    },
  ];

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
        images: ogImages,
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
        images: ["/og-image.png"],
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
        images: ogImages,
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
        images: ["/og-image.png"],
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

  const passesFastGate =
    (business.npsSbscrbNmps || 0) > 0 ||
    latestRev > 0 ||
    isListed ||
    Boolean(business.dart_code) ||
    hasBids ||
    hasPatents ||
    (hasValidCrno && hasValidAddrFlag && hasValidSectorFlag);

  if (!isUnnamed && !passesFastGate && cleanBNo.length === 10) {
    const [bids, patents] = await Promise.all([
      getCachedBidsByCompany(name, cleanBNo),
      getCachedPatentsByCompany(name, business.p_nm || "", cleanBNo),
    ]);
    hasBids = bids.length > 0;
    hasPatents = patents.length > 0;
  }

  const passesQualityGate = !isUnnamed && (passesFastGate || hasBids || hasPatents);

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
      images: [
        {
          url: "/og-image.png",
          width: 1200,
          height: 630,
          alt: `${name} 기업 정보 및 실시간 분석`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description: ogDescription,
      images: ["/og-image.png"],
    },
  };
}

export default async function BusinessDetailPage({ params }: { params: any }) {
  const resolvedParams = await params;
  const bNo = resolvedParams.b_no;

  const cleanBNo = bNo.replace(/[^0-9]/g, "");
  if (cleanBNo.length !== 10) {
    notFound();
  }

  const { apiStatus, business, isInvalid, isNew, relatedBusinesses = [] } = await getUnifiedBusinessData(cleanBNo);
  const isPrefetch = await isPrefetchRequest();
  if (!isInvalid && business && !isNew && !isPrefetch) {
    recordBusinessView(cleanBNo);
  }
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

  const jsonLd = buildBusinessDetailJsonLd({
    cleanBNo,
    formattedBNo,
    business,
    apiStatus,
    isInvalid,
    latestEmployees,
    formattedFoundingDt,
    dartCode: dartCodeToUse,
  });

  return (
    <div className="animate-fade-in" style={{ padding: "24px 0 80px 0" }}>
      <JsonLd data={jsonLd} />

      <div className="container" style={{ maxWidth: "800px" }}>
        {/* 비동기 동기화 트리거 컴포넌트 장착 */}
        <SyncTrigger bNo={cleanBNo} isNew={isNew} />

        {isInvalid ? (
          <div className="card" style={{
            textAlign: "center",
            padding: "48px 24px",
            borderColor: "var(--color-danger)"
          }}>
            <div style={{ fontSize: "3rem", marginBottom: "16px" }}>⚠️</div>
            <h2 style={{ fontSize: "1.6rem", fontWeight: 800, marginBottom: "12px", color: "var(--color-danger)" }}>
              등록되지 않은 사업자등록번호
            </h2>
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
                {formatJosa(business?.description)}
              </p>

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

            {/* 기업 맞춤 서식 1초 생성 모달 */}
            {!isNew && business && (
              <QuickContractModal
                business={{
                  b_no: cleanBNo,
                  b_nm: business.b_nm || "",
                  b_owner: business.p_nm || "",
                  b_adr: business.b_adr || "",
                  b_sector: business.b_sector || ""
                }}
              />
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
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>직전 과세 유형</span>
                    <span style={{ fontWeight: 700, color: "var(--color-text-main)", textAlign: "right" }}>
                      {isNew ? "불러오는 중..." : (apiStatus?.rbf_tax_type || "해당없음")}
                    </span>
                  </div>
                  {!isNew && apiStatus?.tax_type_change_dt && (
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>최근 과세유형 전환일</span>
                      <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                        {formatDate(apiStatus.tax_type_change_dt)}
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
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>국내 증시 상장 여부</span>
                    <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                      {isNew ? "불러오는 중..." : (business?.listing_status || (business?.enpPbncYn === "Y" ? "상장" : "국내 비상장"))}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>주업종</span>
                    <span style={{ fontWeight: 700, color: "var(--color-text-main)", textAlign: "right" }}>
                      {isNew ? "불러오는 중..." : (business?.main_biz || (business?.goodsType ? `전자상거래 (${business.goodsType})` : business?.b_sector) || "-")}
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
                        {isNew ? "불러오는 중..." : (latestEmployees > 0 ? `${latestEmployees.toLocaleString()}명` : "-")}
                      </span>
                      {!isNew && business?.npsLinked && (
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
                    </div>
                  </div>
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
                        {business.goodsType || "-"}
                      </span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--color-border)", paddingBottom: "10px" }}>
                      <span style={{ color: "var(--color-text-sub)", fontWeight: 500 }}>판매 방식</span>
                      <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>
                        {business.sellType || "-"}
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
                    <InsightSection business={business} />
                    <FinancialTableSection business={business} hideWhenEmpty={true} />
                  </div>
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

                {/* 기업 주변 도보권 점심 맛집 · 비즈니스 미팅 카페 지도 (프리패치 시 미호출) */}
                {!isPrefetch &&
                  business?.b_adr &&
                  business.b_adr !== "-" &&
                  business.b_adr !== "소재지 정보 없음" && (
                    <Suspense fallback={<SectionSkeleton />}>
                      <NearbyDiningMapSection
                        targetAddress={business.b_adr}
                        anchorTitle={business.b_nm || "사업장"}
                        radiusMeters={550}
                        variant="company"
                      />
                    </Suspense>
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
