import type { BusinessData } from "@/app/biz/[b_no]/utils/dataLoader";
import type { NtsCompanyStatus } from "@/lib/ntsApi";
import type { TemplateSummary } from "@/lib/formSummaries";
import { TAG_RULES, matchesTagRule } from "@/lib/tagRules";
import {
  formatEffectiveListingStatus,
  isInactiveOrBankruptBusiness,
} from "./bizStatusHelpers";

export const SITE_URL = "https://www.maumdata.com";
export const ORG_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;

/**
 * 무료 서식 센터의 슬래시 없는 정규화 소분류 태그 목록 (단일 출처)
 */
export const CANONICAL_FORM_TAGS: readonly string[] = [
  // 노무
  "근로계약서",
  "사직서",
  "휴가신청서",
  "이력서",
  "인사",
  // 행정
  "기안서",
  "품의서",
  "회의록",
  "경위서",
  "사무일반",
  // 재무
  "지출결의서",
  "경리",
  "회계",
  "세무",
  // 계약
  "계약",
  "견적서",
  "발주서",
  "구매",
  "영업",
  "거래일반",
  // 부동산
  "전월세임대차",
  "부동산계약",
  // 법률
  "차용증",
  "내용증명",
  "채권",
  "민사",
  "반성문·탄원서",
  "법률일반",
  // 법인
  "법인설립·주총",
  // 정부
  "주민등록",
  "가족관계",
  "사업자등록",
  "납세증명서",
  "정부서식일반",
  // 개인 · 전문
  "체험학습·학업",
  "IT·크리에이터",
];

export interface BreadcrumbItem {
  name: string;
  path: string;
}

function toAbsoluteUrl(pathOrUrl: string): string {
  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) {
    return pathOrUrl;
  }
  const normalized = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${SITE_URL}${normalized === "/" ? "" : normalized}`;
}

function cleanExternalHttpUrl(raw: string | undefined | null): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-" || trimmed === "없음" || trimmed === "미상") {
    return undefined;
  }
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function isValidIsoDate(raw: string | undefined | null): boolean {
  return Boolean(raw && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim()));
}

function isMeaningfulText(raw: string | undefined | null): raw is string {
  if (!raw || typeof raw !== "string") return false;
  const t = raw.trim();
  if (!t) return false;
  const invalidTokens = new Set([
    "-",
    "미상",
    "정보 없음",
    "(정보 없음)",
    "미등록 업종",
    "상호 정보 없음",
    "상호 미등록 사업자",
    "주소 정보 없음 (공시 비대상)",
    "불러오는 중...",
    "정보 조회 중...",
  ]);
  return !invalidTokens.has(t);
}

/**
 * 1. 사이트 전역 Knowledge Graph (`Organization` + `WebSite` + `SearchAction`)
 */
export function buildSiteGraphJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": ORG_ID,
        name: "마음데이타 (MaumData)",
        legalName: "지윤 주식회사",
        alternateName: ["마음데이타", "MaumData", "마음데이터"],
        url: SITE_URL,
        logo: {
          "@type": "ImageObject",
          url: `${SITE_URL}/og-image.png`,
          width: 1200,
          height: 630,
        },
        taxID: "137-86-51839",
        email: "contact@maumdata.com",
        contactPoint: [
          {
            "@type": "ContactPoint",
            contactType: "customer service",
            email: "contact@maumdata.com",
            availableLanguage: ["ko"],
          },
          {
            "@type": "ContactPoint",
            contactType: "privacy support",
            email: "support@maumdata.com",
            availableLanguage: ["ko"],
          },
        ],
        founder: {
          "@type": "Person",
          name: "박상욱",
        },
        areaServed: {
          "@type": "Country",
          name: "KR",
        },
        knowsAbout: [
          "사업자등록번호 실시간 상태 조회",
          "대한민국 법인 재무 및 국민연금 고용 분석",
          "DART 전자공시 · 나라장터 입찰 · 특허 분석",
          "국가 사업체 통계 및 전국 행정동 상권 분석",
          "무료 표준 계약서 · 비즈니스 문서 웹 작성 및 전자서명",
        ],
      },
      {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        url: SITE_URL,
        name: "마음데이타 (MaumData)",
        alternateName: ["마음데이타", "MaumData", "마음데이터 기업분석 포털"],
        description:
          "국세청 실시간 사업자 상태 조회, 국민연금 임직원·채용 추이, DART 결산 재무·전자공시, 전국 상권 통계 및 300여 종 무료 표준 서식 웹 에디터를 제공하는 민간 기업 데이터 포털",
        inLanguage: "ko-KR",
        publisher: {
          "@id": ORG_ID,
        },
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${SITE_URL}/search?q={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };
}

/**
 * 2. 표준 BreadcrumbList 생성기
 */
export function buildBreadcrumbNode(items: BreadcrumbItem[], idSuffix?: string) {
  return {
    "@type": "BreadcrumbList",
    ...(idSuffix ? { "@id": `${SITE_URL}${idSuffix}#breadcrumb` } : {}),
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: toAbsoluteUrl(item.path),
    })),
  };
}

/**
 * 3. 메인 홈 페이지 (`WebPage` + 실시간 많이 찾는 검증 기업 `ItemList`)
 */
export function buildHomePageJsonLd(params: {
  quickLinks: Array<{ no: string; name: string }>;
  activeBizCount: number;
  totalTrackedEmployees: number;
}) {
  const { quickLinks, activeBizCount, totalTrackedEmployees } = params;
  const hasBizCount = activeBizCount > 0;
  const hasEmpCount = totalTrackedEmployees > 0;
  const statsPrefix =
    hasBizCount && hasEmpCount
      ? `국세청 검증 계속사업자 ${activeBizCount.toLocaleString("ko-KR")}개사 및 국민연금 가입 임직원 ${totalTrackedEmployees.toLocaleString("ko-KR")}명`
      : hasBizCount
        ? `국세청 검증 계속사업자 ${activeBizCount.toLocaleString("ko-KR")}개사`
        : hasEmpCount
          ? `국민연금 가입 임직원 ${totalTrackedEmployees.toLocaleString("ko-KR")}명`
          : "국세청 검증 계속사업자 및 국민연금 가입 임직원";

  const graph: Array<Record<string, unknown>> = [
    {
      "@type": "WebPage",
      "@id": `${SITE_URL}/#webpage`,
      url: SITE_URL,
      name: "마음데이타(MaumData) — 대한민국 기업 데이터 조회 · 상권 통계 · 무료 서식 포털",
      description: `${statsPrefix} 실데이터 기반 사업자 상태 조회, 기업 재무·고용 분석, 상권 통계, 300+종 무료 문서 서식 웹 작성 서비스`,
      isPartOf: { "@id": WEBSITE_ID },
      about: { "@id": ORG_ID },
      inLanguage: "ko-KR",
    },
  ];

  if (quickLinks.length > 0) {
    graph.push({
      "@type": "ItemList",
      "@id": `${SITE_URL}/#popular-companies`,
      name: "실시간 많이 찾는 주요 기업 정보",
      numberOfItems: quickLinks.length,
      itemListElement: quickLinks.map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        url: `${SITE_URL}/biz/${item.no}`,
      })),
    });
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}

export interface FaqItem {
  q: string;
  a: string;
}

/**
 * 2-1. 표준 FAQPage 노드 생성기 (화면 노출 텍스트와 1:1 일치하는 항목 2건 이상일 때만 출력)
 */
export function buildFaqPageNode(pageUrl: string, faqs: FaqItem[]) {
  const validFaqs = faqs.filter((item) => item.q.trim() && item.a.trim());
  if (validFaqs.length < 2) return null;
  return {
    "@type": "FAQPage",
    "@id": `${pageUrl}#faq`,
    mainEntity: validFaqs.map((item) => ({
      "@type": "Question",
      name: item.q.trim(),
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a.trim(),
      },
    })),
  };
}

/**
 * 4. 기업 상세 페이지 (`/biz/[b_no]`) — 실제 검증된 데이터만 매핑하는 정밀 기업 엔티티 그래프
 */
export function buildBusinessDetailJsonLd(params: {
  cleanBNo: string;
  formattedBNo: string;
  business: BusinessData | null | undefined;
  apiStatus: NtsCompanyStatus | null | undefined;
  isInvalid: boolean;
  latestEmployees: number;
  formattedFoundingDt?: string;
  dartCode?: string | null;
  faqs?: FaqItem[];
  privacy?: { hideFinancials?: boolean; hideSalary?: boolean };
}) {
  const {
    cleanBNo,
    formattedBNo,
    business,
    apiStatus,
    isInvalid,
    latestEmployees,
    formattedFoundingDt,
    dartCode,
    faqs = [],
    privacy,
  } = params;

  if (isInvalid || !business || !isMeaningfulText(business.b_nm)) {
    return null;
  }

  const pagePath = `/biz/${cleanBNo}`;
  const pageUrl = `${SITE_URL}${pagePath}`;
  const companyId = `${pageUrl}#company`;

  const rawCrno = (business.crno || business.corp_no || "").replace(/[^0-9]/g, "");
  const formattedCrno =
    rawCrno.length === 13 ? `${rawCrno.slice(0, 6)}-${rawCrno.slice(6)}` : undefined;

  const isCorporation = Boolean(
    formattedCrno ||
      /주식회사|\(주\)|㈜|유한회사|유한책임회사|합자회사|합명회사|사단법인|재단법인|학교법인|의료법인|농업회사법인|어업회사법인/.test(
        business.b_nm
      ) ||
      (business.listing_status && business.listing_status !== "비상장" && business.listing_status !== "-")
  );

  // 별칭(브랜드명 / 영문 법인명) 정제
  const aliasSet = new Set<string>();
  if (isMeaningfulText(business.corpEnm)) {
    aliasSet.add(business.corpEnm.trim());
  }
  if (isMeaningfulText(business.brand_name)) {
    for (const token of business.brand_name.split(",")) {
      const t = token.trim();
      if (t && t !== business.b_nm) aliasSet.add(t);
    }
  }
  const alternateNames = Array.from(aliasSet);

  // 다중 고유 식별자 (사업자등록번호 / 법인등록번호 / DART 고유번호 / 통신판매업번호)
  const identifiers: Array<Record<string, string>> = [
    {
      "@type": "PropertyValue",
      propertyID: "KR-BRN",
      name: "사업자등록번호",
      value: formattedBNo,
    },
  ];
  if (formattedCrno) {
    identifiers.push({
      "@type": "PropertyValue",
      propertyID: "KR-CRN",
      name: "법인등록번호",
      value: formattedCrno,
    });
  }
  if (dartCode && /^\d{8}$/.test(dartCode)) {
    identifiers.push({
      "@type": "PropertyValue",
      propertyID: "KR-DART",
      name: "금융감독원 DART 고유번호",
      value: dartCode,
    });
  }
  if (isMeaningfulText(business.mailOrderNo)) {
    identifiers.push({
      "@type": "PropertyValue",
      propertyID: "KR-MAIL-ORDER",
      name: "통신판매업신고번호",
      value: business.mailOrderNo.trim(),
    });
  }

  // 화면에 실제 노출되는 정량·상태 속성 (Organization/Corporation 표준 필드 knowsAbout·description 매핑)
  const ntsStatus = apiStatus?.b_stt || business.bStt || "계속사업자";
  const taxType = apiStatus?.tax_type || business.taxType || "";
  const bizLifecycle = isInactiveOrBankruptBusiness(
    apiStatus?.b_stt_cd || business.bSttCd,
    ntsStatus,
    business.p_nm
  );
  const listingInfo = formatEffectiveListingStatus({
    rawListingStatus: business.listing_status,
    enpPbncYn: business.enpPbncYn,
    stockCode: business.stockCode,
    bSttCd: apiStatus?.b_stt_cd || business.bSttCd,
    bStt: ntsStatus,
    pNm: business.p_nm,
  });

  const knowsAboutItems: string[] = [];
  if (isMeaningfulText(business.b_sector)) {
    knowsAboutItems.push(business.b_sector.trim());
  }
  if (isMeaningfulText(business.is_sme)) {
    knowsAboutItems.push(business.is_sme.trim());
  }
  if (isMeaningfulText(listingInfo.displayLabel)) {
    knowsAboutItems.push(listingInfo.displayLabel);
  }

  // 추정치가 아닌 실제 수집 결산 재무가 있을 때만 매출액 요약 반영
  const latestFin =
    business.dataSource !== "estimated" &&
    Array.isArray(business.history) &&
    business.history.length > 0
      ? business.history[business.history.length - 1]
      : null;

  const summaryParts: string[] = [`국세청 납세자 상태: ${ntsStatus}`];
  if (isMeaningfulText(taxType)) summaryParts.push(`과세유형: ${taxType}`);
  if (isMeaningfulText(business.b_sector)) summaryParts.push(`주요 업종: ${business.b_sector.trim()}`);
  if (isMeaningfulText(business.is_sme)) summaryParts.push(`기업 규모: ${business.is_sme.trim()}`);
  if (isMeaningfulText(listingInfo.displayLabel)) summaryParts.push(`상장 구분: ${listingInfo.displayLabel}`);
  if (!privacy?.hideFinancials && latestFin && typeof latestFin.revenue === "number" && latestFin.revenue > 0) {
    summaryParts.push(`${latestFin.year}년 매출액: ${latestFin.revenue.toLocaleString("ko-KR")}억원`);
  }

  const rawPhone = business.enpTlno || business.telNo;
  const cleanPhone = isMeaningfulText(rawPhone) ? rawPhone.trim() : undefined;
  const cleanHomepage = bizLifecycle.blockExternalHomepage
    ? undefined
    : cleanExternalHttpUrl(business.homepage);
  const rawZip = business.zipCd || business.enpPncd;
  const cleanZip = isMeaningfulText(rawZip) ? rawZip.trim() : undefined;

  const companyNode: Record<string, unknown> = {
    "@type": isCorporation ? "Corporation" : "Organization",
    "@id": companyId,
    name: business.b_nm,
    legalName: business.b_nm,
    ...(alternateNames.length > 0 ? { alternateName: alternateNames } : {}),
    url: pageUrl,
    taxID: formattedBNo,
    identifier: identifiers,
    ...(formattedFoundingDt ? { foundingDate: formattedFoundingDt } : {}),
    ...(isMeaningfulText(business.p_nm)
      ? {
          employee: {
            "@type": "Person",
            name: business.p_nm.trim(),
            jobTitle: "대표자",
          },
        }
      : {}),
    ...(isMeaningfulText(business.b_adr)
      ? {
          address: {
            "@type": "PostalAddress",
            streetAddress: business.b_adr.trim(),
            addressRegion: business.b_adr.trim().split(/\s+/)[0],
            ...(cleanZip ? { postalCode: cleanZip } : {}),
            addressCountry: "KR",
          },
        }
      : {}),
    ...(cleanPhone ? { telephone: cleanPhone } : {}),
    ...(cleanHomepage ? { sameAs: [cleanHomepage] } : {}),
    ...(latestEmployees > 0
      ? {
          numberOfEmployees: {
            "@type": "QuantitativeValue",
            value: latestEmployees,
          },
        }
      : {}),
    ...(knowsAboutItems.length > 0 ? { knowsAbout: knowsAboutItems } : {}),
    ...(isMeaningfulText(business.description)
      ? { description: business.description.trim() }
      : {
          description: `${business.b_nm}(사업자등록번호 ${formattedBNo}) 기업 분석 정보 — ${summaryParts.join(" · ")}`,
        }),
  };

  const faqNode = buildFaqPageNode(pageUrl, faqs);

  return {
    "@context": "https://schema.org",
    "@graph": [
      companyNode,
      {
        "@type": "ProfilePage",
        "@id": pageUrl,
        url: pageUrl,
        name: `${business.b_nm} (${formattedBNo}) 기업정보 및 실시간 사업자 상태`,
        isPartOf: { "@id": WEBSITE_ID },
        publisher: { "@id": ORG_ID },
        mainEntity: { "@id": companyId },
        inLanguage: "ko-KR",
      },
      ...(faqNode ? [faqNode] : []),
      buildBreadcrumbNode(
        [
          { name: "홈", path: "/" },
          { name: "기업 랭킹 · 디렉토리", path: "/directory" },
          { name: `${business.b_nm} (${formattedBNo})`, path: pagePath },
        ],
        pagePath
      ),
    ],
  };
}

/**
 * 5. 무료 서식 센터 메인 카탈로그 (`/form`)
 */
export function buildFormCatalogJsonLd(summaries: TemplateSummary[]) {
  const featured = summaries.filter((s) => s.popular).slice(0, 24);
  const listSource = featured.length > 0 ? featured : summaries.slice(0, 24);
  const countClause = summaries.length > 0 ? `총 ${summaries.length}종의 ` : "";

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${SITE_URL}/form#collection`,
        url: `${SITE_URL}/form`,
        name: "마음데이타 스마트 무료 서식 센터",
        description: `근로계약서, 사직서, 견적서, 발주서, 차용증, 위임장 등 ${countClause}표준 비즈니스·법률·행정 서식을 회원가입 없이 웹에서 작성하고 A4 PDF·HWP·DOC 저장 및 비대면 전자서명까지 지원하는 무료 문서 포털`,
        isPartOf: { "@id": WEBSITE_ID },
        publisher: { "@id": ORG_ID },
        inLanguage: "ko-KR",
        isAccessibleForFree: true,
        ...(listSource.length > 0
          ? {
              mainEntity: {
                "@type": "ItemList",
                name: "인기 무료 표준 문서 서식 목록",
                numberOfItems: listSource.length,
                itemListElement: listSource.map((tpl, idx) => ({
                  "@type": "ListItem",
                  position: idx + 1,
                  name: `${tpl.title} 무료 양식`,
                  url: `${SITE_URL}/form/${encodeURIComponent(tpl.id)}`,
                })),
              },
            }
          : {}),
      },
      buildBreadcrumbNode(
        [
          { name: "홈", path: "/" },
          { name: "무료 서식 센터", path: "/form" },
        ],
        "/form"
      ),
    ],
  };
}

/**
 * 6. 무료 서식 태그별 모음 페이지 (`/form/tag/[tag]`)
 */
export function buildFormTagJsonLd(decodedTag: string, matched: TemplateSummary[]) {
  if (matched.length === 0) return null;
  const pagePath = `/form/tag/${encodeURIComponent(decodedTag)}`;
  const topItems = matched.slice(0, 24);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${SITE_URL}${pagePath}#collection`,
        url: `${SITE_URL}${pagePath}`,
        name: `무료 ${decodedTag} 표준 서식 · 양식 모음`,
        description: `${decodedTag} 관련 표준 문서 양식 ${matched.length}종을 회원가입 없이 웹에서 바로 작성하고 A4 PDF·한글·워드로 즉시 저장하세요.`,
        isPartOf: { "@id": WEBSITE_ID },
        publisher: { "@id": ORG_ID },
        inLanguage: "ko-KR",
        isAccessibleForFree: true,
        mainEntity: {
          "@type": "ItemList",
          name: `${decodedTag} 관련 무료 서식 목록`,
          numberOfItems: topItems.length,
          itemListElement: topItems.map((tpl, idx) => ({
            "@type": "ListItem",
            position: idx + 1,
            name: `${tpl.title} 양식`,
            url: `${SITE_URL}/form/${encodeURIComponent(tpl.id)}`,
          })),
        },
      },
      buildBreadcrumbNode(
        [
          { name: "홈", path: "/" },
          { name: "무료 서식 센터", path: "/form" },
          { name: `${decodedTag} 서식 모음`, path: pagePath },
        ],
        pagePath
      ),
    ],
  };
}

/**
 * 7. 무료 서식 상세 에디터 (`/form/[templateId]`) — `DigitalDocument` + 무료 `WebApplication` + `BreadcrumbList`
 */
export function buildFormDetailJsonLd(params: {
  templateId: string;
  title: string;
  desc?: string;
  category: string;
  tags?: string[];
  faqs?: FaqItem[];
}) {
  const { templateId, title, desc, category, tags = [], faqs = [] } = params;
  const pagePath = `/form/${encodeURIComponent(templateId)}`;
  const pageUrl = `${SITE_URL}${pagePath}`;
  const description =
    desc ||
    `${title} 표준 양식을 회원가입 없이 웹에서 실시간 작성하고 A4 규격 PDF 인쇄, HWP·DOC 다운로드, 비대면 전자서명까지 무료로 이용할 수 있는 온라인 문서 작성 도구입니다.`;

  const matchedCanonicalTag =
    CANONICAL_FORM_TAGS.find(
      (tag) =>
        TAG_RULES[tag]?.category === category &&
        matchesTagRule({ title, desc, category, tags }, tag)
    ) ||
    CANONICAL_FORM_TAGS.find((tag) =>
      matchesTagRule({ title, desc, category, tags }, tag)
    );

  const formBreadcrumbs: BreadcrumbItem[] = matchedCanonicalTag
    ? [
        { name: "홈", path: "/" },
        { name: "무료 서식 센터", path: "/form" },
        {
          name: `${matchedCanonicalTag} 서식 모음`,
          path: `/form/tag/${encodeURIComponent(matchedCanonicalTag)}`,
        },
        { name: `${title} 양식`, path: pagePath },
      ]
    : [
        { name: "홈", path: "/" },
        { name: "무료 서식 센터", path: "/form" },
        { name: `${title} 양식`, path: pagePath },
      ];

  const faqNode = buildFaqPageNode(pageUrl, faqs);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "DigitalDocument",
        "@id": `${pageUrl}#document`,
        name: `${title} 표준 양식`,
        description,
        url: pageUrl,
        inLanguage: "ko-KR",
        isAccessibleForFree: true,
        genre: category,
        ...(tags.length > 0 ? { keywords: tags.join(", ") } : {}),
        encodingFormat: [
          "application/pdf",
          "application/msword",
          "application/x-hwp",
        ],
        publisher: { "@id": ORG_ID },
      },
      {
        "@type": "WebApplication",
        "@id": `${pageUrl}#webapp`,
        name: `무료 ${title} 웹 자동작성 에디터`,
        description,
        url: pageUrl,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web, Windows, macOS, iOS, Android",
        inLanguage: "ko-KR",
        isAccessibleForFree: true,
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "KRW",
        },
        featureList: [
          "회원가입·설치 없이 웹 브라우저 즉시 작성",
          "A4 규격 맞춤 PDF 저장 및 인쇄",
          "한글(HWP 호환) · 워드(DOC) 문서 다운로드",
          "자필 전자서명 · 법인/개인 자동 인감도장 날인",
          "카카오톡 · 링크 기반 비대면 전자계약 서명 요청",
        ],
        publisher: { "@id": ORG_ID },
      },
      ...(faqNode ? [faqNode] : []),
      buildBreadcrumbNode(formBreadcrumbs, pagePath),
    ],
  };
}

/**
 * 8. 공공·실데이터 통계 리포트 공통 `Dataset` + `BreadcrumbList` 생성기
 */
export function buildStatsDatasetJsonLd(params: {
  path: string;
  name: string;
  description: string;
  keywords: string[];
  spatialName?: string;
  dateModified?: string | null;
  basedOnSources: Array<{ name: string; url: string }>;
  variables: Array<{ name: string; value?: string | number; unitText?: string }>;
  breadcrumbs: BreadcrumbItem[];
}) {
  const {
    path,
    name,
    description,
    keywords,
    spatialName = "대한민국 (Republic of Korea)",
    dateModified,
    basedOnSources,
    variables,
    breadcrumbs,
  } = params;

  const pageUrl = toAbsoluteUrl(path);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Dataset",
        "@id": `${pageUrl}#dataset`,
        name,
        description,
        url: pageUrl,
        inLanguage: "ko-KR",
        isAccessibleForFree: true,
        license: `${SITE_URL}/terms`,
        keywords,
        creator: { "@id": ORG_ID },
        publisher: { "@id": ORG_ID },
        spatialCoverage: {
          "@type": "Place",
          name: spatialName,
        },
        ...(isValidIsoDate(dateModified) ? { dateModified: dateModified!.trim() } : {}),
        isBasedOn: basedOnSources.map((src) => ({
          "@type": "CreativeWork",
          name: src.name,
          url: src.url,
        })),
        variableMeasured: variables.map((v) => ({
          "@type": "PropertyValue",
          name: v.name,
          ...(v.value !== undefined ? { value: v.value } : {}),
          ...(v.unitText ? { unitText: v.unitText } : {}),
        })),
      },
      buildBreadcrumbNode(breadcrumbs, path),
    ],
  };
}

/**
 * 9. 전국 상권 분석 메인 허브 (`/stats/market-area`)
 */
export function buildMarketAreaHubJsonLd(
  featuredDongs: Array<{ cd: string; name: string; gu: string }>
) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${SITE_URL}/stats/market-area#collection`,
        url: `${SITE_URL}/stats/market-area`,
        name: "전국 행정동 상권 분석 메인 허브",
        description:
          "소상공인시장진흥공단 상가(상권) 공공데이터를 기반으로 전국 7대 권역 주요 행정동의 업종별 점포 분포, 상권 밀집도, 지도 위치를 분석하는 빅데이터 디렉토리입니다.",
        isPartOf: { "@id": WEBSITE_ID },
        publisher: { "@id": ORG_ID },
        inLanguage: "ko-KR",
        isAccessibleForFree: true,
        mainEntity: {
          "@type": "ItemList",
          name: "대한민국 주요 핵심 분석 상권 목록",
          numberOfItems: featuredDongs.length,
          itemListElement: featuredDongs.map((dong, idx) => ({
            "@type": "ListItem",
            position: idx + 1,
            name: `${dong.gu} ${dong.name} 상권 분석 리포트`,
            url: `${SITE_URL}/stats/market-area/${dong.cd}`,
          })),
        },
      },
      buildBreadcrumbNode(
        [
          { name: "홈", path: "/" },
          { name: "전국 상권 분석 허브", path: "/stats/market-area" },
        ],
        "/stats/market-area"
      ),
    ],
  };
}

/**
 * 10. 기업 랭킹 · 권역 · 업종 통합 디렉토리 메인 허브 (`/directory`)
 */
export function buildDirectoryOverviewJsonLd(params: {
  hubLinks: Array<{ title: string; path: string }>;
  dateModified?: string | null;
}) {
  const { hubLinks, dateModified } = params;
  const isoDate = dateModified ? dateModified.slice(0, 10) : undefined;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${SITE_URL}/directory#collection`,
        url: `${SITE_URL}/directory`,
        name: "대한민국 알짜 기업 랭킹 · 지역 · 업종 디렉토리 | 마음데이타",
        description:
          "국세청 계속사업자 검증, 국민연금 상시 임직원·추정 평균연봉, DART 결산 매출·영업이익 실데이터를 기반으로 집계한 지역·업종·테마별 기업 리더보드 허브입니다.",
        isPartOf: { "@id": WEBSITE_ID },
        publisher: { "@id": ORG_ID },
        inLanguage: "ko-KR",
        isAccessibleForFree: true,
        ...(isValidIsoDate(isoDate) ? { dateModified: isoDate } : {}),
        mainEntity: {
          "@type": "ItemList",
          name: "마음데이타 실데이터 기업 랭킹 및 권역·산업 디렉토리 목록",
          numberOfItems: hubLinks.length,
          itemListElement: hubLinks.map((hub, idx) => ({
            "@type": "ListItem",
            position: idx + 1,
            name: hub.title,
            url: toAbsoluteUrl(hub.path),
          })),
        },
      },
      buildBreadcrumbNode(
        [
          { name: "홈", path: "/" },
          { name: "기업 랭킹 · 디렉토리", path: "/directory" },
        ],
        "/directory"
      ),
    ],
  };
}

/**
 * 11. 개별 랭킹 · 업무지구 · 산업군 기업 허브 상세 (`/directory/[kind]/[slug]`)
 */
export function buildDirectoryHubJsonLd(params: {
  path: string;
  kindLabel: string;
  title: string;
  description: string;
  dateModified?: string | null;
  companies: Array<{
    bNo: string;
    name: string;
    sector?: string;
    shortRegion?: string;
  }>;
}) {
  const { path, kindLabel, title, description, dateModified, companies } = params;
  const pageUrl = toAbsoluteUrl(path);
  const isoDate = dateModified ? dateModified.slice(0, 10) : undefined;
  const topItems = companies.slice(0, 50);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${pageUrl}#collection`,
        url: pageUrl,
        name: title,
        description,
        isPartOf: { "@id": WEBSITE_ID },
        publisher: { "@id": ORG_ID },
        inLanguage: "ko-KR",
        isAccessibleForFree: true,
        ...(isValidIsoDate(isoDate) ? { dateModified: isoDate } : {}),
        mainEntity: {
          "@type": "ItemList",
          name: title,
          itemListOrder: "https://schema.org/ItemListOrderDescending",
          numberOfItems: topItems.length,
          itemListElement: topItems.map((c, idx) => ({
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
          { name: "기업 랭킹 · 디렉토리", path: "/directory" },
          { name: `${kindLabel} · ${title}`, path },
        ],
        path
      ),
    ],
  };
}
