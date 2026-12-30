import type { NextConfig } from "next";

const hasCloudflarePurge = Boolean(
  process.env.CLOUDFLARE_ZONE_ID && process.env.CLOUDFLARE_API_TOKEN
);

const ONE_YEAR_EDGE_HEADERS = [
  {
    key: "Cloudflare-CDN-Cache-Control",
    value: "public, s-maxage=31536000, stale-while-revalidate=86400",
  },
  {
    key: "CDN-Cache-Control",
    value: "public, s-maxage=31536000, stale-while-revalidate=86400",
  },
  {
    key: "Vercel-CDN-Cache-Control",
    value: hasCloudflarePurge
      ? "no-store"
      : "public, s-maxage=86400, stale-while-revalidate=86400",
  },
];

const SIX_HOUR_EDGE_HEADERS = [
  {
    key: "Cloudflare-CDN-Cache-Control",
    value: "public, s-maxage=21600, stale-while-revalidate=86400",
  },
  {
    key: "CDN-Cache-Control",
    value: "public, s-maxage=21600, stale-while-revalidate=86400",
  },
  {
    key: "Vercel-CDN-Cache-Control",
    value: hasCloudflarePurge
      ? "no-store"
      : "public, s-maxage=3600, stale-while-revalidate=86400",
  },
];

const HTML_ONLY_MISSING = [
  { type: "header" as const, key: "rsc" },
  { type: "header" as const, key: "next-router-prefetch" },
  { type: "header" as const, key: "next-router-state-tree" },
  { type: "query" as const, key: "_rsc" },
  { type: "query" as const, key: "q" },
  { type: "query" as const, key: "query" },
  { type: "query" as const, key: "search" },
  { type: "query" as const, key: "category" },
  { type: "query" as const, key: "sort" },
  { type: "query" as const, key: "page" },
  { type: "query" as const, key: "tab" },
  { type: "query" as const, key: "edit" },
  { type: "query" as const, key: "prefill" },
  { type: "query" as const, key: "refresh" },
  { type: "query" as const, key: "token" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  htmlLimitedBots: /.*/,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  async redirects() {
    return [
      { source: "/ranking", destination: "/directory", permanent: true },
      { source: "/stats", destination: "/stats/market-area", permanent: true },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/apple-app-site-association",
        destination: "/.well-known/apple-app-site-association",
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
          {
            key: "Content-Security-Policy",
            value:
              "object-src 'none'; base-uri 'self'; frame-ancestors 'self' https://adsense.google.com https://googleads.g.doubleclick.net https://*.googlesyndication.com https://*.google.com",
          },
        ],
      },
      {
        source: "/api/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        ],
      },
      {
        source: "/_next/data/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        ],
      },
      {
        source: "/admin",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Content-Security-Policy",
            value: "object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
          },
        ],
      },
      {
        source: "/admin/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Content-Security-Policy",
            value: "object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
          },
        ],
      },
      {
        source: "/contracts",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, follow" },
        ],
      },
      {
        source: "/contracts/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, follow" },
        ],
      },
      {
        source: "/sign/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        ],
      },
      {
        source: "/search",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, follow" },
        ],
      },
      {
        source: "/login",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        ],
      },
      {
        source: "/workspace",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        ],
      },
      {
        source: "/.well-known/apple-app-site-association",
        headers: [
          { key: "Content-Type", value: "application/json; charset=utf-8" },
          { key: "Cache-Control", value: "public, max-age=3600" },
        ],
      },
      {
        source: "/apple-app-site-association",
        headers: [
          { key: "Content-Type", value: "application/json; charset=utf-8" },
          { key: "Cache-Control", value: "public, max-age=3600" },
        ],
      },
      {
        source: "/robots.txt",
        headers: [
          { key: "Cache-Control", value: "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" },
        ],
      },
      {
        source: "/.well-known/assetlinks.json",
        headers: [
          { key: "Content-Type", value: "application/json; charset=utf-8" },
          { key: "Cache-Control", value: "public, max-age=3600" },
        ],
      },
      // Tier 1A: public/ 정적 불변 에셋 1년 엣지 캐싱
      {
        source: "/:asset(favicon\\.ico|og-image\\.png|kakao-app-icon\\.png|naver-app-logo-140\\.png)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=604800, s-maxage=31536000, stale-while-revalidate=86400",
          },
        ],
      },
      // Tier 1B: 상세 · 도구 · 약관 HTML (Cloudflare 1년, 변경 시 src/lib/cloudflare-purge.ts 즉시 핀포인트 퍼지)
      {
        source: "/biz/:bNo(\\d{10})",
        missing: HTML_ONLY_MISSING,
        headers: ONE_YEAR_EDGE_HEADERS,
      },
      {
        source: "/compare/:pair",
        missing: HTML_ONLY_MISSING,
        headers: ONE_YEAR_EDGE_HEADERS,
      },
      {
        source: "/form/:templateId",
        missing: HTML_ONLY_MISSING,
        headers: ONE_YEAR_EDGE_HEADERS,
      },
      {
        source: "/stats/market-area/:dongCd",
        missing: HTML_ONLY_MISSING,
        headers: ONE_YEAR_EDGE_HEADERS,
      },
      {
        source: "/:page(bulk-check|compare|extension|partners|terms|privacy)",
        missing: HTML_ONLY_MISSING,
        headers: ONE_YEAR_EDGE_HEADERS,
      },
      // Tier 2: 홈 · 디렉토리 · 목록 · 허브 HTML (Cloudflare 6시간)
      {
        source: "/",
        missing: HTML_ONLY_MISSING,
        headers: SIX_HOUR_EDGE_HEADERS,
      },
      {
        source: "/directory",
        missing: HTML_ONLY_MISSING,
        headers: SIX_HOUR_EDGE_HEADERS,
      },
      {
        source: "/directory/:kind(ranking|region|industry)/:slug",
        missing: HTML_ONLY_MISSING,
        headers: SIX_HOUR_EDGE_HEADERS,
      },
      {
        source: "/directory/combo/:regionSlug/:industrySlug",
        missing: HTML_ONLY_MISSING,
        headers: SIX_HOUR_EDGE_HEADERS,
      },
      {
        source: "/form",
        missing: HTML_ONLY_MISSING,
        headers: SIX_HOUR_EDGE_HEADERS,
      },
      {
        source: "/form/tag/:tag",
        missing: HTML_ONLY_MISSING,
        headers: SIX_HOUR_EDGE_HEADERS,
      },
      {
        source: "/insights",
        missing: HTML_ONLY_MISSING,
        headers: SIX_HOUR_EDGE_HEADERS,
      },
      {
        source: "/stats/market-area",
        missing: HTML_ONLY_MISSING,
        headers: SIX_HOUR_EDGE_HEADERS,
      },
      {
        source: "/stats/:metric(active-rate|distribution|new-biz)",
        missing: HTML_ONLY_MISSING,
        headers: SIX_HOUR_EDGE_HEADERS,
      },
    ];
  },
};

export default nextConfig;
