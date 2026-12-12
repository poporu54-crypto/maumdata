"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import type { DirectoryCompanyItem } from "@/lib/directoryApi";
import { formatBizNo, formatEokToKorean } from "@/lib/statFormatters";

type SortKey = "default" | "employees" | "salary" | "revenue" | "hires";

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
  const [showAll, setShowAll] = useState(false);

  const filteredAndSorted = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const qDigits = q.replace(/[^0-9]/g, "");
    const filtered = q
      ? companies.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.sector.toLowerCase().includes(q) ||
            c.shortRegion.toLowerCase().includes(q) ||
            c.representative.toLowerCase().includes(q) ||
            (qDigits.length > 0 && c.bNo.includes(qDigits))
        )
      : companies;

    if (sortBy === "default") return filtered;

    return [...filtered].sort((a, b) => {
      if (sortBy === "employees") return b.employees - a.employees;
      if (sortBy === "salary") return (b.estimatedSalaryManwon || 0) - (a.estimatedSalaryManwon || 0);
      if (sortBy === "revenue") return (b.revenueEok || 0) - (a.revenueEok || 0);
      if (sortBy === "hires") return b.newHires - a.newHires;
      return a.rank - b.rank;
    });
  }, [companies, keyword, sortBy]);

  const visibleItems =
    showAll || keyword.trim().length > 0
      ? filteredAndSorted
      : filteredAndSorted.slice(0, INITIAL_VISIBLE);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      {/* 검색 & 정렬 컨트롤 바 */}
      <div
        className="card"
        style={{
          padding: "16px 18px",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-card)",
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
