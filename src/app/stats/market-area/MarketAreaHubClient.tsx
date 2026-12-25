"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import AdBanner from "@/components/AdBanner";

// Leaflet 지도는 클라이언트 사이드에서만 안전하게 렌더링되도록 dynamic import(ssr: false) 처리합니다.
const InteractiveMap = dynamic(() => import("@/components/InteractiveMap"), {
  ssr: false,
});

export interface MarketAreaDongInfo {
  cd: string;
  name: string;
  gu: string;
  desc: string;
  lat: number;
  lng: number;
}

export interface MarketAreaRegionInfo {
  id: string;
  name: string;
  fullName: string;
  centerLat: number;
  centerLng: number;
  zoom: number;
  dongs: MarketAreaDongInfo[];
}

interface MarketAreaHubClientProps {
  regions: MarketAreaRegionInfo[];
}

const HOT_AREAS = [
  {
    cd: "1168064000",
    name: "역삼1동",
    gu: "서울 강남구",
    tag: "금융/오피스 핵심",
    bgGrad: "linear-gradient(135deg, #1d4ed8 0%, #1e3a8a 100%)",
  },
  {
    cd: "2635051000",
    name: "우1동 (우동)",
    gu: "부산 해운대구",
    tag: "해양관광/센텀 핵심",
    bgGrad: "linear-gradient(135deg, #047857 0%, #064e3b 100%)",
  },
  {
    cd: "4113565500",
    name: "삼평동 (판교)",
    gu: "경기 성남시 분당구",
    tag: "IT테크밸리 핵심",
    bgGrad: "linear-gradient(135deg, #4338ca 0%, #312e81 100%)",
  },
  {
    cd: "2726051000",
    name: "범어1동",
    gu: "대구 수성구",
    tag: "명문교육/금융 핵심",
    bgGrad: "linear-gradient(135deg, #0f172a 0%, #334155 100%)",
  },
  {
    cd: "5011066000",
    name: "노형동",
    gu: "제주특별자치도",
    tag: "제주 랜드마크 핵심",
    bgGrad: "linear-gradient(135deg, #0369a1 0%, #0c4a6e 100%)",
  },
] as const;

export default function MarketAreaHubClient({ regions }: MarketAreaHubClientProps) {
  const [selectedRegion, setSelectedRegion] = useState<string>(regions[0]?.id || "seoul");
  const [mapCenter, setMapCenter] = useState({
    lat: regions[0]?.centerLat ?? 37.525,
    lng: regions[0]?.centerLng ?? 126.985,
    zoom: regions[0]?.zoom ?? 11,
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [isSuggestOpen, setIsSuggestOpen] = useState(false);
  const [activeSuggestIdx, setActiveSuggestIdx] = useState(-1);
  const router = useRouter();

  const activeRegion = regions.find((r) => r.id === selectedRegion) || regions[0];

  // 전체 검색 가능한 행정동 목록 평탄화
  const allDongs = regions.flatMap((region) =>
    region.dongs.map((dong) => ({
      ...dong,
      regionName: region.name,
      regionFullName: region.fullName,
      regionId: region.id,
    }))
  );

  const normalizeDongQuery = (raw: string) =>
    raw
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "")
      .replace(/동$/, "");

  const matchedDongs = (() => {
    const qRaw = searchQuery.trim().toLowerCase();
    const qNorm = normalizeDongQuery(searchQuery);
    if (!qRaw || qRaw.length < 1) return [];
    return allDongs
      .filter((d) => {
        const hay = `${d.regionName} ${d.regionFullName} ${d.gu} ${d.name} ${d.desc}`.toLowerCase();
        const nameNorm = normalizeDongQuery(d.name);
        return (
          hay.includes(qRaw) ||
          (qNorm.length >= 2 && (nameNorm.includes(qNorm) || hay.replace(/\s+/g, "").includes(qNorm)))
        );
      })
      .slice(0, 8);
  })();

  // 지도 마커 배열 생성 (실시간 소진공 API 연동 리포트로 직결)
  const mapMarkers = allDongs.map((d) => ({
    lat: d.lat,
    lng: d.lng,
    title: `${d.regionName} ${d.gu} ${d.name}`,
    category: "실시간 소진공 연동",
    address: d.desc,
    link: `/stats/market-area/${d.cd}`,
  }));

  const handleRegionClick = (regionId: string) => {
    setSelectedRegion(regionId);
    const reg = regions.find((r) => r.id === regionId);
    if (reg) {
      setMapCenter({
        lat: reg.centerLat,
        lng: reg.centerLng,
        zoom: reg.zoom,
      });
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const query = searchQuery.trim();

    if (!query) {
      setErrorMsg("검색어를 입력해 주세요.");
      return;
    }

    if (query.length < 2) {
      setErrorMsg("두 글자 이상 입력해 주세요.");
      return;
    }

    if (activeSuggestIdx >= 0 && matchedDongs[activeSuggestIdx]) {
      setIsSuggestOpen(false);
      router.push(`/stats/market-area/${matchedDongs[activeSuggestIdx].cd}`);
      return;
    }

    const qNorm = normalizeDongQuery(query);
    const qLower = query.toLowerCase();

    // 스마트 동 매핑 및 구/별칭/부분 일치 검색
    const foundDong = allDongs.find((d) => {
      const nameLower = d.name.toLowerCase();
      const nameNorm = normalizeDongQuery(d.name);
      const hay = `${d.regionName} ${d.regionFullName} ${d.gu} ${d.name} ${d.desc}`.toLowerCase();
      return (
        nameLower.includes(qLower) ||
        qLower.includes(nameLower) ||
        (qNorm.length >= 2 && (nameNorm.includes(qNorm) || hay.replace(/\s+/g, "").includes(qNorm))) ||
        `${d.regionName} ${d.name}`.toLowerCase().includes(qLower)
      );
    });

    if (foundDong) {
      setIsSuggestOpen(false);
      router.push(`/stats/market-area/${foundDong.cd}`);
    } else if (/^\d{8,10}$/.test(query)) {
      setIsSuggestOpen(false);
      router.push(`/stats/market-area/${query}`);
    } else {
      setErrorMsg(
        `'${query}'에 매핑되는 대표 분석 상권을 찾을 수 없습니다. 추천 인기 상권을 이용해 보세요.`
      );
    }
  };

  return (
    <>
      {/* 상권 전용 스마트 검색창 (메모리 기반 제로-API 자동완성 포함) */}
      <div style={{ maxWidth: "680px", margin: "0 0 36px 0", position: "relative" }}>
        <form onSubmit={handleSearchSubmit}>
          <div
            className="card card-flush market-search-bar"
            style={{
              padding: "8px 8px 8px 20px",
              borderRadius: "20px",
              display: "flex",
              alignItems: "center",
              boxShadow: "var(--shadow-md)",
              border: errorMsg ? "2px solid var(--color-danger)" : "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              transition: "var(--transition-smooth)",
            }}
          >
            <div
              className="market-search-icon"
              aria-hidden="true"
              style={{
                color: "var(--color-primary)",
                marginRight: "12px",
                display: "inline-flex",
                alignItems: "center",
                flexShrink: 0,
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
            </div>
            <input
              type="text"
              placeholder="동 이름 · 구 · 지역명 입력 (예: 역삼, 판교, 해운대)"
              value={searchQuery}
              aria-label="상권 행정동 검색"
              aria-expanded={isSuggestOpen && matchedDongs.length > 0}
              aria-autocomplete="list"
              onFocus={() => setIsSuggestOpen(true)}
              onBlur={() => {
                window.setTimeout(() => setIsSuggestOpen(false), 180);
              }}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setErrorMsg("");
                setIsSuggestOpen(true);
                setActiveSuggestIdx(-1);
              }}
              onKeyDown={(e) => {
                if (!isSuggestOpen || matchedDongs.length === 0) return;
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActiveSuggestIdx((prev) => (prev + 1) % matchedDongs.length);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActiveSuggestIdx((prev) => (prev <= 0 ? matchedDongs.length - 1 : prev - 1));
                } else if (e.key === "Escape") {
                  setIsSuggestOpen(false);
                  setActiveSuggestIdx(-1);
                }
              }}
              style={{
                flex: 1,
                minWidth: 0,
                border: "none",
                background: "transparent",
                fontSize: "1.1rem",
                fontWeight: 600,
                color: "var(--color-text-main)",
                padding: "12px 12px 12px 0",
                outline: "none",
              }}
            />
            <button
              type="submit"
              className="btn-primary market-search-btn"
              style={{
                borderRadius: "14px",
                height: "44px",
                padding: "0 18px",
                fontSize: "0.92rem",
                whiteSpace: "nowrap",
                flexShrink: 0,
              }}
            >
              상권 분석하기
            </button>
          </div>
        </form>

        {isSuggestOpen && matchedDongs.length > 0 && (
          <div
            role="listbox"
            aria-label="상권 행정동 자동완성"
            style={{
              position: "absolute",
              top: "68px",
              left: 0,
              right: 0,
              zIndex: 60,
              backgroundColor: "var(--bg-color-card)",
              border: "1px solid var(--color-border)",
              borderRadius: "16px",
              boxShadow: "0 14px 36px rgba(15, 23, 42, 0.16)",
              overflow: "hidden",
              padding: "6px",
            }}
          >
            {matchedDongs.map((dong, idx) => (
              <Link
                key={dong.cd}
                href={`/stats/market-area/${dong.cd}`}
                prefetch={false}
                role="option"
                aria-selected={idx === activeSuggestIdx}
                onMouseDown={(e) => {
                  e.preventDefault();
                  setIsSuggestOpen(false);
                  router.push(`/stats/market-area/${dong.cd}`);
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  padding: "11px 14px",
                  borderRadius: "10px",
                  textDecoration: "none",
                  backgroundColor:
                    idx === activeSuggestIdx ? "var(--color-primary-light)" : "transparent",
                  color: "var(--color-text-main)",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: "0.92rem", fontWeight: 800 }}>
                    📍 {dong.regionName} {dong.gu} {dong.name}
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", marginTop: "2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {dong.desc}
                  </div>
                </div>
                <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-primary)", whiteSpace: "nowrap", flexShrink: 0 }}>
                  분석 보기 ➔
                </span>
              </Link>
            ))}
          </div>
        )}
        {errorMsg && (
          <p
            style={{
              color: "var(--color-danger)",
              fontSize: "0.9rem",
              fontWeight: 600,
              marginTop: "12px",
              textAlign: "center",
            }}
          >
            ⚠️ {errorMsg}
          </p>
        )}

        {/* 퀵 추천 태그 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-start",
            gap: "10px",
            marginTop: "14px",
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", fontWeight: 600 }}>
            인기 검색:
          </span>
          {["역삼1동", "삼평동", "우1동", "사당1동", "범어1동", "노형동"].map((tagName) => {
            const matched = allDongs.find((d) => d.name.includes(tagName));
            return (
              <Link
                key={tagName}
                href={`/stats/market-area/${matched?.cd || "1168064000"}`}
                prefetch={false}
                style={{
                  backgroundColor: "var(--bg-color-main)",
                  border: "1px solid var(--color-border)",
                  padding: "6px 12px",
                  borderRadius: "30px",
                  fontSize: "0.82rem",
                  color: "var(--color-text-sub)",
                  cursor: "pointer",
                  fontWeight: 600,
                  textDecoration: "none",
                  transition: "var(--transition-smooth)",
                }}
                onMouseOver={(e) => {
                  e.currentTarget.style.borderColor = "var(--color-primary)";
                  e.currentTarget.style.color = "var(--color-primary)";
                }}
                onMouseOut={(e) => {
                  e.currentTarget.style.borderColor = "var(--color-border)";
                  e.currentTarget.style.color = "var(--color-text-sub)";
                }}
              >
                #{tagName}
              </Link>
            );
          })}
        </div>
      </div>

      <AdBanner />

      {/* 지도 및 정보 그리드 레이아웃 */}
      <div className="market-hub-grid">
        {/* 1. 좌측 대한민국 인터랙티브 지도 카드 */}
        <div
          className="card"
          style={{
            width: "100%",
            minWidth: 0,
            padding: "24px",
            display: "flex",
            flexDirection: "column",
            backgroundColor: "var(--bg-color-card)",
            border: "1px solid var(--color-border)",
          }}
        >
          <h2
            style={{
              fontSize: "1.05rem",
              fontWeight: 800,
              color: "var(--color-text-main)",
              marginBottom: "16px",
              alignSelf: "flex-start",
            }}
          >
            🗺️ 대한민국 주요 상권 맵
          </h2>

          <div
            style={{
              width: "100%",
              height: "360px",
              minHeight: "360px",
              flexShrink: 0,
              position: "relative",
              marginBottom: "16px",
            }}
          >
            <InteractiveMap
              markers={mapMarkers}
              centerLat={mapCenter.lat}
              centerLng={mapCenter.lng}
              zoom={mapCenter.zoom}
            />
          </div>

          <div style={{ alignSelf: "flex-start" }}>
            <span style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", display: "block" }}>
              * 지도의 마커를 클릭하면 해당 대표 행정동 상권 리포트로 바로 이동합니다.
            </span>
          </div>
        </div>

        {/* 2. 우측 선택 권역별 상세 행정동 리스트 카드 */}
        <div
          className="card"
          style={{
            width: "100%",
            minWidth: 0,
            padding: "28px 32px",
            backgroundColor: "var(--bg-color-card)",
            border: "1px solid var(--color-border)",
            display: "flex",
            flexDirection: "column",
            minHeight: "340px",
          }}
        >
          {/* 권역 선택 가로 탭 */}
          <div
            style={{
              display: "flex",
              gap: "6px",
              width: "100%",
              maxWidth: "100%",
              overflowX: "auto",
              paddingBottom: "12px",
              borderBottom: "1px solid var(--color-border)",
              marginBottom: "20px",
              scrollbarWidth: "none",
            }}
          >
            {regions.map((region) => (
              <button
                key={region.id}
                type="button"
                onClick={() => handleRegionClick(region.id)}
                style={{
                  padding: "6px 12px",
                  borderRadius: "20px",
                  fontSize: "0.85rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  border: "1px solid var(--color-border)",
                  backgroundColor:
                    selectedRegion === region.id ? "var(--color-primary-light)" : "transparent",
                  color:
                    selectedRegion === region.id ? "var(--color-primary)" : "var(--color-text-sub)",
                  transition: "var(--transition-smooth)",
                }}
              >
                {region.name}
              </button>
            ))}
          </div>

          {/* 지역명 타이틀 */}
          <div
            style={{
              borderBottom: "1px solid var(--color-border)",
              paddingBottom: "16px",
              marginBottom: "20px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "8px",
            }}
          >
            <div>
              <h2
                style={{
                  fontSize: "1.4rem",
                  fontWeight: 800,
                  color: "var(--color-text-main)",
                  margin: 0,
                }}
              >
                {activeRegion.fullName}
              </h2>
              <p style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", margin: "4px 0 0 0" }}>
                소상공인시장진흥공단 실시간 API 연동 대표 상권
              </p>
            </div>
            <span
              style={{
                backgroundColor: "var(--color-primary-light)",
                color: "var(--color-primary)",
                fontSize: "0.78rem",
                fontWeight: 700,
                padding: "4px 10px",
                borderRadius: "12px",
                whiteSpace: "nowrap",
              }}
            >
              {activeRegion.dongs.length}개 대표동
            </span>
          </div>

          {/* 리스트 목록 (구글봇이 전국 모든 대표 행정동의 표준 <a href>를 크롤링할 수 있도록 전 권역 렌더링 후 display 전환) */}
          {regions.map((region) => (
            <div
              key={region.id}
              style={{
                display: region.id === activeRegion.id ? "flex" : "none",
                flexDirection: "column",
                gap: "12px",
                flex: 1,
                minWidth: 0,
                overflowY: "auto",
                paddingRight: "4px",
              }}
            >
              {region.dongs.map((dong) => (
                <Link
                  key={dong.cd}
                  href={`/stats/market-area/${dong.cd}`}
                  prefetch={false}
                  style={{
                    border: "1px solid var(--color-border)",
                    borderRadius: "14px",
                    padding: "16px 20px",
                    cursor: "pointer",
                    backgroundColor: "var(--bg-color-main)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                    textDecoration: "none",
                    transition: "var(--transition-smooth)",
                  }}
                  onMouseOver={(e) => {
                    e.currentTarget.style.borderColor = "var(--color-primary)";
                    e.currentTarget.style.transform = "translateY(-1px)";
                    e.currentTarget.style.boxShadow = "var(--shadow-sm)";
                  }}
                  onMouseOut={(e) => {
                    e.currentTarget.style.borderColor = "var(--color-border)";
                    e.currentTarget.style.transform = "translateY(0)";
                    e.currentTarget.style.boxShadow = "none";
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "8px",
                    }}
                  >
                    <span style={{ fontSize: "1.05rem", fontWeight: 750, color: "var(--color-text-main)" }}>
                      {region.name} {dong.gu}{" "}
                      <span style={{ color: "var(--color-primary)" }}>{dong.name}</span>
                    </span>
                    <span
                      style={{
                        fontSize: "0.75rem",
                        color: "var(--color-primary)",
                        backgroundColor: "var(--color-primary-light)",
                        padding: "3px 8px",
                        borderRadius: "999px",
                        fontWeight: 700,
                        whiteSpace: "nowrap",
                      }}
                    >
                      실시간 소진공 연동
                    </span>
                  </div>
                  <p
                    style={{
                      fontSize: "0.85rem",
                      color: "var(--color-text-sub)",
                      lineHeight: 1.4,
                      margin: 0,
                    }}
                  >
                    {dong.desc}
                  </p>
                </Link>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* 주요 핵심 인기 상권 바로가기 섹션 */}
      <div>
        <h2
          style={{
            fontSize: "1.35rem",
            fontWeight: 800,
            color: "var(--color-text-main)",
            marginBottom: "20px",
          }}
        >
          🔥 전국 주요 핵심 인기 상권 TOP 5
        </h2>
        <div className="market-hot-grid">
          {HOT_AREAS.map((hot) => (
            <Link
              key={hot.cd}
              href={`/stats/market-area/${hot.cd}`}
              prefetch={false}
              style={{
                padding: "24px",
                borderRadius: "18px",
                cursor: "pointer",
                color: "#ffffff",
                background: hot.bgGrad,
                boxShadow: "var(--shadow-sm)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                minHeight: "150px",
                textDecoration: "none",
                transition: "var(--transition-smooth)",
              }}
              onMouseOver={(e) => {
                e.currentTarget.style.transform = "scale(1.02) translateY(-2px)";
                e.currentTarget.style.boxShadow = "var(--shadow-lg)";
              }}
              onMouseOut={(e) => {
                e.currentTarget.style.transform = "scale(1) translateY(0)";
                e.currentTarget.style.boxShadow = "var(--shadow-sm)";
              }}
            >
              <div>
                <span
                  style={{
                    backgroundColor: "rgba(255, 255, 255, 0.2)",
                    padding: "4px 8px",
                    borderRadius: "20px",
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    letterSpacing: "0.03em",
                  }}
                >
                  {hot.tag}
                </span>
                <div
                  style={{
                    fontSize: "1.25rem",
                    fontWeight: 850,
                    marginTop: "12px",
                    letterSpacing: "-0.01em",
                  }}
                >
                  {hot.gu} {hot.name}
                </div>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginTop: "16px",
                }}
              >
                <span style={{ fontSize: "0.78rem", opacity: 0.88 }}>실시간 소진공 연동</span>
                <span style={{ fontSize: "0.9rem", fontWeight: 800 }}>상권 리포트 보기 →</span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
