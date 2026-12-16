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

    // 3.5초 대기 후 응답 없는 슬롯을 unfilled로 전환해 빈 여백 정리
    const fallbackTimer = window.setTimeout(() => {
      const currentStatus = insEl.getAttribute("data-ad-status");
      const hasIframe = Boolean(insEl.querySelector("iframe"));
      if (currentStatus === "unfilled" || (currentStatus !== "filled" && !hasIframe)) {
        setStatus("unfilled");
      } else if (currentStatus === "filled" || hasIframe) {
        setStatus("filled");
      }
    }, 3500);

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
          maxHeight: shouldCollapse ? "0px" : "none",
          overflow: shouldCollapse ? "hidden" : "visible",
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
