import { NextRequest, NextResponse } from "next/server";
import { addEditRequest, query } from "@/lib/db";
import { validateBizrNo } from "@/lib/bizValidation";
import { isAdminRequest, sanitizeHttpUrl } from "@/lib/sessionAuth";
import { guardApiRequest } from "@/lib/apiBotGuard";
import { consumeExternalApiBudget } from "@/lib/externalApiBudget";
import { hasMaliciousValueDeep } from "@/lib/inputGuard";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NO_STORE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" };

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ b_no: string }> }
) {
  try {
    const blocked = guardApiRequest(req, {
      bucket: "editreq",
      maxRequests: 10,
      windowMs: 300_000,
      mode: "same-origin",
      rateLimitMessage: "요청 횟수가 너무 많습니다. 잠시 후 다시 시도해 주세요.",
    });
    if (blocked) return blocked;

    if (!isAdminRequest(req)) {
      const globalBudget = consumeExternalApiBudget("api_edit_request_global", {
        maxPerMinute: 12,
        maxPerHour: 80,
      });
      if (!globalBudget.allowed) {
        return NextResponse.json(
          { error: `수정 제안 접수가 일시적으로 집중되었습니다. ${globalBudget.retryAfterSec}초 후 다시 시도해 주세요.` },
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

    const resolvedParams = await params;
    const bNo = resolvedParams?.b_no || "";
    const cleanBNo = bNo.replace(/[^0-9]/g, "");

    if (cleanBNo.length !== 10 || !validateBizrNo(cleanBNo)) {
      return NextResponse.json(
        { error: "올바르지 않은 사업자등록번호 형식입니다." },
        { status: 400 }
      );
    }

    const body = await req.json();
    const {
      requesterType,
      requesterEmail,
      proposedBrandName,
      proposedPhone,
      proposedAddress,
      proposedOtherNote,
      proposedHomepage,
      proposedDescription,
      proposedTimeline,
      proposedBusinessName
    } = body ?? {};

    const cleanType = typeof requesterType === "string" ? requesterType.trim() : "";
    const cleanEmail = typeof requesterEmail === "string" ? requesterEmail.trim() : "";
    const cleanBrand = typeof proposedBrandName === "string" ? proposedBrandName.trim() : "";
    const cleanPhone = typeof proposedPhone === "string" ? proposedPhone.trim().slice(0, 80) : "";
    const cleanAddress = typeof proposedAddress === "string" ? proposedAddress.trim().slice(0, 300) : "";
    const cleanOtherNote = typeof proposedOtherNote === "string" ? proposedOtherNote.trim().slice(0, 1000) : "";
    const cleanBizName = typeof proposedBusinessName === "string" ? proposedBusinessName.trim() : "";
    const cleanDesc = typeof proposedDescription === "string" ? proposedDescription.trim() : "";
    const rawHomepage = typeof proposedHomepage === "string" ? proposedHomepage.trim() : "";

    const extraNotes: string[] = [];
    if (cleanPhone) extraNotes.push(`[대표번호 수정 요청] ${cleanPhone}`);
    if (cleanAddress) extraNotes.push(`[사업장 주소 수정 요청] ${cleanAddress}`);
    if (cleanOtherNote) extraNotes.push(`[오류 제보 사유] ${cleanOtherNote}`);
    const mergedDescription = (
      extraNotes.length > 0
        ? `${extraNotes.join("\n")}${cleanDesc ? `\n\n${cleanDesc}` : ""}`
        : cleanDesc
    ).slice(0, 2000);

    if (!cleanType || !cleanEmail) {
      return NextResponse.json(
        { error: "이메일 및 신청자 구분은 필수 항목입니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (!EMAIL_RE.test(cleanEmail)) {
      return NextResponse.json(
        { error: "올바른 이메일 주소를 입력해 주세요." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (
      cleanType.length > 50 ||
      cleanEmail.length > 254 ||
      cleanBrand.length > 200 ||
      cleanBizName.length > 200 ||
      rawHomepage.length > 500 ||
      cleanDesc.length > 2000
    ) {
      return NextResponse.json(
        { error: "입력 항목의 허용 글자 수를 초과했습니다. (기업 소개 최대 2,000자)" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    let safeHomepage = "";
    if (rawHomepage && rawHomepage !== "-") {
      const candidateUrl = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawHomepage)
        ? rawHomepage
        : `https://${rawHomepage}`;
      const sanitized = sanitizeHttpUrl(candidateUrl);
      if (!sanitized) {
        return NextResponse.json(
          { error: "올바른 홈페이지 URL(http/https)을 입력해 주세요." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
      safeHomepage = sanitized;
    }

    let safeTimeline = Array.isArray(proposedTimeline) ? proposedTimeline.slice(0, 50) : undefined;
    if (safeTimeline && JSON.stringify(safeTimeline).length > 10000) {
      return NextResponse.json(
        { error: "연혁 데이터 용량이 허용 범위를 초과했습니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (
      hasMaliciousValueDeep([
        cleanType,
        cleanEmail,
        cleanBrand,
        cleanPhone,
        cleanAddress,
        cleanOtherNote,
        cleanBizName,
        cleanDesc,
        safeTimeline,
      ])
    ) {
      return NextResponse.json(
        { error: "허용되지 않는 HTML 태그 또는 스크립트 문자열이 포함되어 있습니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // DB 실존 기업 단건 PK 검증 (미등록 임의 사업자번호 오염 차단)
    const existsRes = await query(
      `SELECT 1 FROM public.businesses WHERE b_no = $1 LIMIT 1`,
      [cleanBNo]
    );
    if ((existsRes.rowCount ?? 0) === 0) {
      return NextResponse.json(
        { error: "등록된 기업 정보를 찾을 수 없어 수정 제안을 접수할 수 없습니다." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    // 동일 기업 중복·도배 대기 제안 차단
    const pendingRes = await query(
      `SELECT requester_email FROM public.business_edit_requests WHERE b_no = $1 AND status = 'pending' LIMIT 5`,
      [cleanBNo]
    );
    const emailLower = cleanEmail.toLowerCase();
    if (
      pendingRes.rows.some(
        (r: { requester_email?: string }) =>
          String(r.requester_email || "").trim().toLowerCase() === emailLower
      )
    ) {
      return NextResponse.json(
        { error: "해당 기업에 이미 접수되어 검토 대기 중인 수정 제안이 있습니다." },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }
    if (pendingRes.rows.length >= 3) {
      return NextResponse.json(
        { error: "해당 기업의 수정 제안이 다수 접수되어 검토 중입니다. 처리 완료 후 다시 시도해 주세요." },
        { status: 429, headers: NO_STORE_HEADERS }
      );
    }

    const id = await addEditRequest({
      b_no: cleanBNo,
      requester_type: cleanType,
      requester_email: cleanEmail,
      proposed_brand_name: cleanBrand,
      proposed_homepage: safeHomepage,
      proposed_description: mergedDescription,
      proposed_timeline: safeTimeline,
      proposed_b_nm: cleanBizName
    });

    return NextResponse.json({ success: true, requestId: id }, { headers: NO_STORE_HEADERS });
  } catch (error: unknown) {
    console.error("Failed to insert edit request:", error);
    return NextResponse.json(
      { error: "수정 제안 등록에 실패했습니다. 다시 시도해 주세요." },
      { status: 500 }
    );
  }
}
