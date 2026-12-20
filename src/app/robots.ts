import type { MetadataRoute } from "next";

export const dynamic = "force-static";

const DISALLOWED_PATHS = [
  "/api/",
  "/admin",
  "/login",
  "/workspace",
  "/sign/",
  "/search",
  "/compare?*",
  "/partners?*",
  "/_next/data/",
  "/*?_rsc=*",
];

const AI_SEARCH_BOTS = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "Perplexity-User",
  "Claude-User",
  "Claude-SearchBot",
  "DuckAssistBot",
];

const BLOCKED_BOTS = [
  "Bytespider",
  "PetalBot",
  "Baiduspider",
  "Baiduspider-render",
  "Sogou web spider",
  "YisouSpider",
  "360Spider",
  "AIWebIndex",
  "Amazonbot",
  "SemrushBot",
  "AhrefsBot",
  "MJ12bot",
  "DotBot",
  "BLEXBot",
  "DataForSeoBot",
  "Barkrowler",
  "CCBot",
  "Diffbot",
  "ImagesiftBot",
  "GPTBot",
  "ClaudeBot",
  "Google-Extended",
  "Applebot-Extended",
  "MistralAI-User",
  "PerplexityBot",
  "Meta-ExternalAgent",
  "FacebookBot",
];

function resolveCanonicalSiteUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.maumdata.com")
    .trim()
    .replace(/\/+$/, "");
  try {
    const parsed = new URL(raw);
    if (parsed.hostname === "maumdata.com") {
      parsed.hostname = "www.maumdata.com";
    }
    return parsed.origin;
  } catch {
    return "https://www.maumdata.com";
  }
}

export default function robots(): MetadataRoute.Robots {
  const baseUrl = resolveCanonicalSiteUrl();

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: DISALLOWED_PATHS,
      },
      {
        userAgent: AI_SEARCH_BOTS,
        allow: "/",
        disallow: DISALLOWED_PATHS,
      },
      {
        userAgent: BLOCKED_BOTS,
        disallow: "/",
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
