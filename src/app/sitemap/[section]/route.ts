import { NextResponse } from "next/server";
import {
  buildUrlsetXml,
  getCompanySitemapShardEntries,
  getCoreSitemapEntries,
  getDirectorySitemapEntries,
  getFormsSitemapEntries,
} from "@/lib/seoFeeds";
import { isCloudflarePurgeConfigured } from "@/lib/cloudflare-purge";

export const revalidate = 86400;
export const dynamicParams = true;

export function generateStaticParams() {
  return [
    { section: "core.xml" },
    { section: "directory.xml" },
    { section: "forms.xml" },
    { section: "companies.xml" },
  ];
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ section: string }> }
) {
  const { section } = await params;

  let entries;
  if (section === "core.xml") {
    entries = await getCoreSitemapEntries();
  } else if (section === "directory.xml") {
    entries = await getDirectorySitemapEntries();
  } else if (section === "forms.xml") {
    entries = await getFormsSitemapEntries();
  } else if (section === "companies.xml") {
    entries = await getCompanySitemapShardEntries(1);
  } else {
    const shardMatch = /^companies-([2-9]|[12]\d|30)\.xml$/.exec(section);
    if (!shardMatch) {
      return new NextResponse("Not Found", { status: 404 });
    }
    const shardIndex = Number(shardMatch[1]);
    entries = await getCompanySitemapShardEntries(shardIndex);
    if (!entries || entries.length === 0) {
      return new NextResponse("Not Found", { status: 404 });
    }
  }

  const xml = buildUrlsetXml(entries);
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
