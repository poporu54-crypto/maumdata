"use client";

import React, { useEffect, useRef, useState } from "react";
import { lockAppPullToRefresh } from "@/lib/appBridge";

export interface MapMarker {
  lat: number;
  lng: number;
  title: string;
  category: string;
  address: string;
  link?: string;
  linkLabel?: string;
  badge?: string;
  pinColor?: string;
}

interface InteractiveMapProps {
  markers: MapMarker[];
  centerLat?: number;
  centerLng?: number;
  zoom?: number;
  onMarkerClick?: (marker: MapMarker) => void;
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeMapLink(rawUrl?: string): string {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  // 안전한 내부 상대 경로 허용 ("//evil.com" 프로토콜 상대 URL 차단)
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return "";
  }
  return "";
}

export default function InteractiveMap({
  markers,
  centerLat,
  centerLng,
  zoom = 13,
  onMarkerClick,
}: InteractiveMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markersGroupRef = useRef<any>(null);
  const ptrUnlockRef = useRef<(() => void) | null>(null);
  const [leafletLoaded, setLeafletLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);

  // 컴포넌트 언마운트 시 당겨서 새로고침 잠금 및 Leaflet 인스턴스 안전 해제
  useEffect(() => {
    return () => {
      if (ptrUnlockRef.current) {
        ptrUnlockRef.current();
        ptrUnlockRef.current = null;
      }
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      markersGroupRef.current = null;
    };
  }, []);

  // Load Leaflet Script & CSS
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    let pollInterval: ReturnType<typeof setInterval> | null = null;
    let loadTimeout: ReturnType<typeof setTimeout> | null = null;

    const loadLeaflet = () => {
      const injectCss = (id: string, href: string) => {
        if (!document.getElementById(id)) {
          const link = document.createElement("link");
          link.id = id;
          link.rel = "stylesheet";
          link.crossOrigin = "anonymous";
          link.href = href;
          document.head.appendChild(link);
        }
      };

      const markLoaded = () => {
        if (loadTimeout) {
          clearTimeout(loadTimeout);
          loadTimeout = null;
        }
        if (pollInterval) {
          clearInterval(pollInterval);
          pollInterval = null;
        }
        if (!cancelled && (window as any).L) {
          setLoadError(false);
          setLeafletLoaded(true);
        }
      };

      const loadFallbackCdn = () => {
        if (cancelled || (window as any).L) {
          markLoaded();
          return;
        }
        injectCss("leaflet-css-fallback", "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css");
        const existingFallback = document.getElementById("leaflet-js-fallback") as HTMLScriptElement | null;
        if (existingFallback) {
          existingFallback.addEventListener("load", markLoaded, { once: true });
          existingFallback.addEventListener("error", () => {
            if (!cancelled) setLoadError(true);
          }, { once: true });
          return;
        }
        const fbScript = document.createElement("script");
        fbScript.id = "leaflet-js-fallback";
        fbScript.crossOrigin = "anonymous";
        fbScript.src = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js";
        fbScript.onload = markLoaded;
        fbScript.onerror = () => {
          fbScript.dataset.loadFailed = "1";
          if (!cancelled) setLoadError(true);
        };
        document.head.appendChild(fbScript);
      };

      // 1. CSS Load
      injectCss("leaflet-css", "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css");

      // 2. JS Load
      if ((window as any).L) {
        markLoaded();
        return;
      }

      const existingScript = document.getElementById("leaflet-js") as HTMLScriptElement | null;
      if (!existingScript) {
        const script = document.createElement("script");
        script.id = "leaflet-js";
        script.crossOrigin = "anonymous";
        script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
        script.onload = markLoaded;
        script.onerror = () => {
          script.dataset.loadFailed = "1";
          loadFallbackCdn();
        };
        loadTimeout = setTimeout(() => {
          if (!cancelled && !(window as any).L) {
            loadFallbackCdn();
          }
        }, 5000);
        document.head.appendChild(script);
      } else if (existingScript.dataset.loadFailed === "1") {
        loadFallbackCdn();
      } else {
        existingScript.addEventListener("load", markLoaded, { once: true });
        existingScript.addEventListener("error", loadFallbackCdn, { once: true });
        let ticks = 0;
        const MAX_TICKS = 40;
        pollInterval = setInterval(() => {
          ticks += 1;
          if ((window as any).L) {
            markLoaded();
            return;
          }
          if (existingScript.dataset.loadFailed === "1" || ticks >= MAX_TICKS) {
            if (pollInterval) {
              clearInterval(pollInterval);
              pollInterval = null;
            }
            loadFallbackCdn();
          }
        }, 100);
      }
    };

    loadLeaflet();
    return () => {
      cancelled = true;
      if (pollInterval) {
        clearInterval(pollInterval);
      }
      if (loadTimeout) {
        clearTimeout(loadTimeout);
      }
    };
  }, []);

  // Map Initialization
  useEffect(() => {
    if (!leafletLoaded || !mapContainerRef.current) return;
    const L = (window as any).L;
    if (!L) return;

    // Default center
    const defaultLat = centerLat || 37.5665;
    const defaultLng = centerLng || 126.9780;

    // Check if map already exists
    if (!mapRef.current) {
      mapRef.current = L.map(mapContainerRef.current, {
        zoomControl: true,
        scrollWheelZoom: true,
      }).setView([defaultLat, defaultLng], zoom);

      // OpenStreetMap 공식 한글 지도 타일 적용 (별도 유료 API Key 불필요)
      const tileUrl = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
      
      L.tileLayer(tileUrl, {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19
      }).addTo(mapRef.current);

      markersGroupRef.current = L.layerGroup().addTo(mapRef.current);
    }

    return () => {
      // Keep instance intact unless completely unmounted
    };
  }, [leafletLoaded]);

  // Handle markers & bounds
  useEffect(() => {
    if (!leafletLoaded || !mapRef.current || !markersGroupRef.current) return;
    const L = (window as any).L;
    const map = mapRef.current;
    const markersGroup = markersGroupRef.current;

    // Clear existing markers
    markersGroup.clearLayers();

    if (markers.length === 0) return;

    // Custom CSS-based divIcon for premium Toss Neon style & numbered local pins
    markers.forEach((m) => {
      const safeBadge = m.badge ? escapeHtml(m.badge) : "";
      const safePinColor =
        m.pinColor && /^(?:#[0-9a-fA-F]{3,8}|var\(--[a-zA-Z0-9-]+\))$/.test(m.pinColor)
          ? m.pinColor
          : "var(--color-primary)";

      const customIcon = L.divIcon({
        className: "custom-map-marker",
        html: safeBadge
          ? `
          <div style="
            min-width: 24px;
            height: 24px;
            padding: 0 6px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            background-color: ${safePinColor};
            color: #ffffff;
            font-size: 11px;
            font-weight: 800;
            border: 2.5px solid #ffffff;
            border-radius: 999px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.35);
            transform: translate(-50%, -50%);
            white-space: nowrap;
          ">${safeBadge}</div>
        `
          : `
          <div style="
            width: 14px; 
            height: 14px; 
            background-color: ${safePinColor}; 
            border: 3px solid #ffffff; 
            border-radius: 50%; 
            box-shadow: 0 0 10px ${safePinColor}, 0 0 4px rgba(0,0,0,0.5);
            transform: translate(-50%, -50%);
            transition: all 0.2s ease;
          "></div>
        `,
        iconSize: safeBadge ? [24, 24] : [14, 14],
        iconAnchor: safeBadge ? [12, 12] : [7, 7]
      });

      const marker = L.marker([m.lat, m.lng], { icon: customIcon }).addTo(markersGroup);

      const safeTitle = escapeHtml(m.title);
      const safeCategory = escapeHtml(m.category);
      const safeAddress = escapeHtml(m.address);
      const safeLink = sanitizeMapLink(m.link);
      const isExternalLink = /^https?:\/\//i.test(safeLink);
      const safeLinkLabel = escapeHtml(
        m.linkLabel || (isExternalLink ? "상세 지도 보기 ↗" : "상권 리포트 보기")
      );
      const targetAttr = isExternalLink ? ' target="_blank" rel="noopener noreferrer"' : "";

      const popupContent = `
        <div style="
          font-family: 'Inter', -apple-system, sans-serif;
          padding: 8px 10px;
          min-width: 180px;
          border-radius: 12px;
          background-color: var(--bg-color-card);
          color: var(--color-text-main);
        ">
          <div style="font-size: 14px; font-weight: 800; color: var(--color-text-main); margin-bottom: 4px; line-height: 1.3;">
            ${safeTitle}
          </div>
          <div style="
            display: inline-block;
            background-color: ${safePinColor};
            color: #ffffff;
            font-size: 10px;
            font-weight: 700;
            padding: 2px 6px;
            border-radius: 6px;
            margin-bottom: 8px;
          ">
            ${safeCategory}
          </div>
          <div style="font-size: 11px; color: var(--color-text-sub); line-height: 1.4; margin-bottom: 8px;">
            ${safeAddress}
          </div>
          ${
            safeLink
              ? `<a href="${escapeHtml(safeLink)}"${targetAttr} style="
                  display: block;
                  text-align: center;
                  background-color: var(--color-primary-light);
                  color: var(--color-primary);
                  font-size: 11px;
                  font-weight: 700;
                  padding: 6px 10px;
                  border-radius: 8px;
                  text-decoration: none;
                  transition: background-color 0.2s;
                ">
                  ${safeLinkLabel}
                </a>`
              : ""
          }
        </div>
      `;

      marker.bindPopup(popupContent, {
        className: "custom-leaflet-popup",
        closeButton: false,
        offset: [0, -5]
      });

      if (onMarkerClick) {
        marker.on("click", () => onMarkerClick(m));
      }
    });

    // Fit bounds dynamically if multiple markers are available
    if (markers.length > 1) {
      const bounds = L.latLngBounds(markers.map((m) => [m.lat, m.lng]));
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
    } else if (markers.length === 1) {
      map.setView([markers[0].lat, markers[0].lng], 15);
    }
  }, [leafletLoaded, markers]);

  // Handle dynamic camera focus changes
  useEffect(() => {
    if (!leafletLoaded || !mapRef.current) return;
    if (centerLat && centerLng) {
      mapRef.current.flyTo([centerLat, centerLng], zoom, {
        animate: true,
        duration: 1.2,
      });
    }
  }, [leafletLoaded, centerLat, centerLng, zoom]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", minHeight: "340px" }}>
      {!leafletLoaded && (
        <div style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          backgroundColor: "var(--bg-color-card)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 10,
          borderRadius: "14px",
          border: "1px solid var(--color-border)"
        }}>
          <div
            className={loadError ? undefined : "animate-pulse-subtle"}
            style={{
              fontSize: loadError ? "0.95rem" : "1.2rem",
              fontWeight: 700,
              color: "var(--color-text-sub)",
              textAlign: "center",
              padding: "0 16px",
            }}
          >
            {loadError
              ? "지도 라이브러리를 불러오지 못했습니다. 잠시 후 새로고침해 주세요."
              : "지도 데이터를 불러오는 중..."}
          </div>
        </div>
      )}
      <div
        ref={mapContainerRef}
        onTouchStart={() => {
          if (!ptrUnlockRef.current) {
            ptrUnlockRef.current = lockAppPullToRefresh();
          }
        }}
        onTouchEnd={() => {
          if (ptrUnlockRef.current) {
            ptrUnlockRef.current();
            ptrUnlockRef.current = null;
          }
        }}
        onTouchCancel={() => {
          if (ptrUnlockRef.current) {
            ptrUnlockRef.current();
            ptrUnlockRef.current = null;
          }
        }}
        style={{
          width: "100%",
          height: "100%",
          minHeight: "340px",
          borderRadius: "14px",
          overflow: "hidden",
          border: "1px solid var(--color-border)",
          boxShadow: "var(--shadow-sm)"
        }}
      />
      
      <style>{`
        .custom-leaflet-popup .leaflet-popup-content-wrapper {
          background-color: var(--bg-color-card) !important;
          color: var(--color-text-main) !important;
          border-radius: 12px;
          border: 1px solid var(--color-border);
          box-shadow: var(--shadow-md);
          padding: 0px;
        }
        .custom-leaflet-popup .leaflet-popup-content {
          margin: 4px;
        }
        .custom-leaflet-popup .leaflet-popup-tip {
          background-color: var(--bg-color-card) !important;
          border-left: 1px solid var(--color-border);
          border-bottom: 1px solid var(--color-border);
        }
      `}</style>
    </div>
  );
}
