"use client";

import React, { useEffect, useRef, useState } from "react";

interface AdBannerProps {
  /**
   * 상단/초기 뷰포트 영역에서 광고 미충전 시에도 예약 높이를 유지해 CLS를 0에 가깝게 고정합니다.
   * 하단/비핵심 영역에서만 false로 지정하면 unfilled 시 부드럽게 접힙니다.
   */
  reserveSpace?: boolean;
  /** 기본 가로 배너 예약 높이(px) */
  minHeight?: number;
}

type AdStatus = "loading" | "filled" | "unfilled";

export default function AdBanner({
  reserveSpace = true,
  minHeight = 100,
}: AdBannerProps = {}) {
  const insRef = useRef<HTMLModElement>(null);
  const pushedRef = useRef(false);
  const [status, setStatus] = useState<AdStatus>("loading");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const insEl = insRef.current;
    if (!insEl) return;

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

    const observer = new MutationObserver(() => {
      checkStatus();
    });
    observer.observe(insEl, { attributes: true, attributeFilter: ["data-ad-status"] });

    if (!pushedRef.current && !insEl.getAttribute("data-adsbygoogle-status")) {
      pushedRef.current = true;
      try {
        ((window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle =
          (window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle || []).push({});
      } catch {
        setStatus("unfilled");
        observer.disconnect();
        return;
      }
    }

    // lazyOnload 전략을 고려해 충분한 대기 시간(8초) 후 응답 없는 슬롯을 unfilled로 전환
    const fallbackTimer = window.setTimeout(() => {
      const currentStatus = insEl.getAttribute("data-ad-status");
      const hasIframe = Boolean(insEl.querySelector("iframe"));
      if (currentStatus === "unfilled" || (currentStatus !== "filled" && !hasIframe)) {
        setStatus("unfilled");
      } else if (currentStatus === "filled" || hasIframe) {
        setStatus("filled");
      }
    }, 8000);

    return () => {
      window.clearTimeout(fallbackTimer);
      observer.disconnect();
    };
  }, []);

  const shouldCollapse = status === "unfilled" && !reserveSpace;
  const reservedPx = `${minHeight}px`;

  return (
    <div
      className={`ad-wrapper ad-container no-print ${reserveSpace ? "ad-reserve-space" : "ad-collapsible"}`}
      aria-hidden={status === "unfilled" ? true : undefined}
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
        pointerEvents: status === "unfilled" ? "none" : "auto",
        backgroundColor: "transparent",
        overflow: shouldCollapse ? "hidden" : "visible",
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
          backgroundColor: "transparent",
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
