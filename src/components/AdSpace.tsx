"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

// 구글 애드센스 실제 연동 코드 소스화 (중앙 관리)
export const ADSENSE_CLIENT = "ca-pub-3713361723411048";
export const ADSENSE_SLOTS = {
  display: "2095684443",
  infeed: "6981214035",
  infeedLayout: "-gw-3+1f-3d+2z",
};

interface AdSpaceProps {
  client?: string; // ca-pub-XXXXX
  slot?: string; // 10자리 숫자 슬롯 ID
  adType?: "display" | "infeed";
  format?: "auto" | "fluid" | "rectangle" | "horizontal";
  responsive?: string;
  /** false(기본값)면 실제 unfilled 응답 시에만 슬롯을 접어 빈 공간을 제거합니다. */
  reserveSpace?: boolean;
  /** 슬롯 포맷별 기본 예약 높이(px) 오버라이드 */
  minHeight?: number;
  style?: React.CSSProperties;
}

type AdStatus = "loading" | "filled" | "unfilled";

function getDefaultMinHeight(
  adType: "display" | "infeed",
  format: "auto" | "fluid" | "rectangle" | "horizontal"
): number {
  if (format === "horizontal") return 100;
  if (adType === "infeed" || format === "fluid") return 120;
  // "auto" 및 "rectangle"은 300x250 / 336x280 / 970x250 고단가 입찰이 가능하도록 250px 기본 예약
  return 250;
}

export default function AdSpace({
  client,
  slot,
  adType = "display",
  format = "auto",
  responsive = "true",
  reserveSpace = false,
  minHeight,
  style = {},
}: AdSpaceProps) {
  const pathname = usePathname() || "/";
  const insRef = useRef<HTMLModElement>(null);
  const pushedRef = useRef(false);
  const [status, setStatus] = useState<AdStatus>("loading");

  const targetClient = client || ADSENSE_CLIENT;
  const targetSlot =
    slot === "8888888888"
      ? ""
      : slot || (adType === "infeed" ? ADSENSE_SLOTS.infeed : ADSENSE_SLOTS.display);

  useEffect(() => {
    pushedRef.current = false;
    setStatus("loading");

    if (!targetSlot || typeof window === "undefined") return;
    const insEl = insRef.current;
    if (!insEl) return;

    // 로컬 개발/QA 호스트에서는 외부 광고 에러 박스 방지 위해 즉시 접음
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
      // 숨김 탭에서 복귀해 실제 push()가 실행된 뒤 4.5초 동안만 대기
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
      // 숨김 탭(display: none) 등 폭 0px 상태에서 push() 시 availableWidth=0 TagError 원천 차단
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
  }, [pathname, adType, targetClient, targetSlot, format]);

  if (!targetSlot) {
    return null;
  }

  const resolvedMinHeight = minHeight ?? getDefaultMinHeight(adType, format);
  const reservedPx = `${resolvedMinHeight}px`;
  // 오직 실제 unfilled 응답(또는 로컬호스트)일 때만 접음 — loading 중에는 정상 너비·높이 유지
  const shouldCollapse = status === "unfilled" && !reserveSpace;

  const safeMaxWidth =
    typeof style.maxWidth === "string" && style.maxWidth !== "100%"
      ? `min(100%, ${style.maxWidth})`
      : typeof style.maxWidth === "number"
        ? `min(100%, ${style.maxWidth}px)`
        : "min(100%, 1200px)";

  const {
    margin: styleMargin,
    marginTop: styleMarginTop,
    marginBottom: styleMarginBottom,
    marginLeft: styleMarginLeft,
    marginRight: styleMarginRight,
    padding: stylePadding,
    ...restStyle
  } = style;

  const spacingStyle: React.CSSProperties = shouldCollapse
    ? {
        marginTop: 0,
        marginBottom: 0,
        marginLeft: "auto",
        marginRight: "auto",
        padding: 0,
      }
    : {
        ...(styleMargin !== undefined
          ? { margin: styleMargin }
          : {
              marginTop: styleMarginTop ?? "20px",
              marginBottom: styleMarginBottom ?? "20px",
              marginLeft: styleMarginLeft ?? "auto",
              marginRight: styleMarginRight ?? "auto",
            }),
        padding: stylePadding ?? 0,
      };

  const insKey = `${pathname}:${adType}:${targetSlot}:${format}`;

  return (
    <div
      className={`ad-wrapper ad-container no-print ${reserveSpace ? "ad-reserve-space" : "ad-collapsible"}`}
      data-ad-collapsed={shouldCollapse ? "true" : "false"}
      aria-hidden={shouldCollapse ? true : undefined}
      style={{
        borderRadius: "12px",
        textAlign: "center",
        ...restStyle,
        ...spacingStyle,
        backgroundColor: "transparent",
        height: shouldCollapse ? 0 : undefined,
        minHeight: shouldCollapse ? 0 : reservedPx,
        maxHeight: shouldCollapse ? "0px" : "none",
        opacity: shouldCollapse ? 0 : 1,
        pointerEvents: shouldCollapse ? "none" : "auto",
        position: "relative",
        zIndex: 1,
        isolation: "isolate",
        width: "100%",
        maxWidth: safeMaxWidth,
        minWidth: 0,
        overflowX: shouldCollapse ? "hidden" : "clip",
        overflowY: shouldCollapse ? "hidden" : undefined,
        boxSizing: "border-box",
      }}
    >
      {adType === "infeed" ? (
        <ins
          key={insKey}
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
          data-ad-format="fluid"
          data-ad-layout-key={ADSENSE_SLOTS.infeedLayout}
          data-ad-client={targetClient}
          data-ad-slot={targetSlot}
        />
      ) : (
        <ins
          key={insKey}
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
          data-ad-client={targetClient}
          data-ad-slot={targetSlot}
          data-ad-format={format}
          data-full-width-responsive={responsive}
        />
      )}
    </div>
  );
}
