import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { guardApiRequest } from "@/lib/apiBotGuard";
import { purgeCloudflarePathsAsync } from "@/lib/cloudflare-purge";
import { getAuthenticatedContractUser, isAdminRequest } from "@/lib/sessionAuth";
import { validateBizrNo } from "@/lib/bizValidation";
import { getBusinessByBNo } from "@/lib/db";
import {
  getBusinessCustomProfile,
  isBusinessOwner,
  normalizeCoverTheme,
  normalizeHiringStatus,
  sanitizeExternalHttpUrl,
  sanitizeLogoDataUrl,
  upsertBusinessCustomProfile,
} from "@/lib/businessOwnerDb";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

interface RouteParams {
  params: Promise<{ b_no: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const blocked = guardApiRequest(request, {
    bucket: "workspace_company_get",
    mode: "same-origin",
    maxRequests: 60,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  const admin = isAdminRequest(request);
  const user = getAuthenticatedContractUser(request);
  if (!admin && !user) {
    return NextResponse.json(
      { error: "로그인이 필요합니다." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const { b_no } = await params;
  const cleanBNo = String(b_no || "").replace(/[^0-9]/g, "");
  if (cleanBNo.length !== 10 || !validateBizrNo(cleanBNo)) {
    return NextResponse.json(
      { error: "유효하지 않은 사업자등록번호입니다." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    if (!admin) {
      const owner = await isBusinessOwner(user!.id, cleanBNo);
      if (!owner) {
        return NextResponse.json(
          { error: "해당 기업의 공식 관리자 권한이 없습니다." },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
    }

    const [biz, profile] = await Promise.all([
      getBusinessByBNo(cleanBNo),
      getBusinessCustomProfile(cleanBNo),
    ]);

    if (!biz && !profile) {
      return NextResponse.json(
        { error: "해당 기업 정보를 찾을 수 없습니다." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        success: true,
        official: biz
          ? {
              bNo: biz.b_no,
              companyName: biz.b_nm,
              ceoName: biz.p_nm,
              startDt: biz.start_dt,
              address: biz.b_adr,
              sector: biz.b_sector,
              bizType: biz.b_type,
              bStt: biz.bStt,
              bSttCd: biz.bSttCd,
              homepage: biz.homepage,
              telNo: biz.telNo || biz.enpTlno,
              listingStatus: biz.listing_status,
              hasFinancialHistory: Array.isArray(biz.history) && biz.history.length > 0,
              hasValuation: Boolean(biz.marketCap || biz.stockCode),
            }
          : {
              bNo: cleanBNo,
              companyName: cleanBNo,
              ceoName: "",
              startDt: "",
              address: "",
              sector: "",
              bizType: "",
              bStt: "",
              bSttCd: "",
              homepage: "",
              telNo: "",
              listingStatus: "",
              hasFinancialHistory: false,
              hasValuation: false,
            },
        profile: profile || {
          bNo: cleanBNo,
          isOfficialVerified: true,
          tagline: null,
          customIntro: null,
          logoDataUrl: null,
          coverTheme: "executive-navy",
          cultureTags: [],
          officialPhone: biz?.telNo || biz?.enpTlno || null,
          officialWebsite: biz?.homepage || null,
          hiringStatus: "NONE",
          hiringHeadline: null,
          hiringUrl: null,
          hideSalary: false,
          hideFinancials: false,
          hideValuation: false,
          updatedBy: null,
          updatedAt: null,
        },
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("[/api/workspace/company/[b_no] GET] Error:", err);
    return NextResponse.json(
      { error: "기업 프로필 정보를 불러오는 중 오류가 발생했습니다." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PUT(request: NextRequest, { params }: RouteParams) {
  const blocked = guardApiRequest(request, {
    bucket: "workspace_company_put",
    mode: "same-origin",
    maxRequests: 25,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  const admin = isAdminRequest(request);
  const user = getAuthenticatedContractUser(request);
  if (!admin && !user) {
    return NextResponse.json(
      { error: "로그인이 필요합니다." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const { b_no } = await params;
  const cleanBNo = String(b_no || "").replace(/[^0-9]/g, "");
  if (cleanBNo.length !== 10 || !validateBizrNo(cleanBNo)) {
    return NextResponse.json(
      { error: "유효하지 않은 사업자등록번호입니다." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    if (!admin) {
      const owner = await isBusinessOwner(user!.id, cleanBNo);
      if (!owner) {
        return NextResponse.json(
          { error: "해당 기업의 공식 관리자 권한이 없습니다." },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "올바른 JSON 요청 본문이 필요합니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // 로고 검증: 비어 있지 않은 문자열이 들어왔는데 화이트리스트에 맞지 않으면 거부
    const rawLogo =
      typeof body.logoDataUrl === "string" ? body.logoDataUrl.trim() : "";
    let logoDataUrl: string | null = null;
    if (rawLogo) {
      logoDataUrl = sanitizeLogoDataUrl(rawLogo);
      if (!logoDataUrl) {
        return NextResponse.json(
          { error: "로고 이미지는 250KB 이하의 PNG, JPEG, WEBP 형식만 지원합니다." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
    }

    // 공식 홈페이지 URL 검증
    const rawWebsite =
      typeof body.officialWebsite === "string" ? body.officialWebsite.trim() : "";
    let officialWebsite: string | null = null;
    if (rawWebsite) {
      officialWebsite = sanitizeExternalHttpUrl(rawWebsite, 240);
      if (!officialWebsite) {
        return NextResponse.json(
          { error: "공식 홈페이지 URL 형식이 올바르지 않습니다. (예: https://company.co.kr)" },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
    }

    // 채용 URL 검증
    const rawHiringUrl =
      typeof body.hiringUrl === "string" ? body.hiringUrl.trim() : "";
    let hiringUrl: string | null = null;
    if (rawHiringUrl) {
      hiringUrl = sanitizeExternalHttpUrl(rawHiringUrl, 300);
      if (!hiringUrl) {
        return NextResponse.json(
          { error: "채용 페이지 URL 형식이 올바르지 않습니다." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
    }

    const cultureTags: string[] = Array.isArray(body.cultureTags)
      ? Array.from(
          new Set<string>(
            (body.cultureTags as unknown[])
              .map((t: unknown) => String(t ?? "").trim().slice(0, 24))
              .filter(Boolean)
          )
        ).slice(0, 8)
      : [];

    const officialPhone =
      typeof body.officialPhone === "string" && body.officialPhone.trim()
        ? body.officialPhone
            .replace(/[^0-9+\-\s()]/g, "")
            .trim()
            .slice(0, 40) || null
        : null;

    const tagline =
      typeof body.tagline === "string" && body.tagline.trim()
        ? body.tagline.trim().slice(0, 120)
        : null;

    const customIntro =
      typeof body.customIntro === "string" && body.customIntro.trim()
        ? body.customIntro.trim().slice(0, 2000)
        : null;

    const hiringHeadline =
      typeof body.hiringHeadline === "string" && body.hiringHeadline.trim()
        ? body.hiringHeadline.trim().slice(0, 140)
        : null;

    const saved = await upsertBusinessCustomProfile(
      cleanBNo,
      user?.id || "admin",
      {
        tagline,
        customIntro,
        logoDataUrl,
        coverTheme: normalizeCoverTheme(body.coverTheme),
        cultureTags,
        officialPhone,
        officialWebsite,
        hiringStatus: normalizeHiringStatus(body.hiringStatus),
        hiringHeadline,
        hiringUrl,
        hideSalary: Boolean(body.hideSalary),
        hideFinancials: Boolean(body.hideFinancials),
        hideValuation: Boolean(body.hideValuation),
      }
    );

    revalidatePath(`/biz/${cleanBNo}`);
    revalidatePath("/workspace");
    purgeCloudflarePathsAsync([`/biz/${cleanBNo}`]);

    return NextResponse.json(
      { success: true, profile: saved },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("[/api/workspace/company/[b_no] PUT] Error:", err);
    return NextResponse.json(
      { error: "기업 프로필 저장 중 오류가 발생했습니다." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
