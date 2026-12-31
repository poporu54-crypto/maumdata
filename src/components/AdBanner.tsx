"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

interface AdBannerProps {
  /** 애드센스 슬롯 ID (기본: 마음데이터 디스플레이광고) */
  slot?: string;
  /** 광고 포맷 (기본: "auto" — 애드센스 공식 반응형 코드와 일치) */
  format?: "auto" | "rectangle" | "horizontal";
  /**
   * false(기본값)면 구글이 실제로 unfilled 응답을 보냈을 때만 슬롯을 접습니다.
   * 로딩 중에는 절대 display:none 처리하지 않아 push() 데드락을 원천 차단합니다.
   */
  reserveSpace?: boolean;
  /** 최소 예약 높이(px) 오버라이드 */
  minHeight?: number;
  /** 상단/히어로 인접 영역처럼 컴팩트한 예약 높이(100px)가 필요할 때 true */
  compact?: boolean;
}

type AdStatus = "loading" | "filled" | "unfilled";

const ADSENSE_CLIENT = "ca-pub-3713361723411048";

export default function AdBanner({
  slot = "2095684443",
  format = "auto",
  reserveSpace = false,
  minHeight,
  compact = false,
}: AdBannerProps = {}) {
  const pathname = usePathname() || "/";
  const insRef = useRef<HTMLModElement>(null);
  const pushedRef = useRef(false);
  const [status, setStatus] = useState<AdStatus>("loading");

  const resolvedMinHeight = minHeight ?? (format === "horizontal" || compact ? 100 : 250);

  useEffect(() => {
    pushedRef.current = false;
    setStatus("loading");

    if (typeof window === "undefined") return;
    const insEl = insRef.current;
    if (!insEl) return;

    // 로컬 개발/QA 호스트에서는 외부 광고 요청 실패 방지를 위해 즉시 접음
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
      setStatus("unfilled");
      return;
    }

    let fallbackTimer: number | null = null;
    const clearFallbackTimer = () => {
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
    };

    const scheduleFallbackCheck = () => {
      if (fallbackTimer !== null) return;
      // 광고 차단기/네트워크 무응답 시에만 4.5초 뒤 접음 (실제 push 실행 이후에만 카운트)
      fallbackTimer = window.setTimeout(() => {
        const currentStatus = insEl.getAttribute("data-ad-status");
        const visibleIframe = Array.from(insEl.querySelectorAll("iframe")).some(
          (iframe) => iframe.offsetHeight >= 20
        );
        if (currentStatus === "filled") {
          setStatus("filled");
        } else if (currentStatus === "unfilled" || !visibleIframe) {
          setStatus("unfilled");
        }
      }, 4500);
    };

    const checkStatus = () => {
      const adStatus = insEl.getAttribute("data-ad-status");
      if (adStatus === "unfilled") {
        clearFallbackTimer();
        setStatus("unfilled");
        return true;
      }
      if (adStatus === "filled") {
        clearFallbackTimer();
        setStatus("filled");
        return true;
      }
      if (insEl.getAttribute("data-adsbygoogle-status") === "done") {
        const visibleIframe = Array.from(insEl.querySelectorAll("iframe")).some(
          (iframe) => iframe.offsetHeight >= 20
        );
        if (!visibleIframe) {
          clearFallbackTimer();
          setStatus("unfilled");
          return true;
        }
      }
      return false;
    };

    if (checkStatus()) return;

    const mutObserver = new MutationObserver(() => {
      checkStatus();
    });
    mutObserver.observe(insEl, {
      attributes: true,
      attributeFilter: ["data-ad-status", "data-adsbygoogle-status"],
    });

    let resizeObserver: ResizeObserver | null = null;
    const tryPushAd = () => {
      if (pushedRef.current || insEl.getAttribute("data-adsbygoogle-status")) {
        scheduleFallbackCheck();
        return true;
      }
      // 숨김 탭(display: none) 등 폭 0px 상태에서 push() 시 availableWidth=0 TagError 방지
      if (insEl.offsetWidth < 120) return false;
      pushedRef.current = true;
      try {
        ((window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle =
          (window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle || []).push({});
        scheduleFallbackCheck();
      } catch {
        clearFallbackTimer();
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

    return () => {
      clearFallbackTimer();
      mutObserver.disconnect();
      resizeObserver?.disconnect();
    };
  }, [pathname, slot, format]);

  // 오직 실제 unfilled 응답(또는 로컬호스트)일 때만 접음 — loading 중에는 정상 너비·높이 유지
  const shouldCollapse = status === "unfilled" && !reserveSpace;
  const reservedPx = `${resolvedMinHeight}px`;

  return (
    <div
      className={`ad-wrapper ad-container no-print ${reserveSpace ? "ad-reserve-space" : "ad-collapsible"}`}
      data-ad-collapsed={shouldCollapse ? "true" : "false"}
      aria-hidden={shouldCollapse ? true : undefined}
      style={{
        margin: shouldCollapse ? "0" : "20px auto",
        padding: 0,
        textAlign: "center",
        width: "100%",
        maxWidth: "min(100%, 1200px)",
        minWidth: 0,
        height: shouldCollapse ? 0 : undefined,
        minHeight: shouldCollapse ? 0 : reservedPx,
        maxHeight: shouldCollapse ? "0px" : "none",
        opacity: shouldCollapse ? 0 : 1,
        pointerEvents: shouldCollapse ? "none" : "auto",
        backgroundColor: "transparent",
        overflowX: shouldCollapse ? "hidden" : "clip",
        overflowY: shouldCollapse ? "hidden" : undefined,
        boxSizing: "border-box",
        position: "relative",
        zIndex: 1,
        isolation: "isolate",
      }}
    >
      <ins
        key={`${pathname}:${slot}:${format}`}
        ref={insRef}
        className="adsbygoogle"
        style={{
          display: "block",
          width: "100%",
          maxWidth: "100%",
          minWidth: 0,
          minHeight: shouldCollapse ? 0 : reservedPx,
          backgroundColor: "transparent",
          boxSizing: "border-box",
        }}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={slot}
        data-ad-format={format}
        data-full-width-responsive="true"
      />
    </div>
  );
}
