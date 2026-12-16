import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import JsonLd from "@/components/JsonLd";
import StatsRelatedNav from "@/components/StatsRelatedNav";
import { ORG_ID, SITE_URL, WEBSITE_ID, buildBreadcrumbNode } from "@/lib/structuredData";
import { buildPageMetadata } from "@/lib/seoMetadata";

export const revalidate = 86400;

export const metadata: Metadata = buildPageMetadata({
  title: "크롬 확장프로그램 — 사업자번호 원클릭 조회·휴폐업 확인",
  description:
    "웹서핑 중 사업자등록번호나 법인명을 드래그·우클릭하면 국세청 실시간 휴·폐업 상태, 과세유형, 최근 매출, 국민연금 인원을 레이어 팝업으로 바로 확인하는 마음데이타 크롬 확장프로그램(v1.1.0) 안내 페이지입니다.",
  path: "/extension",
  ogTitle: "크롬 확장프로그램 — 사업자번호 원클릭 조회·휴폐업 확인 | 마음데이타",
  ogDescription:
    "웹페이지 사업자번호 자동 스캔, 우클릭 레이어 팝업 국세청 휴폐업 조회, 부가세·한글금액 계산기, 무료 서식 퀵 런처를 브라우저에서 바로 활용하세요.",
  keywords: [
    "사업자번호 조회 크롬 확장프로그램",
    "휴폐업 자동조회 확장프로그램",
    "마음데이타 익스텐션",
    "B2B 거래처 조회 도구",
    "국세청 사업자상태 크롬",
  ],
});

const EXTENSION_FEATURES = [
  {
    iconKey: "bolt",
    tag: "인페이지 레이어 팝업",
    title: "드래그·우클릭 즉시 기업 스캔",
    desc: "쇼핑몰 하단, 뉴스, 공고문, 이메일에서 사업자번호(123-45-67890)나 법인명을 드래그하면 플로팅 버튼과 우클릭 메뉴가 표시됩니다. 현재 탭을 벗어나지 않고 국세청 계속·휴업·폐업 상태, 대표자, 최근 매출, 국민연금 인원을 바로 확인합니다.",
  },
  {
    iconKey: "scan",
    tag: "페이지 자동 감지",
    title: "현재 웹페이지 사업자번호 원클릭 스캔",
    desc: "툴바 팝업에서 '현재 보고 있는 웹페이지에서 사업자번호 스캔하기' 버튼을 누르면 페이지 본문과 푸터에 적힌 사업자등록번호를 최대 15건까지 자동 감지해 곧바로 조회할 수 있습니다.",
  },
  {
    iconKey: "calc",
    tag: "경리·세무 퀵 계산기",
    title: "부가세·3.3% 원천징수·한글금액 변환",
    desc: "'1350만', '2억 5천만'처럼 입력만 하면 합계금액 기준 부가세 분리, 공급가액 +10% 가산, 프리랜서 3.3% 원천징수 실지급액, 계약서·차용증용 한글 금액 표기를 클릭 한 번에 복사할 수 있습니다.",
  },
  {
    iconKey: "contract",
    tag: "서식 · 전자계약 연동",
    title: "체크섬 판독 & 무료 서식 퀵 런처",
    desc: "10자리 사업자번호의 국세청 가중치 유효성과 개인·영리법인·공공기관 구분을 즉시 판독하고, 비대면 전자계약·표준근로계약서·비밀유지계약서(NDA)·300+종 무료 서식 센터로 바로 연결됩니다.",
  },
] as const;

type ExtensionFeatureIconKey = (typeof EXTENSION_FEATURES)[number]["iconKey"];

function renderFeatureIcon(iconKey: ExtensionFeatureIconKey) {
  switch (iconKey) {
    case "bolt":
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
        </svg>
      );
    case "scan":
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
      );
    case "calc":
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect width="16" height="20" x="4" y="2" rx="2" />
          <line x1="8" x2="16" y1="6" y2="6" />
          <line x1="16" x2="16" y1="14" y2="18" />
          <path d="M16 10h.01" />
          <path d="M12 10h.01" />
          <path d="M8 10h.01" />
          <path d="M12 14h.01" />
          <path d="M8 14h.01" />
          <path d="M12 18h.01" />
          <path d="M8 18h.01" />
        </svg>
      );
    case "contract":
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      );
  }
}

const INSTALL_STEPS = [
  {
    step: "STEP 01",
    title: "크롬 웹스토어 출시 알림 · 사내 테스트 설치",
    desc: "현재 Manifest V3 기반 v1.1.0 패키지의 크롬 웹스토어 공개 배포를 준비하고 있습니다. 사내 경리·영업팀 우선 테스트나 배포 패키지가 필요하시면 아래 문의로 신청해 주시고, 개발자 모드(chrome://extensions → 압축해제된 확장 프로그램 로드)로 바로 적용할 수 있습니다.",
  },
  {
    step: "STEP 02",
    title: "웹페이지에서 사업자번호 드래그 또는 페이지 스캔",
    desc: "거래처 홈페이지·입찰 공고·이메일에서 사업자번호나 '(주)' 포함 법인명을 드래그해 플로팅 버튼이나 우클릭 메뉴를 클릭하세요. 툴바 팝업의 '페이지 스캔'으로 현재 화면의 사업자번호를 자동 추출할 수도 있습니다.",
  },
  {
    step: "STEP 03",
    title: "국세청 휴폐업 확인 후 상세 리포트 · 무료 서식 이동",
    desc: "레이어 팝업에서 계속·휴업·폐업 여부와 과세유형, 대표자, 매출·인원 요약을 확인하고, 필요 시 마음데이타 상세 기업 리포트나 비대면 전자계약·견적서 작성 화면으로 원클릭 이동합니다.",
  },
] as const;

const MANIFEST_PERMISSIONS = [
  {
    key: "contextMenus",
    title: "우클릭 컨텍스트 메뉴 등록",
    desc: "웹페이지에서 드래그한 사업자번호나 법인명을 마우스 우클릭 메뉴('마음데이타 레이어 팝업으로 기업 조회')로 바로 조회하기 위해서만 사용합니다.",
  },
  {
    key: "storage",
    title: "최근 조회 기업 로컬 저장",
    desc: "사용자가 최근 조회한 기업 목록(최대 6건)과 드래그 검색어를 내 브라우저(chrome.storage.local)에만 저장해 재조회 편의를 높입니다.",
  },
  {
    key: "activeTab",
    title: "요청 시 현재 탭 사업자번호 감지",
    desc: "사용자가 팝업에서 '현재 페이지 스캔' 버튼을 명시적으로 클릭한 순간에만 현재 탭 텍스트에서 사업자번호 패턴(000-00-00000)을 찾습니다.",
  },
  {
    key: "host_permissions (maumdata.com)",
    title: "마음데이타 공식 API 전용 통신",
    desc: "외부 추적 서버나 광고 네트워크로 데이터를 보내지 않으며, 오직 https://www.maumdata.com 공식 기업조회 API와만 통신합니다.",
  },
] as const;

const EXTENSION_FAQS = [
  {
    q: "크롬 외에 엣지(Edge)나 네이버 웨일(Whale) 브라우저에서도 사용할 수 있나요?",
    a: "네. 마음데이타 비즈니스 & 기업조회 비서(v1.1.0)는 표준 Chromium Manifest V3 규격으로 제작되어 Google Chrome뿐만 아니라 Microsoft Edge, Naver Whale, Brave 등 Chromium 기반 데스크톱 브라우저에서 동일하게 동작합니다.",
  },
  {
    q: "확장프로그램이 내가 방문하는 웹사이트 기록이나 로그인 정보를 수집하나요?",
    a: "아니요. 확장프로그램은 최소 권한(contextMenus, storage, activeTab)과 마음데이타 공식 도메인(maumdata.com) 호스트 권한만 요청합니다. 브라우징 기록이나 입력 폼 정보는 수집하지 않으며, 사용자가 조회를 실행한 사업자번호·기업명만 조회 API로 전달됩니다.",
  },
  {
    q: "확장프로그램을 설치하지 않고 지금 바로 여러 거래처의 휴·폐업을 조회할 수 있나요?",
    a: "네. 설치나 로그인 없이 마음데이타 웹의 '거래처 휴·폐업 일괄 검증기(/bulk-check)'에서 엑셀 복붙이나 CSV·TXT 파일 업로드로 최대 100건의 사업자등록번호를 1초 만에 동시 검증하고 엑셀 파일로 저장할 수 있습니다.",
  },
] as const;

function buildExtensionJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        "@id": `${SITE_URL}/extension#software`,
        name: "마음데이타 비즈니스 & 기업조회 비서 (크롬 확장프로그램)",
        alternateName: ["마음데이타 크롬 확장프로그램", "마음데이타 익스텐션"],
        url: `${SITE_URL}/extension`,
        applicationCategory: "BusinessApplication",
        applicationSubCategory: "BrowserExtension",
        operatingSystem: "Chrome, Edge, Whale, Brave",
        softwareVersion: "1.1.0",
        isAccessibleForFree: true,
        inLanguage: "ko-KR",
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "KRW",
        },
        description:
          "웹페이지 사업자번호 자동 스캔, 드래그·우클릭 레이어 팝업 실시간 국세청 휴폐업·재무 조회, 부가세·3.3% 원천징수·한글금액 계산기 및 무료 서식·비대면 전자계약 퀵 런처를 제공하는 무료 크롬 확장프로그램입니다.",
        featureList: EXTENSION_FEATURES.map((f) => `${f.title}: ${f.desc}`),
        permissions: "contextMenus, storage, activeTab (maumdata.com 공식 API 전용)",
        isPartOf: { "@id": WEBSITE_ID },
        publisher: { "@id": ORG_ID },
      },
      {
        "@type": "FAQPage",
        "@id": `${SITE_URL}/extension#faq`,
        mainEntity: EXTENSION_FAQS.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: {
            "@type": "Answer",
            text: item.a,
          },
        })),
      },
      buildBreadcrumbNode(
        [
          { name: "홈", path: "/" },
          { name: "크롬 확장프로그램", path: "/extension" },
        ],
        "/extension"
      ),
    ],
  };
}

export default function ExtensionPage() {
  return (
    <div className="animate-fade-in" style={{ padding: "32px 0 80px 0" }}>
      <JsonLd data={buildExtensionJsonLd()} />
      <div className="container">
        {/* 히어로 섹션 */}
        <section
          className="card"
          style={{
            padding: "34px 28px",
            border: "1px solid var(--color-border)",
            marginBottom: "22px",
            wordBreak: "keep-all",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", marginBottom: "14px" }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "0.78rem",
                fontWeight: 800,
                color: "var(--color-primary)",
                backgroundColor: "var(--color-primary-light)",
                padding: "5px 13px",
                borderRadius: "999px",
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.402 2.402 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 1.998c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z" />
              </svg>
              Chrome Extension v1.1.0 · 무료
            </span>
            <span
              style={{
                fontSize: "0.75rem",
                fontWeight: 700,
                color: "var(--color-text-sub)",
                backgroundColor: "var(--bg-color-main)",
                border: "1px solid var(--color-border)",
                padding: "4px 10px",
                borderRadius: "999px",
              }}
            >
              Manifest V3 · Chrome / Edge / Whale 지원
            </span>
          </div>

          <h1
            style={{
              fontSize: "2rem",
              fontWeight: 850,
              color: "var(--color-text-main)",
              letterSpacing: "-0.03em",
              lineHeight: 1.32,
              margin: "0 0 12px 0",
              wordBreak: "keep-all",
            }}
          >
            웹서핑 중 사업자번호 드래그 한 번으로
            <br />
            국세청 휴·폐업과 기업정보를 즉시 확인하세요
          </h1>

          <p
            style={{
              fontSize: "0.96rem",
              color: "var(--color-text-sub)",
              lineHeight: 1.65,
              margin: "0 0 22px 0",
              maxWidth: "740px",
              wordBreak: "keep-all",
            }}
          >
            <strong>마음데이타 비즈니스 &amp; 기업조회 비서</strong>는 거래처 홈페이지, 쇼핑몰 하단, 입찰 공고, 이메일에서 사업자등록번호나 법인명을 드래그·우클릭하면 탭 이동 없이 국세청 납세상태(계속·휴업·폐업), 과세유형, 최근 매출, 국민연금 인원을 바로 보여주는 B2B 실무 확장프로그램입니다.
          </p>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginBottom: "22px" }}>
            <Link
              href="/bulk-check"
              prefetch={false}
              className="btn-primary"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "12px 20px",
                borderRadius: "12px",
                border: "1px solid transparent",
                fontSize: "0.9rem",
                fontWeight: 800,
                textDecoration: "none",
                wordBreak: "keep-all",
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
              </svg>
              설치 없이 웹에서 100건 일괄조회 바로 시작
            </Link>
            <a
              href="#install-guide"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "12px 18px",
                borderRadius: "12px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-main)",
                color: "var(--color-text-main)",
                fontSize: "0.88rem",
                fontWeight: 700,
                textDecoration: "none",
                wordBreak: "keep-all",
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" x2="12" y1="15" y2="3" />
              </svg>
              수동 설치 · 사용 가이드 보기
            </a>
            <Link
              href="/partners?type=data_partnership"
              prefetch={false}
              rel="nofollow"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "12px 18px",
                borderRadius: "12px",
                border: "1px solid transparent",
                backgroundColor: "var(--color-primary-light)",
                color: "var(--color-primary)",
                fontSize: "0.88rem",
                fontWeight: 800,
                textDecoration: "none",
                wordBreak: "keep-all",
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
              </svg>
              웹스토어 출시 알림 · 사내 배포 문의
            </Link>
          </div>

          {/* 핵심 스펙 요약 스트립 */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: "10px",
              paddingTop: "18px",
              borderTop: "1px solid var(--color-border)",
            }}
          >
            <div style={{ padding: "12px 14px", borderRadius: "12px", backgroundColor: "var(--bg-color-main)" }}>
              <div style={{ fontSize: "0.74rem", color: "var(--color-text-desc)", fontWeight: 700 }}>현재 패키지 버전</div>
              <div style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--color-text-main)", marginTop: "3px" }}>
                v1.1.0 (Manifest V3)
              </div>
            </div>
            <div style={{ padding: "12px 14px", borderRadius: "12px", backgroundColor: "var(--bg-color-main)" }}>
              <div style={{ fontSize: "0.74rem", color: "var(--color-text-desc)", fontWeight: 700 }}>연동 실데이터</div>
              <div style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--color-text-main)", marginTop: "3px" }}>
                국세청 · 금융위 · 국민연금
              </div>
            </div>
            <div style={{ padding: "12px 14px", borderRadius: "12px", backgroundColor: "var(--bg-color-main)" }}>
              <div style={{ fontSize: "0.74rem", color: "var(--color-text-desc)", fontWeight: 700 }}>호스트 통신 범위</div>
              <div style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--color-text-main)", marginTop: "3px" }}>
                maumdata.com 전용
              </div>
            </div>
            <div style={{ padding: "12px 14px", borderRadius: "12px", backgroundColor: "var(--bg-color-main)" }}>
              <div style={{ fontSize: "0.74rem", color: "var(--color-text-desc)", fontWeight: 700 }}>이용 요금</div>
              <div style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--color-success-text)", marginTop: "3px" }}>
                전 기능 무료 (무로그인)
              </div>
            </div>
          </div>
        </section>

        {/* 4대 핵심 실무 기능 */}
        <section aria-label="크롬 확장프로그램 핵심 기능" style={{ marginBottom: "24px" }}>
          <h2
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              fontSize: "1.2rem",
              fontWeight: 850,
              color: "var(--color-text-main)",
              margin: "0 0 14px 4px",
              wordBreak: "keep-all",
            }}
          >
            <span
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "12px",
                backgroundColor: "var(--color-primary-light)",
                color: "var(--color-primary)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </span>
            <span>브라우저 안에서 바로 해결하는 4가지 실무 기능</span>
          </h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: "14px",
            }}
          >
            {EXTENSION_FEATURES.map((feat) => (
              <div
                key={feat.title}
                className="card"
                style={{
                  padding: "22px",
                  border: "1px solid var(--color-border)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                  wordBreak: "keep-all",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                  <div
                    style={{
                      width: "40px",
                      height: "40px",
                      borderRadius: "12px",
                      backgroundColor: "var(--color-primary-light)",
                      color: "var(--color-primary)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    {renderFeatureIcon(feat.iconKey)}
                  </div>
                  <span
                    style={{
                      fontSize: "0.72rem",
                      fontWeight: 800,
                      color: "var(--color-primary)",
                      backgroundColor: "var(--color-primary-light)",
                      padding: "3px 9px",
                      borderRadius: "999px",
                    }}
                  >
                    {feat.tag}
                  </span>
                </div>
                <h3
                  style={{
                    fontSize: "1.02rem",
                    fontWeight: 800,
                    color: "var(--color-text-main)",
                    margin: 0,
                    wordBreak: "keep-all",
                  }}
                >
                  {feat.title}
                </h3>
                <p
                  style={{
                    fontSize: "0.85rem",
                    color: "var(--color-text-sub)",
                    lineHeight: 1.62,
                    margin: 0,
                    wordBreak: "keep-all",
                  }}
                >
                  {feat.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 3단계 설치 및 사용 가이드 */}
        <section
          id="install-guide"
          aria-label="확장프로그램 설치 및 사용 가이드"
          className="card"
          style={{
            padding: "26px",
            border: "1px solid var(--color-border)",
            marginBottom: "24px",
            wordBreak: "keep-all",
          }}
        >
          <h2
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              fontSize: "1.18rem",
              fontWeight: 850,
              color: "var(--color-text-main)",
              margin: "0 0 10px 0",
              wordBreak: "keep-all",
            }}
          >
            <span
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "12px",
                backgroundColor: "var(--color-primary-light)",
                color: "var(--color-primary)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
                <path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" />
                <path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" />
              </svg>
            </span>
            <span>설치 및 실무 활용 3단계 가이드</span>
          </h2>
          <p
            style={{
              fontSize: "0.86rem",
              color: "var(--color-text-desc)",
              margin: "0 0 18px 0",
              lineHeight: 1.55,
              wordBreak: "keep-all",
            }}
          >
            크롬 웹스토어 정식 공개 심사·배포 전에도 사내 테스트 패키지 수동 설치 또는 웹 버전 일괄조회 도구를 통해 모든 기능을 활용하실 수 있습니다.
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
              gap: "14px",
            }}
          >
            {INSTALL_STEPS.map((item) => (
              <div
                key={item.step}
                style={{
                  padding: "18px",
                  borderRadius: "14px",
                  backgroundColor: "var(--bg-color-main)",
                  border: "1px solid var(--color-border)",
                }}
              >
                <span
                  style={{
                    display: "inline-block",
                    fontSize: "0.72rem",
                    fontWeight: 850,
                    color: "var(--color-primary)",
                    letterSpacing: "0.04em",
                    marginBottom: "6px",
                  }}
                >
                  {item.step}
                </span>
                <h3
                  style={{
                    fontSize: "0.95rem",
                    fontWeight: 800,
                    color: "var(--color-text-main)",
                    margin: "0 0 8px 0",
                    wordBreak: "keep-all",
                  }}
                >
                  {item.title}
                </h3>
                <p
                  style={{
                    fontSize: "0.83rem",
                    color: "var(--color-text-sub)",
                    lineHeight: 1.6,
                    margin: 0,
                    wordBreak: "keep-all",
                  }}
                >
                  {item.desc}
                </p>
              </div>
            ))}
          </div>

          <div
            style={{
              marginTop: "16px",
              padding: "14px 16px",
              borderRadius: "12px",
              backgroundColor: "var(--bg-color-main)",
              border: "1px solid var(--color-border)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "10px",
              fontSize: "0.84rem",
            }}
          >
            <span style={{ color: "var(--color-text-sub)", wordBreak: "keep-all" }}>
              크롬 웹스토어 정식 등록 완료 알림이나 법인·세무사무소 사내 배포 패키지가 필요하신가요?
            </span>
            <Link
              href="/partners?type=data_partnership"
              prefetch={false}
              rel="nofollow"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                color: "var(--color-primary)",
                fontWeight: 800,
                textDecoration: "none",
                whiteSpace: "nowrap",
                wordBreak: "keep-all",
              }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
              </svg>
              출시 알림 · B2B 배포 문의하기 ➔
            </Link>
          </div>
        </section>

        {/* 권한 투명성 및 개인정보 보호 안내 */}
        <section
          aria-label="확장프로그램 권한 및 개인정보 보호 안내"
          className="card"
          style={{
            padding: "26px",
            border: "1px solid var(--color-border)",
            marginBottom: "24px",
            wordBreak: "keep-all",
          }}
        >
          <div style={{ marginBottom: "16px" }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "0.74rem",
                fontWeight: 800,
                color: "var(--color-success-text)",
                backgroundColor: "var(--color-success-bg)",
                border: "1px solid var(--color-success-border)",
                padding: "4px 10px",
                borderRadius: "999px",
                marginBottom: "8px",
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
              PRIVACY FIRST · 최소 권한 원칙
            </span>
            <h2
              style={{
                fontSize: "1.15rem",
                fontWeight: 850,
                color: "var(--color-text-main)",
                margin: "0 0 6px 0",
                wordBreak: "keep-all",
              }}
            >
              manifest.json 실제 요청 권한 투명 공개
            </h2>
            <p
              style={{
                fontSize: "0.85rem",
                color: "var(--color-text-sub)",
                margin: 0,
                lineHeight: 1.6,
                wordBreak: "keep-all",
              }}
            >
              사용자 방문 기록 수집, 쿠키 탈취, 외부 광고 트래킹 기능을 일절 포함하지 않습니다. 실제 패키지(<code>manifest.json</code> v1.1.0)에 선언된 아래 4가지 최소 권한만 사용합니다.
            </p>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: "12px",
            }}
          >
            {MANIFEST_PERMISSIONS.map((perm) => (
              <div
                key={perm.key}
                style={{
                  padding: "16px",
                  borderRadius: "12px",
                  backgroundColor: "var(--bg-color-main)",
                  border: "1px solid var(--color-border)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px", flexWrap: "wrap" }}>
                  <code
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 800,
                      padding: "2px 8px",
                      borderRadius: "6px",
                      backgroundColor: "var(--bg-color-card)",
                      border: "1px solid var(--color-border)",
                      color: "var(--color-primary)",
                    }}
                  >
                    {perm.key}
                  </code>
                  <strong style={{ fontSize: "0.88rem", color: "var(--color-text-main)" }}>
                    {perm.title}
                  </strong>
                </div>
                <p
                  style={{
                    fontSize: "0.81rem",
                    color: "var(--color-text-sub)",
                    lineHeight: 1.55,
                    margin: 0,
                    wordBreak: "keep-all",
                  }}
                >
                  {perm.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 자주 묻는 질문 (FAQPage JSON-LD와 100% 일치) */}
        <section
          aria-label="크롬 확장프로그램 자주 묻는 질문 (FAQ)"
          className="card"
          style={{
            padding: "26px",
            border: "1px solid var(--color-border)",
            marginBottom: "24px",
            wordBreak: "keep-all",
          }}
        >
          <h2
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              fontSize: "1.15rem",
              fontWeight: 850,
              color: "var(--color-text-main)",
              margin: "0 0 14px 0",
              wordBreak: "keep-all",
            }}
          >
            <span
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "12px",
                backgroundColor: "var(--color-primary-light)",
                color: "var(--color-primary)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                <path d="M12 17h.01" />
              </svg>
            </span>
            <span>자주 묻는 질문 (FAQ)</span>
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {EXTENSION_FAQS.map((faq) => (
              <div
                key={faq.q}
                style={{
                  padding: "16px 18px",
                  borderRadius: "12px",
                  backgroundColor: "var(--bg-color-main)",
                  border: "1px solid var(--color-border)",
                }}
              >
                <h3
                  style={{
                    fontSize: "0.92rem",
                    fontWeight: 800,
                    color: "var(--color-text-main)",
                    margin: "0 0 6px 0",
                    wordBreak: "keep-all",
                  }}
                >
                  Q. {faq.q}
                </h3>
                <p
                  style={{
                    fontSize: "0.85rem",
                    color: "var(--color-text-sub)",
                    lineHeight: 1.65,
                    margin: 0,
                    wordBreak: "keep-all",
                  }}
                >
                  {faq.a}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 마음데이타 핵심 웹 도구 바로가기 */}
        <section
          aria-label="마음데이타 웹 서비스 바로가기"
          className="card"
          style={{
            padding: "24px",
            border: "1px solid var(--color-border)",
            wordBreak: "keep-all",
          }}
        >
          <h2
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              fontSize: "1.05rem",
              fontWeight: 800,
              color: "var(--color-text-main)",
              margin: "0 0 14px 0",
              wordBreak: "keep-all",
            }}
          >
            <span
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "12px",
                backgroundColor: "var(--color-primary-light)",
                color: "var(--color-primary)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
                <path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
                <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" />
                <path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
              </svg>
            </span>
            <span>설치 없이 웹에서 바로 쓰는 마음데이타 핵심 도구</span>
          </h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "12px",
            }}
          >
            <Link
              href="/bulk-check"
              prefetch={false}
              className="related-card"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "4px",
                padding: "15px 16px",
                borderRadius: "14px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-main)",
                textDecoration: "none",
                color: "inherit",
                wordBreak: "keep-all",
              }}
            >
              <strong style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.9rem", color: "var(--color-primary)", wordBreak: "keep-all" }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                </svg>
                거래처 100건 일괄조회 ➔
              </strong>
              <span style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", lineHeight: 1.45, wordBreak: "keep-all" }}>
                CSV 업로드·엑셀 복붙으로 휴폐업·간이과세 동시 검증
              </span>
            </Link>
            <Link
              href="/search"
              prefetch={false}
              rel="nofollow"
              className="related-card"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "4px",
                padding: "15px 16px",
                borderRadius: "14px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-main)",
                textDecoration: "none",
                color: "inherit",
                wordBreak: "keep-all",
              }}
            >
              <strong style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.9rem", color: "var(--color-text-main)", wordBreak: "keep-all" }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                상호·대표자 통합 검색 ➔
              </strong>
              <span style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", lineHeight: 1.45, wordBreak: "keep-all" }}>
                사업자번호·법인명·업종별 상세 기업 리포트 조회
              </span>
            </Link>
            <Link
              href="/form"
              prefetch={false}
              className="related-card"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "4px",
                padding: "15px 16px",
                borderRadius: "14px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-main)",
                textDecoration: "none",
                color: "inherit",
                wordBreak: "keep-all",
              }}
            >
              <strong style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.9rem", color: "var(--color-text-main)", wordBreak: "keep-all" }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
                무료 표준 서식 센터 ➔
              </strong>
              <span style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", lineHeight: 1.45, wordBreak: "keep-all" }}>
                견적서·내용증명·근로계약서 등 300+종 웹 작성
              </span>
            </Link>
            <Link
              href="/directory"
              prefetch={false}
              className="related-card"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "4px",
                padding: "15px 16px",
                borderRadius: "14px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-main)",
                textDecoration: "none",
                color: "inherit",
                wordBreak: "keep-all",
              }}
            >
              <strong style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.9rem", color: "var(--color-text-main)", wordBreak: "keep-all" }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                  <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                  <path d="M4 22h16" />
                  <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                  <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                  <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
                </svg>
                알짜 기업 랭킹 디렉토리 ➔
              </strong>
              <span style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", lineHeight: 1.45, wordBreak: "keep-all" }}>
                지역·업종별 추정 연봉·매출·고용 상위 기업 순위
              </span>
            </Link>
          </div>
        </section>

        <StatsRelatedNav currentPath="/extension" />
      </div>
    </div>
  );
}
