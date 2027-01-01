"use client";

import React, { useMemo, useState } from "react";
import AdBanner from "@/components/AdBanner";
import EditRequestTrigger from "@/components/EditRequestTrigger";
import type {
  ChangeSource,
  HistoryCategory,
  MetricTrajectoryItem,
  UnifiedChangeEntry,
} from "@/lib/businessChangeHistory";

interface BusinessHistorySectionProps {
  bNo: string;
  currentBusinessName: string;
  brandName: string;
  homepage: string;
  description: string;
  entries: UnifiedChangeEntry[];
  availableCategories: Array<{ key: HistoryCategory; label: string; count: number }>;
  trajectories: MetricTrajectoryItem[];
  changeEntryCount: number;
}

const SOURCE_BADGE: Record<
  ChangeSource,
  { label: string; color: string; bg: string; border: string }
> = {
  auto_sync: {
    label: "마음데이타 자동추적",
    color: "var(--color-info-text)",
    bg: "var(--color-info-bg)",
    border: "var(--color-info-border)",
  },
  admin_edit: {
    label: "관리자 검증",
    color: "var(--color-accent-text)",
    bg: "var(--color-accent-bg)",
    border: "var(--color-accent-border)",
  },
  nts_official: {
    label: "국세청 공식",
    color: "var(--color-success-text)",
    bg: "var(--color-success-bg)",
    border: "var(--color-success-border)",
  },
  ftc_official: {
    label: "공정위 공식",
    color: "var(--color-warning-text)",
    bg: "var(--color-warning-bg)",
    border: "var(--color-warning-border)",
  },
  dart_official: {
    label: "DART 공시",
    color: "var(--color-info-text)",
    bg: "var(--color-info-bg)",
    border: "var(--color-info-border)",
  },
  official_timeline: {
    label: "공식 연혁",
    color: "var(--color-text-sub)",
    bg: "var(--bg-color-main)",
    border: "var(--color-border)",
  },
};

const INITIAL_VISIBLE_COUNT = 12;

function getDotColor(tone?: UnifiedChangeEntry["tone"]): string {
  if (tone === "danger") return "var(--color-danger)";
  if (tone === "warning") return "#f59e0b";
  if (tone === "positive") return "var(--color-success)";
  return "var(--color-primary)";
}

export default function BusinessHistorySection({
  bNo,
  currentBusinessName,
  brandName,
  homepage,
  description,
  entries,
  availableCategories,
  trajectories,
  changeEntryCount,
}: BusinessHistorySectionProps) {
  const [selectedCategory, setSelectedCategory] = useState<HistoryCategory>("all");
  const [showAll, setShowAll] = useState(false);

  const filteredEntries = useMemo(() => {
    if (selectedCategory === "all") return entries;
    return entries.filter((e) => e.category === selectedCategory);
  }, [entries, selectedCategory]);

  const visibleEntries = showAll
    ? filteredEntries
    : filteredEntries.slice(0, INITIAL_VISIBLE_COUNT);
  const hasMore = filteredEntries.length > INITIAL_VISIBLE_COUNT;

  const hasAnyContent = entries.length > 0 || trajectories.length > 0;
  if (!hasAnyContent) {
    return null;
  }

  return (
    <>
      <AdBanner />
      <section
        id="section-history"
        className="card biz-anchor-section"
        style={{
          padding: "28px 24px",
          display: "flex",
          flexDirection: "column",
          gap: "20px",
          minWidth: 0,
        }}
      >
        {/* 섹션 헤더 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "10px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "1.25rem" }} aria-hidden="true">
              🕰️
            </span>
            <h2
              style={{
                fontSize: "1.22rem",
                fontWeight: 800,
                color: "var(--color-text-main)",
                margin: 0,
                wordBreak: "keep-all",
              }}
            >
              기업 변경 이력 · 과거 → 현재 히스토리
            </h2>
            <span
              style={{
                fontSize: "0.76rem",
                fontWeight: 800,
                color: "var(--color-primary)",
                backgroundColor: "var(--color-primary-light)",
                padding: "3px 10px",
                borderRadius: "999px",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              총 {entries.length.toLocaleString("ko-KR")}건
            </span>
          </div>
          {changeEntryCount > 0 && (
            <span
              style={{
                fontSize: "0.78rem",
                fontWeight: 700,
                color: "var(--color-text-desc)",
              }}
            >
              핵심 정보 변동 {changeEntryCount.toLocaleString("ko-KR")}건 축적됨
            </span>
          )}
        </div>

        {/* 주요 지표 과거 → 현재 요약 카드 (매출·영업이익·고용) */}
        {trajectories.length > 0 && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))",
              gap: "12px",
            }}
          >
            {trajectories.map((t) => {
              const deltaColor =
                t.deltaTone === "positive"
                  ? "var(--color-success-text)"
                  : t.deltaTone === "negative"
                    ? "var(--color-danger-text)"
                    : "var(--color-text-sub)";
              const deltaBg =
                t.deltaTone === "positive"
                  ? "var(--color-success-bg)"
                  : t.deltaTone === "negative"
                    ? "var(--color-danger-bg)"
                    : "var(--bg-color-main)";
              return (
                <div
                  key={t.key}
                  style={{
                    padding: "14px 16px",
                    borderRadius: "14px",
                    border: "1px solid var(--color-border)",
                    backgroundColor: "var(--bg-color-main)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "8px",
                    }}
                  >
                    <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--color-text-sub)" }}>
                      {t.label}
                    </span>
                    <span
                      style={{
                        fontSize: "0.72rem",
                        fontWeight: 800,
                        color: deltaColor,
                        backgroundColor: deltaBg,
                        padding: "2px 8px",
                        borderRadius: "999px",
                        whiteSpace: "nowrap",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {t.deltaText}
                    </span>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      flexWrap: "wrap",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: "0.68rem", color: "var(--color-text-desc)", fontWeight: 600 }}>
                        {t.fromPeriod}
                      </div>
                      <div style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--color-text-sub)" }}>
                        {t.fromValueText}
                      </div>
                    </div>
                    <span style={{ color: "var(--color-primary)", fontWeight: 800 }} aria-hidden="true">
                      →
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: "0.68rem", color: "var(--color-primary)", fontWeight: 700 }}>
                        {t.toPeriod}
                      </div>
                      <div style={{ fontSize: "0.96rem", fontWeight: 800, color: "var(--color-text-main)" }}>
                        {t.toValueText}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* 카테고리 필터 탭 (실제 항목이 있는 탭이 2개 이상일 때만 표시) */}
        {availableCategories.length > 2 && (
          <div
            role="tablist"
            aria-label="변경 이력 분류 필터"
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "8px",
            }}
          >
            {availableCategories.map((cat) => {
              const active = selectedCategory === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSelectedCategory(cat.key);
                    setShowAll(false);
                  }}
                  style={{
                    border: active ? "1px solid var(--color-primary)" : "1px solid var(--color-border)",
                    backgroundColor: active ? "var(--color-primary-light)" : "var(--bg-color-main)",
                    color: active ? "var(--color-primary)" : "var(--color-text-sub)",
                    borderRadius: "999px",
                    padding: "6px 12px",
                    fontSize: "0.8rem",
                    fontWeight: active ? 800 : 600,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    transition: "all 0.15s ease",
                  }}
                >
                  {cat.label} ({cat.count})
                </button>
              );
            })}
          </div>
        )}

        {/* 타임라인 + 시각적 [변경 전 → 변경 후] Diff 리스트 */}
        <div
          style={{
            position: "relative",
            paddingLeft: "22px",
            borderLeft: "2px solid var(--color-border)",
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            marginLeft: "8px",
          }}
        >
          {visibleEntries.map((entry) => {
            const badge = SOURCE_BADGE[entry.source] || SOURCE_BADGE.official_timeline;
            const dotColor = getDotColor(entry.tone);
            const hasDiff = Boolean(entry.oldValue && entry.newValue);
            const hasOnlyOld = Boolean(entry.oldValue && !entry.newValue);

            return (
              <div key={entry.id} style={{ position: "relative", minWidth: 0 }}>
                <span
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    left: "-29px",
                    top: "5px",
                    width: "12px",
                    height: "12px",
                    borderRadius: "50%",
                    backgroundColor: dotColor,
                    border: "3px solid var(--bg-color-card)",
                  }}
                />

                <div style={{ display: "flex", flexDirection: "column", gap: "6px", minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                    <span
                      style={{
                        fontSize: "0.82rem",
                        fontWeight: 700,
                        color: "var(--color-primary)",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {entry.dateLabel}
                    </span>
                    <span
                      style={{
                        fontSize: "0.7rem",
                        fontWeight: 700,
                        color: badge.color,
                        backgroundColor: badge.bg,
                        border: `1px solid ${badge.border}`,
                        borderRadius: "6px",
                        padding: "2px 7px",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <strong
                    style={{
                      fontSize: "1rem",
                      fontWeight: 800,
                      color: "var(--color-text-main)",
                      wordBreak: "keep-all",
                    }}
                  >
                    {entry.title}
                  </strong>

                  {hasDiff && (
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
                        gap: "8px",
                        marginTop: "2px",
                      }}
                    >
                      <div
                        style={{
                          padding: "10px 12px",
                          borderRadius: "10px",
                          border: "1px solid var(--color-border)",
                          backgroundColor: "var(--bg-color-main)",
                          minWidth: 0,
                        }}
                      >
                        <div
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: 700,
                            color: "var(--color-text-desc)",
                            marginBottom: "3px",
                          }}
                        >
                          변경 전 (과거)
                        </div>
                        <div
                          style={{
                            fontSize: "0.86rem",
                            fontWeight: 600,
                            color: "var(--color-text-sub)",
                            textDecoration: "line-through",
                            textDecorationColor: "var(--color-text-desc)",
                            overflowWrap: "anywhere",
                            wordBreak: "keep-all",
                            lineHeight: 1.45,
                          }}
                        >
                          {entry.oldValue}
                        </div>
                      </div>

                      <div
                        style={{
                          padding: "10px 12px",
                          borderRadius: "10px",
                          border:
                            entry.tone === "danger"
                              ? "1px solid var(--color-danger-border)"
                              : entry.tone === "warning"
                                ? "1px solid var(--color-warning-border)"
                                : "1px solid var(--color-info-border)",
                          backgroundColor:
                            entry.tone === "danger"
                              ? "var(--color-danger-bg)"
                              : entry.tone === "warning"
                                ? "var(--color-warning-bg)"
                                : "var(--color-info-bg)",
                          minWidth: 0,
                        }}
                      >
                        <div
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: 800,
                            color:
                              entry.tone === "danger"
                                ? "var(--color-danger-text)"
                                : entry.tone === "warning"
                                  ? "var(--color-warning-text)"
                                  : "var(--color-info-text)",
                            marginBottom: "3px",
                          }}
                        >
                          → 변경 후 (현재)
                        </div>
                        <div
                          style={{
                            fontSize: "0.88rem",
                            fontWeight: 800,
                            color: "var(--color-text-main)",
                            overflowWrap: "anywhere",
                            wordBreak: "keep-all",
                            lineHeight: 1.45,
                          }}
                        >
                          {entry.newValue}
                        </div>
                      </div>
                    </div>
                  )}

                  {hasOnlyOld && (
                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: "10px",
                        border: "1px solid var(--color-border)",
                        backgroundColor: "var(--bg-color-main)",
                        fontSize: "0.85rem",
                        color: "var(--color-text-sub)",
                        lineHeight: 1.5,
                        overflowWrap: "anywhere",
                        wordBreak: "keep-all",
                      }}
                    >
                      <span style={{ fontWeight: 700, color: "var(--color-text-desc)" }}>변경 전 기록: </span>
                      {entry.oldValue}
                    </div>
                  )}

                  {!hasDiff && !hasOnlyOld && entry.summary && (
                    <p
                      style={{
                        fontSize: "0.9rem",
                        color: "var(--color-text-sub)",
                        lineHeight: 1.5,
                        margin: "2px 0 0 0",
                        overflowWrap: "anywhere",
                        wordBreak: "keep-all",
                      }}
                    >
                      {entry.summary}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* 더 보기 토글 */}
        {hasMore && (
          <div style={{ display: "flex", justifyContent: "center" }}>
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              style={{
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-main)",
                color: "var(--color-text-sub)",
                borderRadius: "10px",
                padding: "9px 18px",
                fontSize: "0.84rem",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {showAll
                ? "이력 접기"
                : `이전 이력 ${(filteredEntries.length - INITIAL_VISIBLE_COUNT).toLocaleString("ko-KR")}건 더 보기`}
            </button>
          </div>
        )}

        {/* 변동 이력이 아직 없는 기업 대상 담백한 안내 */}
        {changeEntryCount === 0 && (
          <div
            style={{
              padding: "12px 14px",
              borderRadius: "10px",
              border: "1px dashed var(--color-border)",
              backgroundColor: "var(--bg-color-main)",
              fontSize: "0.82rem",
              color: "var(--color-text-desc)",
              lineHeight: 1.5,
              wordBreak: "keep-all",
            }}
          >
            향후 상호·대표자·과세유형·주소·영업상태·외부감사인 등이 변경되면 과거 → 현재 이력이 이곳에 자동 축적됩니다.
          </div>
        )}

        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            marginTop: "4px",
            borderTop: "1px solid var(--color-border)",
            paddingTop: "16px",
          }}
        >
          <EditRequestTrigger
            bNo={bNo}
            currentBusinessName={currentBusinessName || brandName}
            currentBrandName={brandName}
            currentHomepage={homepage}
            currentDescription={description}
          />
        </div>
      </section>
    </>
  );
}
