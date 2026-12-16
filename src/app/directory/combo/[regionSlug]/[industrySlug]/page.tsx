import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getQualifyingRegionIndustryCombos,
  getRegionIndustryComboDetail,
} from "@/lib/directoryApi";
import DirectoryTableClient from "../../../DirectoryTableClient";
import AdBanner from "@/components/AdBanner";
import StatsRelatedNav from "@/components/StatsRelatedNav";
import JsonLd from "@/components/JsonLd";
import {
  ORG_ID,
  SITE_URL,
  WEBSITE_ID,
  buildBreadcrumbNode,
} from "@/lib/structuredData";
import { buildPageMetadata } from "@/lib/seoMetadata";
import { formatEokToKorean } from "@/lib/statFormatters";
import { NPS_STANDARD_LABEL } from "@/lib/npsConstants";

export const revalidate = 604800;
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    const combos = await getQualifyingRegionIndustryCombos();
    return combos.slice(0, 24).map((c) => ({
      regionSlug: c.regionSlug,
      industrySlug: c.industrySlug,
    }));
  } catch {
    return [];
  }
}

interface ComboPageProps {
  params: Promise<{ regionSlug: string; industrySlug: string }>;
}

export async function generateMetadata({ params }: ComboPageProps): Promise<Metadata> {
  const { regionSlug, industrySlug } = await params;
  const detail = await getRegionIndustryComboDetail(regionSlug, industrySlug);

  if (!detail || detail.companies.length === 0) {
    notFound();
  }

  const canonicalPath = `/directory/combo/${detail.region.slug}/${detail.industry.slug}`;
  const topCount = detail.companies.length;
  const title = `${detail.region.shortTitle} ${detail.industry.shortTitle} 기업 순위 · 평균연봉 · 직원수 Top ${topCount}`;
  const avgSalText = detail.stats.avgSalaryManwon
    ? ` 추정 평균연봉 ${detail.stats.avgSalaryManwon.toLocaleString("ko-KR")}만원,`
    : "";
  const description = `${detail.region.areaLabel} 소재 ${detail.industry.shortTitle} 검증 계속사업자 ${detail.stats.totalMatchedCount.toLocaleString("ko-KR")}개사의${avgSalText} 상시 임직원 규모·최근 결산 매출액 실데이터 순위 리포트입니다.`;

  return buildPageMetadata({
    title,
    description,
    path: canonicalPath,
    ogTitle: `${title} | 마음데이타`,
    ogDescription: description,
    skipDefaultImages: true,
    keywords: [
      `${detail.region.shortTitle} ${detail.industry.shortTitle}`,
      `${detail.region.shortTitle} 기업 순위`,
      `${detail.industry.shortTitle} 연봉 순위`,
      `${detail.region.shortTitle} ${detail.industry.shortTitle} 연봉`,
      "국민연금 추정 평균연봉",
      "계속사업자 기업분석",
      "마음데이타",
    ],
  });
}

export default async function DirectoryComboDetailPage({ params }: ComboPageProps) {
  const { regionSlug, industrySlug } = await params;
  const detail = await getRegionIndustryComboDetail(regionSlug, industrySlug);

  if (!detail || detail.companies.length === 0) {
    notFound();
  }

  const { region, industry, stats, companies, siblingIndustriesInRegion, siblingRegionsInIndustry } =
    detail;
  const canonicalPath = `/directory/combo/${region.slug}/${industry.slug}`;
  const pageUrl = `${SITE_URL}${canonicalPath}`;
  const pageTitle = `${region.shortTitle} ${industry.shortTitle} 주요 기업 Top ${companies.length}`;
  const pageDesc = `${region.areaLabel} 소재 ${industry.shortTitle} 검증 계속사업자 ${stats.totalMatchedCount.toLocaleString("ko-KR")}개사의 국민연금 상시 임직원, 추정 평균연봉 및 결산 재무 실데이터 순위입니다.`;
  const isoDate = stats.updatedAt ? stats.updatedAt.slice(0, 10) : undefined;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${pageUrl}#collection`,
        url: pageUrl,
        name: pageTitle,
        description: pageDesc,
        isPartOf: { "@id": WEBSITE_ID },
        publisher: { "@id": ORG_ID },
        inLanguage: "ko-KR",
        isAccessibleForFree: true,
        ...(isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? { dateModified: isoDate } : {}),
        mainEntity: {
          "@type": "ItemList",
          name: pageTitle,
          itemListOrder: "https://schema.org/ItemListOrderDescending",
          numberOfItems: companies.length,
          itemListElement: companies.map((c, idx) => ({
            "@type": "ListItem",
            position: idx + 1,
            url: `${SITE_URL}/biz/${c.bNo}`,
            name: c.name,
          })),
        },
      },
      buildBreadcrumbNode(
        [
          { name: "홈", path: "/" },
          { name: "기업 디렉토리", path: "/directory" },
          { name: region.shortTitle, path: `/directory/region/${region.slug}` },
          { name: industry.shortTitle, path: canonicalPath },
        ],
        canonicalPath
      ),
    ],
  };

  return (
    <div className="animate-fade-in" style={{ padding: "32px 0 84px 0" }}>
      <JsonLd data={jsonLd} />
      <div className="container" style={{ maxWidth: "1360px" }}>
        {/* 브레드크럼 네비게이션 */}
        <nav
          aria-label="이동 경로"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "6px",
            fontSize: "0.82rem",
            color: "var(--color-text-sub)",
            marginBottom: "18px",
          }}
        >
          <Link href="/" prefetch={false} style={{ color: "var(--color-text-sub)", textDecoration: "none" }}>
            홈
          </Link>
          <span>›</span>
          <Link
            href="/directory"
            prefetch={false}
            style={{ color: "var(--color-primary)", fontWeight: 700, textDecoration: "none" }}
          >
            기업 디렉토리
          </Link>
          <span>›</span>
          <Link
            href={`/directory/region/${region.slug}`}
            prefetch={false}
            style={{ color: "var(--color-text-sub)", fontWeight: 600, textDecoration: "none" }}
          >
            {region.shortTitle}
          </Link>
          <span>›</span>
          <strong style={{ color: "var(--color-text-main)" }}>{industry.shortTitle}</strong>
        </nav>

        {/* 상단 히어로 요약 카드 */}
        <div
          className="card"
          style={{
            padding: "28px 26px",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--bg-color-card)",
            marginBottom: "20px",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
            <Link
              href={`/directory/region/${region.slug}`}
              prefetch={false}
              style={{
                fontSize: "0.75rem",
                fontWeight: 800,
                color: "var(--color-primary)",
                backgroundColor: "var(--color-primary-light)",
                padding: "4px 10px",
                borderRadius: "999px",
                textDecoration: "none",
              }}
            >
              {region.emoji} {region.areaLabel}
            </Link>
            <Link
              href={`/directory/industry/${industry.slug}`}
              prefetch={false}
              style={{
                fontSize: "0.75rem",
                fontWeight: 700,
                color: "var(--color-text-main)",
                backgroundColor: "var(--bg-color-main)",
                border: "1px solid var(--color-border)",
                padding: "4px 10px",
                borderRadius: "999px",
                textDecoration: "none",
              }}
            >
              {industry.emoji} {industry.shortTitle}
            </Link>
            {stats.listedCount > 0 && (
              <span
                className="badge-kosdaq"
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  padding: "4px 10px",
                  borderRadius: "999px",
                }}
              >
                상장사 {stats.listedCount.toLocaleString("ko-KR")}곳 포함
              </span>
            )}
          </div>

          <h1
            style={{
              fontSize: "1.82rem",
              fontWeight: 850,
              color: "var(--color-text-main)",
              letterSpacing: "-0.025em",
              margin: "0 0 10px 0",
              wordBreak: "keep-all",
            }}
          >
            {pageTitle}
          </h1>

          <p
            style={{
              fontSize: "0.95rem",
              color: "var(--color-text-sub)",
              lineHeight: 1.6,
              margin: 0,
              wordBreak: "keep-all",
            }}
          >
            {region.areaLabel}에 소재한 {industry.shortTitle} 분야 국세청 검증 계속사업자 중 국민연금 상시
            임직원 규모와 최근 결산 매출액을 기준으로 엄선한 상위 {companies.length}개 기업 리더보드입니다.
          </p>

          {/* 4대 실데이터 KPI 스트립 */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: "12px",
              marginTop: "22px",
              paddingTop: "20px",
              borderTop: "1px solid var(--color-border)",
            }}
          >
            <div>
              <div style={{ fontSize: "0.75rem", color: "var(--color-text-sub)", fontWeight: 700 }}>
                검증 계속사업자 수
              </div>
              <div style={{ fontSize: "1.3rem", fontWeight: 850, color: "var(--color-text-main)", marginTop: "3px" }}>
                {stats.totalMatchedCount.toLocaleString("ko-KR")}개사
              </div>
            </div>

            <div>
              <div style={{ fontSize: "0.75rem", color: "var(--color-text-sub)", fontWeight: 700 }}>
                평균 추정연봉 (5인+)
              </div>
              <div style={{ fontSize: "1.3rem", fontWeight: 850, color: "var(--color-primary)", marginTop: "3px" }}>
                {stats.avgSalaryManwon
                  ? `${stats.avgSalaryManwon.toLocaleString("ko-KR")}만원`
                  : "-"}
              </div>
            </div>

            <div>
              <div style={{ fontSize: "0.75rem", color: "var(--color-text-sub)", fontWeight: 700 }}>
                합산 고용 임직원
              </div>
              <div style={{ fontSize: "1.3rem", fontWeight: 850, color: "var(--color-text-main)", marginTop: "3px" }}>
                {stats.totalEmployees > 0
                  ? `${stats.totalEmployees.toLocaleString("ko-KR")}명`
                  : "-"}
              </div>
            </div>

            <div>
              <div style={{ fontSize: "0.75rem", color: "var(--color-text-sub)", fontWeight: 700 }}>
                상장사 수 (KOSPI·KOSDAQ)
              </div>
              <div style={{ fontSize: "1.3rem", fontWeight: 850, color: "var(--color-text-main)", marginTop: "3px" }}>
                {stats.listedCount > 0 ? `${stats.listedCount.toLocaleString("ko-KR")}개사` : "0개사"}
              </div>
              {stats.topRevenueEok && stats.topRevenueEok > 0 && (
                <div style={{ fontSize: "0.72rem", color: "var(--color-text-sub)", marginTop: "2px", fontWeight: 600 }}>
                  최고 매출 {formatEokToKorean(stats.topRevenueEok)}
                </div>
              )}
            </div>
          </div>
        </div>

        <AdBanner />

        {/* 메인 인터랙티브 기업 순위 표 */}
        <div style={{ marginTop: "20px" }}>
          <DirectoryTableClient companies={companies} defaultSortHint="임직원 · 매출 규모순" />
        </div>

        {/* 산출 기준 안내 */}
        <div
          style={{
            marginTop: "20px",
            padding: "16px 20px",
            borderRadius: "12px",
            backgroundColor: "var(--bg-color-card)",
            border: "1px solid var(--color-border)",
            fontSize: "0.79rem",
            color: "var(--color-text-sub)",
            lineHeight: 1.6,
          }}
        >
          • <strong>데이터 기준 안내</strong>: 본 교차 허브는 국세청 사업자등록 상태가{" "}
          <strong>계속사업자</strong>로 확인된 검증 법인 중 {region.areaLabel} 소재{" "}
          {industry.shortTitle} 기업을 대상으로 집계하며, 추정 평균연봉은 국민연금 당월 고지총액과
          가입자 수({NPS_STANDARD_LABEL} 반영)를 역산한 통계치입니다.
        </div>

        {/* 같은 지역 다른 업종 교차 허브 링크 */}
        {siblingIndustriesInRegion.length > 0 && (
          <section
            aria-label={`${region.shortTitle} 지역의 다른 업종 기업 순위`}
            className="card"
            style={{
              marginTop: "24px",
              padding: "24px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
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
              <h2 style={{ fontSize: "1.02rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0 }}>
                {region.emoji} {region.shortTitle}의 다른 주요 업종 순위
              </h2>
              <Link
                href={`/directory/region/${region.slug}`}
                prefetch={false}
                style={{
                  fontSize: "0.83rem",
                  fontWeight: 700,
                  color: "var(--color-primary)",
                  textDecoration: "none",
                }}
              >
                {region.shortTitle} 전체 기업 보기 ➔
              </Link>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {siblingIndustriesInRegion.map((item) => (
                <Link
                  key={`${item.regionSlug}-${item.industrySlug}`}
                  href={`/directory/combo/${item.regionSlug}/${item.industrySlug}`}
                  prefetch={false}
                  style={{
                    padding: "7px 13px",
                    borderRadius: "999px",
                    border: "1px solid var(--color-border)",
                    backgroundColor: "var(--bg-color-main)",
                    color: "var(--color-text-main)",
                    fontSize: "0.82rem",
                    fontWeight: 600,
                    textDecoration: "none",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <span>
                    {item.industryEmoji} {item.industryName}
                  </span>
                  <span style={{ fontSize: "0.73rem", color: "var(--color-primary)", fontWeight: 800 }}>
                    {item.businessCount.toLocaleString("ko-KR")}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* 같은 업종 다른 지역 교차 허브 링크 */}
        {siblingRegionsInIndustry.length > 0 && (
          <section
            aria-label={`${industry.shortTitle} 업종의 다른 지역 기업 순위`}
            className="card"
            style={{
              marginTop: "16px",
              padding: "24px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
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
              <h2 style={{ fontSize: "1.02rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0 }}>
                {industry.emoji} {industry.shortTitle}의 다른 지역별 순위
              </h2>
              <Link
                href={`/directory/industry/${industry.slug}`}
                prefetch={false}
                style={{
                  fontSize: "0.83rem",
                  fontWeight: 700,
                  color: "var(--color-primary)",
                  textDecoration: "none",
                }}
              >
                {industry.shortTitle} 전국 전체 보기 ➔
              </Link>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {siblingRegionsInIndustry.map((item) => (
                <Link
                  key={`${item.regionSlug}-${item.industrySlug}`}
                  href={`/directory/combo/${item.regionSlug}/${item.industrySlug}`}
                  prefetch={false}
                  style={{
                    padding: "7px 13px",
                    borderRadius: "999px",
                    border: "1px solid var(--color-border)",
                    backgroundColor: "var(--bg-color-main)",
                    color: "var(--color-text-main)",
                    fontSize: "0.82rem",
                    fontWeight: 600,
                    textDecoration: "none",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <span>
                    {item.regionEmoji} {item.regionName}
                  </span>
                  <span style={{ fontSize: "0.73rem", color: "var(--color-primary)", fontWeight: 800 }}>
                    {item.businessCount.toLocaleString("ko-KR")}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <StatsRelatedNav currentPath="/directory" />
      </div>
    </div>
  );
}
