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

const INITIAL_LIST_LIMIT = 15;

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

  const visibleDivisions = emp ? emp.divisions.slice(0, INITIAL_LIST_LIMIT) : [];
  const extraDivisions = emp ? emp.divisions.slice(INITIAL_LIST_LIMIT) : [];

  const visibleShareholders = shareholders.slice(0, INITIAL_LIST_LIMIT);
  const extraShareholders = shareholders.slice(INITIAL_LIST_LIMIT);

  const topIndividuals = execComp?.topIndividuals || [];
  const visibleTopIndividuals = topIndividuals.slice(0, INITIAL_LIST_LIMIT);
  const extraTopIndividuals = topIndividuals.slice(INITIAL_LIST_LIMIT);

  const visibleExecutives = executives.slice(0, INITIAL_LIST_LIMIT);
  const extraExecutives = executives.slice(INITIAL_LIST_LIMIT);

  const visibleInvestments = investments.slice(0, INITIAL_LIST_LIMIT);
  const extraInvestments = investments.slice(INITIAL_LIST_LIMIT);

  const visibleSubsidiaries = subsidiaries.slice(0, INITIAL_LIST_LIMIT);
  const extraSubsidiaries = subsidiaries.slice(INITIAL_LIST_LIMIT);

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
      color: "var(--color-info-text)",
      bg: "var(--color-info-bg)",
      border: "var(--color-info-border)",
    },
    {
      key: "stability",
      title: "안정성",
      subtitle: "Stability",
      color: "var(--color-success-text)",
      bg: "var(--color-success-bg)",
      border: "var(--color-success-border)",
    },
    {
      key: "growth",
      title: "성장성",
      subtitle: "Growth",
      color: "var(--color-accent-text)",
      bg: "var(--color-accent-bg)",
      border: "var(--color-accent-border)",
    },
    {
      key: "activity",
      title: "활동성",
      subtitle: "Activity",
      color: "var(--color-warning-text)",
      bg: "var(--color-warning-bg)",
      border: "var(--color-warning-border)",
    },
  ];

  const renderDivisionRows = (rows: NonNullable<BusinessDartProfile["empSttus"]>["divisions"]) =>
    rows.map((div) => (
      <tr key={div.division}>
        <td className="md-td-main">{div.division}</td>
        <td className="md-num md-td-main" style={{ fontWeight: 600 }}>
          {div.totalCount.toLocaleString("ko-KR")}명
          <span style={{ fontSize: "0.75rem", color: "var(--color-text-desc)", marginLeft: "6px" }}>
            ({div.maleCount.toLocaleString("ko-KR")}/{div.femaleCount.toLocaleString("ko-KR")})
          </span>
        </td>
        {hasDivTenure && <td className="md-num md-td-sub">{div.avgTenure || "-"}</td>}
        {hasDivSalary && <td className="md-num md-td-primary">{formatWonCompact(div.avgSalary)}</td>}
      </tr>
    ));

  const renderShareholderItems = (list: typeof shareholders, offset = 0) =>
    list.map((sh, i) => {
      const idx = offset + i;
      const barWidth =
        maxShareholderPct > 0
          ? Math.max(4, Math.min(100, (sh.endRatioPct / maxShareholderPct) * 100))
          : 4;
      return (
        <div key={`${sh.name}-${idx}`} className="dg-sh-item">
          <div className="dg-sh-head">
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
              <span className="dg-sh-name">{sh.name}</span>
              {sh.relation && <span className="dg-sh-rel">{sh.relation}</span>}
            </div>
            <div className="dg-sh-nums">
              <span className="dg-sh-shares">{sh.endShares.toLocaleString("ko-KR")}주</span>
              <span className="dg-sh-pct">{sh.endRatioPct.toFixed(2)}%</span>
            </div>
          </div>
          <div className="dg-sh-track">
            <div className={`dg-sh-bar${idx === 0 ? " is-first" : ""}`} style={{ width: `${barWidth}%` }} />
          </div>
        </div>
      );
    });

  const renderTopIndividualRows = (list: typeof topIndividuals) =>
    list.map((ind) => (
      <tr key={`${ind.name}-${ind.position || ""}`}>
        <td className="md-td-strong">{ind.name}</td>
        <td className="md-td-sub">{ind.position || "-"}</td>
        <td className="md-num md-td-primary-strong">{formatWonCompact(ind.totalComp)}</td>
      </tr>
    ));

  const renderExecutiveCards = (list: typeof executives, offset = 0) =>
    list.map((exec, i) => (
      <div key={`${exec.name}-${exec.position || offset + i}`} className="dg-exec-card">
        <div className="dg-exec-head">
          <div style={{ display: "flex", alignItems: "baseline", gap: "6px" }}>
            <strong style={{ fontSize: "0.94rem", color: "var(--color-text-main)" }}>{exec.name}</strong>
            {exec.position && (
              <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--color-primary)" }}>
                {exec.position}
              </span>
            )}
          </div>
          <span className={`dg-exec-badge${exec.isFullTime ? " is-fulltime" : ""}`}>
            {[exec.registeredType, exec.isFullTime ? "상근" : "비상근"].filter(Boolean).join(" · ")}
          </span>
        </div>

        {exec.role && (
          <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--color-text-sub)" }}>
            담당: {exec.role}
          </div>
        )}

        {exec.careerSummary && (
          <div style={{ fontSize: "0.76rem", color: "var(--color-text-desc)", lineHeight: 1.45, wordBreak: "keep-all" }}>
            {exec.careerSummary}
          </div>
        )}

        {exec.tenureEnd && (
          <div style={{ fontSize: "0.73rem", color: "var(--color-text-desc)", marginTop: "2px" }}>
            임기만료: {exec.tenureEnd}
          </div>
        )}
      </div>
    ));

  const isLikelyDomesticCompanyName = (rawName: string): boolean => {
    const t = String(rawName || "").trim();
    if (!t) return false;
    return /[가-힣]/.test(t);
  };

  const renderInvestmentCards = (list: typeof investments, offset = 0) =>
    list.map((inv, i) => {
      const canSearchDomestic = isLikelyDomesticCompanyName(inv.companyName);
      const cardInner = (
        <>
          <div className="dg-net-top">
            <span className="dg-net-name">{inv.companyName}</span>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
              {!canSearchDomestic && (
                <span
                  style={{
                    fontSize: "0.66rem",
                    fontWeight: 700,
                    padding: "1px 6px",
                    borderRadius: "999px",
                    backgroundColor: "var(--bg-color-main)",
                    border: "1px solid var(--color-border)",
                    color: "var(--color-text-desc)",
                    whiteSpace: "nowrap",
                  }}
                >
                  해외/영문
                </span>
              )}
              {inv.ownershipPct !== null && <span className="dg-net-pct">지분 {inv.ownershipPct}%</span>}
            </div>
          </div>
          <div className="dg-net-foot">
            <span>{inv.purpose || "출자 법인"}</span>
            {inv.bookValue !== null && inv.bookValue > 0 && (
              <strong className="dg-net-val">장부가 {formatWonCompact(inv.bookValue)}</strong>
            )}
          </div>
        </>
      );

      if (!canSearchDomestic) {
        return (
          <div key={`${inv.companyName}-${offset + i}`} className="dg-net-card" style={{ cursor: "default" }}>
            {cardInner}
          </div>
        );
      }

      return (
        <Link
          key={`${inv.companyName}-${offset + i}`}
          href={`/search?q=${encodeURIComponent(inv.companyName)}`}
          prefetch={false}
          rel="nofollow"
          className="related-card dg-net-card"
        >
          {cardInner}
        </Link>
      );
    });

  const renderSubsidiaryCards = (list: typeof subsidiaries, offset = 0) =>
    list.map((sub, i) => {
      const displayName = sub.name.replace(/&amp;/g, "&");
      const canSearchDomestic = isLikelyDomesticCompanyName(displayName);
      const cardInner = (
        <>
          <div className="dg-net-top">
            <span className="dg-net-name">{displayName}</span>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
              {!canSearchDomestic && (
                <span
                  style={{
                    fontSize: "0.66rem",
                    fontWeight: 700,
                    padding: "1px 6px",
                    borderRadius: "999px",
                    backgroundColor: "var(--bg-color-main)",
                    border: "1px solid var(--color-border)",
                    color: "var(--color-text-desc)",
                    whiteSpace: "nowrap",
                  }}
                >
                  해외/영문
                </span>
              )}
              {sub.isMajor && <span className="dg-net-major">주요종속</span>}
            </div>
          </div>
          {sub.business && (
            <div style={{ fontSize: "0.76rem", color: "var(--color-text-sub)" }}>
              {sub.business.replace(/&amp;/g, "&")}
            </div>
          )}
          <div className="dg-net-foot">
            <span className="dg-net-loc" title={sub.location || sub.basis || ""}>
              {sub.location || sub.basis || "연결 종속법인"}
            </span>
            {sub.totalAssetsMillion !== null && sub.totalAssetsMillion > 0 && (
              <strong className="dg-net-val">자산 {formatMillionWonCompact(sub.totalAssetsMillion)}</strong>
            )}
          </div>
        </>
      );

      if (!canSearchDomestic) {
        return (
          <div key={`${sub.name}-${offset + i}`} className="dg-net-card" style={{ cursor: "default" }}>
            {cardInner}
          </div>
        );
      }

      return (
        <Link
          key={`${sub.name}-${offset + i}`}
          href={`/search?q=${encodeURIComponent(sub.name)}`}
          prefetch={false}
          rel="nofollow"
          className="related-card dg-net-card"
        >
          {cardInner}
        </Link>
      );
    });

  return (
    <section
      id="section-dart-profile"
      aria-label={`${companyName} DART 사업보고서 정밀 분석`}
      className="card dg-card md-cv-section"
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
            <span className="md-pill-primary" style={{ padding: "4px 10px", fontSize: "0.75rem" }}>
              🏛️ DART 사업보고서 정밀 분석
              {profile.bsnsYear ? ` (${profile.bsnsYear}년 공식 공시)` : ""}
            </span>
            {profile.stockCode && (
              <span className="md-meta-chip" style={{ fontWeight: 800, color: "var(--color-text-main)" }}>
                종목코드 {profile.stockCode}
              </span>
            )}
          </div>
          <h2
            style={{
              fontSize: "1.22rem",
              fontWeight: 800,
              color: "var(--color-text-main)",
              margin: 0,
              letterSpacing: "-0.01em",
            }}
          >
            {companyName} 공시 지배구조 · 임직원 · 재무지표 리포트
          </h2>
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
        <div className="dg-block">
          <h3 className="dg-heading">👥 사업보고서 공식 임직원 · 성비 · 평균연봉</h3>

          <div className="dg-kpi-grid">
            {emp.totalEmployees > 0 && (
              <div className="dg-kpi">
                <div className="dg-kpi-lbl">공시 총 임직원</div>
                <div className="dg-kpi-val">{emp.totalEmployees.toLocaleString("ko-KR")}명</div>
                {regularPct !== null && (
                  <div className="dg-kpi-sub">
                    정규직 {emp.regularCount.toLocaleString("ko-KR")}명 ({regularPct}%)
                    {emp.contractCount > 0 ? ` · 기간제 ${emp.contractCount.toLocaleString("ko-KR")}명` : ""}
                  </div>
                )}
              </div>
            )}

            {emp.avgSalaryPerPerson && emp.avgSalaryPerPerson > 0 && (
              <div className="dg-kpi">
                <div className="dg-kpi-lbl">1인 평균급여액 (공시)</div>
                <div className="dg-kpi-val is-primary">{formatWonCompact(emp.avgSalaryPerPerson)}</div>
                {(emp.maleAvgSalary || emp.femaleAvgSalary) && (
                  <div className="dg-kpi-sub">
                    {emp.maleAvgSalary ? `남 ${formatWonCompact(emp.maleAvgSalary)}` : ""}
                    {emp.maleAvgSalary && emp.femaleAvgSalary ? " · " : ""}
                    {emp.femaleAvgSalary ? `여 ${formatWonCompact(emp.femaleAvgSalary)}` : ""}
                  </div>
                )}
              </div>
            )}

            {emp.avgTenure && (
              <div className="dg-kpi">
                <div className="dg-kpi-lbl">평균 근속연수</div>
                <div className="dg-kpi-val">{emp.avgTenure}</div>
              </div>
            )}
          </div>

          {/* 남녀 성비 스플릿 바 */}
          {genderTotal > 0 && (
            <div className="dg-kpi" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <div className="dg-sh-head" style={{ fontSize: "0.8rem", fontWeight: 700 }}>
                <span style={{ color: "var(--color-info-text)" }}>
                  남성 {emp.maleCount.toLocaleString("ko-KR")}명 ({malePct}%)
                </span>
                <span style={{ color: "var(--color-danger-text)" }}>
                  여성 {emp.femaleCount.toLocaleString("ko-KR")}명 ({femalePct}%)
                </span>
              </div>
              <div className="dg-sh-track" style={{ height: "10px", display: "flex" }}>
                <div style={{ width: `${malePct}%`, backgroundColor: "#3182f6", height: "100%" }} />
                <div style={{ width: `${femalePct}%`, backgroundColor: "#ec4899", height: "100%" }} />
              </div>
            </div>
          )}

          {/* 사업부문별 인원 테이블 */}
          {emp.divisions.length > 0 && (
            <>
              <div className="md-table-wrap">
                <table className="md-table">
                  <thead>
                    <tr>
                      <th>사업부문</th>
                      <th className="md-num">인원 (남/여)</th>
                      {hasDivTenure && <th className="md-num">평균 근속</th>}
                      {hasDivSalary && <th className="md-num">1인 평균급여</th>}
                    </tr>
                  </thead>
                  <tbody>{renderDivisionRows(visibleDivisions)}</tbody>
                </table>
              </div>
              {extraDivisions.length > 0 && (
                <details className="dg-details">
                  <summary>나머지 사업부문 {extraDivisions.length}개 더 보기</summary>
                  <div className="md-table-wrap">
                    <table className="md-table">
                      <tbody>{renderDivisionRows(extraDivisions)}</tbody>
                    </table>
                  </div>
                </details>
              )}
            </>
          )}
        </div>
      )}

      {/* 2. 금융감독원 공식 4대 재무지표 */}
      {hasIndices && indices && (
        <div className="dg-block" style={{ gap: "12px" }}>
          <h3 className="dg-heading">📊 금융감독원 공식 4대 재무지표</h3>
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
                        <span style={{ color: "var(--color-text-sub)", fontWeight: 600 }}>{metric.name}</span>
                        <span
                          style={{
                            fontWeight: 800,
                            color:
                              group.key === "growth" && metric.value < 0
                                ? "var(--color-danger-text)"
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
        <div className="dg-block" style={{ gap: "16px" }}>
          <div className="dg-sh-head">
            <h3 className="dg-heading">🏦 최대주주 지분 구조 &amp; 배당 현황</h3>
            {stockTotals && stockTotals.issuedShares > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                <span className="md-meta-chip">발행주식 {formatSharesCompact(stockTotals.issuedShares)}</span>
                <span
                  className="md-meta-chip"
                  style={
                    stockTotals.treasuryPct > 0
                      ? {
                          fontWeight: 800,
                          backgroundColor: "rgba(49, 130, 246, 0.1)",
                          borderColor: "rgba(49, 130, 246, 0.25)",
                          color: "var(--color-primary)",
                        }
                      : undefined
                  }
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
            <div className="dg-sh-box">
              {renderShareholderItems(visibleShareholders, 0)}
              {extraShareholders.length > 0 && (
                <details className="dg-details">
                  <summary>나머지 주주 {extraShareholders.length}명 더 보기</summary>
                  <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                    {renderShareholderItems(extraShareholders, INITIAL_LIST_LIMIT)}
                  </div>
                </details>
              )}
            </div>
          )}

          {/* 3개년 배당 추이 표 */}
          {dividends && dividends.years.length > 0 && (
            <div className="md-table-wrap">
              <table className="md-table">
                <thead>
                  <tr>
                    <th>사업연도</th>
                    <th className="md-num">주당현금배당금 (보통주)</th>
                    <th className="md-num">현금배당수익률</th>
                    <th className="md-num">현금배당성향</th>
                    <th className="md-num">현금배당금총액</th>
                  </tr>
                </thead>
                <tbody>
                  {dividends.years.map((dy) => (
                    <tr key={dy.year}>
                      <td className="md-td-strong">{dy.year}년</td>
                      <td className="md-num md-td-primary">
                        {dy.dps !== null ? `${dy.dps.toLocaleString("ko-KR")}원` : "-"}
                      </td>
                      <td className="md-num md-td-success">
                        {dy.dividendYieldPct !== null ? `${dy.dividendYieldPct.toFixed(2)}%` : "-"}
                      </td>
                      <td className="md-num" style={{ color: "var(--color-text-main)" }}>
                        {dy.payoutRatioPct !== null ? `${dy.payoutRatioPct.toFixed(1)}%` : "-"}
                      </td>
                      <td className="md-num md-td-sub">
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
        <div className="dg-block">
          <h3 className="dg-heading">👔 대표이사 · 등기임원 &amp; 보수 현황</h3>

          {/* 등기이사 평균보수 요약 */}
          {execComp &&
            (execComp.directorCount !== null ||
              execComp.avgComp !== null ||
              execComp.totalComp !== null) && (
              <div className="dg-kpi-grid">
                {execComp.directorCount !== null && (
                  <div className="dg-kpi-sm">
                    <div className="dg-kpi-lbl">등기이사·감사 인원</div>
                    <div className="dg-kpi-val" style={{ fontSize: "1.05rem" }}>
                      {execComp.directorCount.toLocaleString("ko-KR")}명
                    </div>
                  </div>
                )}
                {execComp.avgComp !== null && (
                  <div className="dg-kpi-sm">
                    <div className="dg-kpi-lbl">등기이사 1인 평균보수</div>
                    <div className="dg-kpi-val is-primary" style={{ fontSize: "1.05rem" }}>
                      {formatWonCompact(execComp.avgComp)}
                    </div>
                  </div>
                )}
                {execComp.totalComp !== null && (
                  <div className="dg-kpi-sm">
                    <div className="dg-kpi-lbl">등기임원 보수 총액</div>
                    <div className="dg-kpi-val" style={{ fontSize: "1.05rem" }}>
                      {formatWonCompact(execComp.totalComp)}
                    </div>
                  </div>
                )}
              </div>
            )}

          {/* 5억 이상 보수 수령 경영진 표 */}
          {topIndividuals.length > 0 && (
            <>
              <div className="md-table-wrap">
                <table className="md-table">
                  <thead>
                    <tr>
                      <th>5억 이상 보수 공시 경영진</th>
                      <th>직위</th>
                      <th className="md-num">보수 총액</th>
                    </tr>
                  </thead>
                  <tbody>{renderTopIndividualRows(visibleTopIndividuals)}</tbody>
                </table>
              </div>
              {extraTopIndividuals.length > 0 && (
                <details className="dg-details">
                  <summary>나머지 5억 이상 보수 경영진 {extraTopIndividuals.length}명 더 보기</summary>
                  <div className="md-table-wrap">
                    <table className="md-table">
                      <tbody>{renderTopIndividualRows(extraTopIndividuals)}</tbody>
                    </table>
                  </div>
                </details>
              )}
            </>
          )}

          {/* 등기임원 카드 그리드 */}
          {executives.length > 0 && (
            <>
              <div className="dg-exec-grid">{renderExecutiveCards(visibleExecutives, 0)}</div>
              {extraExecutives.length > 0 && (
                <details className="dg-details">
                  <summary>나머지 등기임원 {extraExecutives.length}명 더 보기</summary>
                  <div className="dg-exec-grid">
                    {renderExecutiveCards(extraExecutives, INITIAL_LIST_LIMIT)}
                  </div>
                </details>
              )}
            </>
          )}
        </div>
      )}

      {/* 5. 주요 타법인 출자 · 연결 종속기업 */}
      {hasNetworkSection && (
        <div className="dg-block" style={{ gap: "16px" }}>
          <h3 className="dg-heading">🌐 주요 타법인 출자 · 연결 종속기업</h3>

          {investments.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--color-text-sub)" }}>
                타법인 출자 현황 (장부가액·지분율 기준 주요 {investments.length}개사)
              </div>
              <div className="dg-net-grid">{renderInvestmentCards(visibleInvestments, 0)}</div>
              {extraInvestments.length > 0 && (
                <details className="dg-details">
                  <summary>나머지 타법인 출자 {extraInvestments.length}개사 더 보기</summary>
                  <div className="dg-net-grid">
                    {renderInvestmentCards(extraInvestments, INITIAL_LIST_LIMIT)}
                  </div>
                </details>
              )}
            </div>
          )}

          {subsidiaries.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--color-text-sub)" }}>
                금융위 공시 연결 종속기업 (주요 {subsidiaries.length}개사)
              </div>
              <div className="dg-net-grid">{renderSubsidiaryCards(visibleSubsidiaries, 0)}</div>
              {extraSubsidiaries.length > 0 && (
                <details className="dg-details">
                  <summary>나머지 연결 종속기업 {extraSubsidiaries.length}개사 더 보기</summary>
                  <div className="dg-net-grid">
                    {renderSubsidiaryCards(extraSubsidiaries, INITIAL_LIST_LIMIT)}
                  </div>
                </details>
              )}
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
