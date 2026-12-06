import React, { cache } from "react";
import { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { getStoreDataInDong, getDongName, resolveCanonicalDongCd } from "@/lib/marketApi";
import ClientMapWrapper from "@/components/ClientMapWrapper";
import NearbyDiningMapSection from "@/components/NearbyDiningMapSection";
import JsonLd from "@/components/JsonLd";
import { buildStatsDatasetJsonLd } from "@/lib/structuredData";
import { buildPageMetadata } from "@/lib/seoMetadata";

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

const VALID_SIDO_PREFIXES = new Set([
  "11", // 서울
  "12", // 소진공 구·현행 특수 매핑 (광주/여수)
  "26", // 부산
  "27", // 대구
  "28", // 인천
  "29", // 광주
  "30", // 대전
  "31", // 울산
  "36", // 세종
  "41", // 경기
  "42", // 강원(구)
  "43", // 충북
  "44", // 충남
  "45", // 전북(구)
  "46", // 전남(구)
  "47", // 경북
  "48", // 경남
  "50", // 제주
  "51", // 강원특별자치도
  "52", // 전북특별자치도
]);

function isValidDongCodeFormat(dongCd: string): boolean {
  if (!/^(\d{8}|\d{10})$/.test(dongCd)) return false;
  return VALID_SIDO_PREFIXES.has(dongCd.slice(0, 2));
}

interface PageProps {
  params: Promise<{ dongCd: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { dongCd } = await params;
  const cleanDongCd = (dongCd || "").trim();

  if (!isValidDongCodeFormat(cleanDongCd)) {
    notFound();
  }

  const canonicalDongCd = resolveCanonicalDongCd(cleanDongCd);
  if (canonicalDongCd !== cleanDongCd) {
    permanentRedirect(`/stats/market-area/${canonicalDongCd}`);
  }

  const canonicalPath = `/stats/market-area/${canonicalDongCd}`;
  const dongInfo = getDongName(canonicalDongCd);
  const { stores, totalCount, apiError } = await loadDongStoreDataCached(canonicalDongCd);

  if (apiError) {
    return buildPageMetadata({
      title: `${dongInfo.fullName} 업종별 실시간 상권 분석 리포트`,
      description: `${dongInfo.fullName} 지역의 소상공인시장진흥공단 상권 공공데이터 연동이 일시 지연되고 있습니다. 잠시 후 다시 확인해 주세요.`,
      path: canonicalPath,
      robots: { index: false, follow: true },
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

  if (!isValidDongCodeFormat(cleanDongCd)) {
    notFound();
  }

  const dongCd = resolveCanonicalDongCd(cleanDongCd);
  if (dongCd !== cleanDongCd) {
    permanentRedirect(`/stats/market-area/${dongCd}`);
  }

  const dongInfo = getDongName(dongCd);

  // 1. 실시간 동별 상가 정보 수집 (React.cache로 generateMetadata와 1회 단일화)
  const { stores: storeList, totalCount, stdrYm, apiError } = await loadDongStoreDataCached(dongCd);

  // 외부 공공 API 일시 장애/타임아웃 시 404 영구 캐시 오염을 막기 위해 안내 및 재시도 화면 렌더링 (가짜 데이터 금지)
  if (apiError) {
    return (
      <div className="animate-fade-in" style={{ padding: "48px 0 84px 0" }}>
        <div className="container" style={{ maxWidth: "680px" }}>
          <div
            className="card"
            style={{
              padding: "36px 26px",
              textAlign: "center",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
            }}
          >
            <div style={{ fontSize: "2.4rem", marginBottom: "12px" }} aria-hidden="true">
              ⏳
            </div>
            <h1
              style={{
                fontSize: "1.55rem",
                fontWeight: 850,
                color: "var(--color-text-main)",
                margin: "0 0 10px 0",
                wordBreak: "keep-all",
              }}
            >
              {dongInfo.fullName} 상권 데이터 연동이 일시 지연되고 있습니다
            </h1>
            <p
              style={{
                fontSize: "0.92rem",
                color: "var(--color-text-sub)",
                lineHeight: 1.65,
                maxWidth: "480px",
                margin: "0 auto 24px auto",
                wordBreak: "keep-all",
              }}
            >
              소상공인시장진흥공단 상가(상권)정보 공공 API 응답이 일시적으로 지연되거나 제한되었습니다.
              잠시 후 페이지를 다시 불러와 주세요.
            </p>
            <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "10px" }}>
              <Link
                href={`/stats/market-area/${dongCd}`}
                prefetch={false}
                className="btn-primary"
                style={{
                  padding: "11px 22px",
                  borderRadius: "12px",
                  fontSize: "0.9rem",
                  fontWeight: 800,
                  textDecoration: "none",
                }}
              >
                다시 불러오기
              </Link>
              <Link
                href="/stats/market-area"
                prefetch={false}
                className="btn-secondary"
                style={{
                  padding: "11px 22px",
                  borderRadius: "12px",
                  fontSize: "0.9rem",
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                전국 상권 분석 허브
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (totalCount <= 0 || storeList.length === 0) {
    notFound();
  }

  const sampleCount = storeList.length;
  const stdrYmLabel = formatStdrYm(stdrYm);

  // 2. 지도 마커용 데이터 매핑
  const mapMarkers = storeList.map((store) => ({
    lat: store.lat,
    lng: store.lon,
    title: store.bizesNm,
    category: store.indsSclsNm,
    address: store.rdnmAdr,
  }));

  // 3. 업종 대분류별 비중 집계 (소진공 SDSC2 실제 대분류명 기준 매핑)
  const counts: Record<string, { count: number; name: string; color: string }> = {};
  
  const CATEGORY_COLORS: Record<string, string> = {
    "음식": "var(--color-primary)",
    "소매": "#a855f7",
    "과학·기술": "#06b6d4",
    "부동산": "#f59e0b",
    "보건의료": "#ef4444",
    "교육": "#10b981",
    "수리·개인": "#fbbf24",
    "시설관리·임대": "#6366f1",
    "예술·스포츠": "#f97316",
    "숙박": "#ec4899",
    "기타": "#94a3b8"
  };

  storeList.forEach((store) => {
    const rawNm = (store.indsLclsNm || "기타").replace(/ㆍ/g, "·").trim();
    const lNm = rawNm || "기타";
    if (!counts[lNm]) {
      counts[lNm] = {
        count: 0,
        name: lNm,
        color: CATEGORY_COLORS[lNm] || CATEGORY_COLORS["기타"],
      };
    }
    counts[lNm].count++;
  });

  const chartData = Object.values(counts)
    .map((item) => ({
      ...item,
      pct: sampleCount > 0 ? parseFloat(((item.count / sampleCount) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  // 도넛 차트 세그먼트 오프셋 산출용
  let accumulatedPct = 25; // 12시 방향부터 시작(SVG 대쉬어레이 오프셋 보정)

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
      <div className="container" style={{ maxWidth: "720px" }}>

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
          <div style={{ display: "flex", alignItems: "baseline", gap: "12px" }}>
            <span style={{ fontSize: "2.8rem", fontWeight: 800, color: "var(--color-text-main)" }}>
              {totalCount > 0 ? `${totalCount.toLocaleString()}개소` : "-"}
            </span>
            <span style={{
              backgroundColor: totalCount > 0 ? "rgba(16, 185, 129, 0.1)" : "rgba(148, 163, 184, 0.1)",
              color: totalCount > 0 ? "#10b981" : "var(--color-text-desc)",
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
          <h3 style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "8px" }}>
            🗺️ 실시간 가동 점포 위치 분포
          </h3>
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
          <h3 style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "8px" }}>
            📊 업종별 점유 구성비 (표본 비율)
          </h3>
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
                  const offset = (accumulatedPct - item.pct + 100) % 100;
                  accumulatedPct = offset;
                  return (
                    <circle 
                      key={idx}
                      cx="21" cy="21" r="15.915" 
                      fill="transparent" 
                      stroke={item.color} 
                      strokeWidth="4.5"
                      strokeDasharray={`${item.pct} ${100 - item.pct}`} 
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
          <h3 style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "8px" }}>
            📋 {dongInfo.dong} 대표 가동 점포 리스트 (상위 10선)
          </h3>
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
            <h3 style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0 }}>
              🗺️ 전국 20대 핵심 상권 비교 리포트 바로가기
            </h3>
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
