import { NextRequest, NextResponse } from "next/server";
import {
  clearAdminSessionCookie,
  clearUserSessionCookie,
  isTrustedAdminOrigin,
} from "@/lib/sessionAuth";

export async function POST(req: NextRequest) {
  if (!isTrustedAdminOrigin(req)) {
    return NextResponse.json(
      { error: "허용되지 않은 출처에서의 로그아웃 요청입니다." },
      { status: 403, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  try {
    const res = NextResponse.json(
      { success: true },
      { headers: { "Cache-Control": "private, no-store" } }
    );
    clearUserSessionCookie(res);
    clearAdminSessionCookie(res);
    return res;
  } catch (error) {
    console.error("Logout error:", error);
    return NextResponse.json(
      { error: "로그아웃 처리 중 에러가 발생했습니다." },
      { status: 500 }
    );
  }
}
