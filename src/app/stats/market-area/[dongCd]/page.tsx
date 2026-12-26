import React, { cache } from "react";
import { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import {
  getStoreDataInDong,
  getDongName,
  isSupportedMarketDongCd,
  resolveCanonicalDongCd,
} from "@/lib/marketApi";
import ClientMapWrapper from "@/components/ClientMapWrapper";
import NearbyDiningMapSection from "@/components/NearbyDiningMapSection";
import JsonLd from "@/components/JsonLd";
import { buildStatsDatasetJsonLd } from "@/lib/structuredData";
import { buildPageMetadata } from "@/lib/seoMetadata";
import { resolveRegionHubSlug } from "@/lib/directoryConfig";
import { getDirectoryHubDetail } from "@/lib/directoryApi";
import { formatEokToKorean } from "@/lib/statFormatters";

export const revalidate = 86400;

export async function generateStaticParams() {
  return [];
}

const loadDongStoreDataCached = cache(async (dongCd: string) => {
  return getStoreDataInDong(dongCd);
});

function formatStdrYm(raw?: string): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits.length >= 6) {
    return `${digits.slice(0, 4)}년 ${digits.slice(4, 6)}월 기준`;
  }
  const trimmed = raw.trim();
  return trimmed || null;
}

interface PageProps {
  params: Promise<{ dongCd: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { dongCd } = await params;
  const cleanDongCd = (dongCd || "").trim();

  if (!isSupportedMarketDongCd(cleanDongCd)) {
    notFound();
  }

  const canonicalDongCd = resolveCanonicalDongCd(cleanDongCd);
  if (canonicalDongCd !== cleanDongCd) {
    permanentRedirect(`/stats/market-area/${canonicalDongCd}`);
  }

  const canonicalPath = `/stats/market-area/${canonicalDongCd}`;
  const dongInfo = getDongName(canonicalDongCd);
  const { stores, totalCount, apiError } = await loadDongStoreDataCached(canonicalDongCd);

  // 실시간 API와 저장 스냅샷이 모두 불가한 경우 noindex를 발행하지 않고 페이지에서 예외를 발생시켜
  // 기존 24시간 정상 ISR 캐시 오염 및 검색엔진 색인 탈락을 원천 방지합니다.
  if (apiError) {
    return buildPageMetadata({
      title: `${dongInfo.fullName} 업종별 실시간 상권 분석 리포트`,
      description: `${dongInfo.fullName} 지역의 소상공인시장진흥공단 상권 공공데이터 분석 리포트입니다.`,
      path: canonicalPath,
    });
  }

  if (totalCount <= 0 || stores.length === 0) {
    notFound();
  }

  return buildPageMetadata({
    title: `${dongInfo.fullName} 업종별 실시간 상권 분석 리포트`,
    description: `${dongInfo.fullName} 지역의 실시간 상가 점포 현황(${totalCount.toLocaleString("ko-KR")}개소), 업종별 점유 비율, 대표 카페 및 한식집 분포 빅데이터 리포트입니다.`,
    path: canonicalPath,
  });
}

export default async function MarketAreaPage({ params }: PageProps) {
  const { dongCd: rawDongCd } = await params;
  const cleanDongCd = (rawDongCd || "").trim();

  if (!isSupportedMarketDongCd(cleanDongCd)) {
    notFound();
  }

  const dongCd = resolveCanonicalDongCd(cleanDongCd);
  if (dongCd !== cleanDongCd) {
    permanentRedirect(`/stats/market-area/${dongCd}`);
  }

  const dongInfo = getDongName(dongCd);
  const regionSlug = resolveRegionHubSlug(dongInfo.fullName);

  // 1. 실시간 동별 상가 정보 + 해당 권역 본사 법인 Top 10 병렬 조회 (스냅샷/인덱스 ~1ms)
  const [{ stores: storeList, totalCount, stdrYm, apiError }, regionHubData] = await Promise.all([
    loadDongStoreDataCached(dongCd),
    regionSlug ? getDirectoryHubDetail("region", regionSlug).catch(() => null) : Promise.resolve(null),
  ]);
  const topRegionCompanies = regionHubData?.companies?.slice(0, 10) || [];

  // 실시간 SEMAS API와 영구 스냅샷이 모두 불가한 경우 예외를 던져 error.tsx 경계로 전환:
  // Next.js ISR이 정상 24h 캐시를 HTTP 200 noindex 오류 화면으로 덮어쓰는 현상을 원천 차단합니다.
  if (apiError) {
    throw new Error("SEMAS_TEMPORARY_UNAVAILABLE");
  }

  if (totalCount <= 0 || storeList.length === 0) {
    notFound();
  }

  const sampleCount = storeList.length;
  const stdrYmLabel = formatStdrYm(stdrYm);

  // 2. 지도 마커용 데이터 매핑 (상위 40개 점포로 상한 제한하여 HTML/RSC 페이로드 및 Leaflet DOM 노드 절감)
  const mapMarkers = storeList.slice(0, 40).map((store) => ({
    lat: store.lat,
    lng: store.lon,
    title: store.bizesNm,
    category: store.indsSclsNm,
    address: store.rdnmAdr,
  }));

  // 3. 업종 대분류별 비중 집계 (소진공 SDSC2 실제 대분류명 기준 매핑)
  const counts: Record<string, { count: number; name: string; color: string }> = {};
  
  const CATEGORY_COLORS: Record<string, string> = {
    "음식": "#2563eb",
    "소매": "#7c3aed",
    "과학·기술": "#0891b2",
    "부동산": "#d97706",
    "보건의료": "#dc2626",
    "교육": "#059669",
    "수리·개인": "#ea580c",
    "시설관리·임대": "#4f46e5",
    "예술·스포츠": "#db2777",
    "숙박": "#0d9488",
    "기타": "#64748b",
  };
  const FALLBACK_PALETTE = [
    "#2563eb",
    "#7c3aed",
    "#0891b2",
    "#d97706",
    "#dc2626",
    "#059669",
    "#ea580c",
    "#db2777",
    "#4f46e5",
    "#0d9488",
    "#64748b",
  ];

  storeList.forEach((store) => {
    const rawNm = (store.indsLclsNm || "기타").replace(/ㆍ/g, "·").trim();
    const lNm = rawNm || "기타";
    if (!counts[lNm]) {
      counts[lNm] = {
        count: 0,
        name: lNm,
        color:
          CATEGORY_COLORS[lNm] ||
          FALLBACK_PALETTE[Object.keys(counts).length % FALLBACK_PALETTE.length],
      };
    }
    counts[lNm].count++;
  });

  const sortedCategories = Object.values(counts).sort((a, b) => b.count - a.count);
  const rawPctSum = sortedCategories.reduce(
    (acc, item) => acc + (sampleCount > 0 ? parseFloat(((item.count / sampleCount) * 100).toFixed(1)) : 0),
    0
  );
  const chartData = sortedCategories.map((item, idx) => {
    const basePct = sampleCount > 0 ? parseFloat(((item.count / sampleCount) * 100).toFixed(1)) : 0;
    const isLast = idx === sortedCategories.length - 1;
    const adjustedPct = isLast && sampleCount > 0
      ? Math.max(0.1, parseFloat((basePct + (100 - rawPctSum)).toFixed(1)))
      : basePct;
    return {
      ...item,
      pct: basePct,
      arcPct: adjustedPct,
    };
  });

  // 도넛 차트 세그먼트 누적 비중 (12시 방향 = offset 25 기준 시계 방향 100% 빈틈없이 렌더링)
  let cumulativePct = 0;

  // 상위 대표 점포 리스트 (최대 10개)
  const topStores = storeList.slice(0, 10);

  const dongDatasetJsonLd = buildStatsDatasetJsonLd({
    path: `/stats/market-area/${dongCd}`,
    name: `${dongInfo.fullName} 업종별 상가 점포 분포 및 상권 분석 데이터셋`,
    description: `${dongInfo.fullName}(행정동 코드 ${dongCd}) 지역의 상업시설 총계(${totalCount.toLocaleString("ko-KR")}개소), 대분류 업종별 점포 비중 및 주요 영업 점포 분포를 분석한 상권 빅데이터 리포트입니다.`,
    keywords: [
      `${dongInfo.fullName} 상권분석`,
      `${dongInfo.dong} 점포수`,
      `${dongInfo.dong} 업종 분포`,
      "소상공인 상권정보",
      "마음데이타 상권 리포트",
    ],
    spatialName: `대한민국 ${dongInfo.fullName}`,
    basedOnSources: [
      { name: "소상공인시장진흥공단 상가(상권)정보 공공데이터", url: "https://www.data.go.kr" },
    ],
    variables: [
      { name: "행정동 전체 상업시설 수", value: totalCount, unitText: "개소" },
      ...chartData.slice(0, 3).map((c) => ({
        name: `${c.name} 업종 표본 점유율`,
        value: c.pct,
        unitText: "%",
      })),
    ],
    breadcrumbs: [
      { name: "홈", path: "/" },
      { name: "전국 상권 분석 허브", path: "/stats/market-area" },
      { name: `${dongInfo.fullName} 상권 리포트`, path: `/stats/market-area/${dongCd}` },
    ],
  });

  return (
    <div className="animate-fade-in" style={{ padding: "24px 0 80px 0" }}>
      <JsonLd data={dongDatasetJsonLd} />
      <div className="container" style={{ maxWidth: "1360px" }}>

        {/* 타이틀 헤더 */}
        <div style={{ marginBottom: "32px" }}>
          <div style={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", gap: "6px", marginBottom: "8px" }}>
            <span style={{
              backgroundColor: "var(--color-primary-light)",
              color: "var(--color-primary)",
              fontSize: "0.8rem",
              fontWeight: 700,
              padding: "4px 10px",
              borderRadius: "20px"
            }}>
              실시간 상권 분석
            </span>
            <span style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", fontWeight: 500 }}>
              소상공인시장진흥공단 공식 연동{stdrYmLabel ? ` · ${stdrYmLabel}` : ""}
            </span>
          </div>
          <h1 style={{
            fontSize: "1.85rem",
            fontWeight: 800,
            letterSpacing: "-0.02em",
            color: "var(--color-text-main)",
            marginBottom: "10px"
          }}>
            📍 {dongInfo.fullName} 상권 리포트
          </h1>
          <p style={{ fontSize: "0.9rem", color: "var(--color-text-desc)", lineHeight: 1.5 }}>
            소상공인시장진흥공단 공식 상가(상권)데이터를 실시간 집계하여 해당 행정동 구역 내의 상가 총량, 업종 다각성 및 대표 점포 분포를 분석한 대시보드입니다.
          </p>
        </div>

        {/* 핵심 통계 요약 카드 */}
        <div className="card" style={{
          padding: "32px",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-card)",
          marginBottom: "32px",
          display: "flex",
          flexDirection: "column",
          gap: "16px"
        }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
            <span style={{ fontSize: "0.9rem", color: "var(--color-text-desc)", fontWeight: 700 }}>
              {dongInfo.dong} 점포 가동 밀도
            </span>
            {stdrYmLabel && (
              <span style={{
                fontSize: "0.78rem",
                fontWeight: 700,
                color: "var(--color-primary)",
                backgroundColor: "var(--color-primary-light)",
                padding: "3px 10px",
                borderRadius: "999px"
              }}>
                공식 기준월: {stdrYmLabel}
              </span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: "10px 12px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "clamp(1.9rem, 6vw, 2.8rem)", fontWeight: 800, color: "var(--color-text-main)" }}>
              {totalCount > 0 ? `${totalCount.toLocaleString()}개소` : "-"}
            </span>
            <span style={{
              backgroundColor: totalCount > 0 ? "var(--color-success-bg)" : "var(--bg-color-main)",
              color: totalCount > 0 ? "var(--color-success-text)" : "var(--color-text-desc)",
              border: totalCount > 0 ? "1px solid var(--color-success-border)" : "1px solid var(--color-border)",
              fontSize: "0.85rem",
              fontWeight: 700,
              padding: "6px 14px",
              borderRadius: "30px"
            }}>
              {totalCount > 0 ? "상권 데이터 연동 완료" : "조회된 점포 데이터 없음"}
            </span>
          </div>
          <p style={{ fontSize: "0.9rem", color: "var(--color-text-sub)", lineHeight: 1.5 }}>
            지정 구역 내에서 활성화 상태로 파악된 대기업/프랜차이즈 및 개인 소상공인 점포의 총합입니다. 동종 업계의 출점 밀도 및 경쟁 강도를 측정하는 핵심 선행지표입니다.
          </p>
        </div>

        {/* 실시간 점포 분포 지도 카드 */}
        <div className="card" style={{
          padding: "32px",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-card)",
          marginBottom: "32px",
          height: "450px",
          display: "flex",
          flexDirection: "column"
        }}>
          <h2 style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "8px" }}>
            🗺️ 실시간 가동 점포 위치 분포
          </h2>
          <p style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", marginBottom: "20px" }}>
            해당 행정동 구역 내에서 활성화 상태인 점포들의 공간적 밀집도와 위치를 지도상에 시각화합니다.
          </p>
          <div style={{ flex: 1, width: "100%", position: "relative" }}>
            <ClientMapWrapper markers={mapMarkers} />
          </div>
        </div>

        {/* 도넛 차트 점유율 카드 */}
        <div className="card" style={{
          padding: "32px",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-card)",
          marginBottom: "32px"
        }}>
          <h2 style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "8px" }}>
            📊 업종별 점유 구성비 (표본 비율)
          </h2>
          <p style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", marginBottom: "24px" }}>
            전체 상업시설 {totalCount.toLocaleString()}개소 중 수집된 표본({sampleCount.toLocaleString()}개 점포) 기준 주요 산업군별 분포 비율입니다.
          </p>

          <div style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-around",
            flexWrap: "wrap",
            gap: "32px"
          }}>
            {/* SVG Donut 차트 */}
            <div style={{ position: "relative", width: "160px", height: "160px" }}>
              <svg width="100%" height="100%" viewBox="0 0 42 42" className="donut">
                <circle cx="21" cy="21" r="15.915" fill="transparent"></circle>
                <circle cx="21" cy="21" r="15.915" fill="transparent" stroke="var(--color-border)" strokeWidth="4"></circle>
                
                {chartData.map((item, idx) => {
                  const dashLen = item.arcPct;
                  const offset = (125 - cumulativePct) % 100;
                  cumulativePct += dashLen;
                  return (
                    <circle
                      key={idx}
                      cx="21" cy="21" r="15.915"
                      fill="transparent"
                      stroke={item.color}
                      strokeWidth="4.5"
                      strokeDasharray={`${dashLen} ${Math.max(0, 100 - dashLen)}`}
                      strokeDashoffset={offset}
                    />
                  );
                })}
              </svg>
              <div style={{
                position: "absolute",
                top: "50%",
                left: "50%",
                transform: "translate(-50%, -50%)",
                textAlign: "center"
              }}>
                <div style={{ fontSize: "1.15rem", fontWeight: 850, color: "var(--color-text-main)", lineHeight: 1 }}>{totalCount.toLocaleString()}개</div>
                <div style={{ fontSize: "0.68rem", color: "var(--color-text-desc)", fontWeight: 700, marginTop: "4px" }}>총 상업시설</div>
              </div>
            </div>

            {/* 범례 (표본 비율 명시) */}
            <div style={{
              display: "grid",
              gridTemplateColumns: "1fr",
              gap: "12px",
              minWidth: "220px"
            }}>
              <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--color-text-desc)", borderBottom: "1px solid var(--color-border)", paddingBottom: "6px" }}>
                표본 비율 (수집 표본 {sampleCount.toLocaleString()}개 기준)
              </div>
              {chartData.map((item, idx) => (
                <div key={idx} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", fontSize: "0.9rem" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600 }}>
                    <div style={{ width: "12px", height: "12px", borderRadius: "3px", backgroundColor: item.color }}></div>
                    <span style={{ color: "var(--color-text-sub)" }}>{item.name}</span>
                  </div>
                  <span style={{ color: "var(--color-text-main)", fontWeight: 700 }}>
                    {item.pct}% <span style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", fontWeight: 500 }}>(표본 {item.count}개)</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 점포 디렉토리 리스트 */}
        <div className="card" style={{
          padding: "32px",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-card)",
          marginBottom: "32px"
        }}>
          <h2 style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "8px" }}>
            📋 {dongInfo.dong} 대표 가동 점포 리스트 (상위 10선)
          </h2>
          <p style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", marginBottom: "20px" }}>
            도로명 주소 및 위경도 검증이 확보된 행정구역 핵심 상가 데이터입니다.
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {topStores.map((store) => (
              <div 
                key={store.bizesId} 
                style={{
                  padding: "16px 20px",
                  border: "1px solid var(--color-border)",
                  borderRadius: "12px",
                  backgroundColor: "var(--bg-color-main)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "12px"
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                    <strong style={{ color: "var(--color-text-main)", fontSize: "0.98rem" }}>{store.bizesNm}</strong>
                    <span style={{
                      backgroundColor: "var(--bg-color-card)",
                      border: "1px solid var(--color-border)",
                      color: "var(--color-text-desc)",
                      fontSize: "0.75rem",
                      padding: "2px 6px",
                      borderRadius: "4px",
                      fontWeight: 600
                    }}>
                      {store.indsSclsNm}
                    </span>
                  </div>
                  <p style={{ fontSize: "0.82rem", color: "var(--color-text-desc)", margin: 0 }}>
                    📍 {store.rdnmAdr}
                  </p>
                </div>
                
                <span style={{
                  fontSize: "0.75rem",
                  color: "var(--color-primary)",
                  backgroundColor: "var(--color-primary-light)",
                  fontWeight: 700,
                  padding: "4px 8px",
                  borderRadius: "6px"
                }}>
                  영업 중
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 카카오 로컬 실측 식음료(F&B) 맛집·카페 지도 & StayChart 출장 숙소 시너지 */}
        <NearbyDiningMapSection
          targetAddress={dongInfo.fullName}
          anchorTitle={dongInfo.fullName}
          radiusMeters={850}
          variant="district"
        />

        {/* 창업 · 매장 운영자 실무 시너지 도구 (마음픽 B2B 도매 발주 · 상가 권리금 서식) */}
        <section
          aria-label={`${dongInfo.fullName} 창업 및 매장 운영 실무 도구`}
          className="card"
          style={{
            padding: "24px",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--bg-color-card)",
            marginBottom: "24px",
          }}
        >
          <div style={{ marginBottom: "14px" }}>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--color-text-main)", margin: "0 0 6px 0" }}>
              🛒 {dongInfo.fullName} 카페·식당·오피스 사업자 필수 소모품 &amp; 계약 시너지
            </h2>
            <p style={{ fontSize: "0.84rem", color: "var(--color-text-desc)", margin: 0, lineHeight: 1.5 }}>
              상권 내 매장 오픈·운영 시 필요한 대용량 식자재·주방부자재 도매가 비교부터 상가 권리금·임대차 표준계약서 작성까지 바로 연결됩니다.
            </p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "10px" }}>
            <a
              href="https://www.maumpick.com/deals"
              target="_blank"
              rel="noopener"
              className="related-card"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "4px",
                padding: "14px 16px",
                borderRadius: "14px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-main)",
                textDecoration: "none",
                color: "inherit",
              }}
            >
              <strong style={{ fontSize: "0.88rem", color: "var(--color-primary)" }}>
                🏷️ 카페·식당 도매 직출고 특가 (마음픽) ↗
              </strong>
              <span style={{ fontSize: "0.77rem", color: "var(--color-text-desc)", lineHeight: 1.45 }}>
                100g당 투명 단가 비교 · 5만 원 이상 무료배송 도매 특가
              </span>
            </a>
            <a
              href="https://www.maumpick.com/quick-order"
              target="_blank"
              rel="noopener"
              className="related-card"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "4px",
                padding: "14px 16px",
                borderRadius: "14px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-main)",
                textDecoration: "none",
                color: "inherit",
              }}
            >
              <strong style={{ fontSize: "0.88rem", color: "var(--color-text-main)" }}>
                📦 매장 필수 식자재 3초 빠른 발주 ↗
              </strong>
              <span style={{ fontSize: "0.77rem", color: "var(--color-text-desc)", lineHeight: 1.45 }}>
                매주 쓰는 매장 소모품 체크리스트 · 1초 견적서 및 재발주
              </span>
            </a>
            <a
              href="https://www.maumpick.com/tax-invoice"
              target="_blank"
              rel="noopener"
              className="related-card"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "4px",
                padding: "14px 16px",
                borderRadius: "14px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-main)",
                textDecoration: "none",
                color: "inherit",
              }}
            >
              <strong style={{ fontSize: "0.88rem", color: "var(--color-text-main)" }}>
                🧾 과세·면세 전자세금계산서 자동 발행 ↗
              </strong>
              <span style={{ fontSize: "0.77rem", color: "var(--color-text-desc)", lineHeight: 1.45 }}>
                사업자 경비 증빙을 위한 과세·면세 계산서 자동 분리 안내
              </span>
            </a>
            <Link
              href="/form/generic_gov_premium_rent"
              prefetch={false}
              className="related-card"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "4px",
                padding: "14px 16px",
                borderRadius: "14px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-main)",
                textDecoration: "none",
                color: "inherit",
              }}
            >
              <strong style={{ fontSize: "0.88rem", color: "var(--color-text-main)" }}>
                📝 상가 권리금·임대차 표준계약서 작성 ➔
              </strong>
              <span style={{ fontSize: "0.77rem", color: "var(--color-text-desc)", lineHeight: 1.45 }}>
                상권 점포 계약 시 바로 쓰는 A4 무료 계약 양식
              </span>
            </Link>
          </div>
        </section>

        {/* 이 동네 본사 법인 · 평균연봉 Top 10 (지역 디렉토리 교차 SEO 위젯) */}
        {regionSlug && topRegionCompanies.length > 0 && (
          <section
            aria-label={`${dongInfo.fullName} 소속 권역 주요 법인 및 평균연봉 순위`}
            className="card"
            style={{
              padding: "24px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              marginBottom: "24px",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                marginBottom: "14px",
              }}
            >
              <div>
                <h2 style={{ fontSize: "1.08rem", fontWeight: 850, color: "var(--color-text-main)", margin: "0 0 4px 0" }}>
                  🏢 {regionHubData?.meta?.shortTitle || dongInfo.fullName} 주요 본사 법인 · 평균연봉 Top {topRegionCompanies.length}
                </h2>
                <p style={{ fontSize: "0.82rem", color: "var(--color-text-desc)", margin: 0 }}>
                  상권 배후 수요를 지탱하는 동일 권역 검증 계속사업자·국민연금 가입 상위 기업입니다.
                </p>
              </div>
              <Link
                href={`/directory/region/${regionSlug}`}
                prefetch={false}
                style={{
                  fontSize: "0.83rem",
                  fontWeight: 800,
                  color: "var(--color-primary)",
                  textDecoration: "none",
                }}
              >
                권역 전체 기업 순위 보기 ➔
              </Link>
            </div>

            {/* 배후 직장인 수요 요약 스트립 + 창업·계약 서식 바로가기 */}
            {regionHubData?.stats && (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  padding: "13px 16px",
                  borderRadius: "12px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-main)",
                  marginBottom: "14px",
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", gap: "14px", alignItems: "center" }}>
                  <div>
                    <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--color-text-desc)" }}>권역 검증 기업</div>
                    <div style={{ fontSize: "0.96rem", fontWeight: 850, color: "var(--color-text-main)" }}>
                      {regionHubData.stats.totalMatchedCount.toLocaleString("ko-KR")}개사
                    </div>
                  </div>
                  <div style={{ width: "1px", height: "26px", backgroundColor: "var(--color-border)" }} />
                  <div>
                    <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--color-text-desc)" }}>인근 직장인 (국민연금)</div>
                    <div style={{ fontSize: "0.96rem", fontWeight: 850, color: "var(--color-primary)" }}>
                      {regionHubData.stats.totalEmployees.toLocaleString("ko-KR")}명
                    </div>
                  </div>
                  {regionHubData.stats.avgSalaryManwon && regionHubData.stats.avgSalaryManwon > 0 && (
                    <>
                      <div style={{ width: "1px", height: "26px", backgroundColor: "var(--color-border)" }} />
                      <div>
                        <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--color-text-desc)" }}>권역 평균 추정연봉</div>
                        <div style={{ fontSize: "0.96rem", fontWeight: 850, color: "var(--color-text-main)" }}>
                          약 {regionHubData.stats.avgSalaryManwon.toLocaleString("ko-KR")}만원
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {[
                    { href: "/form/generic_gov_premium_rent", label: "권리금 계약서" },
                    { href: "/form/generic_gov_commercial_rent", label: "상가 임대차계약서" },
                    { href: "/form/estimate", label: "납품 견적서" },
                  ].map((f) => (
                    <Link
                      key={f.href}
                      href={f.href}
                      prefetch={false}
                      style={{
                        padding: "5px 10px",
                        borderRadius: "999px",
                        border: "1px solid var(--color-border)",
                        backgroundColor: "var(--bg-color-card)",
                        color: "var(--color-text-sub)",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        textDecoration: "none",
                        whiteSpace: "nowrap",
                      }}
                    >
                      📝 {f.label}
                    </Link>
                  ))}
                </div>
              </div>
            )}

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))",
                gap: "10px",
              }}
            >
              {topRegionCompanies.map((corp, idx) => (
                <Link
                  key={corp.bNo}
                  href={`/biz/${corp.bNo}`}
                  prefetch={false}
                  className="related-card"
                  style={{
                    padding: "13px 14px",
                    borderRadius: "12px",
                    border: "1px solid var(--color-border)",
                    backgroundColor: "var(--bg-color-main)",
                    textDecoration: "none",
                    color: "inherit",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "10px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                    <span
                      style={{
                        width: "24px",
                        height: "24px",
                        borderRadius: "8px",
                        backgroundColor: idx < 3 ? "var(--color-primary-light)" : "var(--bg-color-card)",
                        color: idx < 3 ? "var(--color-primary)" : "var(--color-text-desc)",
                        fontSize: "0.76rem",
                        fontWeight: 900,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {idx + 1}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "5px", flexWrap: "wrap" }}>
                        <strong style={{ fontSize: "0.86rem", fontWeight: 800, color: "var(--color-text-main)" }}>
                          {corp.name}
                        </strong>
                        {corp.marketBoard && (
                          <span
                            style={{
                              fontSize: "0.64rem",
                              fontWeight: 800,
                              padding: "1px 5px",
                              borderRadius: "4px",
                              backgroundColor: "var(--color-info-bg)",
                              color: "var(--color-info-text)",
                            }}
                          >
                            {corp.marketBoard}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: "0.74rem", color: "var(--color-text-desc)", marginTop: "2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {corp.sector}
                        {corp.employees > 0 ? ` · ${corp.employees.toLocaleString("ko-KR")}명` : ""}
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ fontSize: "0.8rem", fontWeight: 800, color: corp.estimatedSalaryLabel ? "var(--color-primary)" : "var(--color-text-desc)" }}>
                      {corp.estimatedSalaryLabel || (corp.revenueEok && corp.revenueEok > 0 ? formatEokToKorean(corp.revenueEok) : "-")}
                    </div>
                    <div style={{ fontSize: "0.68rem", color: "var(--color-text-desc)" }}>
                      {corp.estimatedSalaryLabel ? "추정 연봉" : corp.revenueEok && corp.revenueEok > 0 ? "결산 매출" : ""}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* 전국 주요 핵심 상권 비교 내부 <a href> 연결망 */}
        <section
          aria-label="전국 주요 핵심 상권 비교 리포트"
          className="card"
          style={{
            padding: "28px 24px",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--bg-color-card)",
            marginBottom: "24px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "8px",
              marginBottom: "14px",
            }}
          >
            <h2 style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0 }}>
              🗺️ 전국 20대 핵심 상권 비교 리포트 바로가기
            </h2>
            <Link
              href="/stats/market-area"
              prefetch={false}
              style={{
                fontSize: "0.84rem",
                fontWeight: 700,
                color: "var(--color-primary)",
                textDecoration: "none",
              }}
            >
              전국 상권 분석 메인 허브 ➔
            </Link>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {[
              { cd: "1168064000", label: "서울 강남 역삼1동" },
              { cd: "1168065000", label: "서울 강남 역삼2동" },
              { cd: "1159062000", label: "서울 동작 사당1동" },
              { cd: "1111061500", label: "서울 종로1·2·3·4가동" },
              { cd: "4113565500", label: "성남 분당 삼평동(판교)" },
              { cd: "2820051000", label: "인천 남동 구월1동" },
              { cd: "5111066000", label: "강원 춘천 퇴계동" },
              { cd: "3017064000", label: "대전 서구 둔산2동" },
              { cd: "3611056000", label: "세종 보람동" },
              { cd: "4413356600", label: "천안 불당1동" },
              { cd: "4311154500", label: "청주 성안동" },
              { cd: "2635051000", label: "부산 해운대 우1동" },
              { cd: "2726051000", label: "대구 수성 범어1동" },
              { cd: "4812353000", label: "창원 성산 상남동" },
              { cd: "3114057000", label: "울산 남구 삼산동" },
              { cd: "4711157000", label: "포항 남구 제철동" },
              { cd: "1224074500", label: "광주 서구 치평동" },
              { cd: "5211173000", label: "전주 완산 효자5동" },
              { cd: "1213080000", label: "여수 여천동" },
              { cd: "5011066000", label: "제주 노형동" },
            ]
              .filter((d) => d.cd !== dongCd)
              .map((d) => (
                <Link
                  key={d.cd}
                  href={`/stats/market-area/${d.cd}`}
                  prefetch={false}
                  style={{
                    fontSize: "0.8rem",
                    fontWeight: 600,
                    color: "var(--color-text-sub)",
                    backgroundColor: "var(--bg-color-main)",
                    border: "1px solid var(--color-border)",
                    borderRadius: "20px",
                    padding: "6px 12px",
                    textDecoration: "none",
                  }}
                >
                  {d.label}
                </Link>
              ))}
          </div>
        </section>

        {/* 하단 메인 바로가기 */}
        <div style={{ display: "flex", justifyContent: "center", gap: "20px", flexWrap: "wrap", marginTop: "16px" }}>
          <Link
            href="/stats/market-area"
            prefetch={false}
            style={{
              fontSize: "0.9rem",
              fontWeight: 700,
              color: "var(--color-primary)",
              textDecoration: "underline",
            }}
          >
            ← 전국 상권 분석 허브로 돌아가기
          </Link>
          <Link
            href="/"
            prefetch={false}
            style={{
              fontSize: "0.9rem",
              fontWeight: 700,
              color: "var(--color-text-sub)",
              textDecoration: "underline",
            }}
          >
            마음데이타 기업 조회 홈으로 이동
          </Link>
        </div>

      </div>
    </div>
  );
}
