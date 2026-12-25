"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { estimateAnnualSalaryManwon } from "@/lib/directoryConfig";
import { formatEokToKorean } from "@/lib/statFormatters";

export interface UnifiedSearchResultItem {
  b_no: string;
  b_nm: string;
  p_nm: string;
  b_adr: string;
  b_sector: string;
  dataSource: "local" | "public";
  is_sme?: string;
  listing_status?: string;
  bStt?: string;
  bSttCd?: string;
  npsSbscrbNmps?: number;
  npsChrgAmt?: number;
  latestRevenue?: number;
  marketBoard?: "KOSPI" | "KOSDAQ" | null;
}

type SearchFilter = "all" | "active" | "listed" | "inactive";
type SearchSort = "relevance" | "employees" | "salary" | "revenue";

export default function SearchResultsClient({
  results,
}: {
  results: UnifiedSearchResultItem[];
}) {
  const [filter, setFilter] = useState<SearchFilter>("all");
  const [sortBy, setSortBy] = useState<SearchSort>("relevance");

  const enriched = useMemo(
    () =>
      results.map((item, idx) => {
        const emp = Number(item.npsSbscrbNmps || 0);
        const sal =
          emp > 0 && (item.npsChrgAmt || 0) > 0
            ? estimateAnnualSalaryManwon(item.npsChrgAmt || 0, emp)
            : null;
        const sttCd = (item.bSttCd || "01").trim();
        const isInactive =
          sttCd === "02" ||
          sttCd === "03" ||
          Boolean(item.bStt && (item.bStt.includes("폐업") || item.bStt.includes("휴업")));
        const isListed =
          item.marketBoard === "KOSPI" ||
          item.marketBoard === "KOSDAQ" ||
          Boolean(
            item.listing_status &&
              (item.listing_status.includes("코스피") ||
                item.listing_status.includes("코스닥") ||
                item.listing_status.includes("상장")) &&
              !item.listing_status.includes("비상장")
          );
        return {
          ...item,
          origIdx: idx,
          employees: emp,
          salaryManwon: sal ? sal.yearlyManwon : 0,
          salaryLabel: sal ? sal.label : null,
          revenueEok: Number(item.latestRevenue || 0),
          isInactive,
          isListed,
        };
      }),
    [results]
  );

  const counts = useMemo(
    () => ({
      all: enriched.length,
      active: enriched.filter((i) => !i.isInactive).length,
      listed: enriched.filter((i) => i.isListed).length,
      inactive: enriched.filter((i) => i.isInactive).length,
    }),
    [enriched]
  );

  const visibleItems = useMemo(() => {
    const filtered = enriched.filter((item) => {
      if (filter === "active") return !item.isInactive;
      if (filter === "listed") return item.isListed;
      if (filter === "inactive") return item.isInactive;
      return true;
    });

    if (sortBy === "relevance") return filtered;
    return [...filtered].sort((a, b) => {
      if (sortBy === "employees") return b.employees - a.employees || a.origIdx - b.origIdx;
      if (sortBy === "salary") return b.salaryManwon - a.salaryManwon || a.origIdx - b.origIdx;
      if (sortBy === "revenue") return b.revenueEok - a.revenueEok || a.origIdx - b.origIdx;
      return a.origIdx - b.origIdx;
    });
  }, [enriched, filter, sortBy]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      {/* 필터 · 정렬 컨트롤 바 */}
      <div
        className="card"
        style={{
          padding: "14px 18px",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-card)",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
          {(
            [
              { key: "all", label: `전체 (${counts.all})` },
              { key: "active", label: `계속사업자 (${counts.active})` },
              { key: "listed", label: `상장사 (${counts.listed})` },
              { key: "inactive", label: `휴·폐업 (${counts.inactive})` },
            ] as const
          ).map((chip) => {
            const active = filter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => setFilter(chip.key)}
                style={{
                  padding: "6px 12px",
                  borderRadius: "999px",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  border: active
                    ? "1px solid var(--color-primary)"
                    : "1px solid var(--color-border)",
                  backgroundColor: active ? "var(--color-primary)" : "var(--bg-color-main)",
                  color: active ? "#ffffff" : "var(--color-text-main)",
                  whiteSpace: "nowrap",
                }}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
          <span style={{ fontSize: "0.76rem", color: "var(--color-text-desc)", fontWeight: 700, marginRight: "2px" }}>
            정렬:
          </span>
          {(
            [
              { key: "relevance", label: "정확도순" },
              { key: "employees", label: "임직원순" },
              { key: "salary", label: "추정연봉순" },
              { key: "revenue", label: "매출액순" },
            ] as const
          ).map((opt) => {
            const active = sortBy === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setSortBy(opt.key)}
                style={{
                  padding: "6px 11px",
                  borderRadius: "8px",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  border: active
                    ? "1px solid var(--color-primary)"
                    : "1px solid var(--color-border)",
                  backgroundColor: active ? "var(--color-primary-light)" : "transparent",
                  color: active ? "var(--color-primary)" : "var(--color-text-sub)",
                  whiteSpace: "nowrap",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <span style={{ fontSize: "0.88rem", color: "var(--color-text-desc)", fontWeight: 600 }}>
        표시 중 {visibleItems.length}건 / 전체 {results.length}건
      </span>

      {visibleItems.length === 0 ? (
        <div
          className="card"
          style={{
            padding: "48px 24px",
            textAlign: "center",
            color: "var(--color-text-sub)",
            border: "1px dashed var(--color-border)",
          }}
        >
          선택한 필터 조건에 해당하는 기업이 없습니다.{" "}
          <button
            type="button"
            onClick={() => setFilter("all")}
            style={{
              marginLeft: "6px",
              color: "var(--color-primary)",
              fontWeight: 700,
              background: "transparent",
              border: "none",
              textDecoration: "underline",
              cursor: "pointer",
            }}
          >
            전체 보기
          </button>
        </div>
      ) : (
        visibleItems.map((item) => (
          <Link
            href={`/biz/${item.b_no}`}
            key={item.b_no}
            prefetch={false}
            style={{
              display: "block",
              padding: "22px 24px",
              borderRadius: "18px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              boxShadow: "var(--shadow-sm)",
              transition: "var(--transition-smooth)",
              wordBreak: "keep-all",
              textDecoration: "none",
            }}
            className="related-card"
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                marginBottom: "8px",
                flexWrap: "wrap",
                gap: "8px",
              }}
            >
              <div style={{ minWidth: 0, flex: "1 1 260px" }}>
                <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                  <h2
                    style={{
                      fontSize: "1.18rem",
                      fontWeight: 800,
                      color: "var(--color-text-main)",
                      margin: 0,
                      wordBreak: "keep-all",
                    }}
                  >
                    {item.b_nm}
                  </h2>
                  {item.marketBoard && (
                    <span
                      style={{
                        fontSize: "0.7rem",
                        fontWeight: 800,
                        padding: "2px 7px",
                        borderRadius: "6px",
                        backgroundColor:
                          item.marketBoard === "KOSPI"
                            ? "var(--color-info-bg)"
                            : "var(--color-success-bg)",
                        color:
                          item.marketBoard === "KOSPI"
                            ? "var(--color-info-text)"
                            : "var(--color-success-text)",
                        border: `1px solid ${
                          item.marketBoard === "KOSPI"
                            ? "var(--color-info-border)"
                            : "var(--color-success-border)"
                        }`,
                      }}
                    >
                      {item.marketBoard}
                    </span>
                  )}
                  {item.isInactive && (
                    <span
                      style={{
                        fontSize: "0.7rem",
                        fontWeight: 800,
                        padding: "2px 7px",
                        borderRadius: "6px",
                        backgroundColor: "var(--color-danger-bg)",
                        color: "var(--color-danger-text)",
                        border: "1px solid var(--color-danger-border)",
                      }}
                    >
                      {item.bStt || "휴·폐업"}
                    </span>
                  )}
                </div>
                <span style={{ fontSize: "0.84rem", color: "var(--color-text-desc)", fontWeight: 500 }}>
                  대표자: {item.p_nm || "-"} | 사업자번호:{" "}
                  {item.b_no.replace(/(\d{3})(\d{2})(\d{5})/, "$1-$2-$3")}
                </span>
              </div>

              {item.dataSource === "local" ? (
                <span
                  style={{
                    backgroundColor: "var(--color-success-bg)",
                    color: "var(--color-success-text)",
                    border: "1px solid var(--color-success-border)",
                    fontSize: "0.74rem",
                    padding: "4px 10px",
                    borderRadius: "20px",
                    fontWeight: 700,
                    whiteSpace: "nowrap",
                  }}
                >
                  상세 분석 정보 제공
                </span>
              ) : (
                <span
                  style={{
                    backgroundColor: "var(--bg-color-main)",
                    color: "var(--color-text-desc)",
                    fontSize: "0.74rem",
                    padding: "4px 10px",
                    borderRadius: "20px",
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                  }}
                >
                  공공 기본 정보
                </span>
              )}
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "4px",
                fontSize: "0.87rem",
                color: "var(--color-text-sub)",
                wordBreak: "keep-all",
              }}
            >
              {item.b_adr && item.b_adr.trim() !== "" && item.b_adr.trim() !== "-" && (
                <div>📍 {item.b_adr}</div>
              )}
              <div>
                🏢{" "}
                {[
                  item.b_sector && item.b_sector.trim() !== "" && item.b_sector.trim() !== "-"
                    ? item.b_sector.trim()
                    : "업종 정보 확인 중",
                  item.is_sme && item.is_sme.trim() !== "" && item.is_sme.trim() !== "-"
                    ? item.is_sme.trim()
                    : null,
                  item.listing_status &&
                  item.listing_status.trim() !== "" &&
                  item.listing_status.trim() !== "-"
                    ? item.listing_status.trim()
                    : null,
                ]
                  .filter(Boolean)
                  .join(" | ")}
              </div>
            </div>

            {(item.employees > 0 || item.salaryLabel || item.revenueEok > 0) && (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "8px 16px",
                  marginTop: "12px",
                  paddingTop: "12px",
                  borderTop: "1px solid var(--color-border)",
                  fontSize: "0.82rem",
                  color: "var(--color-text-desc)",
                }}
              >
                {item.employees > 0 && (
                  <span>
                    임직원{" "}
                    <strong style={{ color: "var(--color-text-main)" }}>
                      {item.employees.toLocaleString("ko-KR")}명
                    </strong>
                  </span>
                )}
                {item.salaryLabel && (
                  <span>
                    추정 연봉{" "}
                    <strong style={{ color: "var(--color-primary)" }}>
                      {item.salaryLabel}
                    </strong>
                  </span>
                )}
                {item.revenueEok > 0 && (
                  <span>
                    매출{" "}
                    <strong style={{ color: "var(--color-text-main)" }}>
                      {formatEokToKorean(item.revenueEok)}
                    </strong>
                  </span>
                )}
              </div>
            )}
          </Link>
        ))
      )}
    </div>
  );
}
