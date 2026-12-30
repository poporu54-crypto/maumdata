import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getRealPortalStats } from "@/lib/statApi";
import SearchForm from "@/components/SearchForm";
import StatsDashboard from "@/components/StatsDashboard";
import { getPopularQuickLinks } from "@/lib/db";
import { getQualifyingRegionIndustryCombos } from "@/lib/directoryApi";
import DragScrollContainer from "@/components/DragScrollContainer";
import AdBanner from "@/components/AdBanner";
import InteractiveDemoShowcase from "@/components/InteractiveDemoShowcase";
import JsonLd from "@/components/JsonLd";
import { buildHomePageJsonLd } from "@/lib/structuredData";
import {
  ExecutiveHeroVisual,
  SolutionMiniSvg,
  TrustShieldSvg,
} from "@/components/ExecutiveSvgVisuals";

export const revalidate = 300;

export const metadata: Metadata = {
  title: {
    absolute: "마음데이타 — 사업자등록번호 실시간 조회 · 기업 연봉·재무 분석 · 무료 서식",
  },
  description:
    "국세청 실시간 사업자등록번호 휴·폐업 상태 조회, 국민연금 추정 평균연봉·고용 추이, DART 재무제표·전자공시 분석, 전국 상권 통계 및 480여 종 무료 표준 서식 작성 포털.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "마음데이타 — 사업자등록번호 실시간 조회 · 기업 연봉·재무 분석 · 무료 서식",
    description:
      "국세청 실시간 사업자 상태 조회, 국민연금 추정 평균연봉·고용 분석, DART 재무제표 및 480여 종 무료 서식을 한 곳에서 확인하세요.",
    url: "https://www.maumdata.com",
    siteName: "마음데이타",
    locale: "ko_KR",
    type: "website",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "마음데이타 — 사업자등록번호 실시간 조회 · 기업 연봉·재무 분석 · 무료 서식",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "마음데이타 — 사업자등록번호 실시간 조회 · 기업 연봉·재무 분석 · 무료 서식",
    description:
      "국세청 실시간 사업자 상태 조회, 국민연금 추정 평균연봉·고용 분석, DART 재무제표 및 480여 종 무료 서식.",
    images: ["/og-image.png"],
  },
};

export default async function MainPage() {
  // 서버 사이드에서 마음데이타 실제 검증 기업 DB 통계, 인기 기업, 지역×업종 교차 허브 병렬 조회
  const [stats, quickLinks, qualifyingCombos] = await Promise.all([
    getRealPortalStats(),
    getPopularQuickLinks(6),
    getQualifyingRegionIndustryCombos(10).catch(() => []),
  ]);
  const topCombos = qualifyingCombos.slice(0, 6);

  const homeJsonLd = buildHomePageJsonLd({
    quickLinks,
    activeBizCount: stats.summary.activeBizCount,
    totalTrackedEmployees: stats.summary.totalTrackedEmployees,
  });

  return (
    <div className="animate-fade-in" style={{ padding: "16px 0 80px 0" }}>
      <JsonLd data={homeJsonLd} />
      <div className="container">

        {/* Section 1 — Executive 2-Column Split Hero */}
        <section className="exec-hero-section" aria-label="마음데이타 기업 검증 및 B2B 검색">
          <div className="exec-hero-grid">
            <div className="exec-hero-left">
              <div className="exec-eyebrow">
                <TrustShieldSvg size={18} />
                <span>대한민국 공공데이터 기반 B2B 경영지원 플랫폼</span>
              </div>

              <h1 className="exec-hero-title">
                거래처 리스크 검증부터{" "}
                <span className="exec-hero-title-accent">
                  <span style={{ whiteSpace: "nowrap" }}>공식 기업 관리</span>
                  {" "}
                  <span style={{ whiteSpace: "nowrap" }}>· 전자계약까지</span>
                </span>
              </h1>

              <p className="exec-hero-subtitle">
                국세청·금융위·국민연금·조달청 공식 데이터를 실시간으로 통합 조회하고,
                자사 공식 브랜드 프로필 관리와 비대면 전자계약 체결까지 한곳에서 운영하세요.
              </p>

              <div className="exec-hero-search-wrap">
                <SearchForm />
              </div>

              <div className="exec-trust-strip" aria-label="실시간 연동 공공기관">
                <span className="exec-trust-chip">
                  <span className="exec-trust-dot" />
                  국세청 사업자 상태
                </span>
                <span className="exec-trust-chip">
                  <span className="exec-trust-dot" />
                  금융위·DART 재무공시
                </span>
                <span className="exec-trust-chip">
                  <span className="exec-trust-dot" />
                  국민연금 고용·연봉
                </span>
                <span className="exec-trust-chip">
                  <span className="exec-trust-dot" />
                  조달청·특허 IP 실시간 연동
                </span>
              </div>
            </div>

            <div className="exec-hero-right">
              <ExecutiveHeroVisual />
            </div>
          </div>
        </section>

        {/* Section 2 — 경영지원 4대 핵심 솔루션 Bento Grid */}
        <section aria-label="경영지원 4대 핵심 솔루션" style={{ marginTop: "8px" }}>
          <div className="exec-section-head">
            <div>
              <div className="exec-section-kicker">EXECUTIVE B2B WORKFLOW</div>
              <h2 className="exec-section-title">경영지원 4대 핵심 솔루션</h2>
            </div>
            <span style={{ fontSize: "0.8rem", color: "var(--color-text-desc)", fontWeight: 600 }}>
              실무 검증 · 공식 기업 관리 · 계약 체결을 하나의 워크스페이스로
            </span>
          </div>

          <div className="exec-bento-grid">
            <Link href="/bulk-check" prefetch={false} className="exec-bento-card">
              <div>
                <div className="exec-bento-top">
                  <div className="exec-bento-icon-wrap">
                    <SolutionMiniSvg kind="due-diligence" />
                  </div>
                  <span className="exec-bento-badge">리스크 실사</span>
                </div>
                <h3 className="exec-bento-title" style={{ marginTop: "14px" }}>
                  거래처 100건 일괄 실사
                </h3>
                <p className="exec-bento-desc">
                  세금계산서 발행 전 휴·폐업 1초 검증 &amp; 엑셀 저장
                </p>
              </div>
              <span className="exec-bento-cta">일괄 조회 시작 ➔</span>
            </Link>

            <Link href="/workspace" prefetch={false} className="exec-bento-card">
              <div>
                <div className="exec-bento-top">
                  <div className="exec-bento-icon-wrap">
                    <SolutionMiniSvg kind="brand-verify" />
                  </div>
                  <span className="exec-bento-badge">공식 인증</span>
                </div>
                <h3 className="exec-bento-title" style={{ marginTop: "14px" }}>
                  기업 공식 인증 · 프로필 관리
                </h3>
                <p className="exec-bento-desc">
                  임직원·거래처를 위한 공식 브랜드 꾸미기 &amp; 재무 비공개 설정
                </p>
              </div>
              <span className="exec-bento-cta">기업관리 열기 ➔</span>
            </Link>

            <Link href="/form" prefetch={false} className="exec-bento-card">
              <div>
                <div className="exec-bento-top">
                  <div className="exec-bento-icon-wrap">
                    <SolutionMiniSvg kind="smart-contract" />
                  </div>
                  <span className="exec-bento-badge">전자계약</span>
                </div>
                <h3 className="exec-bento-title" style={{ marginTop: "14px" }}>
                  무료 전자계약 · 480+종 서식
                </h3>
                <p className="exec-bento-desc">
                  근로·용역·NDA 작성, 비대면 서명 및 영구 보관
                </p>
              </div>
              <span className="exec-bento-cta">서식 · 계약 작성 ➔</span>
            </Link>

            <Link href="/compare" prefetch={false} className="exec-bento-card">
              <div>
                <div className="exec-bento-top">
                  <div className="exec-bento-icon-wrap">
                    <SolutionMiniSvg kind="market-intel" />
                  </div>
                  <span className="exec-bento-badge">정밀 비교</span>
                </div>
                <h3 className="exec-bento-title" style={{ marginTop: "14px" }}>
                  1:1 기업 스펙 · 연봉 비교
                </h3>
                <p className="exec-bento-desc">
                  실데이터 기반 임직원·추정연봉·매출 정밀 비교
                </p>
              </div>
              <span className="exec-bento-cta">기업 비교하기 ➔</span>
            </Link>
          </div>
        </section>

        {/* Section 3 — 기업 공식 담당자 워크스페이스 스포트라이트 배너 */}
        <section className="exec-spotlight-card" aria-label="기업 공식 담당자 워크스페이스 안내">
          <div className="exec-spotlight-copy">
            <div className="exec-spotlight-eyebrow">
              <span>OFFICIAL CORPORATE WORKSPACE</span>
            </div>
            <h2 className="exec-spotlight-title">
              우리 기업의 공식 정보와 공개 범위를 직접 관리하세요
            </h2>
            <p className="exec-spotlight-desc">
              공공데이터 임의 조작은 불가하지만, 우리 회사 공식 소개·로고·채용 링크는 직접 관리하고
              급여·재무·주가 비공개 여부도 직접 설정할 수 있습니다.
            </p>
          </div>
          <div className="exec-spotlight-actions">
            <Link href="/workspace" prefetch={false} className="exec-spotlight-btn-primary">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
                <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
                <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
                <path d="M10 6h4" />
                <path d="M10 10h4" />
                <path d="M10 14h4" />
                <path d="M10 18h4" />
              </svg>
              <span>우리 기업 공식 인증 시작</span>
            </Link>
            <Link href="/login" prefetch={false} className="exec-spotlight-btn-secondary">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <span>기업 관리자 로그인</span>
            </Link>
          </div>
        </section>

        {/* 1초 실데이터 미리보기 쇼케이스 */}
        <InteractiveDemoShowcase companies={stats.demoShowcaseCompanies} />

        {/* 실시간 퀵 링크 */}
        <div style={{ marginBottom: "48px" }}>
          {quickLinks.length > 0 && (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", padding: "0 4px" }}>
                <h2 style={{
                  fontSize: "0.85rem",
                  color: "var(--color-text-desc)",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  margin: 0,
                }}>
                  실시간 많이 찾는 기업
                </h2>
                <span style={{ fontSize: "0.75rem", color: "var(--color-primary)", fontWeight: 600 }}>실시간 자동 집계</span>
              </div>

              <DragScrollContainer 
                className="quick-links-scroll"
                style={{
                  display: "flex",
                  flexWrap: "nowrap",
                  overflowX: "auto",
                  gap: "10px",
                  paddingBottom: "8px",
                }}
              >
                {quickLinks.map((link) => (
                  <Link
                    key={link.no}
                    href={`/biz/${link.no}`}
                    prefetch={false}
                    className="related-card"
                    style={{
                      backgroundColor: "var(--bg-color-card)",
                      border: "1px solid var(--color-border)",
                      borderRadius: "14px",
                      padding: "10px 18px",
                      fontSize: "0.88rem",
                      fontWeight: 700,
                      color: "var(--color-text-main)",
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      boxShadow: "0 2px 8px rgba(0, 0, 0, 0.04)",
                      transition: "var(--transition-smooth)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--color-text-desc)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
                      <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
                      <path d="M10 6h4" />
                      <path d="M10 10h4" />
                      <path d="M10 14h4" />
                    </svg>
                    <span>{link.name}</span>
                    <span style={{ fontSize: "0.75rem", color: "var(--color-text-desc)", fontWeight: 500 }}>
                      ({link.no.slice(0, 3)}-{link.no.slice(3, 5)})
                    </span>
                  </Link>
                ))}
              </DragScrollContainer>
            </>
          )}
          <AdBanner />
        </div>

        {/* 알짜 기업 실데이터 랭킹 & 권역·산업 디렉토리 바로가기 */}
        <section
          aria-label="실데이터 기업 랭킹 및 업무지구 디렉토리"
          className="card"
          style={{
            padding: "24px",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--bg-color-card)",
            marginBottom: "32px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "8px",
              marginBottom: "14px",
            }}
          >
            <div>
              <h2 style={{ fontSize: "1.1rem", fontWeight: 850, color: "var(--color-text-main)", margin: "0 0 4px 0" }}>
                알짜 기업 랭킹 &amp; 업무지구 디렉토리
              </h2>
              <p style={{ fontSize: "0.82rem", color: "var(--color-text-desc)", margin: 0 }}>
                국민연금 추정 평균연봉·신규채용 상위 기업과 강남·판교·여의도 등 핵심 권역별 기업을 바로 탐색하세요.
              </p>
            </div>
            <Link
              href="/directory"
              prefetch={false}
              style={{
                fontSize: "0.84rem",
                fontWeight: 800,
                color: "var(--color-primary)",
                textDecoration: "none",
              }}
            >
              전체 37개 디렉토리 보기 ➔
            </Link>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {[
              { href: "/directory/ranking/top-salary", label: "💰 평균연봉 상위 기업" },
              { href: "/directory/ranking/hiring-surge", label: "🚀 신규채용 급증 기업" },
              { href: "/directory/ranking/top-revenue", label: "📈 결산매출 상위 기업" },
              { href: "/directory/ranking/kosdaq-leaders", label: "⚡ 코스닥 상장 리더보드" },
              { href: "/directory/region/seoul-gangnam", label: "🏙️ 서울 강남·테헤란로" },
              { href: "/directory/region/gyeonggi-pangyo", label: "💻 판교 테크노밸리" },
              { href: "/directory/region/seoul-gasan-guro", label: "🖥️ 가산·구로 G밸리" },
              { href: "/directory/industry/software-it", label: "💻 소프트웨어·IT" },
              { href: "/directory/industry/semiconductor-electronics", label: "🔬 반도체·전자부품" },
            ].map((chip) => (
              <Link
                key={chip.href}
                href={chip.href}
                prefetch={false}
                style={{
                  padding: "7px 13px",
                  borderRadius: "999px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-main)",
                  color: "var(--color-text-main)",
                  fontSize: "0.81rem",
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                {chip.label}
              </Link>
            ))}
          </div>

          {/* 인기 지역 × 업종 교차 기업 허브 (실DB 스냅샷 기반 Top 6) */}
          {topCombos.length > 0 && (
            <div
              style={{
                marginTop: "20px",
                paddingTop: "18px",
                borderTop: "1px solid var(--color-border)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "6px",
                  marginBottom: "12px",
                }}
              >
                <h3
                  style={{
                    fontSize: "0.94rem",
                    fontWeight: 850,
                    color: "var(--color-text-main)",
                    margin: 0,
                  }}
                >
                  🗺️ 인기 지역 × 업종 교차 기업 허브
                </h3>
                <span style={{ fontSize: "0.75rem", color: "var(--color-text-desc)", fontWeight: 600 }}>
                  계속사업자 10개사 이상 실검증 권역
                </span>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
                  gap: "10px",
                }}
              >
                {topCombos.map((combo) => (
                  <Link
                    key={`${combo.regionSlug}-${combo.industrySlug}`}
                    href={`/directory/combo/${combo.regionSlug}/${combo.industrySlug}`}
                    prefetch={false}
                    className="related-card"
                    style={{
                      padding: "13px 14px",
                      borderRadius: "14px",
                      border: "1px solid var(--color-border)",
                      backgroundColor: "var(--bg-color-main)",
                      textDecoration: "none",
                      color: "inherit",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      gap: "8px",
                    }}
                  >
                    <div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "6px",
                          marginBottom: "6px",
                        }}
                      >
                        <span style={{ fontSize: "0.95rem", lineHeight: 1 }}>
                          {combo.regionEmoji} {combo.industryEmoji}
                        </span>
                        <span
                          style={{
                            fontSize: "0.71rem",
                            fontWeight: 700,
                            padding: "2px 7px",
                            borderRadius: "999px",
                            backgroundColor: "var(--bg-color-card)",
                            border: "1px solid var(--color-border)",
                            color: "var(--color-text-sub)",
                          }}
                        >
                          {combo.businessCount.toLocaleString("ko-KR")}개사
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: "0.86rem",
                          fontWeight: 800,
                          color: "var(--color-text-main)",
                          lineHeight: 1.3,
                          wordBreak: "keep-all",
                        }}
                      >
                        {combo.regionName}
                      </div>
                      <div
                        style={{
                          fontSize: "0.77rem",
                          fontWeight: 700,
                          color: "var(--color-primary)",
                          marginTop: "2px",
                          wordBreak: "keep-all",
                        }}
                      >
                        {combo.industryName}
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingTop: "6px",
                        borderTop: "1px solid var(--color-border)",
                        fontSize: "0.73rem",
                        color: "var(--color-text-desc)",
                        fontWeight: 600,
                      }}
                    >
                      <span>
                        {combo.avgSalaryManwon
                          ? `추정 평균 ${combo.avgSalaryManwon.toLocaleString("ko-KR")}만원`
                          : "추정 연봉 집계 중"}
                      </span>
                      <span style={{ color: "var(--color-primary)", fontWeight: 700 }}>➔</span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* 크롬 확장프로그램 v1.2.0 컴팩트 안내 배너 */}
          <Link
            href="/extension"
            prefetch={false}
            className="related-card"
            style={{
              marginTop: "16px",
              padding: "13px 16px",
              borderRadius: "14px",
              border: "1px solid rgba(49, 130, 246, 0.28)",
              backgroundColor: "var(--color-primary-light)",
              textDecoration: "none",
              color: "inherit",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "10px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: "1 1 260px" }}>
              <span style={{ fontSize: "1.35rem", flexShrink: 0 }}>🧩</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                  <strong style={{ fontSize: "0.86rem", fontWeight: 850, color: "var(--color-text-main)" }}>
                    크롬 확장프로그램 v1.2.0
                  </strong>
                  <span
                    style={{
                      fontSize: "0.68rem",
                      fontWeight: 800,
                      padding: "1px 7px",
                      borderRadius: "999px",
                      backgroundColor: "var(--color-primary)",
                      color: "#ffffff",
                    }}
                  >
                    무료 설치
                  </span>
                </div>
                <div style={{ fontSize: "0.76rem", color: "var(--color-text-sub)", marginTop: "2px", wordBreak: "keep-all" }}>
                  웹페이지에서 사업자번호 드래그 1초 조회 · 휴·폐업 검증 &amp; 부가세 계산기
                </div>
              </div>
            </div>
            <span style={{ fontSize: "0.8rem", fontWeight: 800, color: "var(--color-primary)", whiteSpace: "nowrap" }}>
              자세히 보기 ➔
            </span>
          </Link>
        </section>

        {/* 인기 무료 표준 서식 · 전자계약 바로가기 (검색 유입 핵심 내부 링크망) */}
        <section
          aria-label="인기 무료 표준 서식 및 전자계약 바로가기"
          className="card"
          style={{
            padding: "24px",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--bg-color-card)",
            marginBottom: "32px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "8px",
              marginBottom: "14px",
            }}
          >
            <div>
              <h2 style={{ fontSize: "1.1rem", fontWeight: 850, color: "var(--color-text-main)", margin: "0 0 4px 0" }}>
                인기 무료 표준 서식 · 전자계약 바로가기
              </h2>
              <p style={{ fontSize: "0.82rem", color: "var(--color-text-desc)", margin: 0 }}>
                회원가입 없이 웹에서 바로 작성·자동 계산하고 A4 PDF 인쇄 및 비대면 전자서명까지 완료하세요.
              </p>
            </div>
            <Link
              href="/form"
              prefetch={false}
              style={{
                fontSize: "0.84rem",
                fontWeight: 800,
                color: "var(--color-primary)",
                textDecoration: "none",
              }}
            >
              전체 무료 서식 센터 보기 ➔
            </Link>
          </div>

          <div className="home-popular-forms-grid">
            {[
              { href: "/form/estimate", label: "표준 견적서", cat: "재무" },
              { href: "/form/order", label: "발주서", cat: "재무" },
              { href: "/form/contract", label: "표준 근로계약서", cat: "노무" },
              { href: "/form/resignation", label: "사직서", cat: "노무" },
              { href: "/form/resume", label: "표준 이력서", cat: "노무" },
              { href: "/form/iou", label: "금전차용증", cat: "계약" },
              { href: "/form/leave", label: "연차 휴가 신청서", cat: "노무" },
              { href: "/form/approval", label: "품의서", cat: "행정" },
              { href: "/form/payment", label: "지출결의서", cat: "재무" },
              { href: "/form/meeting", label: "회의록", cat: "행정" },
              { href: "/form/generic_employment_cert", label: "재직증명서", cat: "노무" },
              { href: "/form/generic_career_cert", label: "경력증명서", cat: "노무" },
            ].map((form) => (
              <Link
                key={form.href}
                href={form.href}
                prefetch={false}
                className="related-card"
                style={{
                  padding: "12px 14px",
                  borderRadius: "12px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-main)",
                  textDecoration: "none",
                  color: "inherit",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                }}
              >
                <span style={{ fontSize: "0.86rem", fontWeight: 700, color: "var(--color-text-main)", wordBreak: "keep-all" }}>
                  {form.label}
                </span>
                <span
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: 700,
                    padding: "2px 7px",
                    borderRadius: "999px",
                    backgroundColor: "var(--bg-color-card)",
                    border: "1px solid var(--color-border)",
                    color: "var(--color-text-desc)",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  {form.cat}
                </span>
              </Link>
            ))}
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "8px",
              marginTop: "14px",
              paddingTop: "14px",
              borderTop: "1px solid var(--color-border)",
            }}
          >
            <span style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--color-text-desc)" }}>
              인기 분류:
            </span>
            {[
              { href: "/form/tag/%EA%B7%BC%EB%A1%9C%EA%B3%84%EC%95%BD%EC%84%9C", label: "#근로계약서" },
              { href: "/form/tag/%EA%B2%AC%EC%A0%81%EC%84%9C", label: "#견적서" },
              { href: "/form/tag/%EC%82%AC%EC%A7%81%EC%84%9C", label: "#사직서" },
              { href: "/form/tag/%EC%B0%A8%EC%9A%A9%EC%A6%9D", label: "#차용증" },
            ].map((tag) => (
              <Link
                key={tag.href}
                href={tag.href}
                prefetch={false}
                style={{
                  padding: "5px 11px",
                  borderRadius: "999px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-main)",
                  color: "var(--color-text-sub)",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                {tag.label}
              </Link>
            ))}
          </div>
        </section>

        {/* 포털 요약 지표 카드 & 실시간 상세 대시보드 */}
        <StatsDashboard summary={stats.summary} macroRatios={stats.macroRatios} />

        {/* 프리미엄 B2B 빅데이터 분석 서비스 쇼케이스 섹션 (시맨틱 <section>/<header>/<ul>/<li> + <span>로 자동 광고 카드 침투 방지) */}
        <section aria-label="프리미엄 B2B 빅데이터 분석 서비스" style={{ marginTop: "64px" }}>
          <header style={{ marginBottom: "24px", paddingLeft: "4px" }}>
            <h2 style={{
              fontSize: "1.5rem",
              fontWeight: 800,
              letterSpacing: "-0.02em",
              color: "var(--color-text-main)",
              margin: "0 0 8px 0",
            }}>
              프리미엄 B2B 빅데이터 분석 서비스
            </h2>
            <span style={{
              display: "block",
              fontSize: "0.9rem",
              color: "var(--color-text-desc)",
            }}>
              공공 및 민간의 대용량 실시간 로우 데이터를 수집·가공하여 차별화된 기업 정보를 제공합니다.
            </span>
          </header>

          <ul style={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))",
            gap: "20px"
          }}>
            {/* 서비스 1: 지역 상권 분석 */}
            <li className="card" style={{
              padding: "28px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              display: "flex",
              flexDirection: "column",
              gap: "16px"
            }}>
              <header style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div
                  aria-hidden="true"
                  style={{
                    width: "42px",
                    height: "42px",
                    borderRadius: "12px",
                    backgroundColor: "var(--bg-color-main)",
                    border: "1px solid var(--color-border)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    color: "var(--color-primary)",
                  }}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 21s-6-5.33-6-10a6 6 0 1 1 12 0c0 4.67-6 10-6 10Z" />
                    <circle cx="12" cy="11" r="2.2" />
                  </svg>
                </div>
                <div>
                  <h3 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", margin: "0 0 8px 0" }}>
                    실시간 지역 상권 분석
                  </h3>
                  <span style={{ display: "block", fontSize: "0.85rem", color: "var(--color-text-desc)", lineHeight: 1.5, wordBreak: "keep-all" }}>
                    전국 수백만 상가업소의 업종분류, 가동 분포 및 활성화 지표를 실시간 분석합니다. 검색창에 동 이름을 입력해 보세요.
                  </span>
                </div>
              </header>
              {/* 퀵 추천 상권 단축키 */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "4px" }}>
                <Link href="/stats/market-area/1168064000" prefetch={false} className="btn-secondary" style={{ padding: "6px 12px", fontSize: "0.8rem", borderRadius: "8px" }}>
                  서울 역삼동
                </Link>
                <Link href="/stats/market-area/1159062000" prefetch={false} className="btn-secondary" style={{ padding: "6px 12px", fontSize: "0.8rem", borderRadius: "8px" }}>
                  서울 사당동
                </Link>
                <Link href="/stats/market-area/2635051000" prefetch={false} className="btn-secondary" style={{ padding: "6px 12px", fontSize: "0.8rem", borderRadius: "8px" }}>
                  부산 우동
                </Link>
                <Link href="/stats/market-area/2726051000" prefetch={false} className="btn-secondary" style={{ padding: "6px 12px", fontSize: "0.8rem", borderRadius: "8px" }}>
                  대구 범어동
                </Link>
              </div>
            </li>

            {/* 서비스 2: 조달청 나라장터 입찰 매칭 */}
            <li className="card" style={{
              padding: "28px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              justifyContent: "space-between"
            }}>
              <header style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div
                  aria-hidden="true"
                  style={{
                    width: "42px",
                    height: "42px",
                    borderRadius: "12px",
                    backgroundColor: "var(--bg-color-main)",
                    border: "1px solid var(--color-border)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    color: "var(--color-primary)",
                  }}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 21h18" />
                    <path d="M4 10h16" />
                    <path d="M6 10v8" />
                    <path d="M10 10v8" />
                    <path d="M14 10v8" />
                    <path d="M18 10v8" />
                    <path d="M12 3 3 8v2h18V8l-9-5Z" />
                  </svg>
                </div>
                <div>
                  <h3 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", margin: "0 0 8px 0" }}>
                    공공 조달 및 입찰 매칭
                  </h3>
                  <span style={{ display: "block", fontSize: "0.85rem", color: "var(--color-text-desc)", lineHeight: 1.5, wordBreak: "keep-all" }}>
                    기업 정보와 연동된 최근 나라장터의 물품/용역 입찰공고 및 추정가격, 수요기관 정보를 실시간 매핑하여 제공합니다.
                  </span>
                </div>
              </header>
              <div style={{ fontSize: "0.8rem", color: "var(--color-primary)", fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.4, wordBreak: "keep-all" }}>
                * 기업 상세페이지 하단에서 실시간 확인
              </div>
            </li>

            {/* 서비스 3: 기업 기술력 (특허) 포트폴리오 */}
            <li className="card" style={{
              padding: "28px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              justifyContent: "space-between"
            }}>
              <header style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div
                  aria-hidden="true"
                  style={{
                    width: "42px",
                    height: "42px",
                    borderRadius: "12px",
                    backgroundColor: "var(--bg-color-main)",
                    border: "1px solid var(--color-border)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    color: "var(--color-primary)",
                  }}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 18h6" />
                    <path d="M10 22h4" />
                    <path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14" />
                  </svg>
                </div>
                <div>
                  <h3 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", margin: "0 0 8px 0" }}>
                    지식재산권(IP) 포트폴리오
                  </h3>
                  <span style={{ display: "block", fontSize: "0.85rem", color: "var(--color-text-desc)", lineHeight: 1.5, wordBreak: "keep-all" }}>
                    출원/보유하고 있는 특허 및 상표 자산을 실시간 추적하여 해당 기업의 기술 경쟁력 등급을 시각화합니다.
                  </span>
                </div>
              </header>
              <div style={{ fontSize: "0.8rem", color: "var(--color-primary)", fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.4, wordBreak: "keep-all" }}>
                * 기업 상세페이지 하단에서 실시간 확인
              </div>
            </li>

            {/* 서비스 4: 실시간 고용 트렌드 분석 (신설) */}
            <li className="card" style={{
              padding: "28px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              justifyContent: "space-between"
            }}>
              <header style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div
                  aria-hidden="true"
                  style={{
                    width: "42px",
                    height: "42px",
                    borderRadius: "12px",
                    backgroundColor: "var(--bg-color-main)",
                    border: "1px solid var(--color-border)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    color: "var(--color-primary)",
                  }}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                </div>
                <div>
                  <h3 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", margin: "0 0 8px 0" }}>
                    실시간 고용 트렌드 분석
                  </h3>
                  <span style={{ display: "block", fontSize: "0.85rem", color: "var(--color-text-desc)", lineHeight: 1.5, wordBreak: "keep-all" }}>
                    국민연금 실시간 가입 데이터를 연동하여 상시근로자 수 변화, 당월 신규 취득자(입사) 및 상실자(퇴사) 추이를 추적하고 인력 성장률을 분석합니다.
                  </span>
                </div>
              </header>
              <div style={{ fontSize: "0.8rem", color: "var(--color-primary)", fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.4, wordBreak: "keep-all" }}>
                * 기업 상세페이지 하단에서 실시간 확인
              </div>
            </li>

          </ul>
        </section>

        {/* 하단 B2B 경영지원 포털 CTA */}
        <section
          aria-label="마음데이타 B2B 시작하기"
          className="card"
          style={{
            marginTop: "40px",
            padding: "28px 32px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "20px",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--bg-color-card)",
          }}
        >
          <div style={{ flex: "1 1 360px", minWidth: 0 }}>
            <div style={{ fontSize: "0.75rem", fontWeight: 800, color: "var(--color-primary)", marginBottom: "4px" }}>
              MAUMDATA FOR ENTERPRISE
            </div>
            <h2 style={{ fontSize: "1.22rem", fontWeight: 850, color: "var(--color-text-main)", margin: "0 0 6px 0", wordBreak: "keep-all" }}>
              거래처 사전 검증부터 공식 기업 관리 · 전자계약까지 바로 시작하세요
            </h2>
            <p style={{ fontSize: "0.86rem", color: "var(--color-text-desc)", margin: 0, wordBreak: "keep-all" }}>
              별도 프로그램 설치 없이 웹에서 즉시 사업자 일괄 검증, 공식 기업 인증, 비대면 전자계약을 이용할 수 있습니다.
            </p>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
            <Link
              href="/bulk-check"
              prefetch={false}
              className="btn-primary"
              style={{
                textDecoration: "none",
                fontSize: "0.88rem",
                fontWeight: 800,
                padding: "11px 18px",
                borderRadius: "10px",
              }}
            >
              거래처 일괄 실사
            </Link>
            <Link
              href="/workspace"
              prefetch={false}
              className="home-cta-secondary-btn"
            >
              기업 공식 관리
            </Link>
            <Link
              href="/form"
              prefetch={false}
              className="home-cta-outline-btn"
            >
              무료 서식 · 전자계약
            </Link>
          </div>
        </section>

      </div>
    </div>
  );
}
