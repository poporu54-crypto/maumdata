"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import type { DirectoryCompanyItem } from "@/lib/directoryApi";
import { formatBizNo, formatEokToKorean } from "@/lib/statFormatters";

type SortKey = "default" | "employees" | "salary" | "revenue" | "hires";
type SalaryTier = "all" | "5000" | "7000" | "10000";

const INITIAL_VISIBLE = 50;

export default function DirectoryTableClient({
  companies,
  defaultSortHint,
}: {
  companies: DirectoryCompanyItem[];
  defaultSortHint: string;
}) {
  const [sortBy, setSortBy] = useState<SortKey>("default");
  const [keyword, setKeyword] = useState("");
  const [onlyListed, setOnlyListed] = useState(false);
  const [onlyHiring, setOnlyHiring] = useState(false);
  const [salaryTier, setSalaryTier] = useState<SalaryTier>("all");
  const [showAll, setShowAll] = useState(false);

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
      if (minSalary > 0 && (c.estimatedSalaryManwon || 0) < minSalary) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.sector.toLowerCase().includes(q) ||
        c.shortRegion.toLowerCase().includes(q) ||
        c.representative.toLowerCase().includes(q) ||
        (qDigits.length > 0 && c.bNo.includes(qDigits))
      );
    });

    if (sortBy === "default") return filtered;

    return [...filtered].sort((a, b) => {
      if (sortBy === "employees") return b.employees - a.employees;
      if (sortBy === "salary") return (b.estimatedSalaryManwon || 0) - (a.estimatedSalaryManwon || 0);
      if (sortBy === "revenue") return (b.revenueEok || 0) - (a.revenueEok || 0);
      if (sortBy === "hires") return b.newHires - a.newHires;
      return a.rank - b.rank;
    });
  }, [companies, keyword, onlyListed, onlyHiring, salaryTier, sortBy]);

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
                { key: "default", label: `기본 (${defaultSortHint})` },
                { key: "employees", label: "임직원순" },
                { key: "salary", label: "추정연봉순" },
                { key: "revenue", label: "매출액순" },
                { key: "hires", label: "신규채용순" },
              ] as const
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
            const displayRank = sortBy === "default" && !keyword.trim() ? company.rank : idx + 1;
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

                  <div className="dir-metric-box" style={{ minWidth: "96px" }}>
                    <div className="dir-metric-lbl">추정 평균연봉</div>
                    <div
                      className={`dir-metric-val ${
                        company.estimatedSalaryLabel ? "is-primary" : "is-muted"
                      }`}
                    >
                      {company.estimatedSalaryLabel || "-"}
                    </div>
                  </div>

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
