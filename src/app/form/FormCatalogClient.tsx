"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import type { TemplateSummary } from "@/lib/formSummaries";
import AdSpace from "@/components/AdSpace";

const FeedbackModal = dynamic(() => import("@/components/FeedbackModal"), {
  ssr: false,
});

const FORM_CATEGORIES = [
  {
    key: "노무",
    title: "📋 인사 / 노무 서식",
    desc: "근로계약서, 사직서, 연차신청서, 이력서 등 노무 필수 양식",
    color: "linear-gradient(135deg, rgba(49, 130, 246, 0.03) 0%, rgba(49, 130, 246, 0.09) 100%)",
    borderColor: "rgba(49, 130, 246, 0.15)",
    subcategories: [
      { name: "근로계약서", tag: "근로계약서" },
      { name: "사직서", tag: "사직서" },
      { name: "휴가신청서", tag: "휴가신청서" },
      { name: "이력서/자소서", tag: "이력서" },
      { name: "인사/노무일반", tag: "인사" },
    ],
  },
  {
    key: "행정",
    title: "📂 기획 / 행정 서식",
    desc: "기안서, 품의서, 회의록, 경위서 등 사내 행정 양식",
    color: "linear-gradient(135deg, rgba(0, 180, 216, 0.03) 0%, rgba(0, 180, 216, 0.09) 100%)",
    borderColor: "rgba(0, 180, 216, 0.15)",
    subcategories: [
      { name: "기안서", tag: "기안서" },
      { name: "품의서", tag: "품의서" },
      { name: "회의록", tag: "회의록" },
      { name: "경위서/시말서", tag: "경위서" },
      { name: "행정/사무일반", tag: "사무일반" },
    ],
  },
  {
    key: "재무",
    title: "💰 세무 / 회계 / 경리",
    desc: "지출결의서, 영수증, 출납, 자금 관리 서식",
    color: "linear-gradient(135deg, rgba(45, 202, 115, 0.03) 0%, rgba(45, 202, 115, 0.09) 100%)",
    borderColor: "rgba(45, 202, 115, 0.15)",
    subcategories: [
      { name: "지출결의서", tag: "지출결의서" },
      { name: "경리/출납", tag: "경리" },
      { name: "회계/재무", tag: "회계" },
      { name: "세무/소득세", tag: "세무" },
    ],
  },
  {
    key: "계약",
    title: "🤝 계약 / 영업 / 구매",
    desc: "견적서, 발주서, 표준 계약서 및 거래 양식",
    color: "linear-gradient(135deg, rgba(255, 157, 0, 0.03) 0%, rgba(255, 157, 0, 0.09) 100%)",
    borderColor: "rgba(255, 157, 0, 0.15)",
    subcategories: [
      { name: "견적서", tag: "견적서" },
      { name: "발주서", tag: "발주서" },
      { name: "구매/자재", tag: "구매" },
      { name: "판매/영업", tag: "영업" },
      { name: "거래일반", tag: "거래일반" },
    ],
  },
  {
    key: "법률",
    title: "⚖️ 법률 / 민사 서식",
    desc: "차용증, 내용증명, 위임장 등 법적 권리 증빙 서식",
    color: "linear-gradient(135deg, rgba(160, 32, 240, 0.03) 0%, rgba(160, 32, 240, 0.09) 100%)",
    borderColor: "rgba(160, 32, 240, 0.15)",
    subcategories: [
      { name: "차용증/금전", tag: "차용증" },
      { name: "내용증명", tag: "내용증명" },
      { name: "채권/채무", tag: "채권" },
      { name: "민사/가사", tag: "민사" },
      { name: "법률일반", tag: "법률일반" },
    ],
  },
  {
    key: "정부",
    title: "🏛️ 정부 / 공공 민원 서식",
    desc: "정부24, 대법원, 국세청 등의 대한민국 공식 민원 양식",
    color: "linear-gradient(135deg, rgba(49, 130, 246, 0.03) 0%, rgba(49, 130, 246, 0.09) 100%)",
    borderColor: "rgba(49, 130, 246, 0.15)",
    subcategories: [
      { name: "주민등록", tag: "주민등록" },
      { name: "가족관계", tag: "가족관계" },
      { name: "사업자등록", tag: "사업자등록" },
      { name: "납세증명서", tag: "납세증명서" },
      { name: "정부서식일반", tag: "정부서식일반" },
    ],
  },
];

const LOAD_MORE_BATCH = 60;
const FILTER_PAGE_LIMIT = 100;

interface CachedQueryEntry {
  items: TemplateSummary[];
  total: number;
  hasMore: boolean;
}

function getCategoryBadgeLabel(category: string): string {
  switch (category) {
    case "노무":
      return "📋 노무";
    case "행정":
      return "📂 행정";
    case "재무":
      return "💰 재무";
    case "법률":
      return "⚖️ 법률";
    case "정부":
      return "🏛️ 정부";
    default:
      return "🤝 계약";
  }
}

export default function FormCatalogClient({
  initialSummaries,
  totalTemplatesCount,
  categoryCounts,
}: {
  initialSummaries: TemplateSummary[];
  totalTemplatesCount: number;
  categoryCounts: Record<string, number>;
}) {
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [displayedTemplates, setDisplayedTemplates] = useState<TemplateSummary[]>(initialSummaries);
  const [matchedTotal, setMatchedTotal] = useState<number>(totalTemplatesCount);
  const [hasMore, setHasMore] = useState<boolean>(initialSummaries.length < totalTemplatesCount);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);

  const gridSectionRef = useRef<HTMLDivElement>(null);
  const unfilteredLoadedRef = useRef<TemplateSummary[]>(initialSummaries);
  const queryCacheRef = useRef<Map<string, CachedQueryEntry>>(new Map());
  const abortRef = useRef<AbortController | null>(null);

  // 검색 입력 250ms 디바운스 (최대 80자 상한)
  useEffect(() => {
    const trimmed = searchQuery.trim().slice(0, 80);
    if (!trimmed) {
      setDebouncedQuery("");
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // 카테고리 전환 또는 검색어 입력 시에만 온디맨드 조회 (초기 마운트 시 SSR 데이터 그대로 사용, 중복 fetch 0건)
  useEffect(() => {
    const isFiltered = Boolean(selectedCategory || debouncedQuery);
    if (!isFiltered) {
      abortRef.current?.abort();
      const loaded = unfilteredLoadedRef.current;
      setDisplayedTemplates(loaded);
      setMatchedTotal(totalTemplatesCount);
      setHasMore(loaded.length < totalTemplatesCount);
      setIsLoading(false);
      setLoadError(null);
      return;
    }

    const cacheKey = `${selectedCategory || ""}|${debouncedQuery.toLowerCase()}`;
    const cached = queryCacheRef.current.get(cacheKey);
    if (cached) {
      setDisplayedTemplates(cached.items);
      setMatchedTotal(cached.total);
      setHasMore(cached.hasMore);
      setIsLoading(false);
      setLoadError(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const params = new URLSearchParams();
    if (selectedCategory) params.set("category", selectedCategory);
    if (debouncedQuery) params.set("q", debouncedQuery);
    params.set("offset", "0");
    params.set("limit", String(FILTER_PAGE_LIMIT));

    setIsLoading(true);
    setLoadError(null);

    fetch(`/api/form?${params.toString()}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP_${res.status}`);
        return res.json();
      })
      .then((json) => {
        if (controller.signal.aborted) return;
        const items: TemplateSummary[] = Array.isArray(json?.data) ? json.data : [];
        const total = typeof json?.total === "number" ? json.total : items.length;
        const more = Boolean(json?.hasMore);
        queryCacheRef.current.set(cacheKey, { items, total, hasMore: more });
        setDisplayedTemplates(items);
        setMatchedTotal(total);
        setHasMore(more);
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === "AbortError") return;
        setLoadError("서식 목록을 불러오는 중 일시적인 오류가 발생했습니다. 다시 시도해 주세요.");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [selectedCategory, debouncedQuery, totalTemplatesCount]);

  const handleSelectCategory = (catKey: string | null) => {
    if (selectedCategory === catKey) {
      setSelectedCategory(null);
    } else {
      setSelectedCategory(catKey);
    }
    setTimeout(() => {
      gridSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  };

  const handleLoadMore = useCallback(async () => {
    if (isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    setLoadError(null);

    try {
      const params = new URLSearchParams();
      if (selectedCategory) params.set("category", selectedCategory);
      if (debouncedQuery) params.set("q", debouncedQuery);
      params.set("offset", String(displayedTemplates.length));
      params.set("limit", String(LOAD_MORE_BATCH));

      const res = await fetch(`/api/form?${params.toString()}`);
      if (!res.ok) throw new Error(`HTTP_${res.status}`);
      const json = await res.json();
      const nextBatch: TemplateSummary[] = Array.isArray(json?.data) ? json.data : [];
      const total = typeof json?.total === "number" ? json.total : matchedTotal;
      const more = Boolean(json?.hasMore);

      const seen = new Set(displayedTemplates.map((t) => t.id));
      const merged = [...displayedTemplates, ...nextBatch.filter((t) => !seen.has(t.id))];

      setDisplayedTemplates(merged);
      setMatchedTotal(total);
      setHasMore(more && merged.length < total);

      if (!selectedCategory && !debouncedQuery) {
        unfilteredLoadedRef.current = merged;
      } else {
        const cacheKey = `${selectedCategory || ""}|${debouncedQuery.toLowerCase()}`;
        queryCacheRef.current.set(cacheKey, {
          items: merged,
          total,
          hasMore: more && merged.length < total,
        });
      }
    } catch {
      setLoadError("추가 서식을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, hasMore, selectedCategory, debouncedQuery, displayedTemplates, matchedTotal]);

  const remainingCount = Math.max(0, matchedTotal - displayedTemplates.length);

  return (
    <div className="container animate-fade-in" style={{ padding: "40px 24px" }}>
      {/* 1. 헤더 정보 */}
      <div className="docs-header" style={{ marginBottom: "32px", textAlign: "center" }}>
        <span
          style={{
            backgroundColor: "var(--color-primary-light)",
            color: "var(--color-primary)",
            padding: "6px 16px",
            borderRadius: "20px",
            fontSize: "0.85rem",
            fontWeight: 700,
          }}
        >
          마음데이타 FORM - {totalTemplatesCount}+종 무료 서식 빅데이터 라이브러리
        </span>
        <h1 className="hero-title" style={{ marginTop: "16px", marginBottom: "12px" }}>
          스마트 무료 서식 센터
        </h1>
        <p className="hero-subtitle" style={{ maxWidth: "650px", margin: "0 auto", fontSize: "1.05rem" }}>
          계약·노무·법률·행정·세무 등 {totalTemplatesCount}여 종의 실무 서식을 회원가입 없이 실시간 입력하고 최적화된 A4 비율의 PDF로 저장 및 즉시 인쇄하세요.
        </p>
      </div>

      {/* 3. 검색 폼 */}
      <div style={{ position: "relative", width: "100%", maxWidth: "600px", margin: "0 auto 24px auto" }}>
        <input
          type="text"
          maxLength={80}
          placeholder="필요한 서식명 또는 카테고리 검색 (예: 사직서, 근로계약서, 지출결의서...)"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{
            width: "100%",
            padding: "16px 20px",
            paddingRight: "50px",
            border: "1.5px solid var(--color-border)",
            borderRadius: "16px",
            backgroundColor: "var(--bg-color-card)",
            color: "var(--color-text-main)",
            fontSize: "1.05rem",
            boxShadow: "var(--shadow-sm)",
            outline: "none",
            transition: "all 0.3s ease",
          }}
          onFocus={(e) => (e.target.style.borderColor = "var(--color-primary)")}
          onBlur={(e) => (e.target.style.borderColor = "var(--color-border)")}
        />
        <span style={{ position: "absolute", right: "20px", top: "18px", fontSize: "1.2rem", opacity: 0.6 }}>🔍</span>
      </div>

      {/* 3-1. 카테고리 빠른 필터 바 */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: "8px",
          marginBottom: "28px",
        }}
      >
        <button
          type="button"
          onClick={() => handleSelectCategory(null)}
          style={{
            padding: "8px 16px",
            borderRadius: "24px",
            fontSize: "0.88rem",
            fontWeight: 700,
            border: !selectedCategory ? "1.5px solid var(--color-primary)" : "1.5px solid var(--color-border)",
            backgroundColor: !selectedCategory ? "var(--color-primary)" : "var(--bg-color-card)",
            color: !selectedCategory ? "#ffffff" : "var(--color-text-main)",
            cursor: "pointer",
            transition: "all 0.2s ease",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          🌐 전체 ({totalTemplatesCount})
        </button>
        {FORM_CATEGORIES.map((cat) => {
          const isCatActive = selectedCategory === cat.key;
          return (
            <button
              key={cat.key}
              type="button"
              onClick={() => handleSelectCategory(cat.key)}
              style={{
                padding: "8px 16px",
                borderRadius: "24px",
                fontSize: "0.88rem",
                fontWeight: 700,
                border: isCatActive ? "1.5px solid var(--color-primary)" : "1.5px solid var(--color-border)",
                backgroundColor: isCatActive ? "var(--color-primary)" : "var(--bg-color-card)",
                color: isCatActive ? "#ffffff" : "var(--color-text-main)",
                cursor: "pointer",
                transition: "all 0.2s ease",
                boxShadow: isCatActive ? "0 4px 12px rgba(49, 130, 246, 0.25)" : "var(--shadow-sm)",
              }}
            >
              {cat.title.split(" ")[0]} {cat.key} ({categoryCounts[cat.key] || 0}종)
            </button>
          );
        })}
      </div>

      {/* 3-2. 검색바·필터 하단 광고 배너 (초기 뷰포트 CLS 방지) */}
      <AdSpace format="horizontal" style={{ width: "100%", margin: "0 auto 36px auto" }} />

      {/* 4. 카테고리 대형 진열판 */}
      <div style={{ marginBottom: "56px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
          <h2 style={{ fontSize: "1.35rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0, paddingLeft: "4px" }}>
            🗂️ 카테고리별 전체 서식 찾아보기
          </h2>
          {selectedCategory && (
            <button
              type="button"
              onClick={() => handleSelectCategory(null)}
              style={{
                fontSize: "0.82rem",
                color: "var(--color-primary)",
                background: "none",
                border: "none",
                cursor: "pointer",
                fontWeight: 700,
              }}
            >
              전체 카테고리 보기 ↺
            </button>
          )}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))",
            gap: "24px",
          }}
        >
          {FORM_CATEGORIES.map((cat) => {
            const isCatActive = selectedCategory === cat.key;
            return (
              <div
                key={cat.key}
                className="card"
                onClick={() => handleSelectCategory(cat.key)}
                style={{
                  padding: "24px",
                  border: isCatActive ? "2px solid var(--color-primary)" : `1.5px solid ${cat.borderColor}`,
                  background: cat.color,
                  display: "flex",
                  flexDirection: "column",
                  gap: "14px",
                  borderRadius: "var(--radius-md)",
                  transition: "var(--transition-smooth)",
                  cursor: "pointer",
                  boxShadow: isCatActive ? "0 8px 24px rgba(49, 130, 246, 0.18)" : "var(--shadow-sm)",
                  transform: isCatActive ? "translateY(-2px)" : "none",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                  <div>
                    <h3 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "6px" }}>
                      {cat.title}
                    </h3>
                    <p style={{ fontSize: "0.85rem", color: "var(--color-text-sub)", lineHeight: 1.4, margin: 0 }}>
                      {cat.desc}
                    </p>
                  </div>
                  <span
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      color: isCatActive ? "var(--color-primary)" : "var(--color-text-desc)",
                      backgroundColor: isCatActive ? "var(--color-primary-light)" : "var(--bg-color-card)",
                      padding: "4px 10px",
                      borderRadius: "12px",
                      whiteSpace: "nowrap",
                      border: "1px solid var(--color-border)",
                    }}
                  >
                    {isCatActive ? "선택됨 ✓" : `전체 (${categoryCounts[cat.key] || 0}종) →`}
                  </span>
                </div>

                {/* 하부 소분류 태그 리스트 */}
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "4px" }}>
                  {cat.subcategories.map((sub) => (
                    <Link
                      key={sub.tag}
                      href={`/form/tag/${encodeURIComponent(sub.tag)}`}
                      prefetch={false}
                      onClick={(e) => {
                        e.stopPropagation();
                      }}
                      className="fc-sub-chip"
                    >
                      {sub.name}
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 5. 필터링된 서식 목록 영역 */}
      <div ref={gridSectionRef} style={{ scrollMarginTop: "20px", marginBottom: "56px" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "20px",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <h2 style={{ fontSize: "1.25rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0 }}>
              📄{" "}
              {debouncedQuery
                ? `"${debouncedQuery}" 검색 결과`
                : selectedCategory
                  ? `"${selectedCategory}" 카테고리 전체 서식`
                  : "인기 · 대표 무료 서식"}
            </h2>
            {(selectedCategory || debouncedQuery) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory(null);
                  setSearchQuery("");
                  setDebouncedQuery("");
                }}
                style={{
                  backgroundColor: "var(--color-primary-light)",
                  color: "var(--color-primary)",
                  border: "none",
                  borderRadius: "15px",
                  padding: "4px 12px",
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                전체 보기 ✕
              </button>
            )}
          </div>
          <div style={{ fontSize: "0.85rem", color: "var(--color-text-desc)" }}>
            {isLoading ? "서식 조회 중..." : <>검색 결과: <strong>{matchedTotal}</strong>개 양식</>}
          </div>
        </div>

        {loadError && (
          <div
            style={{
              marginBottom: "16px",
              padding: "12px 16px",
              borderRadius: "12px",
              border: "1px solid var(--color-danger)",
              color: "var(--color-danger)",
              fontSize: "0.86rem",
              fontWeight: 600,
            }}
          >
            {loadError}
          </div>
        )}

        {isLoading ? (
          <div className="docs-grid">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div key={idx} className="doc-card" style={{ minHeight: "220px" }}>
                <div className="skeleton-pulse" style={{ width: "60px", height: "14px", borderRadius: "4px", marginBottom: "10px" }} />
                <div className="skeleton-pulse" style={{ width: "75%", height: "20px", borderRadius: "6px", marginBottom: "12px" }} />
                <div className="skeleton-pulse" style={{ width: "100%", height: "44px", borderRadius: "6px" }} />
              </div>
            ))}
          </div>
        ) : displayedTemplates.length > 0 ? (
          <>
            <div className="docs-grid">
              {displayedTemplates.map((tpl) => (
                <div key={tpl.id} className="doc-card" style={{ position: "relative" }}>
                  {tpl.popular && <span className="fc-pop-badge">인기</span>}

                  <span className="fc-cat-badge">{getCategoryBadgeLabel(tpl.category)}</span>

                  <Link
                    href={`/form/${encodeURIComponent(tpl.id)}`}
                    prefetch={false}
                    className="doc-card-title"
                    style={{
                      fontSize: "1.1rem",
                      textDecoration: "none",
                      display: "block",
                      color: "var(--color-text-main)",
                    }}
                  >
                    {tpl.title}
                  </Link>
                  <div className="doc-card-desc" style={{ minHeight: "60px", marginBottom: "16px" }}>
                    {tpl.desc}
                  </div>

                  {tpl.fieldLabels.length > 0 && (
                    <div style={{ marginBottom: "20px" }}>
                      <div
                        style={{
                          fontSize: "0.75rem",
                          fontWeight: 700,
                          color: "var(--color-text-desc)",
                          marginBottom: "6px",
                        }}
                      >
                        포함되는 표준 항목:
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                        {tpl.fieldLabels.map((label, i) => (
                          <span key={i} className="fc-field-chip">
                            {label}
                          </span>
                        ))}
                        {tpl.totalFields > 4 && (
                          <span style={{ fontSize: "0.7rem", color: "var(--color-text-desc)", padding: "1px 4px" }}>
                            외 {tpl.totalFields - 4}개
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="doc-card-actions" style={{ marginTop: "auto" }}>
                    <Link
                      href={`/form/${encodeURIComponent(tpl.id)}`}
                      prefetch={false}
                      className="btn-card-action primary"
                      style={{ display: "block" }}
                    >
                      웹에서 작성 &amp; PDF 저장
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            {hasMore && remainingCount > 0 && (
              <div style={{ textAlign: "center", marginTop: "32px" }}>
                <button
                  type="button"
                  disabled={isLoadingMore}
                  onClick={handleLoadMore}
                  className="btn-secondary"
                  style={{
                    padding: "12px 28px",
                    fontSize: "0.95rem",
                    fontWeight: 700,
                    borderRadius: "12px",
                    cursor: isLoadingMore ? "wait" : "pointer",
                    border: "1.5px solid var(--color-border)",
                    opacity: isLoadingMore ? 0.7 : 1,
                  }}
                >
                  {isLoadingMore
                    ? "서식 불러오는 중..."
                    : `📂 무료 서식 더 보기 (+${Math.min(LOAD_MORE_BATCH, remainingCount)}종 / 남은 ${remainingCount}종)`}
                </button>
              </div>
            )}
          </>
        ) : (
          <div
            style={{
              textAlign: "center",
              padding: "64px 24px",
              backgroundColor: "var(--bg-color-card)",
              borderRadius: "var(--radius-md)",
              border: "1.5px dashed var(--color-primary)",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <span style={{ fontSize: "3rem" }}>💡</span>
            <h3
              style={{
                fontSize: "1.25rem",
                fontWeight: 800,
                marginTop: "16px",
                marginBottom: "8px",
                color: "var(--color-text-main)",
              }}
            >
              검색 결과에 맞는 무료 서식이 없습니다
            </h3>
            <p
              style={{
                color: "var(--color-text-sub)",
                fontSize: "0.95rem",
                maxWidth: "550px",
                margin: "0 auto 24px auto",
                lineHeight: 1.6,
              }}
            >
              마음데이타 FORM은 회원가입 없는 순수 무료 서식 센터입니다. 요청하시는 양식을 전문 법적 검토를 거쳐 영업일 기준 1일 이내에 제작 및 시스템에 무료 배포해 드립니다.
            </p>
            <button
              type="button"
              onClick={() => setIsFeedbackOpen(true)}
              className="btn-primary"
              style={{
                padding: "12px 32px",
                fontSize: "0.95rem",
                borderRadius: "10px",
                cursor: "pointer",
                border: "none",
              }}
            >
              ⚡ 서식 무료 제작 신청하기
            </button>
          </div>
        )}
      </div>

      {/* 6. 건의 및 문의 하단 배너 */}
      <div
        className="card"
        style={{
          textAlign: "center",
          background: "linear-gradient(135deg, var(--bg-color-card) 0%, var(--color-primary-light) 100%)",
          borderRadius: "var(--radius-md)",
          padding: "40px 24px",
        }}
      >
        <h2 style={{ fontSize: "1.3rem", fontWeight: 800, marginBottom: "10px" }}>
          💡 기업 대량 맞춤 서식 구축 문의
        </h2>
        <p
          style={{
            color: "var(--color-text-sub)",
            fontSize: "0.95rem",
            marginBottom: "20px",
            maxWidth: "600px",
            margin: "0 auto 20px auto",
          }}
        >
          사내 전용 결재라인 매핑, 자사 전용 템플릿의 실시간 A4 PDF 출력 자동화 솔루션이 필요한 기업 고객은 문의해 주세요.
        </p>
        <button
          type="button"
          onClick={() => setIsFeedbackOpen(true)}
          className="btn-secondary"
          style={{
            padding: "10px 24px",
            fontSize: "0.9rem",
            cursor: "pointer",
            border: "1px solid var(--color-border)",
          }}
        >
          기업 맞춤 서식 솔루션 문의
        </button>
      </div>

      {isFeedbackOpen && (
        <FeedbackModal isOpen={isFeedbackOpen} onClose={() => setIsFeedbackOpen(false)} />
      )}
    </div>
  );
}
