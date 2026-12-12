import { ImageResponse } from "next/og";
import { pool } from "@/lib/db";
import { validateBizrNo } from "@/lib/bizValidation";
import { getKoreanOgFonts } from "@/lib/ogFont";
import { parseComparePairSlug } from "@/lib/compareConfig";
import { estimateAnnualSalaryManwon, resolveMarketBoard } from "@/lib/directoryConfig";
import { formatBizNo, formatEokToKorean } from "@/lib/statFormatters";

export const runtime = "nodejs";
export const alt = "마음데이타 기업 1:1 스펙 비교 리포트";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 604800;

const OG_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000",
};
const NOT_FOUND_HEADERS = {
  "Cache-Control": "public, s-maxage=3600",
};

interface CompareOgRow {
  b_no: string;
  b_nm: string | null;
  market_board: string | null;
  listing_status: string | null;
  nps_sbscrb_nmps: number | string | null;
  nps_chrg_amt: number | string | null;
  fsc_avg_salary: number | string | null;
  latest_fin_year: number | string | null;
  latest_revenue: number | string | null;
}

interface CompareCardData {
  bNo: string;
  name: string;
  board: "KOSPI" | "KOSDAQ" | null;
  salaryManwon: number | null;
  salaryText: string;
  employees: number;
  employeesText: string;
  revenueEok: number | null;
  revenueText: string;
}

function truncateText(text: string, maxLen: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1)}…`;
}

function buildCompareCardData(bNo: string, row?: CompareOgRow): CompareCardData {
  const trimmedName = (row?.b_nm || "").trim();
  const name =
    trimmedName &&
    trimmedName !== "상호 정보 없음" &&
    trimmedName !== "상호 미등록 사업자" &&
    trimmedName !== "불러오는 중..." &&
    trimmedName !== "정보 조회 중..."
      ? truncateText(trimmedName, 16)
      : formatBizNo(bNo);

  const board =
    row?.market_board === "KOSPI" || row?.market_board === "KOSDAQ"
      ? row.market_board
      : resolveMarketBoard(row?.listing_status);

  const employees = row?.nps_sbscrb_nmps ? Number(row.nps_sbscrb_nmps) : 0;
  const validEmp = Number.isFinite(employees) && employees > 0 ? employees : 0;

  let salaryManwon: number | null = null;
  let salaryText = "공시 확인 중";
  const fscRaw = row?.fsc_avg_salary ? Number(row.fsc_avg_salary) : 0;
  if (Number.isFinite(fscRaw) && fscRaw > 0) {
    const m = fscRaw >= 100_000 ? Math.round(fscRaw / 10_000) : Math.round(fscRaw);
    if (m >= 1_000 && m <= 100_000) {
      salaryManwon = m;
      salaryText = `${m.toLocaleString("ko-KR")}만원`;
    }
  }
  if (salaryManwon === null) {
    const nps = estimateAnnualSalaryManwon(
      row?.nps_chrg_amt ? Number(row.nps_chrg_amt) : 0,
      validEmp
    );
    if (nps) {
      salaryManwon = nps.yearlyManwon;
      salaryText = nps.shortLabel;
    }
  }

  const revRaw =
    row?.latest_revenue !== null && row?.latest_revenue !== undefined
      ? Number(row.latest_revenue)
      : null;
  const revenueEok =
    revRaw !== null && Number.isFinite(revRaw) && revRaw > 0 ? revRaw : null;

  return {
    bNo,
    name,
    board,
    salaryManwon,
    salaryText,
    employees: validEmp,
    employeesText: validEmp > 0 ? `${validEmp.toLocaleString("ko-KR")}명` : "공시 확인 중",
    revenueEok,
    revenueText: revenueEok !== null ? formatEokToKorean(revenueEok) : "미공시",
  };
}

export default async function CompareOpenGraphImage({
  params,
}: {
  params: Promise<{ pair: string }>;
}) {
  const { pair } = await params;
  const parsed = parseComparePairSlug(pair);

  if (!parsed || !validateBizrNo(parsed.bNoA) || !validateBizrNo(parsed.bNoB)) {
    return new Response("Not Found", {
      status: 404,
      headers: NOT_FOUND_HEADERS,
    });
  }

  let rowA: CompareOgRow | undefined;
  let rowB: CompareOgRow | undefined;

  try {
    const res = await pool.query<CompareOgRow>(
      `SELECT
         b_no, b_nm, market_board, listing_status,
         nps_sbscrb_nmps, nps_chrg_amt, fsc_avg_salary,
         latest_fin_year, latest_revenue
       FROM public.businesses
       WHERE b_no = ANY($1::varchar[])
       LIMIT 2`,
      [[parsed.bNoA, parsed.bNoB]]
    );
    for (const r of res.rows) {
      if (String(r.b_no) === parsed.bNoA) rowA = r;
      if (String(r.b_no) === parsed.bNoB) rowB = r;
    }
  } catch (err) {
    console.warn("[compare/opengraph-image] DB query failed:", err);
    return new Response("Service Unavailable", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }

  if (!rowA || !rowB) {
    return new Response("Not Found", {
      status: 404,
      headers: NOT_FOUND_HEADERS,
    });
  }

  const cardA = buildCompareCardData(parsed.bNoA, rowA);
  const cardB = buildCompareCardData(parsed.bNoB, rowB);

  const salWinA =
    cardA.salaryManwon !== null &&
    cardB.salaryManwon !== null &&
    cardA.salaryManwon > cardB.salaryManwon;
  const salWinB =
    cardA.salaryManwon !== null &&
    cardB.salaryManwon !== null &&
    cardB.salaryManwon > cardA.salaryManwon;

  const empWinA = cardA.employees > 0 && cardB.employees > 0 && cardA.employees > cardB.employees;
  const empWinB = cardA.employees > 0 && cardB.employees > 0 && cardB.employees > cardA.employees;

  const revWinA =
    cardA.revenueEok !== null && cardB.revenueEok !== null && cardA.revenueEok > cardB.revenueEok;
  const revWinB =
    cardA.revenueEok !== null && cardB.revenueEok !== null && cardB.revenueEok > cardA.revenueEok;

  const fontText = [
    "마음데이타 · 1:1 기업 스펙 비교",
    "REAL-DATA VERSUS",
    cardA.name,
    cardB.name,
    cardA.board || "",
    cardB.board || "",
    formatBizNo(cardA.bNo),
    formatBizNo(cardB.bNo),
    "추정 평균연봉",
    "상시 임직원",
    "최근 결산매출",
    cardA.salaryText,
    cardB.salaryText,
    cardA.employeesText,
    cardB.employeesText,
    cardA.revenueText,
    cardB.revenueText,
    "국세청 · 국민연금 · DART 공공데이터 실데이터 비교",
    "maumdata.com/compare",
  ].join("");

  const fonts = await getKoreanOgFonts(fontText);

  const renderCompanyPanel = (
    data: CompareCardData,
    side: "A" | "B",
    wins: { sal: boolean; emp: boolean; rev: boolean }
  ) => {
    const isA = side === "A";
    const accent = isA ? "#60a5fa" : "#2dd4bf";
    const badgeBg = isA ? "rgba(59, 130, 246, 0.18)" : "rgba(20, 184, 166, 0.18)";
    const badgeBorder = isA ? "rgba(96, 165, 250, 0.45)" : "rgba(45, 212, 191, 0.45)";
    const nameSize = data.name.length <= 8 ? 38 : data.name.length <= 12 ? 32 : 26;

    const metrics = [
      { label: "추정 평균연봉", value: data.salaryText, win: wins.sal },
      { label: "상시 임직원", value: data.employeesText, win: wins.emp },
      { label: "최근 결산매출", value: data.revenueText, win: wins.rev },
    ];

    return (
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "28px 30px",
          borderRadius: "22px",
          background: "rgba(255, 255, 255, 0.055)",
          border: `1.5px solid ${badgeBorder}`,
          gap: "18px",
        }}
      >
        {/* 회사명 + 배지 */}
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
            <span
              style={{
                padding: "4px 12px",
                borderRadius: "999px",
                background: badgeBg,
                color: accent,
                fontSize: "16px",
                fontWeight: 700,
              }}
            >
              {isA ? "기업 A" : "기업 B"}
            </span>
            {data.board ? (
              <span style={{ fontSize: "16px", fontWeight: 700, color: "#94a3b8" }}>
                {data.board}
              </span>
            ) : (
              <span style={{ fontSize: "15px", fontWeight: 400, color: "#64748b" }}>
                {parsed ? formatBizNo(data.bNo) : ""}
              </span>
            )}
          </div>

          <div
            style={{
              fontSize: `${nameSize}px`,
              fontWeight: 700,
              color: "#ffffff",
              letterSpacing: "-0.025em",
              lineHeight: 1.2,
              marginTop: "4px",
            }}
          >
            {data.name}
          </div>
        </div>

        {/* 3대 비교 지표 */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {metrics.map((m) => (
            <div
              key={m.label}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "13px 16px",
                borderRadius: "12px",
                background: m.win ? badgeBg : "rgba(15, 23, 42, 0.55)",
                border: m.win
                  ? `1px solid ${badgeBorder}`
                  : "1px solid rgba(148, 163, 184, 0.16)",
              }}
            >
              <span style={{ fontSize: "17px", fontWeight: 400, color: "#94a3b8" }}>
                {m.label}
              </span>
              <span
                style={{
                  fontSize: "23px",
                  fontWeight: 700,
                  color: m.win ? accent : "#f1f5f9",
                }}
              >
                {m.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "linear-gradient(135deg, #091021 0%, #0f1b33 50%, #0c2233 100%)",
          color: "#f8fafc",
          padding: "40px 48px 36px 48px",
          fontFamily: '"Noto Sans KR", sans-serif',
          position: "relative",
        }}
      >
        {/* 상단 듀얼 포인트 바 */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: "8px",
            background: "linear-gradient(90deg, #3b82f6 0%, #6366f1 50%, #14b8a6 100%)",
          }}
        />

        {/* 헤더 */}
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
              gap: "10px",
              padding: "9px 18px",
              borderRadius: "999px",
              background: "rgba(59, 130, 246, 0.16)",
              border: "1px solid rgba(96, 165, 250, 0.35)",
            }}
          >
            <div
              style={{
                width: "10px",
                height: "10px",
                borderRadius: "999px",
                background: "#38bdf8",
              }}
            />
            <span style={{ fontSize: "19px", fontWeight: 700, color: "#e0f2fe" }}>
              마음데이타 · 1:1 기업 스펙 비교
            </span>
          </div>

          <div
            style={{
              display: "flex",
              padding: "8px 16px",
              borderRadius: "999px",
              background: "rgba(255, 255, 255, 0.08)",
              border: "1px solid rgba(148, 163, 184, 0.28)",
              fontSize: "17px",
              fontWeight: 700,
              color: "#cbd5e1",
              letterSpacing: "0.06em",
            }}
          >
            REAL-DATA VERSUS
          </div>
        </div>

        {/* 중앙 A vs B 대결 패널 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "20px",
            width: "100%",
            margin: "12px 0",
          }}
        >
          {renderCompanyPanel(cardA, "A", { sal: salWinA, emp: empWinA, rev: revWinA })}

          <div
            style={{
              width: "76px",
              height: "76px",
              borderRadius: "999px",
              background: "linear-gradient(135deg, #2563eb 0%, #0d9488 100%)",
              border: "4px solid #0f1b33",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "28px",
              fontWeight: 700,
              color: "#ffffff",
              flexShrink: 0,
            }}
          >
            VS
          </div>

          {renderCompanyPanel(cardB, "B", { sal: salWinB, emp: empWinB, rev: revWinB })}
        </div>

        {/* 푸터 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(148, 163, 184, 0.2)",
            paddingTop: "16px",
          }}
        >
          <span style={{ fontSize: "18px", fontWeight: 400, color: "#94a3b8" }}>
            국세청 · 국민연금 · DART 공공데이터 실데이터 비교
          </span>
          <span style={{ fontSize: "19px", fontWeight: 700, color: "#60a5fa" }}>
            maumdata.com/compare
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
