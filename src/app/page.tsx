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

export const revalidate = 300;

export const metadata: Metadata = {
  title: {
    absolute: "마음데이타 — 사업자등록번호 실시간 조회 · 기업 연봉·재무 분석 · 무료 서식",
  },
  description:
    "국세청 실시간 사업자등록번호 휴·폐업 상태 조회, 국민연금 추정 평균연봉·고용 추이, DART 재무제표·전자공시 분석, 전국 상권 통계 및 300여 종 무료 표준 서식 작성 포털.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "마음데이타 — 사업자등록번호 실시간 조회 · 기업 연봉·재무 분석 · 무료 서식",
    description:
      "국세청 실시간 사업자 상태 조회, 국민연금 추정 평균연봉·고용 분석, DART 재무제표 및 300여 종 무료 서식을 한 곳에서 확인하세요.",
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
      "국세청 실시간 사업자 상태 조회, 국민연금 추정 평균연봉·고용 분석, DART 재무제표 및 300여 종 무료 서식.",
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
    <div className="animate-fade-in" style={{ padding: "24px 0 80px 0" }}>
      <JsonLd data={homeJsonLd} />
      <div className="container" style={{ maxWidth: "720px" }}>
        
        {/* 히어로 타이틀 */}
        <div style={{ textAlign: "center", marginBottom: "48px" }}>
          <div style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            backgroundColor: "var(--color-primary-light)",
            color: "var(--color-primary)",
            padding: "8px 16px",
            borderRadius: "30px",
            fontSize: "0.85rem",
            fontWeight: 700,
            marginBottom: "16px"
          }}>
            <span>✨ 마음데이타 독자적인 기업 분석 엔진</span>
          </div>
          <h1 className="hero-title">
            모든 기업 정보를 <br className="br-pc" />
            한 번에, 정확하게
          </h1>
          <p className="hero-subtitle">
            정교한 AI 기업 분석 지표와 실시간 상태 검증이 <br className="br-pc" />
            하나로 융합된 대한민국 대표 민간 기업 데이터 포털
          </p>
        </div>

        {/* 토스 스타일 대형 스마트 검색창 */}
        <SearchForm />

        {/* 실무자 · 취준생 킬러 도구 2종 바로가기 */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))",
            gap: "12px",
            marginTop: "-20px",
            marginBottom: "28px",
          }}
        >
          <Link
            href="/bulk-check"
            prefetch={false}
            className="card related-card"
            style={{
              padding: "16px 18px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              textDecoration: "none",
              color: "inherit",
              display: "flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <span style={{ fontSize: "1.6rem", flexShrink: 0 }}>⚡</span>
            <div>
              <div style={{ fontSize: "0.94rem", fontWeight: 850, color: "var(--color-text-main)" }}>
                사업자번호 100건 휴·폐업 일괄조회
              </div>
              <div style={{ fontSize: "0.77rem", color: "var(--color-text-desc)", marginTop: "2px" }}>
                세금계산서 발행 전 계속·폐업·간이과세 1초 검증 &amp; 엑셀 저장
              </div>
            </div>
          </Link>

          <Link
            href="/compare"
            prefetch={false}
            className="card related-card"
            style={{
              padding: "16px 18px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              textDecoration: "none",
              color: "inherit",
              display: "flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <span style={{ fontSize: "1.6rem", flexShrink: 0 }}>⚖️</span>
            <div>
              <div style={{ fontSize: "0.94rem", fontWeight: 850, color: "var(--color-text-main)" }}>
                A사 vs B사 기업 1:1 스펙 비교기
              </div>
              <div style={{ fontSize: "0.77rem", color: "var(--color-text-desc)", marginTop: "2px" }}>
                두 기업의 추정 평균연봉 · 입퇴사율 · 3개년 매출 맞대결
              </div>
            </div>
          </Link>
        </div>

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
                  🔥 실시간 많이 찾는 기업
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
                    <span style={{ fontSize: "1.1rem" }}>🏢</span>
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
                🏆 알짜 기업 랭킹 &amp; 업무지구 디렉토리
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
                  gridTemplateColumns: "repeat(auto-fill, minmax(195px, 1fr))",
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

          {/* 크롬 확장프로그램 v1.1.0 컴팩트 안내 배너 */}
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
                    크롬 확장프로그램 v1.1.0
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

        {/* 포털 요약 지표 카드 & 실시간 상세 대시보드 */}
        <StatsDashboard summary={stats.summary} macroRatios={stats.macroRatios} />

        {/* 프리미엄 B2B 빅데이터 분석 서비스 쇼케이스 섹션 (신설) */}
        <div style={{ marginTop: "64px" }}>
          <h2 style={{
            fontSize: "1.5rem",
            fontWeight: 800,
            letterSpacing: "-0.02em",
            color: "var(--color-text-main)",
            marginBottom: "8px",
            paddingLeft: "4px"
          }}>
            💼 프리미엄 B2B 빅데이터 분석 서비스
          </h2>
          <p style={{
            fontSize: "0.9rem",
            color: "var(--color-text-desc)",
            marginBottom: "24px",
            paddingLeft: "4px"
          }}>
            공공 및 민간의 대용량 실시간 로우 데이터를 수집·가공하여 차별화된 기업 정보를 제공합니다.
          </p>

          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))",
            gap: "24px"
          }}>
            {/* 서비스 1: 지역 상권 분석 */}
            <div className="card" style={{
              padding: "28px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              display: "flex",
              flexDirection: "column",
              gap: "16px"
            }}>
              <div style={{ fontSize: "2rem" }}>📍</div>
              <div>
                <h3 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "8px" }}>
                  실시간 지역 상권 분석
                </h3>
                <p style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", lineHeight: 1.5, margin: 0 }}>
                  전국 수백만 상가업소의 업종분류, 가동 분포 및 활성화 지표를 실시간 분석합니다. 검색창에 동 이름을 입력해 보세요.
                </p>
              </div>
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
            </div>

            {/* 서비스 2: 조달청 나라장터 입찰 매칭 */}
            <div className="card" style={{
              padding: "28px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              justifyContent: "space-between"
            }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div style={{ fontSize: "2rem" }}>🏛️</div>
                <div>
                  <h3 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "8px" }}>
                    공공 조달 및 입찰 매칭
                  </h3>
                  <p style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", lineHeight: 1.5, margin: 0 }}>
                    기업 정보와 연동된 최근 나라장터의 물품/용역 입찰공고 및 추정가격, 수요기관 정보를 실시간 매핑하여 제공합니다.
                  </p>
                </div>
              </div>
              <div style={{ fontSize: "0.85rem", color: "var(--color-primary)", fontWeight: 700 }}>
                * 기업 상세페이지 하단에서 실시간 확인 가능
              </div>
            </div>

            {/* 서비스 3: 기업 기술력 (특허) 포트폴리오 */}
            <div className="card" style={{
              padding: "28px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              justifyContent: "space-between"
            }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div style={{ fontSize: "2rem" }}>💡</div>
                <div>
                  <h3 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "8px" }}>
                    지식재산권(IP) 포트폴리오
                  </h3>
                  <p style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", lineHeight: 1.5, margin: 0 }}>
                    출원/보유하고 있는 특허 및 상표 자산을 실시간 추적하여 해당 기업의 기술 경쟁력 등급을 시각화합니다.
                  </p>
                </div>
              </div>
              <div style={{ fontSize: "0.85rem", color: "var(--color-primary)", fontWeight: 700 }}>
                * 기업 상세페이지 하단에서 실시간 확인 가능
              </div>
            </div>

            {/* 서비스 4: 실시간 고용 트렌드 분석 (신설) */}
            <div className="card" style={{
              padding: "28px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              justifyContent: "space-between"
            }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div style={{ fontSize: "2rem" }}>👥</div>
                <div>
                  <h3 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "8px" }}>
                    실시간 고용 트렌드 분석
                  </h3>
                  <p style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", lineHeight: 1.5, margin: 0 }}>
                    국민연금 실시간 가입 데이터를 연동하여 상시근로자 수 변화, 당월 신규 취득자(입사) 및 상실자(퇴사) 추이를 추적하고 인력 성장률을 분석합니다.
                  </p>
                </div>
              </div>
              <div style={{ fontSize: "0.85rem", color: "var(--color-primary)", fontWeight: 700 }}>
                * 기업 상세페이지 하단에서 실시간 확인 가능
              </div>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
}
