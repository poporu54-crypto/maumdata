"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import type { TemplateSummary } from "@/lib/formSummaries";
import { FORM_CATEGORIES_META, FORM_CATEGORY_MAP, type CategoryMeta } from "@/lib/formLayoutEngine";
import AdSpace from "@/components/AdSpace";

const FeedbackModal = dynamic(() => import("@/components/FeedbackModal"), {
  ssr: false,
});

const QUICK_POPULAR_CHIPS = [
  { id: "contract", label: "표준 근로계약서" },
  { id: "estimate", label: "표준 견적서" },
  { id: "resignation", label: "사직서" },
  { id: "hr_decommission_cert", label: "해촉증명서" },
  { id: "realty_free_residence_cert", label: "무상거주사실확인서" },
  { id: "iou", label: "금전차용증" },
  { id: "generic_nda", label: "비밀유지계약서" },
  { id: "life_field_trip_application", label: "교외체험학습 신청서" },
  { id: "resume", label: "표준 이력서" },
  { id: "generic_certification_of_contents", label: "내용증명서" },
];

function CategoryVectorIcon({ name, color }: { name: CategoryMeta["iconName"]; color: string }) {
  const props = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: color, strokeWidth: 2.1, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (name) {
    case "users":
      return <svg {...props}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>;
    case "handshake":
      return <svg {...props}><path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/></svg>;
    case "building":
      return <svg {...props}><rect width="16" height="20" x="4" y="2" rx="2" ry="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/></svg>;
    case "scale":
      return <svg {...props}><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/></svg>;
    case "wallet":
      return <svg {...props}><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></svg>;
    case "folder":
      return <svg {...props}><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>;
    case "briefcase":
      return <svg {...props}><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/></svg>;
    case "landmark":
      return <svg {...props}><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg>;
    case "user":
      return <svg {...props}><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>;
    case "cpu":
    default:
      return <svg {...props}><rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/></svg>;
  }
}

const LOAD_MORE_BATCH = 60;
const FILTER_PAGE_LIMIT = 100;

interface CachedQueryEntry {
  items: TemplateSummary[];
  total: number;
  hasMore: boolean;
}

function getCategoryBadgeLabel(category: string): string {
  const meta = FORM_CATEGORY_MAP.get(category);
  return meta ? meta.shortLabel : category || "서식";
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
  const [sortMode, setSortMode] = useState<"popular" | "alpha">("popular");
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

  // 카테고리 전환, 검색어 입력 또는 가나다순 정렬 시에만 온디맨드 조회 (초기 마운트 시 SSR 데이터 그대로 사용)
  useEffect(() => {
    const isFiltered = Boolean(selectedCategory || debouncedQuery || sortMode !== "popular");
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

    const cacheKey = `${selectedCategory || ""}|${debouncedQuery.toLowerCase()}|${sortMode}`;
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
    if (sortMode === "alpha") params.set("sort", "alpha");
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
        const pool = unfilteredLoadedRef.current;
        const q = debouncedQuery.trim().toLowerCase();
        const fallback = pool.filter((item) => {
          if (selectedCategory && item.category !== selectedCategory) return false;
          if (!q) return true;
          return (
            item.title.toLowerCase().includes(q) ||
            (item.desc || "").toLowerCase().includes(q) ||
            (Array.isArray(item.tags) && item.tags.some((t) => t.toLowerCase().includes(q)))
          );
        });
        if (sortMode === "alpha") {
          fallback.sort((a, b) => a.title.localeCompare(b.title, "ko"));
        }
        if (pool.length > 0) {
          setDisplayedTemplates(fallback);
          setMatchedTotal(fallback.length);
          setHasMore(false);
          setLoadError("서버 연결이 지연되어 현재 로드된 서식 목록에서 검색 결과를 표시합니다.");
        } else {
          setLoadError("서식 목록을 불러오는 중 일시적인 오류가 발생했습니다. 다시 시도해 주세요.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [selectedCategory, debouncedQuery, sortMode, totalTemplatesCount]);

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
      if (sortMode === "alpha") params.set("sort", "alpha");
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

      if (!selectedCategory && !debouncedQuery && sortMode === "popular") {
        unfilteredLoadedRef.current = merged;
      } else {
        const cacheKey = `${selectedCategory || ""}|${debouncedQuery.toLowerCase()}|${sortMode}`;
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
  }, [isLoadingMore, hasMore, selectedCategory, debouncedQuery, sortMode, displayedTemplates, matchedTotal]);

  const isSearching = Boolean(searchQuery.trim());
  const remainingCount = Math.max(0, matchedTotal - displayedTemplates.length);

  return (
    <div className="animate-fade-in" style={{ padding: "36px 0 48px 0" }}>
      <div className="container">
      {/* 1. 헤더 정보 (Executive Page Header) */}
      <div className="docs-header" style={{ marginBottom: "28px" }}>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            backgroundColor: "var(--color-primary-light)",
            color: "var(--color-primary)",
            padding: "5px 13px",
            borderRadius: "999px",
            fontSize: "0.8rem",
            fontWeight: 800,
            marginBottom: "12px",
          }}
        >
          마음데이타 FORM · {totalTemplatesCount}+종 무료 서식 라이브러리
        </span>
        <h1
          style={{
            fontSize: "2.1rem",
            fontWeight: 850,
            color: "var(--color-text-main)",
            letterSpacing: "-0.03em",
            margin: "0 0 10px 0",
            wordBreak: "keep-all",
          }}
        >
          스마트 무료 서식 센터
        </h1>
        <p
          style={{
            fontSize: "1rem",
            color: "var(--color-text-sub)",
            lineHeight: 1.6,
            margin: 0,
            maxWidth: "740px",
            wordBreak: "keep-all",
          }}
        >
          계약·노무·법률·행정·세무 등 {totalTemplatesCount}여 종의 실무 서식을 회원가입 없이 실시간 입력하고 최적화된 A4 비율의 PDF로 저장 및 즉시 인쇄하세요.
        </p>
      </div>

      {/* 3. 검색 폼 + 인기 바로가기 칩 */}
      <div style={{ position: "relative", width: "100%", maxWidth: "740px", margin: "0 0 12px 0" }}>
        <input
          type="text"
          maxLength={80}
          placeholder="필요한 서식명 또는 키워드 검색 (예: 해촉증명서, 무상거주, 견적서, 반성문, 정관...)"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{
            width: "100%",
            padding: "16px 20px",
            paddingRight: searchQuery ? "86px" : "50px",
            border: "1.5px solid var(--color-border)",
            borderRadius: "16px",
            backgroundColor: "var(--bg-color-card)",
            color: "var(--color-text-main)",
            fontSize: "1.02rem",
            boxShadow: "var(--shadow-sm)",
            outline: "none",
            transition: "all 0.3s ease",
          }}
          onFocus={(e) => (e.target.style.borderColor = "var(--color-primary)")}
          onBlur={(e) => (e.target.style.borderColor = "var(--color-border)")}
        />
        {searchQuery && (
          <button
            type="button"
            aria-label="검색어 지우기"
            onClick={() => {
              setSearchQuery("");
              setDebouncedQuery("");
            }}
            style={{
              position: "absolute",
              right: "48px",
              top: "50%",
              transform: "translateY(-50%)",
              background: "var(--bg-color-main)",
              border: "1px solid var(--color-border)",
              borderRadius: "50%",
              width: "24px",
              height: "24px",
              fontSize: "0.75rem",
              cursor: "pointer",
              color: "var(--color-text-sub)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            ✕
          </button>
        )}
        <span
          aria-hidden="true"
          style={{
            position: "absolute",
            right: "18px",
            top: "50%",
            transform: "translateY(-50%)",
            color: "var(--color-text-desc)",
            display: "inline-flex",
            alignItems: "center",
            pointerEvents: "none",
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
        </span>
      </div>

      {/* 많이 찾는 대표 서식 1초 바로가기 칩 (검색 중에는 자동 접힘하여 결과가 첫 화면에 바로 노출) */}
      {!isSearching && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px", marginBottom: "18px" }}>
          <span style={{ fontSize: "0.76rem", fontWeight: 800, color: "var(--color-text-desc)", marginRight: "4px" }}>
            자주 찾는 양식:
          </span>
          {QUICK_POPULAR_CHIPS.map((chip) => (
            <Link
              key={chip.id}
              href={`/form/${chip.id}`}
              prefetch={false}
              style={{
                fontSize: "0.77rem",
                fontWeight: 700,
                padding: "4px 11px",
                borderRadius: "999px",
                backgroundColor: "var(--bg-color-card)",
                border: "1px solid var(--color-border)",
                color: "var(--color-text-sub)",
                textDecoration: "none",
                whiteSpace: "nowrap",
              }}
            >
              {chip.label}
            </Link>
          ))}
        </div>
      )}

      {/* 3-1. 카테고리 빠른 필터 바 (10대 분야) */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "flex-start",
          gap: "8px",
          marginBottom: "28px",
        }}
      >
        <button
          type="button"
          onClick={() => handleSelectCategory(null)}
          style={{
            padding: "8px 14px",
            borderRadius: "24px",
            fontSize: "0.84rem",
            fontWeight: 700,
            border: !selectedCategory ? "1.5px solid var(--color-primary)" : "1.5px solid var(--color-border)",
            backgroundColor: !selectedCategory ? "var(--color-primary)" : "var(--bg-color-card)",
            color: !selectedCategory ? "#ffffff" : "var(--color-text-main)",
            cursor: "pointer",
            transition: "all 0.2s ease",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          전체 ({totalTemplatesCount})
        </button>
        {FORM_CATEGORIES_META.map((cat) => {
          const isCatActive = selectedCategory === cat.key;
          return (
            <button
              key={cat.key}
              type="button"
              onClick={() => handleSelectCategory(cat.key)}
              style={{
                padding: "8px 14px",
                borderRadius: "24px",
                fontSize: "0.84rem",
                fontWeight: 700,
                border: isCatActive ? `1.5px solid ${cat.accent}` : "1.5px solid var(--color-border)",
                backgroundColor: isCatActive ? cat.accent : "var(--bg-color-card)",
                color: isCatActive ? "#ffffff" : "var(--color-text-main)",
                cursor: "pointer",
                transition: "all 0.2s ease",
                boxShadow: isCatActive ? "0 4px 12px rgba(49, 130, 246, 0.22)" : "var(--shadow-sm)",
              }}
            >
              {cat.shortLabel} ({categoryCounts[cat.key] || 0})
            </button>
          );
        })}
      </div>

      {/* 검색 중에는 광고/카테고리 대형 그리드를 접어 결과를 최상단에 즉시 표시 */}
      {!isSearching && (
        <>
          {/* 3-2. 검색바·필터 하단 광고 배너 (초기 뷰포트 CLS 방지) */}
          <AdSpace format="auto" minHeight={100} style={{ width: "100%", margin: "0 auto 36px auto" }} />

          {/* 4. 10대 카테고리 대형 진열판 (5x2 그리드) */}
          <div style={{ marginBottom: "52px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px" }}>
          <h2 style={{ fontSize: "1.3rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0, paddingLeft: "4px" }}>
            🗂️ 10대 분야별 전체 서식 찾아보기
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

        <div className="form-category-grid">
          {FORM_CATEGORIES_META.map((cat) => {
            const isCatActive = selectedCategory === cat.key;
            return (
              <div
                key={cat.key}
                className="card"
                onClick={() => handleSelectCategory(cat.key)}
                style={{
                  padding: "18px",
                  border: isCatActive ? `2px solid ${cat.accent}` : `1.5px solid ${cat.borderTint}`,
                  background: cat.bgTint,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: "12px",
                  borderRadius: "var(--radius-md)",
                  transition: "var(--transition-smooth)",
                  cursor: "pointer",
                  boxShadow: isCatActive ? "0 8px 24px rgba(49, 130, 246, 0.16)" : "var(--shadow-sm)",
                  transform: isCatActive ? "translateY(-2px)" : "none",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px" }}>
                    <span
                      style={{
                        width: "32px",
                        height: "32px",
                        borderRadius: "9px",
                        backgroundColor: "var(--bg-color-card)",
                        border: "1px solid var(--color-border)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <CategoryVectorIcon name={cat.iconName} color={cat.accent} />
                    </span>
                    <span
                      style={{
                        fontSize: "0.72rem",
                        fontWeight: 800,
                        color: isCatActive ? "#ffffff" : cat.accent,
                        backgroundColor: isCatActive ? cat.accent : "var(--bg-color-card)",
                        padding: "3px 8px",
                        borderRadius: "10px",
                        whiteSpace: "nowrap",
                        border: "1px solid var(--color-border)",
                      }}
                    >
                      {isCatActive ? "선택됨 ✓" : `${categoryCounts[cat.key] || 0}종`}
                    </span>
                  </div>
                  <h3 style={{ fontSize: "1rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0 }}>
                    {cat.title}
                  </h3>
                  <p style={{ fontSize: "0.78rem", color: "var(--color-text-sub)", lineHeight: 1.4, margin: 0, wordBreak: "keep-all" }}>
                    {cat.desc}
                  </p>
                </div>

                {/* 하부 소분류 태그 리스트 */}
                <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
                  {cat.subcategories.slice(0, 3).map((sub) => (
                    <Link
                      key={`${cat.key}-${sub.name}`}
                      href={`/form/tag/${encodeURIComponent(sub.tag)}`}
                      prefetch={false}
                      onClick={(e) => {
                        e.stopPropagation();
                      }}
                      className="fc-sub-chip"
                      style={{ fontSize: "0.72rem", padding: "3px 8px" }}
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
        </>
      )}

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
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <div style={{ display: "inline-flex", border: "1px solid var(--color-border)", borderRadius: "10px", overflow: "hidden", backgroundColor: "var(--bg-color-card)" }}>
              <button
                type="button"
                onClick={() => setSortMode("popular")}
                style={{
                  padding: "5px 11px",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  border: "none",
                  cursor: "pointer",
                  backgroundColor: sortMode === "popular" ? "var(--color-primary)" : "transparent",
                  color: sortMode === "popular" ? "#ffffff" : "var(--color-text-sub)",
                }}
              >
                인기순
              </button>
              <button
                type="button"
                onClick={() => setSortMode("alpha")}
                style={{
                  padding: "5px 11px",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  border: "none",
                  cursor: "pointer",
                  backgroundColor: sortMode === "alpha" ? "var(--color-primary)" : "transparent",
                  color: sortMode === "alpha" ? "#ffffff" : "var(--color-text-sub)",
                }}
              >
                가나다순
              </button>
            </div>
            <div style={{ fontSize: "0.85rem", color: "var(--color-text-desc)" }}>
              {isLoading ? "서식 조회 중..." : <>표시 결과: <strong>{matchedTotal}</strong>종</>}
            </div>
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
                <div
                  key={tpl.id}
                  className="doc-card"
                  style={{ position: "relative", display: "flex", flexDirection: "column" }}
                >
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
        style={{
          textAlign: "center",
          background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
          border: "1px solid rgba(148, 163, 184, 0.22)",
          borderRadius: "20px",
          padding: "40px 24px",
          color: "#f8fafc",
          boxShadow: "var(--shadow-md)",
        }}
      >
        <span
          style={{
            display: "inline-block",
            padding: "4px 12px",
            borderRadius: "999px",
            backgroundColor: "rgba(59, 130, 246, 0.2)",
            border: "1px solid rgba(96, 165, 250, 0.35)",
            color: "#93c5fd",
            fontSize: "0.75rem",
            fontWeight: 800,
            marginBottom: "12px",
          }}
        >
          ENTERPRISE CUSTOM FORM
        </span>
        <h2 style={{ fontSize: "1.35rem", fontWeight: 850, color: "#ffffff", marginBottom: "10px", wordBreak: "keep-all" }}>
          기업 대량 맞춤 서식 구축 문의
        </h2>
        <p
          style={{
            color: "#cbd5e1",
            fontSize: "0.95rem",
            lineHeight: 1.6,
            maxWidth: "600px",
            margin: "0 auto 22px auto",
            wordBreak: "keep-all",
          }}
        >
          사내 전용 결재라인 매핑, 자사 전용 템플릿의 실시간 A4 PDF 출력 자동화 솔루션이 필요한 기업 고객은 문의해 주세요.
        </p>
        <button
          type="button"
          onClick={() => setIsFeedbackOpen(true)}
          className="btn-primary"
          style={{
            padding: "11px 26px",
            fontSize: "0.92rem",
            fontWeight: 800,
            borderRadius: "10px",
            cursor: "pointer",
            border: "none",
          }}
        >
          기업 맞춤 서식 솔루션 문의
        </button>
      </div>

      {isFeedbackOpen && (
        <FeedbackModal isOpen={isFeedbackOpen} onClose={() => setIsFeedbackOpen(false)} />
      )}
      </div>
    </div>
  );
}
