"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

interface NavSection {
  id: string;
  label: string;
  icon: string;
}

const ALL_SECTIONS: NavSection[] = [
  { id: "section-overview", label: "기본개요", icon: "📋" },
  { id: "section-employment", label: "고용건강도", icon: "👥" },
  { id: "section-finance", label: "재무실적", icon: "💰" },
  { id: "section-bids", label: "정부입찰", icon: "🏛️" },
  { id: "section-ip", label: "특허·IP", icon: "💡" },
  { id: "dart-disclosures-section", label: "DART공시", icon: "📑" },
];

export default function BizStickyNav() {
  const navRef = useRef<HTMLElement | null>(null);
  const clickLockUntilRef = useRef(0);
  const [visibleSections, setVisibleSections] = useState<NavSection[]>([ALL_SECTIONS[0]]);
  const [activeId, setActiveId] = useState("section-overview");

  const getStickyBottomOffset = useCallback(() => {
    const navRect = navRef.current?.getBoundingClientRect();
    if (navRect && navRect.bottom > 60 && navRect.bottom < 220) {
      return Math.round(navRect.bottom);
    }
    return window.innerWidth <= 768 ? 142 : 124;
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
    if (Date.now() < clickLockUntilRef.current) return;
    const existing = ALL_SECTIONS.filter((s) => Boolean(document.getElementById(s.id)));
    if (existing.length === 0) return;

    const scrollBottom = window.scrollY + window.innerHeight;
    const docHeight = document.documentElement.scrollHeight;
    if (docHeight - scrollBottom <= 24) {
      setActiveId(existing[existing.length - 1].id);
      return;
    }

    const threshold = getStickyBottomOffset() + 24;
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
  }, [getStickyBottomOffset]);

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
    window.addEventListener("resize", handleResize);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      mutationObserver.disconnect();
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleResize);
    };
  }, [syncVisibleSections, updateActiveSection]);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const offset = getStickyBottomOffset() + 12;
    const targetTop = Math.max(0, el.getBoundingClientRect().top + window.scrollY - offset);
    clickLockUntilRef.current = Date.now() + 750;
    setActiveId(id);
    window.scrollTo({ top: targetTop, behavior: "smooth" });
  };

  return (
    <nav ref={navRef} className="biz-sticky-nav" aria-label="기업 정보 섹션 바로가기">
      <div className="biz-sticky-nav-inner">
        {visibleSections.map((s) => {
          const isActive = activeId === s.id;
          return (
            <button
              key={s.id}
              onClick={() => scrollToSection(s.id)}
              className={`biz-sticky-tab ${isActive ? "active" : ""}`}
              type="button"
            >
              <span>{s.icon}</span>
              <span>{s.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
