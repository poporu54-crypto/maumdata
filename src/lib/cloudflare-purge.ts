import { after } from "next/server";

const CANONICAL_ORIGIN = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://www.maumdata.com"
).replace(/\/+$/, "");

const CF_API_BASE = "https://api.cloudflare.com/client/v4";
const CHUNK_SIZE = 30; // Cloudflare purge_cache files array limit
const MAX_URLS_PER_CALL = 150;
const DEDUPE_WINDOW_MS = 300;
const REQUEST_TIMEOUT_MS = 4500;
const PURGE_EVERYTHING_TIMEOUT_MS = 8000;

export const CF_SITEMAP_PATHS = [
  "/sitemap.xml",
  "/sitemap/core.xml",
  "/sitemap/directory.xml",
  "/sitemap/forms.xml",
  "/sitemap/companies.xml",
  "/sitemap/companies-2.xml",
  "/sitemap/companies-3.xml",
  "/sitemap/companies-4.xml",
  "/sitemap/companies-5.xml",
  "/sitemap/companies-6.xml",
  "/sitemap/companies-7.xml",
  "/sitemap/companies-8.xml",
  "/sitemap/companies-9.xml",
  "/sitemap/companies-10.xml",
  "/sitemap/companies-11.xml",
  "/sitemap/companies-12.xml",
  "/sitemap/companies-13.xml",
  "/sitemap/companies-14.xml",
  "/sitemap/companies-15.xml",
  "/sitemap/companies-16.xml",
  "/sitemap/companies-17.xml",
  "/sitemap/companies-18.xml",
  "/sitemap/companies-19.xml",
  "/sitemap/companies-20.xml",
  "/sitemap/companies-21.xml",
  "/sitemap/companies-22.xml",
  "/sitemap/companies-23.xml",
  "/sitemap/companies-24.xml",
  "/sitemap/companies-25.xml",
  "/sitemap/companies-26.xml",
  "/sitemap/companies-27.xml",
  "/sitemap/companies-28.xml",
  "/sitemap/companies-29.xml",
  "/sitemap/companies-30.xml",
] as const;

export const CF_RSS_PATHS = ["/rss.xml"] as const;

export const CF_CORE_HUB_PATHS = [
  "/",
  "/directory",
  "/directory/ranking/top-salary",
  "/directory/ranking/hiring-surge",
  "/directory/ranking/top-employers",
  "/directory/ranking/top-revenue",
  "/directory/ranking/top-profit",
  "/directory/ranking/kospi-leaders",
  "/directory/ranking/kosdaq-leaders",
  "/insights",
  "/stats/active-rate",
  "/stats/distribution",
  "/stats/new-biz",
  "/llms.txt",
] as const;

const recentPurgedUrls = new Map<string, number>();

function pruneDedupeMap(now: number): void {
  if (recentPurgedUrls.size <= 300) return;
  for (const [k, ts] of recentPurgedUrls.entries()) {
    if (now - ts > DEDUPE_WINDOW_MS * 10) {
      recentPurgedUrls.delete(k);
    }
  }
}

function getCloudflareCredentials(): { zoneId: string; apiToken: string } | null {
  const zoneId = (process.env.CLOUDFLARE_ZONE_ID || "").trim();
  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
  if (!zoneId || !apiToken || !/^[a-f0-9]{32}$/i.test(zoneId)) {
    return null;
  }
  return { zoneId, apiToken };
}

export function isCloudflarePurgeConfigured(): boolean {
  return getCloudflareCredentials() !== null;
}

export function buildCanonicalPublicUrl(path: string): string {
  const raw = String(path || "/").trim();
  if (raw.startsWith("https://")) return raw;
  const withSlash = raw === "/" ? "/" : `/${raw.replace(/^\/+|\/+$/g, "")}`;
  return `${CANONICAL_ORIGIN}${withSlash}`;
}

export function buildSitemapUrls(): string[] {
  return CF_SITEMAP_PATHS.map((p) => `${CANONICAL_ORIGIN}${p}`);
}

export function buildRssUrls(): string[] {
  return CF_RSS_PATHS.map((p) => `${CANONICAL_ORIGIN}${p}`);
}

export function buildCoreHubUrls(): string[] {
  return CF_CORE_HUB_PATHS.map((p) => `${CANONICAL_ORIGIN}${p}`);
}

export interface PurgePathOptions {
  includeSitemaps?: boolean;
  includeRss?: boolean;
  includeCoreHubs?: boolean;
}

function expandPathsToUrls(paths: string[], options?: PurgePathOptions): string[] {
  const urls: string[] = [];
  for (const p of paths) {
    const clean = String(p || "").trim();
    if (!clean) continue;
    urls.push(buildCanonicalPublicUrl(clean));
  }
  if (options?.includeCoreHubs) {
    urls.push(...buildCoreHubUrls());
  }
  if (options?.includeSitemaps) {
    urls.push(...buildSitemapUrls());
  }
  if (options?.includeRss) {
    urls.push(...buildRssUrls());
  }
  return urls;
}

export async function purgeCloudflareUrls(rawUrls: string[]): Promise<boolean> {
  const creds = getCloudflareCredentials();
  if (!creds) return false;

  const now = Date.now();
  pruneDedupeMap(now);

  const uniqueUrls = Array.from(
    new Set(
      rawUrls
        .map((u) => String(u || "").trim())
        .filter((u) => u.startsWith("https://"))
        .filter((u) => {
          const prev = recentPurgedUrls.get(u);
          if (prev && now - prev < DEDUPE_WINDOW_MS) return false;
          recentPurgedUrls.set(u, now);
          return true;
        })
    )
  ).slice(0, MAX_URLS_PER_CALL);

  if (uniqueUrls.length === 0) return true;

  let allOk = true;
  for (let i = 0; i < uniqueUrls.length; i += CHUNK_SIZE) {
    const chunk = uniqueUrls.slice(i, i + CHUNK_SIZE);
    try {
      const res = await fetch(
        `${CF_API_BASE}/zones/${encodeURIComponent(creds.zoneId)}/purge_cache`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${creds.apiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ files: chunk }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }
      );
      if (!res.ok) {
        allOk = false;
        const txt = await res.text().catch(() => "");
        console.warn(`[CloudflarePurge] HTTP ${res.status}: ${txt.slice(0, 200)}`);
      }
    } catch (err) {
      allOk = false;
      console.warn(
        "[CloudflarePurge] Request error:",
        err instanceof Error ? err.message : err
      );
    }
  }
  return allOk;
}

export function purgeCloudflareUrlsAsync(rawUrls: string[]): void {
  if (!isCloudflarePurgeConfigured()) return;
  if (!rawUrls || rawUrls.length === 0) return;

  const task = () =>
    purgeCloudflareUrls(rawUrls).catch(() => {
      // Non-blocking purge must never interrupt callers
    });

  try {
    after(task);
  } catch {
    void task();
  }
}

export async function purgeCloudflarePaths(
  paths: string[],
  options?: PurgePathOptions
): Promise<boolean> {
  const urls = expandPathsToUrls(paths, options);
  if (urls.length === 0) return true;
  return purgeCloudflareUrls(urls);
}

export function purgeCloudflarePathsAsync(
  paths: string[],
  options?: PurgePathOptions
): void {
  if (!isCloudflarePurgeConfigured()) return;
  const urls = expandPathsToUrls(paths, options);
  if (urls.length === 0) return;
  purgeCloudflareUrlsAsync(urls);
}

export function purgeCloudflareBusinessesAsync(
  bNos: string[],
  options?: PurgePathOptions
): void {
  if (!isCloudflarePurgeConfigured()) return;
  const paths = Array.from(
    new Set(
      (bNos || [])
        .map((b) => String(b || "").replace(/[^0-9]/g, ""))
        .filter((digits) => digits.length === 10)
    )
  ).map((bNo) => `/biz/${bNo}`);

  if (paths.length === 0 && !options?.includeSitemaps && !options?.includeRss && !options?.includeCoreHubs) {
    return;
  }
  purgeCloudflarePathsAsync(paths, options);
}

export async function purgeCloudflareEverything(): Promise<boolean> {
  const creds = getCloudflareCredentials();
  if (!creds) return false;
  try {
    const res = await fetch(
      `${CF_API_BASE}/zones/${encodeURIComponent(creds.zoneId)}/purge_cache`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${creds.apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ purge_everything: true }),
        signal: AbortSignal.timeout(PURGE_EVERYTHING_TIMEOUT_MS),
      }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      console.warn(
        `[CloudflarePurge] purge_everything HTTP ${res.status}: ${txt.slice(0, 200)}`
      );
      return false;
    }
    return true;
  } catch (err) {
    console.warn(
      "[CloudflarePurge] purge_everything error:",
      err instanceof Error ? err.message : err
    );
    return false;
  }
}
