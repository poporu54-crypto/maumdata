"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

interface NavSection {
  id: string;
  label: string;
}

const ALL_SECTIONS: NavSection[] = [
  { id: "section-overview", label: "기본개요" },
  { id: "section-employment", label: "고용건강도" },
  { id: "section-finance", label: "재무실적" },
  { id: "section-bids", label: "정부입찰" },
  { id: "section-ip", label: "특허·IP" },
  { id: "dart-disclosures-section", label: "DART공시" },
];

function SectionNavIcon({ id }: { id: string }) {
  const common = {
    width: 14,
    height: 14,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
    style: { flexShrink: 0 },
  };

  switch (id) {
    case "section-overview":
      return (
        <svg {...common}>
          <rect x="8" y="2" width="8" height="4" rx="1" />
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          <path d="M9 12h6" />
          <path d="M9 16h6" />
        </svg>
      );
    case "section-employment":
      return (
        <svg {...common}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case "section-finance":
      return (
        <svg {...common}>
          <path d="M3 3v18h18" />
          <path d="m7 14 4-4 4 3 5-6" />
        </svg>
      );
    case "section-bids":
      return (
        <svg {...common}>
          <path d="M3 21h18" />
          <path d="M4 10h16" />
          <path d="M6 10v8" />
          <path d="M10 10v8" />
          <path d="M14 10v8" />
          <path d="M18 10v8" />
          <path d="M12 3 3 8v2h18V8l-9-5Z" />
        </svg>
      );
    case "section-ip":
      return (
        <svg {...common}>
          <path d="M9 18h6" />
          <path d="M10 22h4" />
          <path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
          <path d="M8 13h8" />
          <path d="M8 17h5" />
        </svg>
      );
  }
}

export default function BizStickyNav() {
  const navRef = useRef<HTMLElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const clickLockRef = useRef<{ id: string; targetTop: number; until: number } | null>(null);
  const [visibleSections, setVisibleSections] = useState<NavSection[]>([ALL_SECTIONS[0]]);
  const [activeId, setActiveId] = useState("section-overview");

  // Sticky 상태일 때의 실제 하단 기준 좌표 (스크롤 전 위치에 흔들리지 않도록 computed top + height로 고정 계산)
  const getStuckBottomOffset = useCallback(() => {
    const isMobile = window.innerWidth <= 768;
    const navEl = navRef.current;
    if (navEl) {
      const computedTop = parseFloat(window.getComputedStyle(navEl).top);
      const stickyTop = Number.isFinite(computedTop) ? computedTop : (isMobile ? 95 : 64);
      const navHeight = navEl.getBoundingClientRect().height || 48;
      return Math.round(stickyTop + navHeight);
    }
    return isMobile ? 144 : 114;
  }, []);

  const syncVisibleSections = useCallback(() => {
    const existing = ALL_SECTIONS.filter((s) => Boolean(document.getElementById(s.id)));
    const next = existing.length > 0 ? existing : [ALL_SECTIONS[0]];
    setVisibleSections((prev) => {
      if (prev.length === next.length && prev.every((item, idx) => item.id === next[idx].id)) {
        return prev;
      }
      return next;
    });
    return next;
  }, []);

  const updateActiveSection = useCallback(() => {
    const lock = clickLockRef.current;
    if (lock) {
      if (Date.now() < lock.until) {
        setActiveId(lock.id);
        return;
      }
      clickLockRef.current = null;
    }

    const existing = ALL_SECTIONS.filter((s) => Boolean(document.getElementById(s.id)));
    if (existing.length === 0) return;

    const stuckBottom = getStuckBottomOffset();
    // 클릭 스크롤 도착 지점(stuckBottom + 12)보다 넉넉한 56px 버퍼를 두어 인접 상위 섹션 오인식 차단
    const threshold = stuckBottom + 56;

    const scrollBottom = window.scrollY + window.innerHeight;
    const docHeight = document.documentElement.scrollHeight;
    if (docHeight - scrollBottom <= 20) {
      const lastSec = existing[existing.length - 1];
      const lastEl = document.getElementById(lastSec.id);
      if (lastEl && lastEl.getBoundingClientRect().top <= window.innerHeight * 0.65) {
        setActiveId(lastSec.id);
        return;
      }
    }

    let current = existing[0].id;
    for (const sec of existing) {
      const el = document.getElementById(sec.id);
      if (!el) continue;
      if (el.getBoundingClientRect().top <= threshold) {
        current = sec.id;
      } else {
        break;
      }
    }
    setActiveId(current);
  }, [getStuckBottomOffset]);

  useEffect(() => {
    syncVisibleSections();
    updateActiveSection();

    let rafId = 0;
    const handleScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        updateActiveSection();
      });
    };

    const releaseClickLock = () => {
      clickLockRef.current = null;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key)) {
        clickLockRef.current = null;
      }
    };

    const handleResize = () => {
      syncVisibleSections();
      updateActiveSection();
    };

    const mutationObserver = new MutationObserver(() => {
      syncVisibleSections();
      updateActiveSection();
    });
    mutationObserver.observe(document.body, { childList: true, subtree: true });

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("wheel", releaseClickLock, { passive: true });
    window.addEventListener("touchstart", releaseClickLock, { passive: true });
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleResize);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      mutationObserver.disconnect();
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("wheel", releaseClickLock);
      window.removeEventListener("touchstart", releaseClickLock);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleResize);
    };
  }, [syncVisibleSections, updateActiveSection]);

  useEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;
    const activeBtn = inner.querySelector<HTMLButtonElement>(`button[data-section-id="${activeId}"]`);
    if (activeBtn && typeof activeBtn.scrollIntoView === "function") {
      activeBtn.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
    }
  }, [activeId]);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const scrollOffset = getStuckBottomOffset() + 12;
    const targetTop = Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - scrollOffset));
    clickLockRef.current = {
      id,
      targetTop,
      until: Date.now() + 1400,
    };
    setActiveId(id);
    window.scrollTo({ top: targetTop, behavior: "smooth" });
  };

  return (
    <nav ref={navRef} className="biz-sticky-nav" aria-label="기업 정보 섹션 바로가기">
      <div ref={innerRef} className="biz-sticky-nav-inner">
        {visibleSections.map((s) => {
          const isActive = activeId === s.id;
          return (
            <button
              key={s.id}
              data-section-id={s.id}
              onClick={() => scrollToSection(s.id)}
              className={`biz-sticky-tab ${isActive ? "active" : ""}`}
              aria-current={isActive ? "location" : undefined}
              type="button"
            >
              <SectionNavIcon id={s.id} />
              <span>{s.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
