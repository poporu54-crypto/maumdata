import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest, isTrustedAdminOrigin, safeStringEqual } from "@/lib/sessionAuth";
import {
  buildCoreHubUrls,
  buildRssUrls,
  buildSitemapUrls,
  isCloudflarePurgeConfigured,
  purgeCloudflareEverything,
  purgeCloudflarePaths,
  purgeCloudflareUrls,
} from "@/lib/cloudflare-purge";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

function isAuthorized(req: NextRequest): boolean {
  if (isAdminRequest(req) && isTrustedAdminOrigin(req)) return true;
  const secret = (process.env.CRON_SECRET || "").trim();
  if (!secret) return false;
  const auth = req.headers.get("authorization") || "";
  return safeStringEqual(auth, `Bearer ${secret}`);
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  if (!isCloudflarePurgeConfigured()) {
    return NextResponse.json(
      { success: false, skipped: true, error: "Cloudflare purge env vars are not configured." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const mode = typeof body?.mode === "string" ? body.mode.trim().toLowerCase() : "paths";

    if (mode === "everything") {
      const ok = await purgeCloudflareEverything();
      return NextResponse.json(
        { success: ok, mode: "everything", ok },
        { status: ok ? 200 : 502, headers: NO_STORE_HEADERS }
      );
    }

    if (mode === "sitemaps") {
      const urls = [...buildSitemapUrls(), ...buildRssUrls()];
      const ok = await purgeCloudflareUrls(urls);
      return NextResponse.json(
        { success: ok, mode: "sitemaps", count: urls.length, ok },
        { status: ok ? 200 : 502, headers: NO_STORE_HEADERS }
      );
    }

    if (mode === "hubs") {
      const urls = buildCoreHubUrls();
      const ok = await purgeCloudflareUrls(urls);
      return NextResponse.json(
        { success: ok, mode: "hubs", count: urls.length, ok },
        { status: ok ? 200 : 502, headers: NO_STORE_HEADERS }
      );
    }

    if (mode === "paths") {
      const rawPaths: string[] = Array.isArray(body?.paths)
        ? body.paths.map((p: unknown) => String(p ?? "").trim()).filter(Boolean).slice(0, 120)
        : [];
      const includeSitemaps = Boolean(body?.includeSitemaps);
      const includeRss = Boolean(body?.includeRss);
      const includeCoreHubs = Boolean(body?.includeCoreHubs);

      if (rawPaths.length === 0 && !includeSitemaps && !includeRss && !includeCoreHubs) {
        return NextResponse.json(
          { error: "퍼지할 paths 또는 includeSitemaps/includeCoreHubs 옵션을 지정해 주세요." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const ok = await purgeCloudflarePaths(rawPaths, {
        includeSitemaps,
        includeRss,
        includeCoreHubs,
      });
      return NextResponse.json(
        {
          success: ok,
          mode: "paths",
          count: rawPaths.length,
          includeSitemaps,
          includeRss,
          includeCoreHubs,
          ok,
        },
        { status: ok ? 200 : 502, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { error: "유효하지 않은 mode 값입니다. (sitemaps | hubs | paths | everything)" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("[/api/admin/cloudflare-purge] Failed:", err);
    return NextResponse.json(
      { success: false, error: "Cloudflare 캐시 퍼지 중 오류가 발생했습니다." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
