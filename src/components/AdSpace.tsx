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
  style?: React.CSSProperties;
}

export default function AdSpace({
  client,
  slot,
  adType = "display",
  format = "auto",
  responsive = "true",
  style = {},
}: AdSpaceProps) {
  const insRef = useRef<HTMLModElement>(null);
  const pushedRef = useRef(false);
  const [isUnfilled, setIsUnfilled] = useState(false);
  const [isFilled, setIsFilled] = useState(false);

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
        setIsUnfilled(true);
        return true;
      }
      if (adStatus === "filled") {
        setIsFilled(true);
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
        setIsUnfilled(true);
        observer.disconnect();
        return;
      }
    }

    const fallbackTimer = window.setTimeout(() => {
      const currentStatus = insEl.getAttribute("data-ad-status");
      const hasIframe = Boolean(insEl.querySelector("iframe"));
      if (currentStatus === "unfilled" || (currentStatus !== "filled" && !hasIframe)) {
        setIsUnfilled(true);
      } else if (currentStatus === "filled" || hasIframe) {
        setIsFilled(true);
      }
    }, 3000);

    return () => {
      window.clearTimeout(fallbackTimer);
      observer.disconnect();
    };
  }, [adType, targetClient, targetSlot]);

  if (!targetSlot || isUnfilled) {
    return null;
  }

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

  const filledSpacingStyle: React.CSSProperties = isFilled
    ? {
        ...(styleMargin !== undefined
          ? { margin: styleMargin }
          : {
              marginTop: styleMarginTop ?? "24px",
              marginBottom: styleMarginBottom ?? "24px",
              marginLeft: styleMarginLeft ?? "auto",
              marginRight: styleMarginRight ?? "auto",
            }),
        padding: stylePadding ?? "8px",
      }
    : {
        marginTop: 0,
        marginBottom: 0,
        marginLeft: "auto",
        marginRight: "auto",
        padding: 0,
      };

  return (
    <div
      className="ad-wrapper ad-container no-print"
      style={{
        borderRadius: "12px",
        textAlign: "center",
        ...restStyle,
        ...filledSpacingStyle,
        backgroundColor: "transparent",
        maxHeight: isFilled ? "none" : "0px",
        opacity: isFilled ? 1 : 0,
        pointerEvents: isFilled ? "auto" : "none",
        position: "relative",
        zIndex: 1,
        isolation: "isolate",
        width: "100%",
        maxWidth: safeMaxWidth,
        minWidth: 0,
        overflow: "hidden",
        boxSizing: "border-box",
        minHeight: 0,
        transition: "opacity 0.2s ease",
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
            backgroundColor: "transparent",
            overflow: "hidden",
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
            backgroundColor: "transparent",
            overflow: "hidden",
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
