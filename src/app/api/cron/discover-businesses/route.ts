import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest, isTrustedAdminOrigin, safeStringEqual } from "@/lib/sessionAuth";
import { discoverAndStoreNewBusinesses } from "@/lib/newBizDiscoverer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function isCronSecretAuthorized(req: NextRequest): boolean {
  const secret = (process.env.CRON_SECRET || "").trim();
  if (!secret) return false;
  const auth = req.headers.get("authorization") || "";
  return safeStringEqual(auth, `Bearer ${secret}`);
}

async function runDiscoverBusinesses(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const reqCorpLimit = Number(searchParams.get("corpLimit") || "6");
    const reqFtcLimit = Number(searchParams.get("ftcLimit") || "10");

    const corpLimit = Number.isFinite(reqCorpLimit)
      ? Math.min(20, Math.max(0, Math.floor(reqCorpLimit)))
      : 6;
    const ftcLimit = Number.isFinite(reqFtcLimit)
      ? Math.min(30, Math.max(0, Math.floor(reqFtcLimit)))
      : 10;

    const report = await discoverAndStoreNewBusinesses({
      corpLimit,
      ftcLimit,
      timeBudgetMs: 42_000,
      delayMs: 150,
    });

    return NextResponse.json(
      { success: true, report },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("[/api/cron/discover-businesses] Failed:", err);
    return NextResponse.json(
      { success: false, error: "New business discovery cron failed" },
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
  return runDiscoverBusinesses(req);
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
  return runDiscoverBusinesses(req);
}
