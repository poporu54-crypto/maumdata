"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import type { DirectoryCompanyItem } from "@/lib/directoryApi";
import { formatBizNo, formatEokToKorean } from "@/lib/statFormatters";

type SortKey = "default" | "employees" | "salary" | "revenue" | "hires";
type SalaryTier = "all" | "5000" | "7000" | "10000";
type SalaryMode = "disclosed" | "nps";

const INITIAL_VISIBLE = 50;

export default function DirectoryTableClient({
  companies,
  defaultSortHint,
  defaultSalaryFirst = false,
}: {
  companies: DirectoryCompanyItem[];
  defaultSortHint: string;
  defaultSalaryFirst?: boolean;
}) {
  const [sortBy, setSortBy] = useState<SortKey>("default");
  const [keyword, setKeyword] = useState("");
  const [onlyListed, setOnlyListed] = useState(false);
  const [onlyHiring, setOnlyHiring] = useState(false);
  const [salaryTier, setSalaryTier] = useState<SalaryTier>("all");
  const [salaryMode, setSalaryMode] = useState<SalaryMode>("disclosed");
  const [showAll, setShowAll] = useState(false);

  const hasDisclosedAny = useMemo(
    () => companies.some((c) => Boolean(c.disclosedSalaryManwon && c.disclosedSalaryManwon > 0)),
    [companies]
  );

  const getEffectiveSalaryInfo = (c: DirectoryCompanyItem): {
    manwon: number | null;
    label: string | null;
    source: "disclosed" | "nps" | null;
  } => {
    if (salaryMode === "disclosed" && c.disclosedSalaryManwon && c.disclosedSalaryLabel) {
      return {
        manwon: c.disclosedSalaryManwon,
        label: c.disclosedSalaryLabel,
        source: "disclosed",
      };
    }
    if (c.estimatedSalaryManwon && c.estimatedSalaryLabel) {
      return {
        manwon: c.estimatedSalaryManwon,
        label: c.estimatedSalaryLabel,
        source: "nps",
      };
    }
    return { manwon: null, label: null, source: null };
  };

  const hasActiveFilter =
    Boolean(keyword.trim()) || onlyListed || onlyHiring || salaryTier !== "all";

  const resetFilters = () => {
    setKeyword("");
    setOnlyListed(false);
    setOnlyHiring(false);
    setSalaryTier("all");
    setSortBy("default");
  };

  const filteredAndSorted = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const qDigits = q.replace(/[^0-9]/g, "");
    const minSalary = salaryTier === "all" ? 0 : Number(salaryTier);

    const filtered = companies.filter((c) => {
      if (onlyListed && !c.marketBoard) return false;
      if (onlyHiring && c.newHires <= 0) return false;
      const salManwon =
        salaryMode === "disclosed"
          ? (c.disclosedSalaryManwon ?? c.estimatedSalaryManwon ?? 0)
          : (c.estimatedSalaryManwon ?? 0);
      if (minSalary > 0 && salManwon < minSalary) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.sector.toLowerCase().includes(q) ||
        c.shortRegion.toLowerCase().includes(q) ||
        c.representative.toLowerCase().includes(q) ||
        (qDigits.length > 0 && c.bNo.includes(qDigits))
      );
    });

    if (sortBy === "default") {
      if (defaultSalaryFirst && salaryMode === "disclosed") {
        return [...filtered].sort((a, b) => {
          const hasDisA = Boolean(a.disclosedSalaryManwon && a.disclosedSalaryManwon > 0);
          const hasDisB = Boolean(b.disclosedSalaryManwon && b.disclosedSalaryManwon > 0);
          if (hasDisA !== hasDisB) return hasDisA ? -1 : 1;
          const salA = a.disclosedSalaryManwon ?? a.estimatedSalaryManwon ?? 0;
          const salB = b.disclosedSalaryManwon ?? b.estimatedSalaryManwon ?? 0;
          return salB - salA;
        });
      }
      return filtered;
    }

    return [...filtered].sort((a, b) => {
      if (sortBy === "employees") return b.employees - a.employees;
      if (sortBy === "salary") {
        const salA =
          salaryMode === "disclosed"
            ? (a.disclosedSalaryManwon ?? a.estimatedSalaryManwon ?? 0)
            : (a.estimatedSalaryManwon ?? 0);
        const salB =
          salaryMode === "disclosed"
            ? (b.disclosedSalaryManwon ?? b.estimatedSalaryManwon ?? 0)
            : (b.estimatedSalaryManwon ?? 0);
        return salB - salA;
      }
      if (sortBy === "revenue") return (b.revenueEok || 0) - (a.revenueEok || 0);
      if (sortBy === "hires") return b.newHires - a.newHires;
      return a.rank - b.rank;
    });
  }, [companies, keyword, onlyListed, onlyHiring, salaryTier, salaryMode, sortBy]);

  const visibleItems =
    showAll || hasActiveFilter
      ? filteredAndSorted
      : filteredAndSorted.slice(0, INITIAL_VISIBLE);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      {/* 검색 & 정렬 · 고급 필터 컨트롤 바 */}
      <div
        className="card"
        style={{
          padding: "16px 18px",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-card)",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
          }}
        >
          <div style={{ position: "relative", flex: "1 1 240px", maxWidth: "380px" }}>
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="목록 내 기업명 · 업종 · 대표자 빠른 필터"
              aria-label="목록 내 기업 검색"
              style={{
                width: "100%",
                padding: "10px 14px",
                borderRadius: "10px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-main)",
                color: "var(--color-text-main)",
                fontSize: "0.88rem",
                outline: "none",
              }}
            />
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {(
              [
                {
                  key: "default" as const,
                  label:
                    defaultSalaryFirst && salaryMode === "disclosed"
                      ? "기본 (공시급여 우선)"
                      : `기본 (${defaultSortHint})`,
                },
                { key: "employees" as const, label: "임직원순" },
                ...(!defaultSalaryFirst
                  ? [
                      {
                        key: "salary" as const,
                        label: salaryMode === "disclosed" ? "연봉순(공시우선)" : "추정연봉순",
                      },
                    ]
                  : []),
                { key: "revenue" as const, label: "매출액순" },
                { key: "hires" as const, label: "신규채용순" },
              ]
            ).map((opt) => {
              const active = sortBy === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setSortBy(opt.key)}
                  style={{
                    padding: "7px 12px",
                    borderRadius: "999px",
                    fontSize: "0.8rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    border: active ? "1px solid var(--color-primary)" : "1px solid var(--color-border)",
                    backgroundColor: active ? "var(--color-primary)" : "var(--bg-color-main)",
                    color: active ? "#ffffff" : "var(--color-text-main)",
                    transition: "all 0.15s ease",
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
            paddingTop: "10px",
            borderTop: "1px solid var(--color-border)",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px" }}>
            <button
              type="button"
              onClick={() => setOnlyListed((v) => !v)}
              style={{
                padding: "5px 11px",
                borderRadius: "999px",
                fontSize: "0.78rem",
                fontWeight: 700,
                cursor: "pointer",
                border: onlyListed ? "1px solid var(--color-info-border)" : "1px solid var(--color-border)",
                backgroundColor: onlyListed ? "var(--color-info-bg)" : "var(--bg-color-main)",
                color: onlyListed ? "var(--color-info-text)" : "var(--color-text-sub)",
              }}
            >
              🏛️ 상장사만
            </button>
            <button
              type="button"
              onClick={() => setOnlyHiring((v) => !v)}
              style={{
                padding: "5px 11px",
                borderRadius: "999px",
                fontSize: "0.78rem",
                fontWeight: 700,
                cursor: "pointer",
                border: onlyHiring ? "1px solid var(--color-success-border)" : "1px solid var(--color-border)",
                backgroundColor: onlyHiring ? "var(--color-success-bg)" : "var(--bg-color-main)",
                color: onlyHiring ? "var(--color-success-text)" : "var(--color-text-sub)",
              }}
            >
              ⚡ 당월 채용중
            </button>
            <span style={{ fontSize: "0.74rem", color: "var(--color-text-desc)", marginLeft: "6px", fontWeight: 700 }}>
              연봉:
            </span>
            {(
              [
                { key: "all", label: "전체" },
                { key: "5000", label: "5,000만+" },
                { key: "7000", label: "7,000만+" },
                { key: "10000", label: "1억+" },
              ] as const
            ).map((tier) => {
              const active = salaryTier === tier.key;
              return (
                <button
                  key={tier.key}
                  type="button"
                  onClick={() => setSalaryTier(tier.key)}
                  style={{
                    padding: "5px 10px",
                    borderRadius: "8px",
                    fontSize: "0.76rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    border: active ? "1px solid var(--color-primary)" : "1px solid var(--color-border)",
                    backgroundColor: active ? "var(--color-primary-light)" : "transparent",
                    color: active ? "var(--color-primary)" : "var(--color-text-sub)",
                  }}
                >
                  {tier.label}
                </button>
              );
            })}

            {hasDisclosedAny && (
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  marginLeft: "6px",
                  flexWrap: "wrap",
                }}
              >
                <span style={{ fontSize: "0.74rem", color: "var(--color-text-desc)", fontWeight: 700 }}>
                  급여 기준:
                </span>
                <div
                  title="국민연금 고지액 역산 연봉은 상한선(연 약 7,908만원)이 존재하므로, 상장·공시 기업은 금융위 공시 평균급여 우선 보기를 권장합니다."
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    padding: "2px",
                    borderRadius: "999px",
                    border: "1px solid var(--color-border)",
                    backgroundColor: "var(--bg-color-main)",
                  }}
                >
                  {(
                    [
                      { key: "disclosed", label: "🏛️ 공시 급여 우선" },
                      { key: "nps", label: "📊 국민연금 추정" },
                    ] as const
                  ).map((m) => {
                    const active = salaryMode === m.key;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSalaryMode(m.key)}
                        style={{
                          padding: "4px 10px",
                          borderRadius: "999px",
                          border: active ? "1px solid var(--color-border)" : "1px solid transparent",
                          backgroundColor: active ? "var(--bg-color-card)" : "transparent",
                          color: active ? "var(--color-primary)" : "var(--color-text-sub)",
                          boxShadow: active ? "0 1px 3px rgba(15, 23, 42, 0.1)" : "none",
                          fontSize: "0.72rem",
                          fontWeight: active ? 800 : 600,
                          cursor: "pointer",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.78rem", color: "var(--color-text-desc)", fontWeight: 700 }}>
            <span>
              {filteredAndSorted.length.toLocaleString("ko-KR")} / {companies.length.toLocaleString("ko-KR")}개사
            </span>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--color-primary)",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  textDecoration: "underline",
                  padding: 0,
                }}
              >
                초기화
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 기업 랭킹 리스트 (단일 반응형 DOM — CSS 클래스화 + content-visibility 가속) */}
      {visibleItems.length === 0 ? (
        <div
          className="card"
          style={{
            padding: "48px 24px",
            textAlign: "center",
            color: "var(--color-text-sub)",
          }}
        >
          입력하신 필터 조건과 일치하는 기업이 없습니다.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          {visibleItems.map((company, idx) => {
            const isReordered =
              sortBy !== "default" ||
              hasActiveFilter ||
              (defaultSalaryFirst && salaryMode === "disclosed");
            const displayRank = isReordered ? idx + 1 : company.rank;
            const isTop3 = displayRank <= 3;

            return (
              <Link
                key={company.bNo}
                href={`/biz/${company.bNo}`}
                prefetch={false}
                className={`card related-card dir-row-card${isTop3 ? " is-top3" : ""}`}
              >
                {/* 좌측: 순위 배지 + 기업명 + 업종/지역/상장 태그 */}
                <div className="dir-row-left">
                  <div className={`dir-rank-badge${isTop3 ? " is-top3" : ""}`}>{displayRank}</div>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                      <strong className="dir-row-name">{company.name}</strong>

                      {company.marketBoard && (
                        <span
                          className={`dir-tag-badge ${
                            company.marketBoard === "KOSPI" ? "badge-kospi" : "badge-kosdaq"
                          }`}
                        >
                          {company.marketBoard}
                        </span>
                      )}

                      {company.newHires >= 5 && (
                        <span className="dir-tag-badge badge-hiring">
                          ⚡ 당월 +{company.newHires.toLocaleString("ko-KR")}명 채용
                        </span>
                      )}
                    </div>

                    <div className="dir-row-meta">
                      <span>{company.sector}</span>
                      <span>·</span>
                      <span>📍 {company.shortRegion}</span>
                      {company.representative && (
                        <>
                          <span>·</span>
                          <span>대표 {company.representative}</span>
                        </>
                      )}
                      <span>·</span>
                      <span style={{ fontFamily: "monospace", fontSize: "0.76rem" }}>
                        {formatBizNo(company.bNo)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 우측: 핵심 실데이터 3대 지표 칩 (임직원 · 추정연봉 · 결산매출) */}
                <div className="dir-row-metrics">
                  <div className="dir-metric-box" style={{ minWidth: "82px" }}>
                    <div className="dir-metric-lbl">상시 임직원</div>
                    <div className="dir-metric-val">
                      {company.employees > 0 ? `${company.employees.toLocaleString("ko-KR")}명` : "-"}
                    </div>
                  </div>

                  {(() => {
                    const salInfo = getEffectiveSalaryInfo(company);
                    return (
                      <div className="dir-metric-box" style={{ minWidth: "104px" }}>
                        <div className="dir-metric-lbl" style={{ display: "inline-flex", alignItems: "center", gap: "4px", justifyContent: "flex-end" }}>
                          <span>{salInfo.source === "disclosed" ? "공시 평균급여" : "추정 평균연봉"}</span>
                          {salInfo.source === "disclosed" && (
                            <span
                              style={{
                                fontSize: "0.62rem",
                                fontWeight: 800,
                                padding: "1px 4px",
                                borderRadius: "4px",
                                backgroundColor: "var(--color-info-bg)",
                                color: "var(--color-info-text)",
                                border: "1px solid var(--color-info-border)",
                                lineHeight: 1.2,
                              }}
                            >
                              공시
                            </span>
                          )}
                        </div>
                        <div
                          className={`dir-metric-val ${
                            salInfo.label ? "is-primary" : "is-muted"
                          }`}
                        >
                          {salInfo.label || "-"}
                        </div>
                      </div>
                    );
                  })()}

                  <div className="dir-metric-box" style={{ minWidth: "102px" }}>
                    <div className="dir-metric-lbl">
                      {company.finYear ? `${company.finYear} 결산매출` : "결산매출"}
                    </div>
                    <div className="dir-metric-val">
                      {company.revenueEok && company.revenueEok > 0
                        ? formatEokToKorean(company.revenueEok)
                        : "-"}
                    </div>
                    {company.operatingIncomeEok !== null && company.revenueEok && company.revenueEok > 0 && (
                      <div
                        className={`dir-metric-op ${
                          company.operatingIncomeEok >= 0 ? "text-positive-metric" : "is-neg"
                        }`}
                      >
                        영업익 {company.operatingIncomeEok >= 0 ? "+" : ""}
                        {formatEokToKorean(company.operatingIncomeEok)}
                      </div>
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* 더 보기 버튼 */}
      {!showAll && !keyword.trim() && filteredAndSorted.length > INITIAL_VISIBLE && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="card"
          style={{
            width: "100%",
            padding: "14px 20px",
            borderRadius: "14px",
            color: "var(--color-primary)",
            fontWeight: 800,
            fontSize: "0.92rem",
            cursor: "pointer",
            textAlign: "center",
          }}
        >
          나머지 {filteredAndSorted.length - INITIAL_VISIBLE}개 검증 기업 더 보기 ↓
        </button>
      )}
    </div>
  );
}
