import React from "react";
import Link from "next/link";
import { getIndustryAnalysis, type IndustryAnalysisPreloaded } from "@/lib/db";
import { formatMoney } from "../utils/helpers";
import { BusinessData } from "../utils/dataLoader";
import {
  NPS_ANNUAL_CAP_MANWON,
  NPS_CONTRIBUTION_RATE_PCT,
  NPS_STANDARD_LABEL,
  estimateAnnualSalaryManwonFromNps,
} from "@/lib/npsConstants";

// 1. 예상 연봉/HR 지표 분석 컴포넌트
export function SalarySection({
  business,
  hideWhenEmpty = false,
}: {
  business: BusinessData;
  hideWhenEmpty?: boolean;
}) {
  if (!business.npsLinked || !business.npsSbscrbNmps || !business.npsChrgAmt) {
    if (hideWhenEmpty) return null;
    return (
      <div className="card" style={{ padding: "28px", textAlign: "center" }}>
        <span style={{ fontSize: "1.8rem", display: "block", marginBottom: "8px" }}>💳</span>
        <div style={{ fontWeight: 700, color: "var(--color-text-sub)", fontSize: "0.95rem", marginBottom: "6px" }}>
          국민연금 연봉 정보 미연동
        </div>
        <p style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", lineHeight: 1.5, margin: 0 }}>
          실시간 국민연금 사업장 연동 정보가 아직 수집되지 않았거나, 법인 통합신고·미가입 사업장입니다.
        </p>
      </div>
    );
  }

  const emps = business.npsSbscrbNmps;
  const chrgAmt = business.npsChrgAmt; // 당월 고지 보험료 총액
  const perPersonChrg = chrgAmt / emps;

  const salaryInfo = estimateAnnualSalaryManwonFromNps(chrgAmt, emps, 1);
  if (!salaryInfo) {
    if (hideWhenEmpty) return null;
    return null;
  }

  const formattedSalary = salaryInfo.isCapped
    ? `${NPS_ANNUAL_CAP_MANWON.toLocaleString("ko-KR")}만원 이상 (국민연금 상한액 도달)`
    : salaryInfo.isMinified
      ? "2,400만원 미만 (최저임금 수준)"
      : `${salaryInfo.yearlyManwon.toLocaleString("ko-KR")}만원`;

  const exits = business.lossSbscrbNmps || 0;
  const exitRate = ((exits / emps) * 100).toFixed(1);

  return (
    <div className="card" style={{ padding: "32px", display: "flex", flexDirection: "column", gap: "24px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
        <span style={{ fontSize: "1.2rem" }}>💳</span>
        <h2 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0 }}>
          예상 평균 연봉 및 고용 HR 지표
        </h2>
      </div>

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
        gap: "20px"
      }}>
        <div style={{
          backgroundColor: "var(--bg-color-main)",
          border: "1px solid var(--color-border)",
          borderRadius: "16px",
          padding: "20px",
          display: "flex",
          flexDirection: "column",
          gap: "8px"
        }}>
          <span style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", fontWeight: 700 }}>
            예상 평균 연봉 (국민연금 납부액 기준)
          </span>
          <div style={{ marginTop: "4px" }}>
            <span style={{ fontSize: "1.6rem", fontWeight: 900, color: "var(--color-primary)" }}>
              {formattedSalary}
            </span>
          </div>
          <span style={{ fontSize: "0.75rem", color: "var(--color-text-desc)", lineHeight: 1.4 }}>
            * 당월 국민연금 고지총액({Math.round(chrgAmt / 10000).toLocaleString()}만원)과 상시 가입자수({emps}명)의 {NPS_CONTRIBUTION_RATE_PCT}% 요율 역산 추정치입니다. ({NPS_STANDARD_LABEL})
          </span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "6px" }}>
            <a
              href="https://www.maumcalc.com/calculators/net-salary"
              target="_blank"
              rel="noopener"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "5px 10px",
                borderRadius: "8px",
                backgroundColor: "var(--color-primary-light)",
                color: "var(--color-primary)",
                fontSize: "0.75rem",
                fontWeight: 800,
                textDecoration: "none",
              }}
            >
              <span>🧮 월 실수령액 계산 (마음계산기)</span>
              <span>↗</span>
            </a>
            <a
              href="https://www.maumcalc.com/calculators/severance-pay"
              target="_blank"
              rel="noopener"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "5px 10px",
                borderRadius: "8px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-card)",
                color: "var(--color-text-sub)",
                fontSize: "0.75rem",
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              <span>💰 예상 퇴직금 계산</span>
              <span>↗</span>
            </a>
          </div>
        </div>

        <div style={{
          backgroundColor: "var(--bg-color-main)",
          border: "1px solid var(--color-border)",
          borderRadius: "16px",
          padding: "20px",
          display: "flex",
          flexDirection: "column",
          gap: "10px",
          justifyContent: "center"
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", color: "var(--color-text-sub)" }}>
            <span>상시 근로자수</span>
            <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>{emps.toLocaleString()}명</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", color: "var(--color-text-sub)" }}>
            <span>1인당 월평균 고지 보험료</span>
            <span style={{ fontWeight: 700, color: "var(--color-text-main)" }}>{Math.round(perPersonChrg).toLocaleString()}원</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", color: "var(--color-text-sub)" }}>
            <span>HR 안정성 등급</span>
            <span style={{
              fontWeight: 700,
              color: parseFloat(exitRate) > 10 ? "var(--color-danger-text)" : "var(--color-success-text)"
            }}>
              {parseFloat(exitRate) > 10 ? "인력 유출 주의" : "고용 안정 기업"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// 2. 동종 업종 분석 및 업계 순위 컴포넌트
export async function IndustrySection({
  bSector,
  bNo,
  employees = 0,
  latestFinanceYear = null,
  hasFinanceData = true,
  preloaded,
}: {
  bSector: string;
  bNo: string;
  employees?: number;
  latestFinanceYear?: number | null;
  hasFinanceData?: boolean;
  preloaded?: IndustryAnalysisPreloaded;
}) {
  const analysis = await getIndustryAnalysis(bSector, bNo, preloaded);
  
  if (analysis.totalCompanies === 0) {
    return null;
  }

  const hasCompanyMetric = Boolean(hasFinanceData || (employees && employees > 0));
  if (!hasCompanyMetric) {
    return null;
  }

  const getPositionText = (pct: number) => {
    if (pct >= 85) return "최상위";
    if (pct >= 55) return "상위";
    if (pct >= 30) return "중위";
    return "하위";
  };

  const getBarColor = (pct: number) => {
    if (pct >= 85) return "var(--color-primary)";
    if (pct >= 55) return "#3182f6";
    if (pct >= 30) return "#10b981";
    return "#718096";
  };

  const getMetricTextColor = (pct: number) => {
    if (pct >= 55) return "var(--color-info-text)";
    if (pct >= 30) return "var(--color-success-text)";
    return "var(--color-text-sub)";
  };

  const currentYear = new Date().getFullYear();
  const isStaleFinanceYear = Boolean(latestFinanceYear && currentYear - latestFinanceYear > 3);

  const metrics: Array<{ name: string; val: number; available: boolean; unavailableLabel?: string }> = [
    { name: "활동성 (매출 규모)", val: analysis.rankings.revenuePercentile, available: hasFinanceData, unavailableLabel: "미공시" },
    { name: "수익성 (영업이익률)", val: analysis.rankings.operatingMarginPercentile, available: hasFinanceData, unavailableLabel: "미공시" },
    { name: "안정성 (자본 대비 부채)", val: analysis.rankings.debtRatioPercentile, available: hasFinanceData, unavailableLabel: "미공시" },
    { name: "규모 (고용인원)", val: analysis.rankings.employeePercentile, available: employees > 0, unavailableLabel: "미연동" },
  ];

  return (
    <div className="card" style={{ padding: "32px", display: "flex", flexDirection: "column", gap: "28px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <span style={{ fontSize: "1.2rem" }}>🏢</span>
          <h2 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0 }}>
            동종 업종 분석 및 업계 순위
          </h2>
        </div>
        {latestFinanceYear ? (
          <span
            style={
              isStaleFinanceYear
                ? {
                    backgroundColor: "var(--color-warning-bg)",
                    color: "var(--color-warning-text)",
                    fontSize: "0.8rem",
                    fontWeight: 700,
                    padding: "4px 12px",
                    borderRadius: "30px",
                    border: "1px solid var(--color-warning-border)",
                  }
                : {
                    backgroundColor: "var(--color-info-bg)",
                    color: "var(--color-info-text)",
                    fontSize: "0.8rem",
                    fontWeight: 700,
                    padding: "4px 12px",
                    borderRadius: "30px",
                    border: "1px solid var(--color-info-border)",
                  }
            }
          >
            {isStaleFinanceYear
              ? `과거 공시 기준 (${latestFinanceYear}년 결산)`
              : `기준 연도: ${latestFinanceYear}년 결산`}
          </span>
        ) : (
          <span style={{
            backgroundColor: "var(--bg-color-main)",
            color: "var(--color-text-desc)",
            fontSize: "0.8rem",
            fontWeight: 700,
            padding: "4px 12px",
            borderRadius: "30px",
            border: "1px solid var(--color-border)"
          }}>
            DB 등록 업종 통계 기준
          </span>
        )}
      </div>

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))",
        gap: "32px"
      }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <h3 style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--color-text-sub)", margin: 0 }}>
            📊 동종 업종 내 상대적 위치 (백분위)
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            {metrics.map((m) => (
              <div key={m.name} style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", fontWeight: 700 }}>
                  <span style={{ color: "var(--color-text-sub)" }}>{m.name}</span>
                  {m.available ? (
                    <span style={{ color: getMetricTextColor(m.val) }}>
                      {getPositionText(m.val)} (상위 {Math.max(1, 100 - m.val)}%)
                    </span>
                  ) : (
                    <span style={{ color: "var(--color-text-desc)" }}>
                      {m.unavailableLabel || "미연동"}
                    </span>
                  )}
                </div>
                <div style={{
                  width: "100%",
                  height: "10px",
                  backgroundColor: "var(--color-border)",
                  borderRadius: "5px",
                  overflow: "hidden"
                }}>
                  {m.available && (
                    <div style={{
                      width: `${m.val}%`,
                      height: "100%",
                      backgroundColor: getBarColor(m.val),
                      borderRadius: "5px",
                      boxShadow: `0 0 8px ${getBarColor(m.val)}55`
                    }} />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          {analysis.leaders.length > 0 && (
            <div>
              <h3 style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--color-text-sub)", margin: "0 0 14px 0" }}>
                🏆 {analysis.groupTitle || bSector} 매출액 순위
              </h3>
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {analysis.leaders.map((l, index) => (
                  <Link
                    key={l.b_no}
                    href={`/biz/${l.b_no}`}
                    prefetch={false}
                    className="related-card"
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "10px 14px",
                      backgroundColor: l.b_no === bNo ? "rgba(49, 130, 246, 0.08)" : "var(--bg-color-main)",
                      border: l.b_no === bNo ? "1px solid rgba(49, 130, 246, 0.3)" : "1px solid var(--color-border)",
                      borderRadius: "12px",
                      fontSize: "0.85rem",
                      textDecoration: "none",
                      color: "inherit",
                      transition: "var(--transition-smooth)"
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <span style={{
                        fontWeight: 900,
                        color: index === 0 ? "var(--color-warning-text)" : index === 1 ? "var(--color-text-sub)" : "var(--color-text-desc)"
                      }}>
                        {index + 1}위
                      </span>
                      <strong style={{ color: "var(--color-text-main)", fontWeight: 700 }}>{l.b_nm}</strong>
                    </div>
                    <span style={{ color: "var(--color-text-desc)" }}>
                      {l.revenue >= 10000
                        ? `${(l.revenue / 10000).toFixed(1)}조`
                        : `${l.revenue.toLocaleString()}억 원`}
                    </span>
                  </Link>
                ))}
                {analysis.myRankItem && (
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "10px 14px",
                      backgroundColor: "rgba(49, 130, 246, 0.08)",
                      border: "1px solid rgba(49, 130, 246, 0.35)",
                      borderRadius: "12px",
                      fontSize: "0.85rem",
                      marginTop: "2px"
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <span style={{ fontWeight: 900, color: "var(--color-primary)" }}>
                        {analysis.myRankItem.rank}위
                      </span>
                      <strong style={{ color: "var(--color-text-main)", fontWeight: 700 }}>
                        {analysis.myRankItem.b_nm} (현재 조회 기업)
                      </strong>
                    </div>
                    <span style={{ color: "var(--color-primary)", fontWeight: 700 }}>
                      {analysis.myRankItem.revenue >= 10000
                        ? `${(analysis.myRankItem.revenue / 10000).toFixed(1)}조`
                        : `${analysis.myRankItem.revenue.toLocaleString()}억 원`}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div>
            <h3 style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--color-text-sub)", margin: "0 0 12px 0" }}>
              ⚠️ 산업별 거시 위험 통계
            </h3>
            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, 1fr)",
              gap: "12px"
            }}>
              <div style={{
                backgroundColor: "var(--bg-color-main)",
                border: "1px solid var(--color-border)",
                borderRadius: "12px",
                padding: "14px",
                textAlign: "center"
              }}>
                <span style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", fontWeight: 600, display: "block", marginBottom: "4px" }}>
                  업종 평균 폐업률
                </span>
                <span style={{ fontSize: "1.3rem", fontWeight: 900, color: analysis.closeRate > 5 ? "var(--color-danger-text)" : "var(--color-success-text)" }}>
                  {analysis.closeRate}%
                </span>
              </div>
              <div style={{
                backgroundColor: "var(--bg-color-main)",
                border: "1px solid var(--color-border)",
                borderRadius: "12px",
                padding: "14px",
                textAlign: "center"
              }}>
                <span style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", fontWeight: 600, display: "block", marginBottom: "4px" }}>
                  업종 등록 기업수
                </span>
                <span style={{ fontSize: "1.3rem", fontWeight: 900, color: "var(--color-text-main)" }}>
                  {analysis.totalCompanies.toLocaleString("ko-KR")}개사
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// 3. 차트 1 (매출액/영업이익 추이) 렌더링 헬퍼 컴포넌트
function DualChart({ history }: { history: BusinessData["history"] }) {
  if (!history || history.length === 0) return null;
  const chartWidth = 340;
  const height = 156;
  const padX = 38;
  const padTop = 30;
  const padBottom = 34;

  const revenues = history.map((d) => d.revenue);
  const incomes = history.map((d) => d.operatingIncome);
  const rawMax = Math.max(...revenues, ...incomes, 0);
  const maxVal = rawMax > 0 ? rawMax * 1.15 : 10;
  const minVal = Math.min(...revenues, ...incomes, 0) * 1.15;
  const valRange = maxVal === minVal ? 10 : maxVal - minVal;

  const getX = (index: number) =>
    history.length === 1
      ? chartWidth / 2
      : padX + (index * (chartWidth - 2 * padX)) / (history.length - 1);

  const revenuePoints = history.map((d, index) => {
    const x = getX(index);
    const y = height - padBottom - ((d.revenue - minVal) / valRange) * (height - padTop - padBottom);
    return { x, y, val: d.revenue, year: d.year };
  });

  const incomePoints = history.map((d, index) => {
    const x = getX(index);
    const y = height - padBottom - ((d.operatingIncome - minVal) / valRange) * (height - padTop - padBottom);
    return { x, y, val: d.operatingIncome };
  });

  const revenueLine = revenuePoints.map((p) => `${p.x},${p.y}`).join(" ");
  const incomeLine = incomePoints.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <svg width="100%" height="100%" viewBox={`0 0 ${chartWidth} ${height}`} style={{ overflow: "visible" }}>
      <line x1={padX} y1={padTop} x2={chartWidth - padX} y2={padTop} stroke="var(--color-border)" strokeWidth="0.5" strokeDasharray="2 2" />
      <line x1={padX} y1={(padTop + height - padBottom) / 2} x2={chartWidth - padX} y2={(padTop + height - padBottom) / 2} stroke="var(--color-border)" strokeWidth="0.5" strokeDasharray="2 2" />
      <line x1={padX} y1={height - padBottom} x2={chartWidth - padX} y2={height - padBottom} stroke="var(--color-border)" strokeWidth="1" />

      {/* 매출액 선 (Blue) */}
      {history.length > 1 && (
        <polyline fill="none" stroke="var(--color-primary)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={revenueLine} />
      )}
      {/* 영업이익 선 (Purple) */}
      {history.length > 1 && (
        <polyline fill="none" stroke="#a855f7" strokeWidth="2" strokeDasharray="3 3" strokeLinecap="round" strokeLinejoin="round" points={incomeLine} />
      )}

      {/* 매출액 포인트 */}
      {revenuePoints.map((p, i) => (
        <g key={`rev-${i}`}>
          <circle cx={p.x} cy={p.y} r="4.5" fill="var(--color-primary)" stroke="var(--bg-color-card)" strokeWidth="1.5" />
          <text x={p.x} y={p.y - 8} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="var(--color-text-main)">
            {formatMoney(p.val)}
          </text>
          <text x={p.x} y={height - 6} textAnchor="middle" fontSize="9" fontWeight="600" fill="var(--color-text-desc)">
            {p.year}년
          </text>
        </g>
      ))}

      {/* 영업이익 포인트 */}
      {incomePoints.map((p, i) => {
        const revY = revenuePoints[i]?.y ?? -999;
        const tooCloseToRev = Math.abs(p.y - revY) < 20;
        const labelY = tooCloseToRev
          ? Math.min(height - padBottom + 4, p.y + 13)
          : Math.max(padTop - 8, p.y - 7);
        return (
          <g key={`inc-${i}`}>
            <circle cx={p.x} cy={p.y} r="3.5" fill="#a855f7" stroke="var(--bg-color-card)" strokeWidth="1" />
            <text x={p.x} y={labelY} textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#a855f7">
              {formatMoney(p.val)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// 4. 재무/고용 요약 분석 인사이트 대시보드 컴포넌트
export function InsightSection({ business }: { business: BusinessData }) {
  const hasHistory = Boolean(business.history && business.history.length > 0);
  const hasNps = Boolean(business.npsLinked && (business.npsSbscrbNmps || 0) > 0);
  if (!hasHistory && !hasNps) {
    return null;
  }

  const latestFinance = hasHistory
    ? business.history[business.history.length - 1]
    : null;
    
  const isCapitalImpaired = Boolean(latestFinance && latestFinance.totalEquity <= 0);
  const debtRatio = latestFinance && latestFinance.totalEquity > 0
    ? Math.round((latestFinance.totalLiabilities / latestFinance.totalEquity) * 100)
    : null;
    
  const operatingMarginNum = latestFinance && latestFinance.revenue > 0
    ? (latestFinance.operatingIncome / latestFinance.revenue) * 100
    : 0;
  const operatingMargin = latestFinance && latestFinance.revenue > 0
    ? operatingMarginNum.toFixed(1)
    : "0.0";
  const isOperatingLoss = Boolean(
    latestFinance && (latestFinance.operatingIncome < 0 || operatingMarginNum < 0)
  );

  return (
    <div className="card" style={{ padding: "32px" }}>
      <h2 style={{ fontSize: "1.3rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "8px" }}>
        {business.history && business.history.length > 0 ? "📊 마음데이타 분석 인사이트" : "📊 마음데이타 고용 분석 인사이트"}
      </h2>
      <p style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", marginBottom: "28px" }}>
        {business.history && business.history.length > 0 
          ? "수집된 재무 및 고용 데이터를 바탕으로 분석된 핵심 트렌드입니다." 
          : "실시간 고용 데이터를 바탕으로 분석된 기업의 고용 트렌드입니다."}
      </p>

      {business.history && business.history.length > 0 ? (
        <>
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))",
            gap: "32px",
            marginBottom: "32px",
            alignItems: "stretch"
          }}>
            {/* 차트 1: 매출액 & 영업이익 꺾은선 차트 */}
            <div style={{ display: "flex", flexDirection: "column", gap: "16px", height: "100%" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span style={{ fontWeight: 700, color: "var(--color-text-sub)", fontSize: "0.95rem" }}>
                  연간 매출액 & 영업이익 추이
                </span>
                <span style={{ color: "var(--color-primary)", fontWeight: 800, fontSize: "0.95rem" }}>
                  재무 종합 분석
                </span>
              </div>
              <div style={{
                flex: 1,
                minHeight: "160px",
                backgroundColor: "var(--bg-color-main)",
                borderRadius: "14px",
                padding: "20px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                border: "1px solid var(--color-border)",
                boxSizing: "border-box"
              }}>
                <DualChart history={business.history} />
              </div>
              <div style={{ display: "flex", gap: "12px", justifyContent: "center", fontSize: "0.8rem" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                  <span style={{ display: "inline-block", width: "10px", height: "3px", backgroundColor: "var(--color-primary)" }}></span>
                  <span style={{ color: "var(--color-text-sub)", fontWeight: 600 }}>매출액</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                  <span style={{ display: "inline-block", width: "10px", height: "3px", borderTop: "2px dashed #a855f7" }}></span>
                  <span style={{ color: "var(--color-text-sub)", fontWeight: 600 }}>영업이익</span>
                </div>
              </div>
            </div>

            {/* 차트 2: HR 고용 건전성 및 퇴사율 */}
            <div style={{ display: "flex", flexDirection: "column", gap: "16px", height: "100%" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "8px" }}>
                <span style={{ fontWeight: 700, color: "var(--color-text-sub)", fontSize: "0.95rem", whiteSpace: "nowrap" }}>
                  초정밀 HR 고용 건전성 분석
                </span>
              </div>
              <div style={{
                flex: 1,
                minHeight: "160px",
                backgroundColor: "var(--bg-color-main)",
                borderRadius: "14px",
                padding: "20px",
                display: "flex",
                flexDirection: "column",
                gap: "14px",
                border: "1px solid var(--color-border)",
                boxSizing: "border-box",
                justifyContent: "center"
              }}>
                {(() => {
                  if (!business.npsLinked || !business.npsSbscrbNmps) {
                    return (
                      <div style={{ textAlign: "center", color: "var(--color-text-desc)", fontSize: "0.85rem", lineHeight: 1.5, padding: "20px 8px" }}>
                        실시간 국민연금 사업장 연동 정보가 아직 수집되지 않았거나, 법인 통합신고·미가입 사업장입니다.
                      </div>
                    );
                  }

                  const emps = business.npsSbscrbNmps;
                  const hires = business.newAcqsNmps || 0;
                  const exits = business.lossSbscrbNmps || 0;

                  const hireRate = parseFloat(((hires / emps) * 100).toFixed(1));
                  const exitRate = parseFloat(((exits / emps) * 100).toFixed(1));

                  let alertBadge = "✅ 고용 안정 상태";
                  let alertColor = "var(--color-success-text)";
                  let alertBg = "var(--color-success-bg)";
                  let alertBorder = "var(--color-success-border)";

                  if (exitRate > 15 && exits > hires) {
                    alertBadge = "⚠️ 인력 급격 유출 경보";
                    alertColor = "var(--color-danger-text)";
                    alertBg = "var(--color-danger-bg)";
                    alertBorder = "var(--color-danger-border)";
                  } else if (exitRate > 8 && exits > hires) {
                    alertBadge = "🚨 인력 유출 주의";
                    alertColor = "var(--color-warning-text)";
                    alertBg = "var(--color-warning-bg)";
                    alertBorder = "var(--color-warning-border)";
                  } else if (hireRate > 15 && hires > exits) {
                    alertBadge = "🚀 인력 급성장 중";
                    alertColor = "var(--color-info-text)";
                    alertBg = "var(--color-info-bg)";
                    alertBorder = "var(--color-info-border)";
                  }

                  let stabilityScore = 85;
                  stabilityScore -= Math.round(exitRate * 2);
                  stabilityScore += Math.round(hireRate * 0.5);
                  if (hires < emps * 0.05 && exits < emps * 0.05) {
                    stabilityScore += 5;
                  }
                  stabilityScore = Math.max(10, Math.min(100, stabilityScore));

                  return (
                    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                        <span style={{
                          backgroundColor: alertBg,
                          color: alertColor,
                          border: `1px solid ${alertBorder}`,
                          padding: "4px 12px",
                          borderRadius: "30px",
                          fontSize: "0.78rem",
                          fontWeight: 800
                        }}>
                          {alertBadge}
                        </span>
                        <div style={{ textAlign: "right" }}>
                          <span style={{ fontSize: "0.78rem", color: "var(--color-text-sub)", fontWeight: 700, marginRight: "6px" }}>성장 안정도</span>
                          <span style={{ fontSize: "1.2rem", fontWeight: 800, color: alertColor }}>
                            {stabilityScore}점
                          </span>
                        </div>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "4px 12px", fontSize: "0.8rem", color: "var(--color-text-sub)", fontWeight: 700 }}>
                          <span style={{ display: "inline-flex", alignItems: "center", whiteSpace: "nowrap" }}>당월 입사율: {hireRate}% (+{hires.toLocaleString("ko-KR")}명)</span>
                          <span style={{ display: "inline-flex", alignItems: "center", whiteSpace: "nowrap" }}>당월 퇴사율: {exitRate}% (-{exits.toLocaleString("ko-KR")}명)</span>
                        </div>
                        
                        <div style={{ display: "flex", height: "8px", borderRadius: "4px", overflow: "hidden", backgroundColor: "var(--color-border)" }}>
                          <div style={{ width: `${Math.min(100, hireRate * 2)}%`, backgroundColor: "#3182f6", boxShadow: "0 0 8px #3182f6aa" }} />
                          <div style={{ flex: 1, backgroundColor: "transparent" }} />
                          <div style={{ width: `${Math.min(100, exitRate * 2)}%`, backgroundColor: "#ef4444", boxShadow: "0 0 8px #ef4444aa" }} />
                        </div>
                      </div>

                      <div style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", lineHeight: 1.4, textAlign: "center" }}>
                        전체 가입 상시 근로자 <strong>{emps.toLocaleString()}명</strong> 기준 당월 유출입 추이 분석
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>

          {/* 평가지표 카드 */}
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
            gap: "16px",
            marginBottom: "32px"
          }}>
            {business.credit_rating && business.credit_rating !== "-" && (
              <div style={{
                backgroundColor: "var(--bg-color-main)",
                padding: "16px 20px",
                borderRadius: "14px",
                border: "1px solid var(--color-border)",
                textAlign: "center"
              }}>
                <div style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", fontWeight: 700, marginBottom: "4px" }}>
                  안정성 신용 등급
                </div>
                <div style={{ fontSize: "1.6rem", fontWeight: 800, color: "var(--color-primary)" }}>
                  {business.credit_rating}
                </div>
              </div>
            )}

            {business.industry_rank && business.industry_rank !== "-" && (
              <div style={{
                backgroundColor: "var(--bg-color-main)",
                padding: "16px 20px",
                borderRadius: "14px",
                border: "1px solid var(--color-border)",
                textAlign: "center"
              }}>
                <div style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", fontWeight: 700, marginBottom: "4px" }}>
                  동종 업종 내 위치
                </div>
                <div style={{ fontSize: "1.6rem", fontWeight: 800, color: "var(--color-text-main)" }}>
                  {business.industry_rank}
                </div>
              </div>
            )}

            <div style={{
              backgroundColor: "var(--bg-color-main)",
              padding: "16px 20px",
              borderRadius: "14px",
              border: "1px solid var(--color-border)",
              textAlign: "center"
            }}>
              <div style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", fontWeight: 700, marginBottom: "4px" }}>
                부채비율 (건전성)
              </div>
              <div style={{
                fontSize: isCapitalImpaired ? "1.35rem" : "1.6rem",
                fontWeight: 800,
                color: isCapitalImpaired
                  ? "var(--color-danger-text)"
                  : debtRatio !== null && debtRatio > 150
                    ? "var(--color-danger-text)"
                    : "var(--color-success-text)"
              }}>
                {isCapitalImpaired ? "완전자본잠식" : debtRatio !== null ? `${debtRatio}%` : "-"}
              </div>
            </div>

            <div style={{
              backgroundColor: "var(--bg-color-main)",
              padding: "16px 20px",
              borderRadius: "14px",
              border: "1px solid var(--color-border)",
              textAlign: "center"
            }}>
              <div style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", fontWeight: 700, marginBottom: "4px" }}>
                최근 영업이익률
              </div>
              <div style={{
                fontSize: "1.6rem",
                fontWeight: 800,
                color: isOperatingLoss ? "var(--color-danger-text)" : "var(--color-info-text)"
              }}>
                {operatingMargin}%
              </div>
            </div>
          </div>
        </>
      ) : (
        // 2. 비외감 기업 (공시 비대상)용 간략 HR UI
        <div style={{ marginBottom: "24px" }}>
          {business.npsLinked && business.npsSbscrbNmps ? (
            (() => {
              const emps = business.npsSbscrbNmps;
              const hires = business.newAcqsNmps || 0;
              const exits = business.lossSbscrbNmps || 0;

              const hireRate = parseFloat(((hires / emps) * 100).toFixed(1));
              const exitRate = parseFloat(((exits / emps) * 100).toFixed(1));

              let alertBadge = "✅ 고용 안정 상태";
              let alertColor = "var(--color-success-text)";
              let alertBg = "var(--color-success-bg)";
              let alertBorder = "var(--color-success-border)";

              if (exitRate > 15 && exits > hires) {
                alertBadge = "⚠️ 인력 급격 유출";
                alertColor = "var(--color-danger-text)";
                alertBg = "var(--color-danger-bg)";
                alertBorder = "var(--color-danger-border)";
              } else if (exitRate > 8 && exits > hires) {
                alertBadge = "🚨 인력 유출 주의";
                alertColor = "var(--color-warning-text)";
                alertBg = "var(--color-warning-bg)";
                alertBorder = "var(--color-warning-border)";
              } else if (hireRate > 15 && hires > exits) {
                alertBadge = "🚀 인력 급성장 중";
                alertColor = "var(--color-info-text)";
                alertBg = "var(--color-info-bg)";
                alertBorder = "var(--color-info-border)";
              }

              let stabilityScore = 85;
              stabilityScore -= Math.round(exitRate * 2);
              stabilityScore += Math.round(hireRate * 0.5);
              stabilityScore = Math.max(10, Math.min(100, stabilityScore));

              return (
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))",
                  gap: "16px",
                  backgroundColor: "var(--bg-color-main)",
                  border: "1px solid var(--color-border)",
                  borderRadius: "16px",
                  padding: "20px",
                  boxShadow: "var(--shadow-sm)"
                }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px", justifyContent: "center", border: "1px solid var(--color-border)", borderRadius: "12px", padding: "12px 14px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                      <span style={{ fontSize: "0.85rem", color: "var(--color-text-sub)", fontWeight: 700 }}>실시간 국민연금 고용 지표</span>
                      <span style={{
                        backgroundColor: alertBg,
                        color: alertColor,
                        border: `1px solid ${alertBorder}`,
                        padding: "2px 8px",
                        borderRadius: "30px",
                        fontSize: "0.72rem",
                        fontWeight: 800
                      }}>
                        {alertBadge}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: "20px", marginTop: "8px", alignItems: "baseline", flexWrap: "wrap" }}>
                      <div>
                        <span style={{ fontSize: "2.1rem", fontWeight: 900, color: "var(--color-text-main)" }}>
                          {emps.toLocaleString()}
                        </span>
                        <span style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", fontWeight: 700, marginLeft: "4px" }}>명</span>
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 10px", fontSize: "0.8rem", color: "var(--color-text-sub)", fontWeight: 600 }}>
                        <span style={{ whiteSpace: "nowrap" }}>당월 입사 <span style={{ color: "var(--color-info-text)", fontWeight: 700 }}>+{hires.toLocaleString("ko-KR")}명</span></span>
                        <span style={{ color: "var(--color-border)" }}>|</span>
                        <span style={{ whiteSpace: "nowrap" }}>퇴사 <span style={{ color: "var(--color-danger-text)", fontWeight: 700 }}>-{exits.toLocaleString("ko-KR")}명</span></span>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "10px", border: "1px solid var(--color-border)", borderRadius: "12px", padding: "12px 14px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                      <span style={{ fontSize: "0.85rem", color: "var(--color-text-sub)", fontWeight: 700 }}>고용 성장 안정도</span>
                      <span style={{ fontSize: "1.4rem", fontWeight: 900, color: alertColor }}>{stabilityScore} 점</span>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "4px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", color: "var(--color-text-desc)" }}>
                        <span>입사율: {hireRate}%</span>
                        <span>퇴사율: {exitRate}%</span>
                      </div>
                      <div style={{ display: "flex", height: "6px", borderRadius: "3px", overflow: "hidden", backgroundColor: "var(--color-border)" }}>
                        <div style={{ width: `${Math.min(100, hireRate * 2)}%`, backgroundColor: "#3182f6" }} />
                        <div style={{ flex: 1, backgroundColor: "transparent" }} />
                        <div style={{ width: `${Math.min(100, exitRate * 2)}%`, backgroundColor: "#ef4444" }} />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()
          ) : (
            <div style={{
              width: "100%",
              padding: "24px",
              borderRadius: "14px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-main)",
              textAlign: "center",
              color: "var(--color-text-desc)",
              fontSize: "0.9rem"
            }}>
              실시간 국민연금 사업장 연동 정보가 아직 수집되지 않았거나, 법인 통합신고·미가입 사업장입니다.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// 5. 3개년 주요 재무제표 요약 테이블 컴포넌트
export function FinancialTableSection({
  business,
  hideWhenEmpty = false,
}: {
  business: BusinessData;
  hideWhenEmpty?: boolean;
}) {
  const hasHistory = Boolean(business.history && business.history.length > 0);
  if (!hasHistory && hideWhenEmpty) {
    return null;
  }

  const latestYear = hasHistory
    ? business.history[business.history.length - 1]?.year
    : null;
  const isStaleYear = Boolean(
    latestYear && new Date().getFullYear() - latestYear > 3
  );

  return (
    <div style={{ marginTop: "24px" }}>
      {hasHistory ? (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "8px" }}>
            <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
              <h2 style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0 }}>
                📋 3개년 주요 재무 상태표 &amp; 손익계산서 요약
              </h2>
              {latestYear && (
                <span
                  style={
                    isStaleYear
                      ? {
                          backgroundColor: "var(--color-warning-bg)",
                          color: "var(--color-warning-text)",
                          fontSize: "0.76rem",
                          fontWeight: 700,
                          padding: "3px 10px",
                          borderRadius: "20px",
                          border: "1px solid var(--color-warning-border)",
                        }
                      : {
                          backgroundColor: "var(--color-info-bg)",
                          color: "var(--color-info-text)",
                          fontSize: "0.76rem",
                          fontWeight: 700,
                          padding: "3px 10px",
                          borderRadius: "20px",
                          border: "1px solid var(--color-info-border)",
                        }
                  }
                >
                  {isStaleYear
                    ? `과거 공시 기준 (${latestYear}년 결산)`
                    : `기준 연도: ${latestYear}년 결산`}
                </span>
              )}
            </div>
            {business.is_audited && business.dart_code && (
              <a
                href="#dart-disclosures-section"
                style={{
                  fontSize: "0.8rem",
                  color: "var(--color-primary)",
                  fontWeight: 700,
                  backgroundColor: "var(--color-primary-light)",
                  padding: "6px 12px",
                  borderRadius: "8px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px"
                }}
              >
                🏛️ 금융감독원 DART 공시 원본 보기 ➔
              </a>
            )}
          </div>
          <div style={{ width: "100%", overflowX: "auto", WebkitOverflowScrolling: "touch", border: "1px solid var(--color-border)", borderRadius: "14px" }}>
            <table style={{
              width: "100%",
              minWidth: "500px",
              borderCollapse: "collapse",
              textAlign: "right",
              fontSize: "0.9rem",
              backgroundColor: "var(--bg-color-card)"
            }}>
              <thead>
                <tr style={{ backgroundColor: "var(--bg-color-main)", borderBottom: "1px solid var(--color-border)" }}>
                  <th style={{ padding: "14px 16px", textAlign: "left", color: "var(--color-text-sub)", fontWeight: 700 }}>계정과목 (금액)</th>
                  {business.history.map((h, i) => (
                    <th key={i} style={{ padding: "14px 16px", color: "var(--color-text-sub)", fontWeight: 700 }}>{h.year}년</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr style={{ borderBottom: "1px solid var(--color-border)" }}>
                  <td style={{ padding: "12px 16px", textAlign: "left", fontWeight: 600 }}>자산 총계</td>
                  {business.history.map((h, i) => (
                    <td key={i} style={{ padding: "12px 16px", color: "var(--color-text-main)", fontWeight: 600 }}>{formatMoney(h.totalAssets)}</td>
                  ))}
                </tr>
                <tr style={{ borderBottom: "1px solid var(--color-border)" }}>
                  <td style={{ padding: "12px 16px", textAlign: "left", color: "var(--color-text-sub)" }}>부채 총계</td>
                  {business.history.map((h, i) => (
                    <td key={i} style={{ padding: "12px 16px", color: "var(--color-text-sub)" }}>{formatMoney(h.totalLiabilities)}</td>
                  ))}
                </tr>
                <tr style={{ borderBottom: "1px solid var(--color-border)" }}>
                  <td style={{ padding: "12px 16px", textAlign: "left", color: "var(--color-text-sub)" }}>자본 총계</td>
                  {business.history.map((h, i) => (
                    <td key={i} style={{ padding: "12px 16px", color: h.totalEquity <= 0 ? "var(--color-danger-text)" : "var(--color-text-sub)", fontWeight: h.totalEquity <= 0 ? 600 : 400 }}>{formatMoney(h.totalEquity)}</td>
                  ))}
                </tr>
                <tr style={{ borderBottom: "1px solid var(--color-border)", backgroundColor: "rgba(49, 130, 246, 0.02)" }}>
                  <td style={{ padding: "12px 16px", textAlign: "left", fontWeight: 600, color: "var(--color-info-text)" }}>매출액 (영업수익)</td>
                  {business.history.map((h, i) => (
                    <td key={i} style={{ padding: "12px 16px", fontWeight: 700, color: "var(--color-info-text)" }}>
                      {formatMoney(h.revenue)}
                    </td>
                  ))}
                </tr>
                <tr style={{ borderBottom: "1px solid var(--color-border)" }}>
                  <td style={{ padding: "12px 16px", textAlign: "left", fontWeight: 600 }}>영업이익</td>
                  {business.history.map((h, i) => (
                    <td key={i} style={{ padding: "12px 16px", color: h.operatingIncome >= 0 ? "var(--color-success-text)" : "var(--color-danger-text)", fontWeight: 600 }}>
                      {formatMoney(h.operatingIncome)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td style={{ padding: "12px 16px", textAlign: "left", color: "var(--color-text-sub)" }}>당기순이익</td>
                  {business.history.map((h, i) => (
                    <td key={i} style={{ padding: "12px 16px", color: h.netIncome >= 0 ? "var(--color-text-main)" : "var(--color-danger-text)" }}>
                      {formatMoney(h.netIncome)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div style={{
          padding: "24px",
          borderRadius: "14px",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-main)",
          textAlign: "center"
        }}>
          <span style={{ fontSize: "1.8rem", display: "block", marginBottom: "8px" }}>🏛️</span>
          <div style={{ fontWeight: 700, color: "var(--color-text-sub)", fontSize: "0.95rem", marginBottom: "6px" }}>
            공식 재무제표 공시 미제공
          </div>
          <p style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", lineHeight: 1.5, margin: 0 }}>
            금융감독원 DART 및 금융위원회 재무제표 공시 데이터가 아직 수집되지 않았거나 외부감사 공시 비대상 사업장입니다. 인위적인 매출·신용도 추정을 배제하고 검증된 계속사업 상태 정보 및 공공데이터 지표만 제공합니다.
          </p>
        </div>
      )}
    </div>
  );
}
