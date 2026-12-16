"use client";

import React, { useEffect, useRef, useState } from "react";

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
  /** false(기본값)면 unfilled/차단 시 슬롯을 접어 빈 공간을 제거합니다. */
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
  if (format === "rectangle") return 250;
  if (adType === "infeed" || format === "fluid") return 120;
  return 100;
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
  const insRef = useRef<HTMLModElement>(null);
  const pushedRef = useRef(false);
  const [status, setStatus] = useState<AdStatus>("loading");

  const targetClient = client || ADSENSE_CLIENT;
  const targetSlot =
    slot === "8888888888"
      ? ""
      : slot || (adType === "infeed" ? ADSENSE_SLOTS.infeed : ADSENSE_SLOTS.display);

  useEffect(() => {
    if (!targetSlot || typeof window === "undefined") return;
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
  }, [adType, targetClient, targetSlot]);

  if (!targetSlot) {
    return null;
  }

  const resolvedMinHeight = minHeight ?? getDefaultMinHeight(adType, format);
  const reservedPx = `${resolvedMinHeight}px`;
  const shouldCollapse = status === "unfilled" && !reserveSpace;

  const safeMaxWidth =
    typeof style.maxWidth === "string" && style.maxWidth !== "100%"
      ? `min(100%, ${style.maxWidth})`
      : typeof style.maxWidth === "number"
        ? `min(100%, ${style.maxWidth}px)`
        : "100%";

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

  return (
    <div
      className={`ad-wrapper ad-container no-print ${reserveSpace ? "ad-reserve-space" : "ad-collapsible"}`}
      aria-hidden={status === "unfilled" ? true : undefined}
      style={{
        borderRadius: "12px",
        textAlign: "center",
        ...restStyle,
        ...spacingStyle,
        backgroundColor: "transparent",
        minHeight: shouldCollapse ? 0 : reservedPx,
        maxHeight: shouldCollapse ? "0px" : "none",
        opacity: shouldCollapse ? 0 : 1,
        pointerEvents: status === "unfilled" ? "none" : "auto",
        position: "relative",
        zIndex: 1,
        isolation: "isolate",
        width: "100%",
        maxWidth: safeMaxWidth,
        minWidth: 0,
        overflow: shouldCollapse ? "hidden" : "visible",
        boxSizing: "border-box",
        transition: shouldCollapse
          ? "max-height 0.25s ease, margin 0.25s ease, opacity 0.2s ease"
          : "opacity 0.2s ease",
      }}
    >
      {adType === "infeed" ? (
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
          data-ad-format="fluid"
          data-ad-layout-key={ADSENSE_SLOTS.infeedLayout}
          data-ad-client={targetClient}
          data-ad-slot={targetSlot}
        />
      ) : (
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
          data-ad-client={targetClient}
          data-ad-slot={targetSlot}
          data-ad-format={format}
          data-full-width-responsive={responsive}
        />
      )}
    </div>
  );
}
