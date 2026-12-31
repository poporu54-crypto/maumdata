import { NextRequest, NextResponse } from "next/server";
import { createFeedback, getAllFeedbacks } from "@/lib/db";
import {
  isAdminRequest,
  sanitizeHttpUrl,
} from "@/lib/sessionAuth";
import { guardApiRequest } from "@/lib/apiBotGuard";
import { consumeExternalApiBudget } from "@/lib/externalApiBudget";
import { hasMaliciousValueDeep } from "@/lib/inputGuard";

const ALLOWED_CATEGORIES = new Set(["suggestion", "bug", "data_error", "inquiry"]);
const NO_STORE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" };

// 1. 피드백 제출 (사용자)
export async function POST(req: NextRequest) {
  try {
    const blocked = guardApiRequest(req, {
      bucket: "feedback_submit",
      maxRequests: 10,
      windowMs: 5 * 60 * 1000,
      mode: "same-origin",
      rateLimitMessage: "피드백 접수가 너무 빈번합니다. 잠시 후 다시 시도해 주세요.",
    });
    if (blocked) return blocked;

    if (!isAdminRequest(req)) {
      const globalBudget = consumeExternalApiBudget("api_feedback_global", {
        maxPerMinute: 10,
        maxPerHour: 60,
      });
      if (!globalBudget.allowed) {
        return NextResponse.json(
          { error: `피드백 접수가 일시적으로 집중되었습니다. ${globalBudget.retryAfterSec}초 후 다시 시도해 주세요.` },
          {
            status: 429,
            headers: {
              ...NO_STORE_HEADERS,
              "Retry-After": String(globalBudget.retryAfterSec),
            },
          }
        );
      }
    }

    const body = await req.json().catch(() => ({}));
    const { message, url, userAgent, userId, category } = body;

    if (!message || typeof message !== "string" || message.trim().length < 2) {
      return NextResponse.json(
        { error: "피드백 내용을 2자 이상 입력해주세요." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const trimmedMessage = message.trim().slice(0, 3000);
    const safeUrl = sanitizeHttpUrl(typeof url === "string" ? url : "");
    const safeUserAgent = typeof userAgent === "string" ? userAgent.trim().slice(0, 500) : "";
    const safeUserId = typeof userId === "string" ? userId.trim().slice(0, 200) : "";
    const safeCategory =
      typeof category === "string" && ALLOWED_CATEGORIES.has(category)
        ? category
        : "suggestion";

    if (hasMaliciousValueDeep([trimmedMessage, safeUrl, safeUserId, safeUserAgent])) {
      return NextResponse.json(
        { error: "허용되지 않는 HTML 태그 또는 스크립트 문자열이 포함되어 있습니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const created = await createFeedback({
      message: trimmedMessage,
      url: safeUrl,
      userAgent: safeUserAgent,
      userId: safeUserId,
      category: safeCategory,
    });

    return NextResponse.json(
      {
        success: true,
        message: "소중한 피드백이 성공적으로 접수되었습니다.",
        feedback: created,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Failed to submit feedback:", error);
    return NextResponse.json(
      { error: "피드백 저장 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}

// 2. 피드백 목록 조회 (관리자 전용)
export async function GET(req: NextRequest) {
  try {
    if (!isAdminRequest(req)) {
      return NextResponse.json(
        { error: "관리자 인증에 실패했습니다." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") || "ALL";

    const feedbacks = await getAllFeedbacks(status);
    return NextResponse.json({
      success: true,
      feedbacks,
    });
  } catch (error) {
    console.error("Failed to fetch feedbacks:", error);
    return NextResponse.json(
      { error: "피드백 목록을 불러오지 못했습니다." },
      { status: 500 }
    );
  }
}
