import fs from "fs";
import path from "path";
import {
  buildCoreHubUrls,
  buildRssUrls,
  buildSitemapUrls,
  isCloudflarePurgeConfigured,
  purgeCloudflareEverything,
  purgeCloudflarePaths,
  purgeCloudflareUrls,
} from "../src/lib/cloudflare-purge";

function loadEnvLocal() {
  const root = process.cwd();
  for (const name of [".env.local", ".env"]) {
    const full = path.join(root, name);
    if (!fs.existsSync(full)) continue;
    for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
      if (/^\s*#/.test(line)) continue;
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
      }
    }
  }
}

async function main() {
  loadEnvLocal();
  const args = process.argv.slice(2);
  if (!isCloudflarePurgeConfigured()) {
    console.error("Missing CLOUDFLARE_ZONE_ID or CLOUDFLARE_API_TOKEN in environment.");
    process.exit(1);
  }

  if (args.includes("--everything")) {
    const ok = await purgeCloudflareEverything();
    console.log(JSON.stringify({ mode: "everything", ok }));
    process.exit(ok ? 0 : 1);
  }

  const pathsArg = args.find((a) => a.startsWith("--paths="));
  const includeSitemaps = args.includes("--sitemaps");
  const includeHubs = args.includes("--hubs");

  if (!pathsArg && !includeSitemaps && !includeHubs) {
    console.log(
      "Usage: npm run cf:purge -- --sitemaps | --hubs | --everything | --paths=/biz/1248100998,/form/contract [--sitemaps] [--hubs]"
    );
    process.exit(0);
  }

  if (pathsArg) {
    const rawPaths = pathsArg
      .slice("--paths=".length)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const ok = await purgeCloudflarePaths(rawPaths, {
      includeSitemaps,
      includeRss: includeSitemaps,
      includeCoreHubs: includeHubs,
    });
    console.log(
      JSON.stringify({
        mode: "paths",
        count: rawPaths.length,
        sitemaps: includeSitemaps,
        hubs: includeHubs,
        ok,
      })
    );
    process.exit(ok ? 0 : 1);
  }

  const urls: string[] = [];
  const parts: string[] = [];
  if (includeSitemaps) {
    urls.push(...buildSitemapUrls(), ...buildRssUrls());
    parts.push("sitemaps+rss");
  }
  if (includeHubs) {
    urls.push(...buildCoreHubUrls());
    parts.push("hubs");
  }
  const uniqueCount = new Set(urls).size;
  const ok = await purgeCloudflareUrls(urls);
  console.log(JSON.stringify({ mode: parts.join("+"), count: uniqueCount, ok }));
  process.exit(ok ? 0 : 1);
}

main().catch((err) => {
  console.error("cf:purge failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
