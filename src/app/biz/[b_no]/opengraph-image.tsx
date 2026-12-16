import { ImageResponse } from "next/og";
import { pool } from "@/lib/db";
import { validateBizrNo } from "@/lib/bizValidation";
import { getKoreanOgFonts } from "@/lib/ogFont";
import { estimateAnnualSalaryManwon, resolveMarketBoard } from "@/lib/directoryConfig";
import { isInactiveOrBankruptBusiness } from "@/lib/bizStatusHelpers";
import { formatBizNo, formatEokToKorean, sanitizeSectorLabel } from "@/lib/statFormatters";

export const runtime = "nodejs";
export const alt = "마음데이타 기업 분석 리포트";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 604800;

const OG_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000",
};
const NOT_FOUND_HEADERS = {
  "Cache-Control": "public, s-maxage=3600",
};

interface BizOgRow {
  b_nm: string | null;
  p_nm: string | null;
  b_stt: string | null;
  b_stt_cd: string | null;
  tax_type: string | null;
  b_sector: string | null;
  nps_sbscrb_nmps: number | string | null;
  nps_chrg_amt: number | string | null;
  fsc_avg_salary: number | string | null;
  latest_fin_year: number | string | null;
  latest_revenue: number | string | null;
  latest_operating_income: number | string | null;
  market_board: string | null;
  listing_status: string | null;
  is_official_verified: boolean | null;
  hide_salary: boolean | null;
  hide_financials: boolean | null;
}

function truncateText(text: string, maxLen: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1)}…`;
}

function resolveSalaryMetric(row: BizOgRow): { label: string; value: string; sub: string } {
  const fscRaw = row.fsc_avg_salary ? Number(row.fsc_avg_salary) : 0;
  if (Number.isFinite(fscRaw) && fscRaw > 0) {
    const manwon = fscRaw >= 100_000 ? Math.round(fscRaw / 10_000) : Math.round(fscRaw);
    if (manwon >= 1_000 && manwon <= 100_000) {
      return {
        label: "공시 평균연봉",
        value: `${manwon.toLocaleString("ko-KR")}만원`,
        sub: "금융위원회 공시 기준",
      };
    }
  }

  const npsSal = estimateAnnualSalaryManwon(
    row.nps_chrg_amt ? Number(row.nps_chrg_amt) : 0,
    row.nps_sbscrb_nmps ? Number(row.nps_sbscrb_nmps) : 0
  );
  if (npsSal) {
    return {
      label: "추정 평균연봉",
      value: npsSal.shortLabel,
      sub: npsSal.isCapped ? "국민연금 상한 역산" : "국민연금 9% 역산",
    };
  }

  return {
    label: "추정 평균연봉",
    value: "공시 확인 중",
    sub: "국민연금 · 금융위 연동",
  };
}

function resolveStatusStyle(bSttCd?: string | null, bStt?: string | null) {
  const label = (bStt || "").trim() || (bSttCd === "01" ? "계속사업자" : "상태 확인 중");
  if (bSttCd === "01" || label.includes("계속")) {
    return {
      label,
      bg: "rgba(16, 185, 129, 0.16)",
      border: "rgba(52, 211, 153, 0.45)",
      color: "#34d399",
      dot: "#10b981",
    };
  }
  if (bSttCd === "02" || label.includes("휴업")) {
    return {
      label,
      bg: "rgba(245, 158, 11, 0.16)",
      border: "rgba(251, 191, 36, 0.45)",
      color: "#fbbf24",
      dot: "#f59e0b",
    };
  }
  if (bSttCd === "03" || label.includes("폐업")) {
    return {
      label,
      bg: "rgba(239, 68, 68, 0.18)",
      border: "rgba(248, 113, 113, 0.45)",
      color: "#f87171",
      dot: "#ef4444",
    };
  }
  return {
    label,
    bg: "rgba(148, 163, 184, 0.16)",
    border: "rgba(148, 163, 184, 0.35)",
    color: "#cbd5e1",
    dot: "#94a3b8",
  };
}

function isValidName(raw?: string | null): raw is string {
  if (!raw) return false;
  const t = raw.trim();
  return (
    t.length > 0 &&
    t !== "상호 정보 없음" &&
    t !== "상호 미등록 사업자" &&
    t !== "불러오는 중..." &&
    t !== "정보 조회 중..."
  );
}

export default async function BizOpenGraphImage({
  params,
}: {
  params: Promise<{ b_no: string }>;
}) {
  const { b_no } = await params;
  const cleanBNo = String(b_no || "").replace(/[^0-9]/g, "");

  if (cleanBNo.length !== 10 || !validateBizrNo(cleanBNo)) {
    return new Response("Not Found", {
      status: 404,
      headers: NOT_FOUND_HEADERS,
    });
  }

  const formattedBNo = formatBizNo(cleanBNo);

  let row: BizOgRow | null = null;
  try {
    const res = await pool.query<BizOgRow>(
      `SELECT
         b.b_nm, b.p_nm, b.b_stt, b.b_stt_cd, b.tax_type, b.b_sector,
         b.nps_sbscrb_nmps, b.nps_chrg_amt, b.fsc_avg_salary,
         b.latest_fin_year, b.latest_revenue, b.latest_operating_income,
         b.market_board, b.listing_status,
         cp.is_official_verified, cp.hide_salary, cp.hide_financials
       FROM public.businesses b
       LEFT JOIN public.business_custom_profiles cp ON cp.b_no = b.b_no
       WHERE b.b_no = $1
       LIMIT 1`,
      [cleanBNo]
    );
    row = res.rows[0] || null;
  } catch (err) {
    console.warn("[biz/opengraph-image] DB query failed:", err);
    return new Response("Service Unavailable", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }

  if (!row) {
    return new Response("Not Found", {
      status: 404,
      headers: NOT_FOUND_HEADERS,
    });
  }

  const trimmedName = (row.b_nm || "").trim();
  if (trimmedName === "불러오는 중..." || trimmedName === "정보 조회 중...") {
    return new Response("Not Found", {
      status: 404,
      headers: { "Cache-Control": "public, s-maxage=300" },
    });
  }

  const companyName = isValidName(row?.b_nm)
    ? truncateText(row.b_nm, 26)
    : formattedBNo
      ? `사업자 ${formattedBNo}`
      : "실시간 기업 분석 리포트";

  const statusInfo = row
    ? resolveStatusStyle(row.b_stt_cd, row.b_stt)
    : resolveStatusStyle(null, "국세청 실시간 조회");

  const inactiveFlags = isInactiveOrBankruptBusiness(row?.b_stt_cd, row?.b_stt, row?.p_nm);
  const isOfficialVerified = Boolean(row.is_official_verified && !inactiveFlags.isInactiveListing);
  const hideSalary = isOfficialVerified && Boolean(row.hide_salary);
  const hideFinancials = isOfficialVerified && Boolean(row.hide_financials);
  const marketBoard = inactiveFlags.isInactiveListing
    ? null
    : row?.market_board === "KOSPI" || row?.market_board === "KOSDAQ"
      ? row.market_board
      : resolveMarketBoard(row?.listing_status);

  const rawSector = sanitizeSectorLabel(row?.b_sector);
  const displaySector =
    row && rawSector && rawSector !== "법인 사업장" ? truncateText(rawSector, 34) : "";

  const salaryMetric = hideSalary
    ? { label: "추정 평균연봉", value: "비공개 설정", sub: "기업 공식 인증 요청" }
    : row
      ? resolveSalaryMetric(row)
      : { label: "추정 평균연봉", value: "공시 확인 중", sub: "국민연금 · 금융위 연동" };

  const employees = row?.nps_sbscrb_nmps ? Number(row.nps_sbscrb_nmps) : 0;
  const empValue =
    Number.isFinite(employees) && employees > 0
      ? `${employees.toLocaleString("ko-KR")}명`
      : "공시 확인 중";
  const empSub =
    Number.isFinite(employees) && employees > 0
      ? "국민연금 사업장 상시 인원"
      : "국민연금 사업장 연동 기준";

  const revRaw = row?.latest_revenue !== null && row?.latest_revenue !== undefined
    ? Number(row.latest_revenue)
    : null;
  const opRaw = row?.latest_operating_income !== null && row?.latest_operating_income !== undefined
    ? Number(row.latest_operating_income)
    : null;
  const finYear = row?.latest_fin_year ? Number(row.latest_fin_year) : null;

  let thirdCard: { label: string; value: string; sub: string };
  if (hideFinancials && revRaw !== null && Number.isFinite(revRaw) && revRaw > 0) {
    thirdCard = {
      label: "결산 재무지표",
      value: "비공개 설정",
      sub: "기업 공식 인증 요청",
    };
  } else if (revRaw !== null && Number.isFinite(revRaw) && revRaw > 0) {
    thirdCard = {
      label: finYear ? `${finYear}년 연간 매출액` : "최근 연간 매출액",
      value: formatEokToKorean(revRaw),
      sub:
        opRaw !== null && Number.isFinite(opRaw)
          ? `영업이익 ${opRaw >= 0 ? "+" : ""}${formatEokToKorean(opRaw)}`
          : "DART · 금융위 공식 결산",
    };
  } else {
    const cleanTax = (row?.tax_type || "").trim();
    const shortTax =
      cleanTax && cleanTax !== "-"
        ? truncateText(cleanTax.replace("부가가치세 ", ""), 14)
        : "공시 확인 중";
    thirdCard = {
      label: "국세청 과세유형",
      value: shortTax,
      sub: "국세청 사업자 상태 검증",
    };
  }

  const titleFontSize =
    companyName.length <= 10 ? 64 : companyName.length <= 16 ? 54 : companyName.length <= 22 ? 44 : 38;

  const fontText = [
    companyName,
    formattedBNo,
    statusInfo.label,
    marketBoard || "",
    isOfficialVerified ? "✓ 공식인증" : "",
    displaySector,
    salaryMetric.label,
    salaryMetric.value,
    salaryMetric.sub,
    empValue,
    empSub,
    thirdCard.label,
    thirdCard.value,
    thirdCard.sub,
    "비공개 설정",
    "기업 공식 인증 요청",
    "결산 재무지표",
    "마음데이타 · MAUMDATA",
    "국세청 · 금융위 · 국민연금 · DART 공공데이터 실시간 통합 분석",
    "maumdata.com",
  ].join("");

  const fonts = await getKoreanOgFonts(fontText);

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

          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            {isOfficialVerified && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "10px 18px",
                  borderRadius: "999px",
                  background: "rgba(59, 130, 246, 0.22)",
                  border: "1px solid rgba(96, 165, 250, 0.5)",
                  color: "#dbeafe",
                  fontSize: "19px",
                  fontWeight: 700,
                }}
              >
                ✓ 공식인증
              </div>
            )}

            {marketBoard && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "10px 18px",
                  borderRadius: "999px",
                  background:
                    marketBoard === "KOSPI"
                      ? "rgba(59, 130, 246, 0.2)"
                      : "rgba(20, 184, 166, 0.2)",
                  border:
                    marketBoard === "KOSPI"
                      ? "1px solid rgba(96, 165, 250, 0.45)"
                      : "1px solid rgba(45, 212, 191, 0.45)",
                  color: marketBoard === "KOSPI" ? "#93c5fd" : "#5eead4",
                  fontSize: "19px",
                  fontWeight: 700,
                }}
              >
                {marketBoard}
              </div>
            )}

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                padding: "10px 20px",
                borderRadius: "999px",
                background: statusInfo.bg,
                border: `1px solid ${statusInfo.border}`,
                color: statusInfo.color,
                fontSize: "20px",
                fontWeight: 700,
              }}
            >
              <div
                style={{
                  width: "10px",
                  height: "10px",
                  borderRadius: "999px",
                  background: statusInfo.dot,
                }}
              />
              <span>{statusInfo.label}</span>
            </div>
          </div>
        </div>

        {/* 중앙 히어로: 기업명 + 사업자번호 + 업종 */}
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
              fontSize: `${titleFontSize}px`,
              fontWeight: 700,
              color: "#ffffff",
              letterSpacing: "-0.03em",
              lineHeight: 1.15,
            }}
          >
            {companyName}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "16px",
              flexWrap: "wrap",
            }}
          >
            {formattedBNo && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "6px 14px",
                  borderRadius: "8px",
                  background: "rgba(148, 163, 184, 0.14)",
                  border: "1px solid rgba(148, 163, 184, 0.28)",
                  color: "#cbd5e1",
                  fontSize: "22px",
                  fontWeight: 700,
                  letterSpacing: "0.04em",
                }}
              >
                {formattedBNo}
              </div>
            )}

            {displaySector && (
              <span
                style={{
                  fontSize: "23px",
                  fontWeight: 400,
                  color: "#94a3b8",
                }}
              >
                {displaySector}
              </span>
            )}
          </div>
        </div>

        {/* 하단 3대 실데이터 KPI 박스 */}
        <div
          style={{
            display: "flex",
            gap: "18px",
            width: "100%",
          }}
        >
          {[
            {
              label: salaryMetric.label,
              value: salaryMetric.value,
              sub: salaryMetric.sub,
              accent: "#60a5fa",
            },
            {
              label: "국민연금 가입자",
              value: empValue,
              sub: empSub,
              accent: "#34d399",
            },
            {
              label: thirdCard.label,
              value: thirdCard.value,
              sub: thirdCard.sub,
              accent: "#38bdf8",
            },
          ].map((card) => (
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
                  fontSize: card.value.length > 10 ? "28px" : "34px",
                  fontWeight: 700,
                  color:
                    card.value === "공시 확인 중"
                      ? "#cbd5e1"
                      : card.value === "비공개 설정"
                        ? "#94a3b8"
                        : card.accent,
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

        {/* 푸터 스트립 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(148, 163, 184, 0.2)",
            paddingTop: "18px",
          }}
        >
          <span style={{ fontSize: "18px", fontWeight: 400, color: "#94a3b8" }}>
            국세청 · 금융위 · 국민연금 · DART 공공데이터 실시간 통합 분석
          </span>
          <span style={{ fontSize: "20px", fontWeight: 700, color: "#60a5fa" }}>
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
