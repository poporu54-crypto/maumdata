"use client";

import React, { useEffect, useRef, useState } from "react";

interface AdBannerProps {
  /**
   * false(기본값)면 광고 미충전/차단 시 슬롯을 부드럽게 접어 빈 공간을 남기지 않습니다.
   * 상단/핵심 영역에서 CLS 고정이 필요할 때만 true로 지정합니다.
   */
  reserveSpace?: boolean;
  /** 기본 가로 배너 예약 높이(px) */
  minHeight?: number;
}

type AdStatus = "loading" | "filled" | "unfilled";

export default function AdBanner({
  reserveSpace = false,
  minHeight = 100,
}: AdBannerProps = {}) {
  const insRef = useRef<HTMLModElement>(null);
  const pushedRef = useRef(false);
  const [status, setStatus] = useState<AdStatus>("loading");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const insEl = insRef.current;
    if (!insEl) return;

    // 로컬 개발/QA 호스트에서는 외부 광고 요청 실패로 검은 에러 박스가 겹치지 않도록 즉시 접음
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
      setStatus("unfilled");
      return;
    }

    const checkStatus = () => {
      const adStatus = insEl.getAttribute("data-ad-status");
      if (adStatus === "unfilled") {
        setStatus("unfilled");
        return true;
      }
      if (adStatus === "filled") {
        setStatus("filled");
        return true;
      }
      return false;
    };

    if (checkStatus()) return;

    const mutObserver = new MutationObserver(() => {
      checkStatus();
    });
    mutObserver.observe(insEl, { attributes: true, attributeFilter: ["data-ad-status"] });

    let resizeObserver: ResizeObserver | null = null;
    const tryPushAd = () => {
      if (pushedRef.current || insEl.getAttribute("data-adsbygoogle-status")) return true;
      // 숨김 탭(display: none) 등 폭 0px 상태에서 push() 시 availableWidth=0 TagError 방지
      if (insEl.offsetWidth < 120) return false;
      pushedRef.current = true;
      try {
        ((window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle =
          (window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle || []).push({});
      } catch {
        setStatus("unfilled");
        mutObserver.disconnect();
      }
      return true;
    };

    if (!tryPushAd() && typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        if (tryPushAd() && resizeObserver) {
          resizeObserver.disconnect();
          resizeObserver = null;
        }
      });
      resizeObserver.observe(insEl);
    }

    // 3.5초 대기 후에도 data-ad-status="filled"가 확인되지 않으면 무조건 unfilled로 접음
    // (빈 iframe 존재만으로 filled로 오인해 검정/네이비 박스가 CTA를 덮는 현상 원천 차단)
    const fallbackTimer = window.setTimeout(() => {
      const currentStatus = insEl.getAttribute("data-ad-status");
      if (currentStatus === "filled") {
        setStatus("filled");
      } else {
        setStatus("unfilled");
      }
    }, 3500);

    return () => {
      window.clearTimeout(fallbackTimer);
      mutObserver.disconnect();
      resizeObserver?.disconnect();
    };
  }, []);

  // reserveSpace=false(기본)일 때는 loading과 unfilled 모두 0 높이로 접어 두고,
  // 실제 data-ad-status="filled" 응답이 확인된 경우에만 부드럽게 펼침
  const shouldCollapse = status !== "filled" && !reserveSpace;
  const reservedPx = `${minHeight}px`;

  return (
    <div
      className={`ad-wrapper ad-container no-print ${reserveSpace ? "ad-reserve-space" : "ad-collapsible"}`}
      data-ad-collapsed={shouldCollapse ? "true" : "false"}
      aria-hidden={status !== "filled" ? true : undefined}
      style={{
        margin: shouldCollapse ? "0" : "20px 0",
        padding: 0,
        textAlign: "center",
        width: "100%",
        maxWidth: "100%",
        minWidth: 0,
        minHeight: shouldCollapse ? 0 : reservedPx,
        maxHeight: shouldCollapse ? "0px" : "none",
        opacity: shouldCollapse ? 0 : 1,
        pointerEvents: status !== "filled" ? "none" : "auto",
        backgroundColor: "transparent",
        overflow: "hidden",
        boxSizing: "border-box",
        position: "relative",
        zIndex: 1,
        isolation: "isolate",
        transition: shouldCollapse
          ? "max-height 0.25s ease, margin 0.25s ease, opacity 0.2s ease"
          : "opacity 0.2s ease",
      }}
    >
      <ins
        ref={insRef}
        className="adsbygoogle"
        style={{
          display: "block",
          width: "100%",
          maxWidth: "100%",
          minWidth: 0,
          minHeight: shouldCollapse ? 0 : reservedPx,
          maxHeight: shouldCollapse ? "0px" : "none",
          overflow: "hidden",
          backgroundColor: "transparent",
          colorScheme: "light",
          boxSizing: "border-box",
        }}
        data-ad-client="ca-pub-3713361723411048"
        data-ad-slot="2095684443"
        data-ad-format="horizontal"
        data-full-width-responsive="true"
      />
    </div>
  );
}
