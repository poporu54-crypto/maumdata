import { ImageResponse } from "next/og";
import { getKoreanOgFonts } from "@/lib/ogFont";
import { getRegionIndustryComboDetail } from "@/lib/directoryApi";
import { getIndustryHubBySlug, getRegionHubBySlug } from "@/lib/directoryConfig";

export const runtime = "nodejs";
export const alt = "마음데이타 지역·업종 기업 순위 리포트";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 604800;

const OG_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000",
};
const NOT_FOUND_HEADERS = {
  "Cache-Control": "public, s-maxage=3600",
};

function truncateText(text: string, maxLen: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1)}…`;
}

export default async function ComboOpenGraphImage({
  params,
}: {
  params: Promise<{ regionSlug: string; industrySlug: string }>;
}) {
  const { regionSlug, industrySlug } = await params;

  const regionHub = getRegionHubBySlug(regionSlug);
  const industryHub = getIndustryHubBySlug(industrySlug);
  if (!regionHub || !industryHub) {
    return new Response("Not Found", {
      status: 404,
      headers: NOT_FOUND_HEADERS,
    });
  }

  let detail = null;
  try {
    detail = await getRegionIndustryComboDetail(regionSlug, industrySlug);
  } catch (err) {
    console.warn("[directory/combo/opengraph-image] Failed to load combo detail:", err);
    return new Response("Service Unavailable", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }

  if (!detail || detail.companies.length === 0 || detail.stats.totalMatchedCount <= 0) {
    return new Response("Not Found", {
      status: 404,
      headers: NOT_FOUND_HEADERS,
    });
  }

  const regionTitle = detail.region.shortTitle || regionHub.shortTitle;
  const industryTitle = detail.industry.shortTitle || industryHub.shortTitle;
  const areaLabel = detail.region.areaLabel || regionHub.areaLabel || "";

  const headline = truncateText(`${regionTitle} · ${industryTitle}`, 28);
  const subtitle =
    detail && detail.companies.length > 0
      ? `검증 계속사업자 기업 순위 Top ${detail.companies.length}`
      : "국세청 검증 계속사업자 지역·업종 기업 순위";

  const countValue =
    detail && detail.stats.totalMatchedCount > 0
      ? `${detail.stats.totalMatchedCount.toLocaleString("ko-KR")}개사`
      : "집계 중";

  const avgSalaryValue =
    detail && detail.stats.avgSalaryManwon && detail.stats.avgSalaryManwon > 0
      ? `${detail.stats.avgSalaryManwon.toLocaleString("ko-KR")}만원`
      : "미집계";

  const totalEmpValue =
    detail && detail.stats.totalEmployees > 0
      ? `${detail.stats.totalEmployees.toLocaleString("ko-KR")}명`
      : "미집계";

  const topCompanyNames =
    detail && detail.companies.length > 0
      ? detail.companies
          .slice(0, 3)
          .map((c) => truncateText(c.name, 14))
          .join(" · ")
      : "";

  const bottomStripText = topCompanyNames
    ? `대표 기업: ${topCompanyNames}`
    : "국세청 · 국민연금 · DART 공공데이터 기반 순위";

  const headlineFontSize =
    headline.length <= 14 ? 60 : headline.length <= 20 ? 50 : headline.length <= 24 ? 44 : 38;

  const fontText = [
    "마음데이타 · MAUMDATA",
    "지역 × 업종 기업 허브",
    headline,
    subtitle,
    areaLabel,
    "검증 기업 수",
    "국세청 계속사업자 기준",
    countValue,
    "평균 추정연봉",
    "국민연금 5인+ 사업장 기준",
    avgSalaryValue,
    "합산 고용 임직원",
    "국민연금 상시 가입자 합산",
    totalEmpValue,
    bottomStripText,
    "maumdata.com",
  ].join("");

  const fonts = await getKoreanOgFonts(fontText);

  const kpiCards = [
    {
      label: "검증 기업 수",
      value: countValue,
      sub: "국세청 계속사업자 기준",
      accent: "#60a5fa",
    },
    {
      label: "평균 추정연봉",
      value: avgSalaryValue,
      sub: "국민연금 5인+ 사업장 기준",
      accent: "#34d399",
    },
    {
      label: "합산 고용 임직원",
      value: totalEmpValue,
      sub: "국민연금 상시 가입자 합산",
      accent: "#38bdf8",
    },
  ];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "linear-gradient(135deg, #091021 0%, #0f1b35 55%, #13274a 100%)",
          color: "#f8fafc",
          padding: "46px 56px 40px 56px",
          fontFamily: '"Noto Sans KR", sans-serif',
          position: "relative",
        }}
      >
        {/* 상단 그라데이션 포인트 라인 */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: "8px",
            background: "linear-gradient(90deg, #3b82f6 0%, #06b6d4 55%, #10b981 100%)",
          }}
        />

        {/* 상단 헤더 바 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "10px 20px",
              borderRadius: "999px",
              background: "rgba(59, 130, 246, 0.16)",
              border: "1px solid rgba(96, 165, 250, 0.35)",
            }}
          >
            <div
              style={{
                width: "12px",
                height: "12px",
                borderRadius: "999px",
                background: "#38bdf8",
              }}
            />
            <span style={{ fontSize: "20px", fontWeight: 700, color: "#e0f2fe", letterSpacing: "0.02em" }}>
              마음데이타 · MAUMDATA
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              padding: "10px 20px",
              borderRadius: "999px",
              background: "rgba(16, 185, 129, 0.16)",
              border: "1px solid rgba(52, 211, 153, 0.42)",
              color: "#34d399",
              fontSize: "20px",
              fontWeight: 700,
            }}
          >
            <span>지역 × 업종 기업 허브</span>
          </div>
        </div>

        {/* 중앙 히어로: 지역 · 업종 헤드라인 + 서브타이틀 */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "14px",
            marginTop: "6px",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: `${headlineFontSize}px`,
              fontWeight: 700,
              color: "#ffffff",
              letterSpacing: "-0.03em",
              lineHeight: 1.15,
            }}
          >
            {headline}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "16px",
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                fontSize: "25px",
                fontWeight: 700,
                color: "#93c5fd",
              }}
            >
              {subtitle}
            </span>

            {areaLabel && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "6px 14px",
                  borderRadius: "8px",
                  background: "rgba(148, 163, 184, 0.14)",
                  border: "1px solid rgba(148, 163, 184, 0.28)",
                  color: "#cbd5e1",
                  fontSize: "20px",
                  fontWeight: 400,
                }}
              >
                {areaLabel}
              </div>
            )}
          </div>
        </div>

        {/* 3대 실데이터 KPI 박스 */}
        <div
          style={{
            display: "flex",
            gap: "18px",
            width: "100%",
          }}
        >
          {kpiCards.map((card) => (
            <div
              key={card.label}
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                padding: "22px 24px",
                borderRadius: "18px",
                background: "rgba(255, 255, 255, 0.055)",
                border: "1px solid rgba(148, 163, 184, 0.22)",
                gap: "8px",
              }}
            >
              <span style={{ fontSize: "18px", fontWeight: 400, color: "#94a3b8" }}>
                {card.label}
              </span>
              <span
                style={{
                  fontSize: card.value.length > 10 ? "28px" : "35px",
                  fontWeight: 700,
                  color: card.value === "미집계" || card.value === "집계 중" ? "#cbd5e1" : card.accent,
                  letterSpacing: "-0.02em",
                }}
              >
                {card.value}
              </span>
              <span style={{ fontSize: "15px", fontWeight: 400, color: "#64748b" }}>
                {card.sub}
              </span>
            </div>
          ))}
        </div>

        {/* 하단 대표 기업 스트립 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(148, 163, 184, 0.2)",
            paddingTop: "18px",
            gap: "20px",
          }}
        >
          <span
            style={{
              fontSize: "19px",
              fontWeight: 400,
              color: "#cbd5e1",
            }}
          >
            {bottomStripText}
          </span>
          <span style={{ fontSize: "20px", fontWeight: 700, color: "#60a5fa", flexShrink: 0 }}>
            maumdata.com
          </span>
        </div>
      </div>
    ),
    {
      ...size,
      ...(fonts.length > 0 ? { fonts } : {}),
      headers: OG_CACHE_HEADERS,
    }
  );
}
