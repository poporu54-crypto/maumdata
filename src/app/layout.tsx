import type { Metadata } from "next";
import "./globals.css";
import ThemeRegistry from "@/components/ThemeRegistry";
import Header from "@/components/Header";
import PublicSiteShell from "@/components/PublicSiteShell";
import Link from "next/link";
import Script from "next/script";
import FooterFeedbackButton from "@/components/FooterFeedbackButton";
import FeedbackFloatingTrigger, { SafeMailtoLink } from "@/components/FeedbackFloatingTrigger";
import MobileBottomNav from "@/components/MobileBottomNav";
import AppInstallBanner from "@/components/AppInstallBanner";
import MaumDataLogo from "@/components/MaumDataLogo";
import NavigationProgressBar from "@/components/NavigationProgressBar";
import JsonLd from "@/components/JsonLd";
import { buildSiteGraphJsonLd } from "@/lib/structuredData";

export const metadata: Metadata = {
  metadataBase: new URL("https://www.maumdata.com"),
  alternates: {
    types: {
      "application/rss+xml": [
        {
          url: "https://www.maumdata.com/rss.xml",
          title: "마음데이타 (MaumData) RSS 피드",
        },
      ],
    },
  },
  title: {
    template: "%s | 마음데이타",
    default: "마음데이타(MaumData)",
  },
  description: "국세청 실시간 사업자 상태 조회 및 트렌드, 기업분석, 업종분석, 통계, 무료제공 사업자 정보조회 사이트.",
  keywords: ["사업자등록번호 조회", "실시간 사업자 상태", "계속사업자", "휴업", "폐업", "기업 정보 검색", "민간 데이터 포털"],
  authors: [{ name: "MaumData Team" }],
  openGraph: {
    title: "마음데이타(MaumData)",
    description: "국세청 실시간 사업자 상태 조회 및 트렌드, 기업분석, 업종분석, 통계, 무료제공 사업자 정보조회 사이트.",
    siteName: "마음데이타",
    locale: "ko_KR",
    type: "website",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "마음데이타 최첨단 기업분석 포털",
      }
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "마음데이타(MaumData)",
    description: "국세청 실시간 사업자 상태 조회 및 트렌드, 기업분석, 업종분석, 통계, 무료제공 사업자 정보조회 사이트.",
    images: ["/og-image.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("theme")||localStorage.getItem("maumdata-theme");if(t!=="light"&&t!=="dark"){t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}if(t==="dark"){document.documentElement.setAttribute("data-theme","dark");}}catch(e){}})();`,
          }}
        />
      </head>
      <body>
        <JsonLd data={buildSiteGraphJsonLd()} />
        <Script
          id="adsense-init"
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3713361723411048"
          strategy="lazyOnload"
          crossOrigin="anonymous"
        />
        <Script
          src="https://www.googletagmanager.com/gtag/js?id=G-4ZZ8NXRY9B"
          strategy="afterInteractive"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());

            gtag('config', 'G-4ZZ8NXRY9B');
          `}
        </Script>
        <ThemeRegistry>
          <NavigationProgressBar />
          <PublicSiteShell
            header={<Header />}
            extras={
              <>
                <AppInstallBanner />
                <FeedbackFloatingTrigger />
                <MobileBottomNav />
              </>
            }
            footer={
              <footer className="footer" style={{
                backgroundColor: "var(--bg-color-card)",
                borderTop: "1px solid var(--color-border)",
                padding: "40px 0 36px 0", // 모바일 하단 내비게이션 바 여백은 globals.css의 body padding-bottom에서 처리하므로 과도한 하단 공백 제거
                color: "var(--color-text-desc)",
                fontSize: "0.85rem",
                marginTop: "auto",
                transition: "var(--transition-smooth)"
              }}>
                <div className="container" style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "24px"
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "24px" }}>
                    <div>
                      <div style={{ marginBottom: "12px" }}>
                        <MaumDataLogo size="sm" variant="biz" />
                      </div>
                      <p style={{ maxWidth: "400px", lineHeight: 1.6 }}>
                        마음데이타 독자 기업 정밀 분석 엔진을 바탕으로 구축된 대한민국 대표 민간 기업 데이터 포털 사이트입니다.
                      </p>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "24px 48px" }}>
                      <div>
                        <div style={{ fontWeight: 600, color: "var(--color-text-sub)", marginBottom: "8px" }}>서비스</div>
                        <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: "6px" }}>
                          <li><Link href="/" prefetch={false} className="footer-link">사업자 조회</Link></li>
                          <li><Link href="/bulk-check" prefetch={false} className="footer-link">거래처 휴·폐업 일괄조회</Link></li>
                          <li><Link href="/compare" prefetch={false} className="footer-link">기업 1:1 스펙 비교</Link></li>
                          <li><Link href="/directory" prefetch={false} className="footer-link">기업 랭킹 · 디렉토리</Link></li>
                          <li><Link href="/insights" prefetch={false} className="footer-link">데이터 인사이트</Link></li>
                          <li><Link href="/stats/market-area" prefetch={false} className="footer-link">국가 통계 및 상권 분석</Link></li>
                          <li><Link href="/form" prefetch={false} className="footer-link">무료 서식 센터</Link></li>
                          <li><Link href="/extension" prefetch={false} className="footer-link">크롬 확장프로그램</Link></li>
                        </ul>
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, color: "var(--color-text-sub)", marginBottom: "8px" }}>인기 무료 서식</div>
                        <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: "6px" }}>
                          <li><Link href="/form/estimate" prefetch={false} className="footer-link">표준 견적서</Link></li>
                          <li><Link href="/form/order" prefetch={false} className="footer-link">발주서</Link></li>
                          <li><Link href="/form/contract" prefetch={false} className="footer-link">표준 근로계약서</Link></li>
                          <li><Link href="/form/resignation" prefetch={false} className="footer-link">사직서</Link></li>
                          <li><Link href="/form/resume" prefetch={false} className="footer-link">표준 이력서</Link></li>
                          <li><Link href="/form/iou" prefetch={false} className="footer-link">금전차용증</Link></li>
                        </ul>
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, color: "var(--color-text-sub)", marginBottom: "8px" }}>법적 고지</div>
                        <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: "6px" }}>
                          <li><Link href="/terms" prefetch={false} className="footer-link">이용약관</Link></li>
                          <li><Link href="/privacy" prefetch={false} className="footer-link">개인정보처리방침</Link></li>
                        </ul>
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, color: "var(--color-text-sub)", marginBottom: "8px" }}>고객 지원</div>
                        <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: "6px" }}>
                          <li><Link href="/workspace" prefetch={false} className="footer-link">기업 공식 인증 · 자사 관리</Link></li>
                          <li><Link href="/partners" prefetch={false} className="footer-link">기업 공식 인증 · B2B 제휴</Link></li>
                          <li><FooterFeedbackButton /></li>
                          <li>
                            <SafeMailtoLink
                              user="contact"
                              domain="maumdata.com"
                              prefix="✉️ "
                              className="footer-link"
                            />
                          </li>
                        </ul>
                      </div>
                    </div>
                  </div>
                  <hr style={{ border: "none", borderTop: "1px solid var(--color-border)" }} />
                  <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
                    <div style={{ lineHeight: 1.6, wordBreak: "keep-all" }}>
                      © 2026 지윤 주식회사 (마음데이타). All rights reserved. 본 서비스에서 제공하는 기업 정보 및 통계 분석 데이터는 독자적인 데이터 필터링을 거쳐 제공되는 마음데이타의 자산입니다.
                    </div>
                  </div>
                </div>
              </footer>
            }
          >
            {children}
          </PublicSiteShell>
        </ThemeRegistry>
      </body>
    </html>
  );
}
