import { NextResponse } from "next/server";
import { buildRssXml, getRssFeedItems } from "@/lib/seoFeeds";
import { isCloudflarePurgeConfigured } from "@/lib/cloudflare-purge";

export const revalidate = 3600;

export async function GET() {
  const items = await getRssFeedItems();
  const xml = buildRssXml(items);
  const vercelCache = isCloudflarePurgeConfigured()
    ? "no-store"
    : "public, s-maxage=3600, stale-while-revalidate=86400";

  return new NextResponse(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      "Cloudflare-CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      "CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      "Vercel-CDN-Cache-Control": vercelCache,
    },
  });
}
