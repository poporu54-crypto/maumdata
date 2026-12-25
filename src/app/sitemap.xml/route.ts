import { NextResponse } from "next/server";
import { buildSitemapIndexXml, getSitemapIndexEntries } from "@/lib/seoFeeds";
import { isCloudflarePurgeConfigured } from "@/lib/cloudflare-purge";

export const revalidate = 86400;

export async function GET() {
  const entries = await getSitemapIndexEntries();
  const xml = buildSitemapIndexXml(entries);
  const vercelCache = isCloudflarePurgeConfigured()
    ? "no-store"
    : "public, s-maxage=86400, stale-while-revalidate=86400";

  return new NextResponse(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
      "Cloudflare-CDN-Cache-Control": "public, s-maxage=86400, stale-while-revalidate=86400",
      "CDN-Cache-Control": "public, s-maxage=86400, stale-while-revalidate=86400",
      "Vercel-CDN-Cache-Control": vercelCache,
    },
  });
}
