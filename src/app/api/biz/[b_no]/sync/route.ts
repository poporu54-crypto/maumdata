import { NextRequest, NextResponse, after } from "next/server";
import { revalidatePath } from "next/cache";
import { getLocalBusiness, syncAndCacheBusinessData } from "@/app/biz/[b_no]/utils/dataLoader";
import { isInvalidBusiness } from "@/lib/db";
import { validateBizrNo } from "@/lib/bizValidation";
import { guardApiRequest } from "@/lib/apiBotGuard";
import { consumeExternalApiBudget } from "@/lib/externalApiBudget";
import { checkRateLimit, isAdminRequest } from "@/lib/sessionAuth";
import { submitBizNosToIndexNow } from "@/lib/indexNow";
import { purgeCloudflarePaths } from "@/lib/cloudflare-purge";

export const dynamic = "force-dynamic";

const SYNC_COOLDOWN_MS = 10 * 60 * 1000; // 10분

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ b_no: string }> }
) {
  let cleanBNo = "";
  try {
    const blocked = guardApiRequest(request, {
      bucket: "biz_sync",
      maxRequests: 10,
      windowMs: 60_000,
      mode: "same-origin",
      rateLimitMessage: "동기화 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.",
    });
    if (blocked) return blocked;

    const resolvedParams = await params;
    const bNo = resolvedParams?.b_no || "";
    cleanBNo = bNo.replace(/[^0-9]/g, "");

    if (cleanBNo.length !== 10 || !validateBizrNo(cleanBNo)) {
      return NextResponse.json(
        { error: "올바르지 않은 사업자등록번호 형식입니다." },
        { status: 400 }
      );
    }

    // 최근 10분 이내에 이미 국세청/공공 API 동기화가 완료된 기업이면 외부 API 재호출 없이 캐시 반환
    // 단, ISR "불러오는 중..." 캐시가 1시간 교착 상태에 갇히지 않도록 revalidatePath는 반드시 실행합니다.
    const existingBiz = await getLocalBusiness(cleanBNo);
    const rawLastSync = existingBiz?.ntsLastSyncAt ?? (existingBiz as any)?.nts_last_sync_at;
    if (existingBiz && rawLastSync) {
      const lastSyncMs = new Date(rawLastSync).getTime();
      if (!Number.isNaN(lastSyncMs) && Date.now() - lastSyncMs < SYNC_COOLDOWN_MS) {
        revalidatePath(`/biz/${cleanBNo}`);
        if (checkRateLimit(`cf_purge_sync:${cleanBNo}`, 1, 60_000).allowed) {
          await purgeCloudflarePaths([`/biz/${cleanBNo}`]);
        }
        return NextResponse.json({
          success: true,
          cached: true,
          isInvalid: false,
          message: "최근 동기화된 최신 기업 정보를 유지합니다.",
          data: {
            b_nm: existingBiz.b_nm,
            b_adr: existingBiz.b_adr,
            b_sector: existingBiz.b_sector
          }
        });
      }
    }

    // DB 미등재 사업자번호 중 이미 미등록으로 확정된 블랙리스트 번호는 외부 API·퍼지 호출 없이 즉시 반환
    if (!existingBiz) {
      const alreadyInvalid = await isInvalidBusiness(cleanBNo);
      if (alreadyInvalid) {
        return NextResponse.json({
          success: true,
          cached: true,
          isInvalid: true,
          message: "국세청에 등록되지 않은 사업자등록번호입니다.",
        });
      }
    }

    // 분산 IP 봇의 국세청·금융위·공정위 공공 API 쿼터 고갈 방어 (전역 슬라이딩 윈도우 상한)
    if (!isAdminRequest(request)) {
      const syncBudget = consumeExternalApiBudget("api_biz_sync_global", {
        maxPerMinute: 30,
        maxPerHour: 400,
      });
      if (!syncBudget.allowed) {
        return NextResponse.json(
          {
            success: false,
            error: `실시간 외부 공공기관 동기화 한도가 일시적으로 초과되었습니다. ${syncBudget.retryAfterSec}초 후 다시 시도해 주세요.`,
          },
          {
            status: 429,
            headers: {
              "Cache-Control": "private, no-store, max-age=0",
              "Retry-After": String(syncBudget.retryAfterSec),
            },
          }
        );
      }
    }

    console.log(`[Async Sync API] Starting sync for business: ${cleanBNo}`);

    // 실시간 API 연동 및 DB 캐시 저장 실행
    const { business, isInvalid } = await syncAndCacheBusinessData(cleanBNo);

    if (isInvalid) {
      revalidatePath(`/biz/${cleanBNo}`);
      await purgeCloudflarePaths([`/biz/${cleanBNo}`]);
      console.log(`[Async Sync API] Invalid business number: ${cleanBNo}`);
      return NextResponse.json({
        success: true,
        isInvalid: true,
        message: "국세청에 등록되지 않은 사업자등록번호입니다."
      });
    }

    if (!business) {
      console.warn(`[Async Sync API] Upstream API timeout/unavailable for ${cleanBNo}`);
      return NextResponse.json(
        {
          success: false,
          error: "공공기관 실시간 응답이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.",
        },
        { status: 503 }
      );
    }

    revalidatePath(`/biz/${cleanBNo}`);
    await purgeCloudflarePaths([`/biz/${cleanBNo}`]);
    console.log(`[Async Sync API] Successfully synced and cached: ${business.b_nm || cleanBNo}`);

    // DB에 없던 신규 실존 기업(유효 상호명 보유)이 최초 등록된 경우 응답 지연 없이 IndexNow 즉시 색인 요청 + 사이트맵/RSS 퍼지
    const validName =
      business?.b_nm &&
      business.b_nm !== "상호 정보 없음" &&
      business.b_nm !== "상호 미등록 사업자" &&
      business.b_nm !== "불러오는 중...";
    if (!existingBiz && validName) {
      after(async () => {
        await Promise.allSettled([
          submitBizNosToIndexNow([cleanBNo], {
            source: "biz_sync_new",
            timeoutMs: 4000,
          }),
          purgeCloudflarePaths([], {
            includeSitemaps: true,
            includeRss: true,
          }),
        ]);
      });
    }

    return NextResponse.json({
      success: true,
      isInvalid: false,
      message: "성공적으로 기업 실시간 정보 동기화가 완료되었습니다.",
      data: {
        b_nm: business?.b_nm,
        b_adr: business?.b_adr,
        b_sector: business?.b_sector
      }
    });

  } catch (error: unknown) {
    console.error(`[Async Sync API] Error during syncing ${cleanBNo || "unknown"}:`, error);
    return NextResponse.json(
      { error: "실시간 정보 동기화 중 서버 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
