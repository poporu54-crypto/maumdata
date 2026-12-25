import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest, isTrustedAdminOrigin, safeStringEqual } from "@/lib/sessionAuth";
import { runSafeTier1EnrichmentBatch } from "@/lib/tier1Enricher";
import { syncAllListedStocksAndMarketCaps, type StockSyncReport } from "@/lib/stockApi";
import { purgeCloudflarePaths } from "@/lib/cloudflare-purge";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function isCronSecretAuthorized(req: NextRequest): boolean {
  const secret = (process.env.CRON_SECRET || "").trim();
  if (!secret) return false;
  const auth = req.headers.get("authorization") || "";
  return safeStringEqual(auth, `Bearer ${secret}`);
}

async function runTier1Enrichment(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const requestedLimit = Number(searchParams.get("limit") || "12");
    const safeLimit = Number.isFinite(requestedLimit)
      ? Math.min(25, Math.max(1, Math.floor(requestedLimit)))
      : 12;
    // HTTP 크론은 60초 타임아웃 보호를 위해 기본 스냅샷 전체 재빌드를 생략(개별 허브 6시간 SWR이 자동 갱신)
    const refreshSnapshots = searchParams.get("snapshots") === "1";
    const skipStock = searchParams.get("skipStock") === "1";
    const cronStartedMs = Date.now();

    const report = await runSafeTier1EnrichmentBatch({
      limit: safeLimit,
      delayMs: 250,
      timeBudgetMs: skipStock ? 45_000 : 38_000,
      refreshSnapshots,
      pruneViewLogs: true,
      pruneBatchSize: 5000,
    });

    let stockSync: StockSyncReport | { skipped: true; reason: string } | { error: string } = {
      skipped: true,
      reason: "skipStock=1",
    };

    if (!skipStock) {
      const remainingMs = 55_000 - (Date.now() - cronStartedMs);
      if (remainingMs >= 6_000) {
        stockSync = await syncAllListedStocksAndMarketCaps().catch((err) => {
          console.error("[/api/cron/enrich-tier1] Stock sync failed:", err);
          return { error: "Stock sync failed" };
        });
        if (
          stockSync &&
          "pricesUpdated" in stockSync &&
          (stockSync.pricesUpdated > 0 || stockSync.codesUpdated > 0)
        ) {
          await purgeCloudflarePaths([
            "/",
            "/directory",
            "/directory/ranking/kospi-leaders",
            "/directory/ranking/kosdaq-leaders",
          ]).catch(() => {});
        }
      } else {
        stockSync = { skipped: true, reason: "insufficient remaining time budget" };
      }
    }

    return NextResponse.json(
      { success: true, report, stockSync },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("[/api/cron/enrich-tier1] Failed:", err);
    return NextResponse.json(
      { success: false, error: "Tier-1 enrichment cron failed" },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}

export async function GET(req: NextRequest) {
  // GET 크론은 오직 CRON_SECRET Bearer 인증만 허용 (SameSite=Lax 관리자 쿠키 CSRF 차단)
  if (!isCronSecretAuthorized(req)) {
    return NextResponse.json(
      { error: "Unauthorized cron execution" },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }
  return runTier1Enrichment(req);
}

export async function POST(req: NextRequest) {
  const authorized =
    isCronSecretAuthorized(req) || (isAdminRequest(req) && isTrustedAdminOrigin(req));
  if (!authorized) {
    return NextResponse.json(
      { error: "Unauthorized cron execution" },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }
  return runTier1Enrichment(req);
}
