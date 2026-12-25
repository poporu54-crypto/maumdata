import { NextResponse } from "next/server";
import { getRealPortalStats } from "@/lib/statApi";
import { getQualifyingRegionIndustryCombos } from "@/lib/directoryApi";
import { getAllTemplateSummariesServer } from "@/lib/formSummaries";
import { SITE_URL } from "@/lib/structuredData";
import { isCloudflarePurgeConfigured } from "@/lib/cloudflare-purge";

export const revalidate = 86400;

export async function GET() {
  const [portalStats, combos, allTemplates] = await Promise.all([
    getRealPortalStats().catch(() => null),
    getQualifyingRegionIndustryCombos(10).catch(() => []),
    getAllTemplateSummariesServer().catch(() => []),
  ]);

  const templateCount = allTemplates.length;
  const summary = portalStats?.summary ?? null;

  const lines: string[] = [
    "# 마음데이타 (MaumData)",
    "",
    "> 대한민국 공공기관 공식 실데이터(국세청·금융위원회·국민연금공단·금융감독원 DART·조달청 나라장터·특허청 KIPRIS·소상공인시장진흥공단·공정거래위원회)를 통합 검증하여 실시간 사업자 상태 조회, 기업 연봉·고용·재무 1:1 비교, 지역×업종 기업 순위 디렉토리, 전국 행정동 상권 통계, 무료 표준 문서 서식 웹 에디터를 제공하는 민간 기업 데이터 포털입니다.",
    "",
    "- Official URL: " + SITE_URL,
    "- Language: Korean (ko-KR)",
    "- Data Policy: Zero fabricated, mock, or fallback data. Undisclosed public records are explicitly kept empty.",
    "- Official Data Sources: 국세청(NTS), 금융위원회(FSC), 국민연금공단(NPS), 금융감독원 DART, 조달청 나라장터(G2B), 특허청(KIPRIS), 소상공인시장진흥공단(SEMAS), 공정거래위원회(FTC)",
  ];

  const metricBullets: string[] = [];
  if (summary && summary.activeBizCount > 0) {
    metricBullets.push(
      `- Verified Active Businesses (국세청 검증 계속사업자): ${summary.activeBizCount.toLocaleString("ko-KR")}개사`
    );
  }
  if (summary && summary.totalTrackedEmployees > 0) {
    metricBullets.push(
      `- Tracked Employees (국민연금 사업장 가입 임직원): ${summary.totalTrackedEmployees.toLocaleString("ko-KR")}명`
    );
  }
  if (summary && summary.financialCompanyCount > 0) {
    metricBullets.push(
      `- Companies with Audited Financial Statements (결산 재무 보유 법인): ${summary.financialCompanyCount.toLocaleString("ko-KR")}개사`
    );
  }
  if (summary && summary.totalDisclosuresCount > 0) {
    metricBullets.push(
      `- Indexed DART Disclosures (누적 전자공시): ${summary.totalDisclosuresCount.toLocaleString("ko-KR")}건`
    );
  }
  if (templateCount > 0) {
    metricBullets.push(
      `- Built-in Free Business & Legal Form Templates (무료 표준 서식): ${templateCount.toLocaleString("ko-KR")}종+ (웹 작성 · PDF/HWP/DOC 저장 · 전자서명)`
    );
  }
  if (summary?.latestSyncDate) {
    metricBullets.push(`- Latest Public Data Sync Date: ${summary.latestSyncDate}`);
  }

  if (metricBullets.length > 0) {
    lines.push("", "## Verified Live Dataset Scale", "", ...metricBullets);
  }

  lines.push(
    "",
    "## Core Services & URL Templates",
    "",
    `- [메인 포털 & 실시간 사업자등록번호 조회](${SITE_URL}/): 국세청 실시간 계속·휴업·폐업 및 과세유형 조회`,
    `- [기업 상세 분석 리포트](${SITE_URL}/biz/{10자리사업자등록번호}): 사업자번호 10자리 기준 납세상태, 금융위 공시 평균급여·근속연수·감사인, 국민연금 임직원·추정연봉·입퇴사 추이, DART 재무제표·전자공시, 입찰·특허 통합 조회 (예: ${SITE_URL}/biz/1248100998)`,
    `- [사업자등록번호 대량 일괄 조회](${SITE_URL}/bulk-check): 엑셀/CSV 및 다건 텍스트 일괄 국세청 상태 검증`,
    `- [기업 1:1 스펙 정밀 비교](${SITE_URL}/compare/{pair}): 두 기업의 금융위 공시 급여·근속연수, 국민연금 추정연봉·임직원·입퇴사율, 결산 매출·영업이익률·부채비율, 거버넌스·공공신뢰 지표 비교 (예: ${SITE_URL}/compare/1248100998-vs-1268103725)`,
    `- [기업 랭킹 · 지역 · 산업군 디렉토리](${SITE_URL}/directory): 연봉·채용·고용·매출·영업이익·KOSPI·KOSDAQ 리더보드 및 전국 권역·업종 허브`,
    `- [지역 × 업종 교차 기업 순위 허브](${SITE_URL}/directory/combo/{regionSlug}/{industrySlug}): 특정 업무지구(권역)와 산업군이 교차하는 검증 계속사업자 Top 50 순위`,
    `- [무료 스마트 표준 서식 센터](${SITE_URL}/form): 회원가입 없이 웹에서 작성·인쇄·전자서명하는 표준 노무·행정·재무·계약·법률 문서 모음`,
    `- [무료 서식 웹 에디터](${SITE_URL}/form/{templateId}): 개별 서식 실시간 작성, A4 PDF·HWP·DOC 저장 및 전자서명 (예: ${SITE_URL}/form/contract, ${SITE_URL}/form/generic_gov_salary_contract)`,
    `- [전국 행정동 상권 분석](${SITE_URL}/stats/market-area): 소상공인시장진흥공단 상가 공공데이터 기반 행정동별 점포 분포 및 상권 밀집도 분석`,
    `- [마음데이타 크롬 확장프로그램](${SITE_URL}/extension): 웹 브라우저에서 즉시 사업자 정보 및 기업 스펙을 조회하는 공식 확장도구`
  );

  const topCombos = combos.slice(0, 15);
  if (topCombos.length > 0) {
    lines.push("", "## Top Region × Industry Corporate Hubs", "");
    for (const c of topCombos) {
      const details: string[] = [`검증 기업 ${c.businessCount.toLocaleString("ko-KR")}개사`];
      if (c.totalEmployees > 0) {
        details.push(`임직원 ${c.totalEmployees.toLocaleString("ko-KR")}명`);
      }
      if (c.avgSalaryManwon && c.avgSalaryManwon > 0) {
        details.push(`평균 추정연봉 ${c.avgSalaryManwon.toLocaleString("ko-KR")}만원`);
      }
      lines.push(
        `- [${c.regionName} · ${c.industryName}](${SITE_URL}/directory/combo/${c.regionSlug}/${c.industrySlug}): ${details.join(" · ")}`
      );
    }
  }

  const popularTemplates = allTemplates.filter((t) => t.popular);
  const representativeTemplates = (
    popularTemplates.length >= 10
      ? popularTemplates
      : [...popularTemplates, ...allTemplates.filter((t) => !t.popular)]
  ).slice(0, 10);

  if (representativeTemplates.length > 0) {
    lines.push("", "## Representative Free Form Templates", "");
    for (const tpl of representativeTemplates) {
      lines.push(
        `- [${tpl.title}](${SITE_URL}/form/${tpl.id}): ${tpl.category} 표준 서식`
      );
    }
  }

  lines.push(
    "",
    "## Sitemaps & Feeds",
    "",
    `- [Sitemap Index](${SITE_URL}/sitemap.xml): 전체 사이트맵 색인`,
    `- [Core Pages Sitemap](${SITE_URL}/sitemap/core.xml): 핵심 서비스 · 상권 · 비교 페이지`,
    `- [Directory Hubs Sitemap](${SITE_URL}/sitemap/directory.xml): 기업 랭킹 · 권역 · 업종 · 교차 허브`,
    `- [Free Form Templates Sitemap](${SITE_URL}/sitemap/forms.xml): 무료 표준 서식 에디터 및 태그 허브`,
    `- [Verified Companies Sitemap](${SITE_URL}/sitemap/companies.xml): 검증 기업 상세 리포트`,
    `- [RSS 2.0 Feed](${SITE_URL}/rss.xml): 마음데이타 최신 기업 데이터 및 포털 피드`,
    ""
  );

  const vercelCache = isCloudflarePurgeConfigured()
    ? "no-store"
    : "public, s-maxage=86400, stale-while-revalidate=86400";

  return new NextResponse(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
      "Cloudflare-CDN-Cache-Control": "public, s-maxage=86400, stale-while-revalidate=86400",
      "CDN-Cache-Control": "public, s-maxage=86400, stale-while-revalidate=86400",
      "Vercel-CDN-Cache-Control": vercelCache,
    },
  });
}
