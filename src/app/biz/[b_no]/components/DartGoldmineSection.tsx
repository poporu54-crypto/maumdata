import React from "react";
import Link from "next/link";
import type {
  BusinessDartProfile,
  DartFinancialIndexItem,
} from "@/lib/dartGoldmine";

interface DartGoldmineSectionProps {
  profile: BusinessDartProfile | null;
  companyName: string;
}

function formatWonCompact(won: number | null | undefined): string {
  if (won === null || won === undefined || !Number.isFinite(won) || won === 0) return "-";
  const neg = won < 0;
  const abs = Math.abs(won);
  const prefix = neg ? "-" : "";

  if (abs >= 1_000_000_000_000) {
    const jo = abs / 1_000_000_000_000;
    return `${prefix}${jo >= 100 ? Math.round(jo).toLocaleString("ko-KR") : jo.toFixed(1)}조원`;
  }
  if (abs >= 100_000_000) {
    const eok = Math.floor(abs / 100_000_000);
    const man = Math.round((abs % 100_000_000) / 10_000);
    if (eok >= 100 || man === 0) {
      return `${prefix}${Math.round(abs / 100_000_000).toLocaleString("ko-KR")}억원`;
    }
    return `${prefix}${eok.toLocaleString("ko-KR")}억 ${man.toLocaleString("ko-KR")}만원`;
  }
  if (abs >= 10_000) {
    return `${prefix}${Math.round(abs / 10_000).toLocaleString("ko-KR")}만원`;
  }
  return `${prefix}${Math.round(abs).toLocaleString("ko-KR")}원`;
}

function formatMillionWonCompact(million: number | null | undefined): string {
  if (million === null || million === undefined || !Number.isFinite(million) || million === 0) {
    return "-";
  }
  return formatWonCompact(million * 1_000_000);
}

function formatSharesCompact(shares: number): string {
  if (!Number.isFinite(shares) || shares <= 0) return "-";
  if (shares >= 100_000_000) {
    return `${(shares / 100_000_000).toFixed(2)}억주`;
  }
  if (shares >= 10_000) {
    return `${Math.round(shares / 10_000).toLocaleString("ko-KR")}만주`;
  }
  return `${shares.toLocaleString("ko-KR")}주`;
}

function formatIndexValue(item: DartFinancialIndexItem): string {
  const rounded = Math.abs(item.value) >= 100 ? item.value.toFixed(1) : item.value.toFixed(2);
  const cleanNum = rounded.replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
  return `${cleanNum}${item.unit}`;
}

export default function DartGoldmineSection({
  profile,
  companyName,
}: DartGoldmineSectionProps) {
  if (!profile) return null;

  const emp = profile.empSttus;
  const hasEmp = Boolean(emp && (emp.totalEmployees > 0 || emp.divisions.length > 0));

  const indices = profile.financialIndices;
  const hasIndices = Boolean(
    indices &&
      (indices.profitability.length > 0 ||
        indices.stability.length > 0 ||
        indices.growth.length > 0 ||
        indices.activity.length > 0)
  );

  const shareholders = profile.shareholders || [];
  const dividends = profile.dividends;
  const stockTotals = profile.stockTotals;
  const hasOwnershipOrDividend = Boolean(
    shareholders.length > 0 ||
      (dividends && dividends.years.length > 0) ||
      (stockTotals && stockTotals.issuedShares > 0)
  );

  const executives = profile.executives || [];
  const execComp = profile.execCompensation;
  const hasExecSection = Boolean(
    executives.length > 0 ||
      (execComp &&
        (execComp.directorCount !== null ||
          execComp.avgComp !== null ||
          execComp.totalComp !== null ||
          execComp.topIndividuals.length > 0))
  );

  const investments = profile.investments || [];
  const subsidiaries = profile.subsidiaries || [];
  const hasNetworkSection = Boolean(investments.length > 0 || subsidiaries.length > 0);

  if (
    !hasEmp &&
    !hasIndices &&
    !hasOwnershipOrDividend &&
    !hasExecSection &&
    !hasNetworkSection
  ) {
    return null;
  }

  const genderTotal = (emp?.maleCount || 0) + (emp?.femaleCount || 0);
  const malePct = genderTotal > 0 ? Math.round(((emp?.maleCount || 0) / genderTotal) * 1000) / 10 : 0;
  const femalePct = genderTotal > 0 ? Math.round((100 - malePct) * 10) / 10 : 0;

  const empContractTotal = (emp?.regularCount || 0) + (emp?.contractCount || 0);
  const regularPct =
    empContractTotal > 0
      ? Math.round(((emp?.regularCount || 0) / empContractTotal) * 1000) / 10
      : null;

  const hasDivSalary = Boolean(emp?.divisions.some((d) => d.avgSalary && d.avgSalary > 0));
  const hasDivTenure = Boolean(emp?.divisions.some((d) => Boolean(d.avgTenure)));

  const maxShareholderPct = shareholders.reduce(
    (max, item) => (item.endRatioPct > max ? item.endRatioPct : max),
    0
  );

  const indexGroups: Array<{
    key: keyof NonNullable<BusinessDartProfile["financialIndices"]>;
    title: string;
    subtitle: string;
    color: string;
    bg: string;
    border: string;
  }> = [
    {
      key: "profitability",
      title: "수익성",
      subtitle: "Profitability",
      color: "#2563eb",
      bg: "rgba(37, 99, 235, 0.08)",
      border: "rgba(37, 99, 235, 0.22)",
    },
    {
      key: "stability",
      title: "안정성",
      subtitle: "Stability",
      color: "#059669",
      bg: "rgba(5, 150, 105, 0.08)",
      border: "rgba(5, 150, 105, 0.22)",
    },
    {
      key: "growth",
      title: "성장성",
      subtitle: "Growth",
      color: "#7c3aed",
      bg: "rgba(124, 58, 237, 0.08)",
      border: "rgba(124, 58, 237, 0.22)",
    },
    {
      key: "activity",
      title: "활동성",
      subtitle: "Activity",
      color: "#d97706",
      bg: "rgba(217, 119, 6, 0.08)",
      border: "rgba(217, 119, 6, 0.22)",
    },
  ];

  return (
    <section
      id="section-dart-profile"
      aria-label={`${companyName} DART 사업보고서 정밀 분석`}
      className="card"
      style={{
        padding: "28px",
        display: "flex",
        flexDirection: "column",
        gap: "24px",
        scrollMarginTop: "136px",
      }}
    >
      {/* 헤더 배지 & 종목코드 / IR 링크 */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "12px",
          paddingBottom: "16px",
          borderBottom: "1px solid var(--color-border)",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "4px 10px",
                borderRadius: "999px",
                fontSize: "0.75rem",
                fontWeight: 800,
                color: "var(--color-primary)",
                backgroundColor: "var(--color-primary-light)",
              }}
            >
              🏛️ DART 사업보고서 정밀 분석
              {profile.bsnsYear ? ` (${profile.bsnsYear}년 공식 공시)` : ""}
            </span>
            {profile.stockCode && (
              <span
                style={{
                  padding: "4px 9px",
                  borderRadius: "6px",
                  fontSize: "0.74rem",
                  fontWeight: 800,
                  color: "var(--color-text-main)",
                  backgroundColor: "var(--bg-color-main)",
                  border: "1px solid var(--color-border)",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                종목코드 {profile.stockCode}
              </span>
            )}
          </div>
          <h3
            style={{
              fontSize: "1.22rem",
              fontWeight: 800,
              color: "var(--color-text-main)",
              margin: 0,
              letterSpacing: "-0.01em",
            }}
          >
            {companyName} 공시 지배구조 · 임직원 · 재무지표 리포트
          </h3>
        </div>

        {profile.irUrl && (
          <a
            href={profile.irUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "7px 12px",
              borderRadius: "8px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-main)",
              color: "var(--color-primary)",
              fontSize: "0.8rem",
              fontWeight: 700,
              textDecoration: "none",
              whiteSpace: "nowrap",
            }}
          >
            공식 IR 사이트 ↗
          </a>
        )}
      </div>

      {/* 1. 사업보고서 공식 임직원 · 성비 · 평균연봉 */}
      {hasEmp && emp && (
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <h4
            style={{
              fontSize: "1.02rem",
              fontWeight: 800,
              color: "var(--color-text-main)",
              margin: 0,
            }}
          >
            👥 사업보고서 공식 임직원 · 성비 · 평균연봉
          </h4>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: "10px",
            }}
          >
            {emp.totalEmployees > 0 && (
              <div
                style={{
                  padding: "14px 16px",
                  borderRadius: "12px",
                  backgroundColor: "var(--bg-color-main)",
                  border: "1px solid var(--color-border)",
                }}
              >
                <div style={{ fontSize: "0.76rem", color: "var(--color-text-desc)", fontWeight: 600 }}>
                  공시 총 임직원
                </div>
                <div
                  style={{
                    fontSize: "1.12rem",
                    fontWeight: 800,
                    color: "var(--color-text-main)",
                    marginTop: "4px",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {emp.totalEmployees.toLocaleString("ko-KR")}명
                </div>
                {regularPct !== null && (
                  <div style={{ fontSize: "0.73rem", color: "var(--color-text-desc)", marginTop: "3px" }}>
                    정규직 {emp.regularCount.toLocaleString("ko-KR")}명 ({regularPct}%)
                    {emp.contractCount > 0 ? ` · 기간제 ${emp.contractCount.toLocaleString("ko-KR")}명` : ""}
                  </div>
                )}
              </div>
            )}

            {emp.avgSalaryPerPerson && emp.avgSalaryPerPerson > 0 && (
              <div
                style={{
                  padding: "14px 16px",
                  borderRadius: "12px",
                  backgroundColor: "var(--bg-color-main)",
                  border: "1px solid var(--color-border)",
                }}
              >
                <div style={{ fontSize: "0.76rem", color: "var(--color-text-desc)", fontWeight: 600 }}>
                  1인 평균급여액 (공시)
                </div>
                <div
                  style={{
                    fontSize: "1.12rem",
                    fontWeight: 800,
                    color: "var(--color-primary)",
                    marginTop: "4px",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {formatWonCompact(emp.avgSalaryPerPerson)}
                </div>
                {(emp.maleAvgSalary || emp.femaleAvgSalary) && (
                  <div style={{ fontSize: "0.73rem", color: "var(--color-text-desc)", marginTop: "3px" }}>
                    {emp.maleAvgSalary ? `남 ${formatWonCompact(emp.maleAvgSalary)}` : ""}
                    {emp.maleAvgSalary && emp.femaleAvgSalary ? " · " : ""}
                    {emp.femaleAvgSalary ? `여 ${formatWonCompact(emp.femaleAvgSalary)}` : ""}
                  </div>
                )}
              </div>
            )}

            {emp.avgTenure && (
              <div
                style={{
                  padding: "14px 16px",
                  borderRadius: "12px",
                  backgroundColor: "var(--bg-color-main)",
                  border: "1px solid var(--color-border)",
                }}
              >
                <div style={{ fontSize: "0.76rem", color: "var(--color-text-desc)", fontWeight: 600 }}>
                  평균 근속연수
                </div>
                <div
                  style={{
                    fontSize: "1.12rem",
                    fontWeight: 800,
                    color: "var(--color-text-main)",
                    marginTop: "4px",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {emp.avgTenure}
                </div>
              </div>
            )}
          </div>

          {/* 남녀 성비 스플릿 바 */}
          {genderTotal > 0 && (
            <div
              style={{
                padding: "14px 16px",
                borderRadius: "12px",
                backgroundColor: "var(--bg-color-main)",
                border: "1px solid var(--color-border)",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  flexWrap: "wrap",
                  gap: "6px",
                }}
              >
                <span style={{ color: "#2563eb" }}>
                  남성 {emp.maleCount.toLocaleString("ko-KR")}명 ({malePct}%)
                </span>
                <span style={{ color: "#db2777" }}>
                  여성 {emp.femaleCount.toLocaleString("ko-KR")}명 ({femalePct}%)
                </span>
              </div>
              <div
                style={{
                  width: "100%",
                  height: "10px",
                  borderRadius: "999px",
                  overflow: "hidden",
                  display: "flex",
                  backgroundColor: "var(--color-border)",
                }}
              >
                <div
                  style={{
                    width: `${malePct}%`,
                    backgroundColor: "#3182f6",
                    height: "100%",
                  }}
                />
                <div
                  style={{
                    width: `${femalePct}%`,
                    backgroundColor: "#ec4899",
                    height: "100%",
                  }}
                />
              </div>
            </div>
          )}

          {/* 사업부문별 인원 테이블 */}
          {emp.divisions.length > 0 && (
            <div
              style={{
                overflowX: "auto",
                border: "1px solid var(--color-border)",
                borderRadius: "12px",
              }}
            >
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "0.84rem",
                  textAlign: "left",
                  backgroundColor: "var(--bg-color-card)",
                }}
              >
                <thead>
                  <tr
                    style={{
                      backgroundColor: "var(--bg-color-main)",
                      borderBottom: "1px solid var(--color-border)",
                    }}
                  >
                    <th style={{ padding: "10px 14px", color: "var(--color-text-sub)", fontWeight: 700 }}>
                      사업부문
                    </th>
                    <th
                      style={{
                        padding: "10px 14px",
                        color: "var(--color-text-sub)",
                        fontWeight: 700,
                        textAlign: "right",
                      }}
                    >
                      인원 (남/여)
                    </th>
                    {hasDivTenure && (
                      <th
                        style={{
                          padding: "10px 14px",
                          color: "var(--color-text-sub)",
                          fontWeight: 700,
                          textAlign: "right",
                        }}
                      >
                        평균 근속
                      </th>
                    )}
                    {hasDivSalary && (
                      <th
                        style={{
                          padding: "10px 14px",
                          color: "var(--color-text-sub)",
                          fontWeight: 700,
                          textAlign: "right",
                        }}
                      >
                        1인 평균급여
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {emp.divisions.map((div) => (
                    <tr
                      key={div.division}
                      style={{ borderBottom: "1px solid var(--color-border)" }}
                    >
                      <td style={{ padding: "10px 14px", fontWeight: 700, color: "var(--color-text-main)" }}>
                        {div.division}
                      </td>
                      <td
                        style={{
                          padding: "10px 14px",
                          textAlign: "right",
                          fontVariantNumeric: "tabular-nums",
                          color: "var(--color-text-main)",
                          fontWeight: 600,
                        }}
                      >
                        {div.totalCount.toLocaleString("ko-KR")}명
                        <span
                          style={{
                            fontSize: "0.75rem",
                            color: "var(--color-text-desc)",
                            marginLeft: "6px",
                          }}
                        >
                          ({div.maleCount.toLocaleString("ko-KR")}/{div.femaleCount.toLocaleString("ko-KR")})
                        </span>
                      </td>
                      {hasDivTenure && (
                        <td
                          style={{
                            padding: "10px 14px",
                            textAlign: "right",
                            fontVariantNumeric: "tabular-nums",
                            color: "var(--color-text-sub)",
                          }}
                        >
                          {div.avgTenure || "-"}
                        </td>
                      )}
                      {hasDivSalary && (
                        <td
                          style={{
                            padding: "10px 14px",
                            textAlign: "right",
                            fontVariantNumeric: "tabular-nums",
                            color: "var(--color-primary)",
                            fontWeight: 700,
                          }}
                        >
                          {formatWonCompact(div.avgSalary)}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 2. 금융감독원 공식 4대 재무지표 */}
      {hasIndices && indices && (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <h4
            style={{
              fontSize: "1.02rem",
              fontWeight: 800,
              color: "var(--color-text-main)",
              margin: 0,
            }}
          >
            📊 금융감독원 공식 4대 재무지표
          </h4>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(168px, 1fr))",
              gap: "12px",
            }}
          >
            {indexGroups.map((group) => {
              const items = indices[group.key];
              if (!items || items.length === 0) return null;
              return (
                <div
                  key={group.key}
                  style={{
                    padding: "14px",
                    borderRadius: "12px",
                    backgroundColor: "var(--bg-color-main)",
                    border: `1px solid ${group.border}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span
                      style={{
                        fontSize: "0.8rem",
                        fontWeight: 800,
                        color: group.color,
                        backgroundColor: group.bg,
                        padding: "3px 8px",
                        borderRadius: "6px",
                      }}
                    >
                      {group.title}
                    </span>
                    <span style={{ fontSize: "0.68rem", color: "var(--color-text-desc)", fontWeight: 600 }}>
                      {group.subtitle}
                    </span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    {items.map((metric) => (
                      <div
                        key={`${group.key}-${metric.name}`}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "baseline",
                          gap: "8px",
                          fontSize: "0.82rem",
                        }}
                      >
                        <span style={{ color: "var(--color-text-sub)", fontWeight: 600 }}>
                          {metric.name}
                        </span>
                        <span
                          style={{
                            fontWeight: 800,
                            color:
                              group.key === "growth" && metric.value < 0
                                ? "var(--color-danger)"
                                : "var(--color-text-main)",
                            fontVariantNumeric: "tabular-nums",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {group.key === "growth" && metric.value > 0 ? "+" : ""}
                          {formatIndexValue(metric)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. 최대주주 지분 구조 & 배당 현황 */}
      {hasOwnershipOrDividend && (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "8px",
            }}
          >
            <h4
              style={{
                fontSize: "1.02rem",
                fontWeight: 800,
                color: "var(--color-text-main)",
                margin: 0,
              }}
            >
              🏦 최대주주 지분 구조 & 배당 현황
            </h4>
            {stockTotals && stockTotals.issuedShares > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                <span
                  style={{
                    fontSize: "0.74rem",
                    fontWeight: 700,
                    padding: "3px 8px",
                    borderRadius: "6px",
                    backgroundColor: "var(--bg-color-main)",
                    border: "1px solid var(--color-border)",
                    color: "var(--color-text-sub)",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  발행주식 {formatSharesCompact(stockTotals.issuedShares)}
                </span>
                <span
                  style={{
                    fontSize: "0.74rem",
                    fontWeight: 800,
                    padding: "3px 8px",
                    borderRadius: "6px",
                    backgroundColor:
                      stockTotals.treasuryPct > 0
                        ? "rgba(49, 130, 246, 0.1)"
                        : "var(--bg-color-main)",
                    border:
                      stockTotals.treasuryPct > 0
                        ? "1px solid rgba(49, 130, 246, 0.25)"
                        : "1px solid var(--color-border)",
                    color:
                      stockTotals.treasuryPct > 0
                        ? "var(--color-primary)"
                        : "var(--color-text-desc)",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  자사주 비중 {stockTotals.treasuryPct}%
                  {stockTotals.treasuryShares > 0
                    ? ` (${formatSharesCompact(stockTotals.treasuryShares)})`
                    : ""}
                </span>
              </div>
            )}
          </div>

          {/* 최대주주 수평 바 */}
          {shareholders.length > 0 && (
            <div
              style={{
                padding: "16px",
                borderRadius: "12px",
                backgroundColor: "var(--bg-color-main)",
                border: "1px solid var(--color-border)",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
              }}
            >
              {shareholders.map((sh, idx) => {
                const barWidth =
                  maxShareholderPct > 0
                    ? Math.max(4, Math.min(100, (sh.endRatioPct / maxShareholderPct) * 100))
                    : 4;
                return (
                  <div
                    key={`${sh.name}-${idx}`}
                    style={{ display: "flex", flexDirection: "column", gap: "5px" }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "8px",
                        flexWrap: "wrap",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                        <span style={{ fontSize: "0.86rem", fontWeight: 700, color: "var(--color-text-main)" }}>
                          {sh.name}
                        </span>
                        {sh.relation && (
                          <span
                            style={{
                              fontSize: "0.7rem",
                              fontWeight: 700,
                              padding: "2px 6px",
                              borderRadius: "4px",
                              backgroundColor: "var(--bg-color-card)",
                              border: "1px solid var(--color-border)",
                              color: "var(--color-text-desc)",
                            }}
                          >
                            {sh.relation}
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "baseline",
                          gap: "8px",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        <span style={{ fontSize: "0.76rem", color: "var(--color-text-desc)" }}>
                          {sh.endShares.toLocaleString("ko-KR")}주
                        </span>
                        <span style={{ fontSize: "0.88rem", fontWeight: 800, color: "var(--color-primary)" }}>
                          {sh.endRatioPct.toFixed(2)}%
                        </span>
                      </div>
                    </div>
                    <div
                      style={{
                        width: "100%",
                        height: "6px",
                        borderRadius: "999px",
                        backgroundColor: "var(--color-border)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${barWidth}%`,
                          height: "100%",
                          borderRadius: "999px",
                          backgroundColor: idx === 0 ? "#3182f6" : "#60a5fa",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 3개년 배당 추이 표 */}
          {dividends && dividends.years.length > 0 && (
            <div
              style={{
                overflowX: "auto",
                border: "1px solid var(--color-border)",
                borderRadius: "12px",
              }}
            >
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "0.84rem",
                  textAlign: "left",
                  backgroundColor: "var(--bg-color-card)",
                }}
              >
                <thead>
                  <tr
                    style={{
                      backgroundColor: "var(--bg-color-main)",
                      borderBottom: "1px solid var(--color-border)",
                    }}
                  >
                    <th style={{ padding: "10px 14px", color: "var(--color-text-sub)", fontWeight: 700 }}>
                      사업연도
                    </th>
                    <th
                      style={{
                        padding: "10px 14px",
                        color: "var(--color-text-sub)",
                        fontWeight: 700,
                        textAlign: "right",
                      }}
                    >
                      주당현금배당금 (보통주)
                    </th>
                    <th
                      style={{
                        padding: "10px 14px",
                        color: "var(--color-text-sub)",
                        fontWeight: 700,
                        textAlign: "right",
                      }}
                    >
                      현금배당수익률
                    </th>
                    <th
                      style={{
                        padding: "10px 14px",
                        color: "var(--color-text-sub)",
                        fontWeight: 700,
                        textAlign: "right",
                      }}
                    >
                      현금배당성향
                    </th>
                    <th
                      style={{
                        padding: "10px 14px",
                        color: "var(--color-text-sub)",
                        fontWeight: 700,
                        textAlign: "right",
                      }}
                    >
                      현금배당금총액
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {dividends.years.map((dy) => (
                    <tr
                      key={dy.year}
                      style={{ borderBottom: "1px solid var(--color-border)" }}
                    >
                      <td style={{ padding: "10px 14px", fontWeight: 800, color: "var(--color-text-main)" }}>
                        {dy.year}년
                      </td>
                      <td
                        style={{
                          padding: "10px 14px",
                          textAlign: "right",
                          fontWeight: 700,
                          color: "var(--color-primary)",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {dy.dps !== null ? `${dy.dps.toLocaleString("ko-KR")}원` : "-"}
                      </td>
                      <td
                        style={{
                          padding: "10px 14px",
                          textAlign: "right",
                          fontWeight: 700,
                          color: "var(--color-success)",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {dy.dividendYieldPct !== null ? `${dy.dividendYieldPct.toFixed(2)}%` : "-"}
                      </td>
                      <td
                        style={{
                          padding: "10px 14px",
                          textAlign: "right",
                          color: "var(--color-text-main)",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {dy.payoutRatioPct !== null ? `${dy.payoutRatioPct.toFixed(1)}%` : "-"}
                      </td>
                      <td
                        style={{
                          padding: "10px 14px",
                          textAlign: "right",
                          color: "var(--color-text-sub)",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {formatMillionWonCompact(dy.totalCashDividendMillion)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 4. 대표이사 · 등기임원 & 보수 현황 */}
      {hasExecSection && (
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <h4
            style={{
              fontSize: "1.02rem",
              fontWeight: 800,
              color: "var(--color-text-main)",
              margin: 0,
            }}
          >
            👔 대표이사 · 등기임원 & 보수 현황
          </h4>

          {/* 등기이사 평균보수 요약 */}
          {execComp &&
            (execComp.directorCount !== null ||
              execComp.avgComp !== null ||
              execComp.totalComp !== null) && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                  gap: "10px",
                }}
              >
                {execComp.directorCount !== null && (
                  <div
                    style={{
                      padding: "12px 14px",
                      borderRadius: "10px",
                      backgroundColor: "var(--bg-color-main)",
                      border: "1px solid var(--color-border)",
                    }}
                  >
                    <div style={{ fontSize: "0.75rem", color: "var(--color-text-desc)", fontWeight: 600 }}>
                      등기이사·감사 인원
                    </div>
                    <div
                      style={{
                        fontSize: "1.05rem",
                        fontWeight: 800,
                        color: "var(--color-text-main)",
                        marginTop: "4px",
                      }}
                    >
                      {execComp.directorCount.toLocaleString("ko-KR")}명
                    </div>
                  </div>
                )}
                {execComp.avgComp !== null && (
                  <div
                    style={{
                      padding: "12px 14px",
                      borderRadius: "10px",
                      backgroundColor: "var(--bg-color-main)",
                      border: "1px solid var(--color-border)",
                    }}
                  >
                    <div style={{ fontSize: "0.75rem", color: "var(--color-text-desc)", fontWeight: 600 }}>
                      등기이사 1인 평균보수
                    </div>
                    <div
                      style={{
                        fontSize: "1.05rem",
                        fontWeight: 800,
                        color: "var(--color-primary)",
                        marginTop: "4px",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {formatWonCompact(execComp.avgComp)}
                    </div>
                  </div>
                )}
                {execComp.totalComp !== null && (
                  <div
                    style={{
                      padding: "12px 14px",
                      borderRadius: "10px",
                      backgroundColor: "var(--bg-color-main)",
                      border: "1px solid var(--color-border)",
                    }}
                  >
                    <div style={{ fontSize: "0.75rem", color: "var(--color-text-desc)", fontWeight: 600 }}>
                      등기임원 보수 총액
                    </div>
                    <div
                      style={{
                        fontSize: "1.05rem",
                        fontWeight: 800,
                        color: "var(--color-text-main)",
                        marginTop: "4px",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {formatWonCompact(execComp.totalComp)}
                    </div>
                  </div>
                )}
              </div>
            )}

          {/* 5억 이상 보수 수령 경영진 표 */}
          {execComp && execComp.topIndividuals.length > 0 && (
            <div
              style={{
                overflowX: "auto",
                border: "1px solid var(--color-border)",
                borderRadius: "12px",
              }}
            >
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "0.84rem",
                  textAlign: "left",
                  backgroundColor: "var(--bg-color-card)",
                }}
              >
                <thead>
                  <tr
                    style={{
                      backgroundColor: "var(--bg-color-main)",
                      borderBottom: "1px solid var(--color-border)",
                    }}
                  >
                    <th style={{ padding: "10px 14px", color: "var(--color-text-sub)", fontWeight: 700 }}>
                      5억 이상 보수 공시 경영진
                    </th>
                    <th style={{ padding: "10px 14px", color: "var(--color-text-sub)", fontWeight: 700 }}>
                      직위
                    </th>
                    <th
                      style={{
                        padding: "10px 14px",
                        color: "var(--color-text-sub)",
                        fontWeight: 700,
                        textAlign: "right",
                      }}
                    >
                      보수 총액
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {execComp.topIndividuals.map((ind) => (
                    <tr
                      key={`${ind.name}-${ind.position || ""}`}
                      style={{ borderBottom: "1px solid var(--color-border)" }}
                    >
                      <td style={{ padding: "10px 14px", fontWeight: 800, color: "var(--color-text-main)" }}>
                        {ind.name}
                      </td>
                      <td style={{ padding: "10px 14px", color: "var(--color-text-sub)" }}>
                        {ind.position || "-"}
                      </td>
                      <td
                        style={{
                          padding: "10px 14px",
                          textAlign: "right",
                          fontWeight: 800,
                          color: "var(--color-primary)",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {formatWonCompact(ind.totalComp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 등기임원 카드 그리드 */}
          {executives.length > 0 && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                gap: "10px",
              }}
            >
              {executives.map((exec, idx) => (
                <div
                  key={`${exec.name}-${exec.position || idx}`}
                  style={{
                    padding: "14px",
                    borderRadius: "12px",
                    backgroundColor: "var(--bg-color-main)",
                    border: "1px solid var(--color-border)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "6px",
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "baseline", gap: "6px" }}>
                      <strong style={{ fontSize: "0.94rem", color: "var(--color-text-main)" }}>
                        {exec.name}
                      </strong>
                      {exec.position && (
                        <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--color-primary)" }}>
                          {exec.position}
                        </span>
                      )}
                    </div>
                    <span
                      style={{
                        fontSize: "0.7rem",
                        fontWeight: 700,
                        padding: "2px 6px",
                        borderRadius: "5px",
                        backgroundColor: exec.isFullTime
                          ? "rgba(49, 130, 246, 0.1)"
                          : "var(--bg-color-card)",
                        color: exec.isFullTime ? "var(--color-primary)" : "var(--color-text-desc)",
                        border: "1px solid var(--color-border)",
                      }}
                    >
                      {[exec.registeredType, exec.isFullTime ? "상근" : "비상근"]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>

                  {exec.role && (
                    <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--color-text-sub)" }}>
                      담당: {exec.role}
                    </div>
                  )}

                  {exec.careerSummary && (
                    <div
                      style={{
                        fontSize: "0.76rem",
                        color: "var(--color-text-desc)",
                        lineHeight: 1.45,
                        wordBreak: "keep-all",
                      }}
                    >
                      {exec.careerSummary}
                    </div>
                  )}

                  {exec.tenureEnd && (
                    <div style={{ fontSize: "0.73rem", color: "var(--color-text-desc)", marginTop: "2px" }}>
                      임기만료: {exec.tenureEnd}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. 주요 타법인 출자 · 연결 종속기업 */}
      {hasNetworkSection && (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <h4
            style={{
              fontSize: "1.02rem",
              fontWeight: 800,
              color: "var(--color-text-main)",
              margin: 0,
            }}
          >
            🌐 주요 타법인 출자 · 연결 종속기업
          </h4>

          {investments.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--color-text-sub)" }}>
                타법인 출자 현황 (장부가액·지분율 기준 주요 {investments.length}개사)
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: "10px",
                }}
              >
                {investments.map((inv, idx) => (
                  <Link
                    key={`${inv.companyName}-${idx}`}
                    href={`/search?q=${encodeURIComponent(inv.companyName)}`}
                    prefetch={false}
                    rel="nofollow"
                    className="related-card"
                    style={{
                      textDecoration: "none",
                      padding: "12px 14px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "6px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "6px",
                      }}
                    >
                      <span
                        style={{
                          fontSize: "0.88rem",
                          fontWeight: 800,
                          color: "var(--color-text-main)",
                          wordBreak: "keep-all",
                        }}
                      >
                        {inv.companyName}
                      </span>
                      {inv.ownershipPct !== null && (
                        <span
                          style={{
                            fontSize: "0.75rem",
                            fontWeight: 800,
                            color: "var(--color-primary)",
                            backgroundColor: "var(--color-primary-light)",
                            padding: "2px 7px",
                            borderRadius: "999px",
                            whiteSpace: "nowrap",
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          지분 {inv.ownershipPct}%
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        fontSize: "0.75rem",
                        color: "var(--color-text-desc)",
                        gap: "6px",
                      }}
                    >
                      <span>{inv.purpose || "출자 법인"}</span>
                      {inv.bookValue !== null && inv.bookValue > 0 && (
                        <strong style={{ color: "var(--color-text-sub)", fontVariantNumeric: "tabular-nums" }}>
                          장부가 {formatWonCompact(inv.bookValue)}
                        </strong>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {subsidiaries.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--color-text-sub)" }}>
                금융위 공시 연결 종속기업 (주요 {subsidiaries.length}개사)
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
                  gap: "10px",
                }}
              >
                {subsidiaries.map((sub, idx) => (
                  <Link
                    key={`${sub.name}-${idx}`}
                    href={`/search?q=${encodeURIComponent(sub.name)}`}
                    prefetch={false}
                    rel="nofollow"
                    className="related-card"
                    style={{
                      textDecoration: "none",
                      padding: "12px 14px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "5px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: "6px",
                      }}
                    >
                      <span
                        style={{
                          fontSize: "0.86rem",
                          fontWeight: 800,
                          color: "var(--color-text-main)",
                          lineHeight: 1.35,
                          wordBreak: "break-word",
                        }}
                      >
                        {sub.name.replace(/&amp;/g, "&")}
                      </span>
                      {sub.isMajor && (
                        <span
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: 800,
                            color: "#059669",
                            backgroundColor: "rgba(5, 150, 105, 0.12)",
                            padding: "2px 6px",
                            borderRadius: "4px",
                            whiteSpace: "nowrap",
                            flexShrink: 0,
                          }}
                        >
                          주요종속
                        </span>
                      )}
                    </div>
                    {sub.business && (
                      <div style={{ fontSize: "0.76rem", color: "var(--color-text-sub)" }}>
                        {sub.business.replace(/&amp;/g, "&")}
                      </div>
                    )}
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "0.73rem",
                        color: "var(--color-text-desc)",
                        marginTop: "2px",
                      }}
                    >
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          maxWidth: "150px",
                        }}
                        title={sub.location || sub.basis || ""}
                      >
                        {sub.location || sub.basis || "연결 종속법인"}
                      </span>
                      {sub.totalAssetsMillion !== null && sub.totalAssetsMillion > 0 && (
                        <strong
                          style={{
                            color: "var(--color-text-sub)",
                            whiteSpace: "nowrap",
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          자산 {formatMillionWonCompact(sub.totalAssetsMillion)}
                        </strong>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <p
        style={{
          margin: 0,
          fontSize: "0.75rem",
          color: "var(--color-text-desc)",
          lineHeight: 1.5,
        }}
      >
        ※ 금융감독원 전자공시시스템(OpenDART) 정기 사업보고서 및 금융위원회 연결종속기업 공식 공시 원문 데이터 기준입니다.
      </p>
    </section>
  );
}
