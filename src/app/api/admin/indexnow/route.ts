import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest, isTrustedAdminOrigin, safeStringEqual } from "@/lib/sessionAuth";
import { query } from "@/lib/db";
import {
  INDEXNOW_HOST,
  INDEXNOW_KEY_LOCATION,
  collectCoreAndRecentIndexNowUrls,
  submitUrlsToIndexNow,
} from "@/lib/indexNow";

export const dynamic = "force-dynamic";

function isAuthorized(req: NextRequest): boolean {
  if (isAdminRequest(req) && isTrustedAdminOrigin(req)) return true;
  const secret = (process.env.CRON_SECRET || "").trim();
  if (!secret) return false;
  const auth = req.headers.get("authorization") || "";
  return safeStringEqual(auth, `Bearer ${secret}`);
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  try {
    const res = await query(
      `SELECT value, updated_at FROM public.system_settings WHERE key = 'indexnow_last_submit_v1' LIMIT 1`
    );
    return NextResponse.json(
      {
        success: true,
        host: INDEXNOW_HOST,
        keyLocation: INDEXNOW_KEY_LOCATION,
        lastSubmit: res.rows[0]?.value ?? null,
        updatedAt: res.rows[0]?.updated_at ?? null,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch {
    return NextResponse.json(
      { success: false, error: "IndexNow 상태 조회에 실패했습니다." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const mode = typeof body?.mode === "string" ? body.mode : "urls";
    let targetUrls: string[] = [];

    if (mode === "core") {
      const recentLimit = Number(body?.recentBizLimit ?? 50);
      targetUrls = await collectCoreAndRecentIndexNowUrls(
        Number.isFinite(recentLimit) ? recentLimit : 50
      );
    } else if (Array.isArray(body?.urls)) {
      targetUrls = body.urls.map((u: unknown) => String(u || "")).slice(0, 500);
    }

    if (targetUrls.length === 0) {
      return NextResponse.json(
        { error: "제출할 유효한 URL 목록이 없습니다." },
        { status: 400, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const result = await submitUrlsToIndexNow(targetUrls, {
      source: mode === "core" ? "admin_core_push" : "admin_manual_push",
      force: true,
      timeoutMs: 8000,
    });

    return NextResponse.json(
      {
        success: result.ok,
        host: INDEXNOW_HOST,
        keyLocation: INDEXNOW_KEY_LOCATION,
        result,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("[/api/admin/indexnow] Failed:", err);
    return NextResponse.json(
      { success: false, error: "IndexNow 제출 처리 중 오류가 발생했습니다." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
