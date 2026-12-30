"use client";

import React, { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { validateBizrNo } from "@/lib/bizValidation";
import { vibrateDevice } from "@/lib/appBridge";

interface SuggestBizItem {
  b_no: string;
  b_nm: string;
  p_nm: string;
  b_sector: string;
  b_stt: string;
  b_stt_cd: string;
  market_board: "KOSPI" | "KOSDAQ" | null;
  employees: number;
}

const DONG_SUGGEST_ENTRIES: Array<{ label: string; aliases: string[]; dongCd: string }> = [
  { label: "서울 강남구 역삼1동 상권", aliases: ["역삼", "역삼동", "역삼1동"], dongCd: "1168064000" },
  { label: "서울 강남구 역삼2동 상권", aliases: ["역삼2동"], dongCd: "1168065000" },
  { label: "경기 성남시 분당구 삼평동(판교) 상권", aliases: ["판교", "삼평동", "분당 삼평동"], dongCd: "4113565500" },
  { label: "부산 해운대구 우1동(센텀) 상권", aliases: ["해운대", "우동", "우1동", "센텀"], dongCd: "2635051000" },
  { label: "서울 동작구 사당1동 상권", aliases: ["사당", "사당동", "사당1동"], dongCd: "1159062000" },
  { label: "대구 수성구 범어1동 상권", aliases: ["범어", "범어동", "범어1동"], dongCd: "2726051000" },
  { label: "인천 남동구 구월1동 상권", aliases: ["구월", "구월동", "구월1동"], dongCd: "2820051000" },
  { label: "대전 서구 둔산2동 상권", aliases: ["둔산", "둔산동", "둔산2동"], dongCd: "3017064000" },
  { label: "제주 제주시 노형동 상권", aliases: ["노형", "노형동"], dongCd: "5011066000" },
];

const suggestMemoryCache = new Map<string, SuggestBizItem[]>();

const BusinessCardScannerModal = dynamic(() => import("./BusinessCardScannerModal"), {
  ssr: false,
});

export default function SearchForm({ initialQuery = "" }: { initialQuery?: string } = {}) {
  const [query, setQuery] = useState(initialQuery);
  const [error, setError] = useState("");
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [suggestions, setSuggestions] = useState<SuggestBizItem[]>([]);
  const [isSuggestOpen, setIsSuggestOpen] = useState(false);
  const [isSuggestLoading, setIsSuggestLoading] = useState(false);
  const [activeSuggestIdx, setActiveSuggestIdx] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const suggestAbortRef = useRef<AbortController | null>(null);
  const router = useRouter();

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  // 바깥 클릭 시 자동완성 드롭다운 닫기
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsSuggestOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const matchedDongs = (() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return DONG_SUGGEST_ENTRIES.filter(
      (d) => d.aliases.some((a) => a.includes(q) || q.includes(a)) || d.label.toLowerCase().includes(q)
    ).slice(0, 2);
  })();

  // 사용자가 2글자 이상 직접 타이핑할 때만 280ms 디바운스 + AbortController + 메모리 캐시로 자동완성 조회
  const hasTypedRef = useRef(false);
  useEffect(() => {
    if (!hasTypedRef.current) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      suggestAbortRef.current?.abort();
      setSuggestions([]);
      setIsSuggestLoading(false);
      return;
    }

    const cacheKey = trimmed.toLowerCase();
    const cached = suggestMemoryCache.get(cacheKey);
    if (cached) {
      setSuggestions(cached);
      setIsSuggestLoading(false);
      return;
    }

    const timer = window.setTimeout(() => {
      suggestAbortRef.current?.abort();
      const controller = new AbortController();
      suggestAbortRef.current = controller;
      setIsSuggestLoading(true);

      fetch(`/api/search/suggest?q=${encodeURIComponent(trimmed)}`, {
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : { items: [] }))
        .then((json) => {
          if (controller.signal.aborted) return;
          const items: SuggestBizItem[] = Array.isArray(json?.items) ? json.items : [];
          suggestMemoryCache.set(cacheKey, items);
          setSuggestions(items);
        })
        .catch(() => {
          // ignore abort / transient network errors
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsSuggestLoading(false);
          }
        });
    }, 280);

    return () => {
      window.clearTimeout(timer);
    };
  }, [query]);

  // 사업자번호(10자리: XXX-XX-XXXXX) 및 법인등록번호(11~13자리: XXXXXX-XXXXXXX) 자동 포맷팅
  const formatBusinessNumber = (value: string) => {
    const cleanValue = value.replace(/[^0-9]/g, "").slice(0, 13);
    if (cleanValue.length <= 3) {
      return cleanValue;
    } else if (cleanValue.length <= 5) {
      return `${cleanValue.slice(0, 3)}-${cleanValue.slice(3)}`;
    } else if (cleanValue.length <= 10) {
      return `${cleanValue.slice(0, 3)}-${cleanValue.slice(3, 5)}-${cleanValue.slice(5, 10)}`;
    } else {
      return `${cleanValue.slice(0, 6)}-${cleanValue.slice(6, 13)}`;
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    hasTypedRef.current = true;
    const rawValue = e.target.value;
    const isNumericOrHyphen = /^[0-9-]*$/.test(rawValue);
    
    if (isNumericOrHyphen) {
      const cleanDigits = rawValue.replace(/[^0-9]/g, "");
      if (cleanDigits.length <= 13) {
        setQuery(formatBusinessNumber(rawValue));
      }
    } else {
      setQuery(rawValue);
    }
    setError("");
    setIsSuggestOpen(true);
    setActiveSuggestIdx(-1);
  };

  const executeSearch = (targetQuery: string) => {
    const trimmed = targetQuery.trim();
    if (trimmed.length < 2) {
      setError("두 글자 이상 입력해 주세요.");
      return;
    }

    // 스마트 행정동 검색 매핑
    const dongMapping: Record<string, string> = {
      "역삼동": "1168064000",
      "역삼1동": "1168064000",
      "역삼2동": "1168065000",
      "우동": "2635051000",
      "우1동": "2635051000",
      "해운대우동": "2635051000",
      "해운대 우동": "2635051000",
      "사당동": "1159062000",
      "사당1동": "1159062000",
      "범어동": "2726051000",
      "범어1동": "2726051000",
      "삼평동": "4113565500",
      "분당 삼평동": "4113565500",
      "구월동": "2820051000",
      "구월1동": "2820051000",
      "치평동": "1224074500",
      "둔산동": "3017064000",
      "둔산2동": "3017064000",
      "삼산동": "3114057000",
      "보람동": "3611056000",
      "퇴계동": "5111066000",
      "성안동": "4311154500",
      "불당동": "4413356600",
      "불당1동": "4413356600",
      "효자동": "5211173000",
      "효자5동": "5211173000",
      "여천동": "1213080000",
      "제철동": "4711157000",
      "상남동": "4812353000",
      "노형동": "5011066000",
    };

    const navigateTo = (targetHref: string) => {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("maumdata:nav-start"));
      }
      startTransition(() => {
        router.push(targetHref);
      });
    };

    const targetDongCd = dongMapping[trimmed];
    if (targetDongCd) {
      navigateTo(`/stats/market-area/${targetDongCd}`);
      return;
    }

    const cleanNumber = trimmed.replace(/[^0-9]/g, "");
    const isOnlyNumberInput = /^[0-9-]*$/.test(trimmed);
    if (isOnlyNumberInput && cleanNumber.length === 10) {
      if (!validateBizrNo(cleanNumber)) {
        setError("유효하지 않은 사업자등록번호 형식입니다 (체크섬 수학적 검증 실패).");
        return;
      }
      navigateTo(`/biz/${cleanNumber}`);
    } else if (isOnlyNumberInput && cleanNumber.length === 13) {
      navigateTo(`/search?q=${cleanNumber}`);
    } else {
      navigateTo(`/search?q=${encodeURIComponent(trimmed)}`);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    executeSearch(query);
  };

  // 모바일/PC 추천 빠른 검색 키워드 칩 (시맨틱 Link 이동 + 스캔 트리거)
  const quickSuggestions: Array<
    | { label: string; icon: string; isScan: true }
    | { label: string; href: string; icon: string; isScan?: false }
  > = [
    { label: "명함/등록증 스캔", icon: "📷", isScan: true },
    { label: "삼성전자", href: `/search?q=${encodeURIComponent("삼성전자")}`, icon: "🏢" },
    { label: "토스", href: `/search?q=${encodeURIComponent("토스")}`, icon: "🦄" },
    { label: "스타벅스", href: `/search?q=${encodeURIComponent("스타벅스")}`, icon: "☕" },
    { label: "카카오", href: `/search?q=${encodeURIComponent("카카오")}`, icon: "🚀" },
    { label: "역삼동 상권", href: "/stats/market-area/1168064000", icon: "📍" },
  ];

  const totalSuggestCount = matchedDongs.length + suggestions.length;
  const showDropdown =
    isSuggestOpen && query.trim().length >= 2 && (totalSuggestCount > 0 || isSuggestLoading);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown || totalSuggestCount === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveSuggestIdx((prev) => (prev + 1) % totalSuggestCount);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveSuggestIdx((prev) => (prev <= 0 ? totalSuggestCount - 1 : prev - 1));
    } else if (e.key === "Escape") {
      setIsSuggestOpen(false);
      setActiveSuggestIdx(-1);
    } else if (e.key === "Enter" && activeSuggestIdx >= 0) {
      e.preventDefault();
      setIsSuggestOpen(false);
      if (activeSuggestIdx < matchedDongs.length) {
        router.push(`/stats/market-area/${matchedDongs[activeSuggestIdx].dongCd}`);
      } else {
        const biz = suggestions[activeSuggestIdx - matchedDongs.length];
        if (biz) router.push(`/biz/${biz.b_no}`);
      }
    }
  };

  return (
    <div ref={containerRef} style={{ marginBottom: "28px", position: "relative" }}>
      <form onSubmit={handleSearch}>
        <div
          className="search-input-box"
          style={{
            padding: "6px 8px 6px 20px",
            borderRadius: "20px",
            display: "flex",
            alignItems: "center",
            boxShadow: "0 10px 30px rgba(49, 130, 246, 0.08)",
            border: error ? "2px solid var(--color-danger)" : "1.5px solid var(--color-border)",
            backgroundColor: "var(--bg-color-card)",
            transition: "all 0.25s ease",
          }}
        >
          <div className="search-icon-wrap" style={{ fontSize: "1.3rem", marginRight: "12px", color: "var(--color-primary)", display: "flex", alignItems: "center" }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </div>

          <input
            type="text"
            placeholder="상호명 · 사업자번호 검색"
            aria-label="상호명, 사업자등록번호(10자리), 법인등록번호(13자리) 검색"
            value={query}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            onFocus={() => {
              if (query.trim().length >= 2 && (matchedDongs.length > 0 || suggestions.length > 0)) {
                setIsSuggestOpen(true);
              }
            }}
            aria-autocomplete="list"
            aria-expanded={showDropdown}
            style={{
              flex: 1,
              minWidth: 0,
              border: "none",
              background: "transparent",
              fontSize: "1.05rem", // iOS 사파리 자동 줌 방지(16px 이상)
              fontWeight: 600,
              color: "var(--color-text-main)",
              padding: "14px 8px 14px 0",
              outline: "none",
            }}
          />

          {query && (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => { setQuery(""); setError(""); }}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--color-text-desc)",
                cursor: "pointer",
                padding: "8px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: "50%",
                marginRight: "4px",
              }}
              aria-label="입력 지우기"
            >
              ✕
            </button>
          )}

          {/* 명함/사업자등록증 카메라 스캔 및 조회 버튼 그룹 */}
          <div className="search-action-group" style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
            <button
              type="button"
              className="search-scan-btn"
              onClick={() => {
                vibrateDevice(30);
                setIsScannerOpen(true);
              }}
              style={{
                height: "44px",
                background: "var(--bg-color-main)",
                border: "1px solid var(--color-border)",
                color: "var(--color-text-main)",
                cursor: "pointer",
                padding: "0 14px",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                borderRadius: "12px",
                fontSize: "0.9rem",
                fontWeight: 700,
                whiteSpace: "nowrap",
              }}
              title="명함 또는 사업자등록증 촬영 스캔"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 7V5a2 2 0 0 1 2-2h2" />
                <path d="M16 3h2a2 2 0 0 1 2 2v2" />
                <path d="M20 17v2a2 2 0 0 1-2 2h-2" />
                <path d="M8 21H6a2 2 0 0 1-2-2v-2" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              <span className="search-scan-label">스캔</span>
            </button>

            <button
              type="submit"
              disabled={isPending}
              className="btn-primary search-submit-btn"
              style={{
                height: "44px",
                borderRadius: "12px",
                padding: "0 22px",
                fontSize: "0.9rem",
                fontWeight: 700,
                whiteSpace: "nowrap",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 4px 12px rgba(49, 130, 246, 0.28)",
                border: "none",
                opacity: isPending ? 0.8 : 1,
                cursor: isPending ? "wait" : "pointer",
              }}
            >
              {isPending ? "조회 중..." : "조회"}
            </button>
          </div>
        </div>

        {error && (
          <p
            style={{
              color: "var(--color-danger)",
              fontSize: "0.85rem",
              fontWeight: 600,
              marginTop: "8px",
              paddingLeft: "16px",
              display: "flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <span>⚠️</span>
            <span>{error}</span>
          </p>
        )}
      </form>

      {showDropdown && (
        <div
          role="listbox"
          aria-label="기업 · 상권 자동완성"
          style={{
            position: "absolute",
            top: "64px",
            left: 0,
            right: 0,
            zIndex: 80,
            backgroundColor: "var(--bg-color-card)",
            border: "1px solid var(--color-border)",
            borderRadius: "16px",
            boxShadow: "0 16px 38px rgba(15, 23, 42, 0.18)",
            overflow: "hidden",
            padding: "6px",
          }}
        >
          {matchedDongs.map((dong, idx) => (
            <Link
              key={`dong-${dong.dongCd}`}
              href={`/stats/market-area/${dong.dongCd}`}
              prefetch={false}
              role="option"
              aria-selected={idx === activeSuggestIdx}
              onClick={() => setIsSuggestOpen(false)}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "10px",
                padding: "10px 12px",
                borderRadius: "10px",
                textDecoration: "none",
                backgroundColor:
                  idx === activeSuggestIdx ? "var(--color-primary-light)" : "transparent",
                color: "var(--color-text-main)",
              }}
            >
              <span style={{ fontSize: "0.88rem", fontWeight: 700 }}>
                📍 {dong.label}
              </span>
              <span
                style={{
                  fontSize: "0.72rem",
                  fontWeight: 700,
                  color: "var(--color-primary)",
                  whiteSpace: "nowrap",
                }}
              >
                상권 분석 ➔
              </span>
            </Link>
          ))}

          {suggestions.map((biz, i) => {
            const optionIdx = matchedDongs.length + i;
            const isInactive = biz.b_stt_cd === "02" || biz.b_stt_cd === "03";
            return (
              <Link
                key={biz.b_no}
                href={`/biz/${biz.b_no}`}
                prefetch={false}
                role="option"
                aria-selected={optionIdx === activeSuggestIdx}
                onClick={() => setIsSuggestOpen(false)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  padding: "10px 12px",
                  borderRadius: "10px",
                  textDecoration: "none",
                  backgroundColor:
                    optionIdx === activeSuggestIdx ? "var(--color-primary-light)" : "transparent",
                  color: "var(--color-text-main)",
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                    <strong style={{ fontSize: "0.9rem", fontWeight: 800 }}>
                      {biz.b_nm}
                    </strong>
                    {biz.market_board && (
                      <span
                        style={{
                          fontSize: "0.66rem",
                          fontWeight: 800,
                          padding: "1px 6px",
                          borderRadius: "4px",
                          backgroundColor: "var(--color-info-bg)",
                          color: "var(--color-info-text)",
                        }}
                      >
                        {biz.market_board}
                      </span>
                    )}
                    {isInactive && (
                      <span
                        style={{
                          fontSize: "0.66rem",
                          fontWeight: 800,
                          padding: "1px 6px",
                          borderRadius: "4px",
                          backgroundColor: "var(--color-danger-bg)",
                          color: "var(--color-danger-text)",
                        }}
                      >
                        {biz.b_stt}
                      </span>
                    )}
                  </div>
                  <div
                    style={{
                      fontSize: "0.76rem",
                      color: "var(--color-text-desc)",
                      marginTop: "2px",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {biz.b_no.replace(/(\d{3})(\d{2})(\d{5})/, "$1-$2-$3")}
                    {biz.p_nm && biz.p_nm !== "-" ? ` · 대표 ${biz.p_nm}` : ""}
                    {biz.b_sector && biz.b_sector !== "-" ? ` · ${biz.b_sector}` : ""}
                  </div>
                </div>
                {biz.employees > 0 && (
                  <span
                    style={{
                      fontSize: "0.74rem",
                      fontWeight: 700,
                      color: "var(--color-text-sub)",
                      whiteSpace: "nowrap",
                      flexShrink: 0,
                    }}
                  >
                    {biz.employees.toLocaleString("ko-KR")}명
                  </span>
                )}
              </Link>
            );
          })}

          {isSuggestLoading && totalSuggestCount === 0 && (
            <div style={{ padding: "12px", fontSize: "0.84rem", color: "var(--color-text-desc)", textAlign: "center" }}>
              기업 정보 찾는 중...
            </div>
          )}
        </div>
      )}

      {/* 모바일 친화적 빠른 추천 칩 영역 (자연스러운 줄바꿈으로 잘림 방지) */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "8px",
          padding: "10px 4px 4px 4px",
        }}
      >
        <span style={{ fontSize: "0.8rem", color: "var(--color-text-desc)", fontWeight: 700, whiteSpace: "nowrap" }}>
          추천:
        </span>
        {quickSuggestions.map((item) => {
          const chipStyle: React.CSSProperties = {
            background: "var(--bg-color-main)",
            border: "1px solid var(--color-border)",
            borderRadius: "16px",
            padding: "5px 12px",
            fontSize: "0.8rem",
            fontWeight: 600,
            color: "var(--color-text-sub)",
            display: "inline-flex",
            alignItems: "center",
            gap: "4px",
            cursor: "pointer",
            whiteSpace: "nowrap",
            textDecoration: "none",
            transition: "var(--transition-smooth)",
          };

          if (item.isScan) {
            return (
              <button
                key="scan-trigger"
                type="button"
                onClick={() => {
                  vibrateDevice(30);
                  setIsScannerOpen(true);
                }}
                style={chipStyle}
                className="suggestion-chip"
              >
                <span>{item.icon}</span>
                <span>{item.label}</span>
              </button>
            );
          }

          const isNoFollow =
            item.href.startsWith("/search") ||
            item.href.startsWith("/partners?") ||
            item.href.startsWith("/compare?");

          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              rel={isNoFollow ? "nofollow" : undefined}
              onClick={() => vibrateDevice(12)}
              style={chipStyle}
              className="suggestion-chip"
            >
              <span>{item.icon}</span>
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>

      {/* 명함 · 사업자등록증 카메라 스캔 모달 (온디맨드 조건부 마운트) */}
      {isScannerOpen && (
        <BusinessCardScannerModal
          isOpen={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
          onDetectedBusinessNo={(bNo) => {
            setQuery(bNo);
            executeSearch(bNo);
          }}
        />
      )}
    </div>
  );
}
