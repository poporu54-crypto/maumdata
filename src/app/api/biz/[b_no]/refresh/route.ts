import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getNtsCompanyStatus } from "@/lib/ntsApi";
import { getNpsBplcInfoDetailed } from "@/lib/npsApi";
import { getBusinessByBNo, upsertBusiness, query } from "@/lib/db";
import { validateBizrNo } from "@/lib/bizValidation";
import { getCorpBasicOutline } from "@/lib/corpApi";
import { getFtcMailOrderInfo } from "@/lib/ftcApi";
import { isAdminRequest, isTrustedAdminOrigin } from "@/lib/sessionAuth";
import { purgeCloudflarePathsAsync } from "@/lib/cloudflare-purge";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: any }
) {
  try {
    // 개발자 모드 가드 (프로덕션 환경에서는 강제 실시간 갱신 차단, 비프로덕션에서도 관리자 인증 필수)
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { error: "실시간 재검증 API는 오직 개발자 모드(development)에서만 사용 가능합니다." },
        { status: 403 }
      );
    }
    if (!isAdminRequest(request) || !isTrustedAdminOrigin(request)) {
      return NextResponse.json(
        { error: "관리자 인증이 필요합니다." },
        { status: 401 }
      );
    }

    const resolvedParams = await params;
    const bNo = resolvedParams.b_no;
    const cleanBNo = bNo.replace(/[^0-9]/g, "");

    if (cleanBNo.length !== 10 || !validateBizrNo(cleanBNo)) {
      return NextResponse.json(
        { error: "올바르지 않은 사업자등록번호 형식입니다." },
        { status: 400 }
      );
    }

    console.log(`[On-Demand Refresh] Triggered for business: ${cleanBNo}`);

    // 1. 국세청 실시간 상태 조회 (일시적 장애/타임아웃 503 vs 미등록 404 엄격 구분)
    const ntsStatus = await getNtsCompanyStatus(cleanBNo);
    if (!ntsStatus) {
      return NextResponse.json(
        { error: "국세청 API 일시적 장애 또는 응답 지연으로 상태를 확인할 수 없습니다. 잠시 후 다시 시도해 주세요." },
        { status: 503 }
      );
    }
    if (ntsStatus.b_stt_cd === "" || Boolean(ntsStatus.tax_type?.includes("등록되지 않은"))) {
      return NextResponse.json(
        { error: "국세청에 등록되지 않은 사업자등록번호입니다." },
        { status: 404 }
      );
    }

    const cleanNtsMeta = (v: unknown): string | null => {
      const s = String(v ?? "").trim();
      return !s || s === "-" || s === "해당없음" || s === "없음" ? null : s;
    };
    const rbfTaxType = cleanNtsMeta(ntsStatus.rbf_tax_type);
    const taxTypeChangeDt = cleanNtsMeta(ntsStatus.tax_type_change_dt);
    const ntsCloseDate = cleanNtsMeta(ntsStatus.end_dt);

    // 2. 기존 로컬 DB 정보 확인
    let dbBiz = await getBusinessByBNo(cleanBNo);
    let fetchedOutline = null;
    
    // 만약 로컬 DB에 아직 없는 기업인 경우, 기본 수집을 실행하여 기초 정보를 마련한다.
    if (!dbBiz) {
      console.log(`[On-Demand Refresh] Business ${cleanBNo} not in DB. Fetching public info first.`);
      const basicInfo = await getCorpBasicOutline(cleanBNo, undefined);
      fetchedOutline = basicInfo;
      const ftcInfo = await getFtcMailOrderInfo(cleanBNo);
      
      const newBiz: any = {
        b_no: cleanBNo,
        b_nm: basicInfo?.corpNm || ftcInfo?.cmpNm || "상호 정보 없음",
        p_nm: basicInfo?.enpRprFnm || ftcInfo?.rprsNm || "-",
        start_dt: basicInfo?.enpEstbDt || ftcInfo?.rcptDt || "-",
        b_adr: basicInfo?.enpBsadr || ftcInfo?.repAddr || "주소 정보 없음 (공시 비대상)",
        b_sector: basicInfo?.enpIndyNm || (ftcInfo ? "전자상거래 소매업 (통신판매업)" : "미등록 업종"),
        b_type: basicInfo?.enpEntprScaleNm || (ftcInfo ? "소상공인 (통신판매업자)" : "소상공인/개인사업자"),
        corp_no: basicInfo?.crno || "",
        description: basicInfo?.corpNm 
          ? `${basicInfo.corpNm}은(는) 금융위원회 공시 정보가 등록된 기업입니다.`
          : `국세청 실시간 계속사업자 상태가 검증되었으나 상호명이 등록되지 않은 개인 사업자등록번호(${cleanBNo})입니다.`,
        credit_rating: "-",
        industry_rank: "-",
        is_sme: basicInfo?.enpEntprScaleNm || "소상공인",
        listing_status: basicInfo?.enpEntprScaleNm?.includes("대기업") ? "코스피 상장" : "비상장",
        homepage: basicInfo?.enpHpaddr || ftcInfo?.wbsitAddr || "-",
        main_biz: basicInfo?.enpMainBizNm || basicInfo?.enpIndyNm || "-",
        is_audited: false,
        bStt: ntsStatus.b_stt || "계속사업자",
        bSttCd: ntsStatus.b_stt_cd || "01",
        closeDate: ntsStatus.end_dt || ftcInfo?.closeDate || "",
        taxType: ntsStatus.tax_type,
        taxTypeCd: ntsStatus.tax_type_cd,
        auditorName: basicInfo?.auditorName ?? null,
        auditOpinion: basicInfo?.auditOpinion ?? null,
        mainBank: basicInfo?.mainBank ?? null,
        fscAvgSalary: basicInfo?.fscAvgSalary ?? null,
        fscAvgTenure: basicInfo?.fscAvgTenure ?? null,
        rbfTaxType,
        taxTypeChangeDt,
        ntsCloseDate,
        ntsLastSyncAt: new Date(),
        npsLastSyncAt: null,
        history: [],
        historyTimeline: []
      };
      
      await upsertBusiness(newBiz);
      dbBiz = await getBusinessByBNo(cleanBNo);
    }

    if (!dbBiz) {
      return NextResponse.json(
        { error: "기업 데이터를 생성하거나 로드하는 데 실패했습니다." },
        { status: 500 }
      );
    }

    // 3. 국민연금공단 고용 정보 + (법인인 경우) 금융위 거버넌스·공시 지표 실시간 조회
    let npsSbscrbNmps = dbBiz.npsSbscrbNmps || 0;
    let newAcqsNmps = dbBiz.newAcqsNmps || 0;
    let lossSbscrbNmps = dbBiz.lossSbscrbNmps || 0;
    let npsLinked = dbBiz.npsLinked || false;
    let npsSyncSucceeded = false;

    const rawCrno = (dbBiz.crno || dbBiz.corp_no || "").replace(/[^0-9]/g, "");
    const shouldFetchOutline =
      !fetchedOutline && rawCrno.length === 13 && !/^0+$/.test(rawCrno);

    const [npsRes, refreshedOutline] = await Promise.all([
      dbBiz.b_nm && dbBiz.b_nm !== "상호 정보 없음"
        ? getNpsBplcInfoDetailed(cleanBNo, dbBiz.b_nm)
        : Promise.resolve({ ok: false, data: null }),
      shouldFetchOutline
        ? getCorpBasicOutline(cleanBNo, rawCrno)
        : Promise.resolve(fetchedOutline),
    ]);

    npsSyncSucceeded = npsRes.ok;
    const npsInfo = npsRes.data;
    if (npsInfo && npsInfo.npsSbscrbNmps > 0) {
      npsSbscrbNmps = npsInfo.npsSbscrbNmps;
      newAcqsNmps = npsInfo.newAcqsNmps || 0;
      lossSbscrbNmps = npsInfo.lossSbscrbNmps || 0;
      npsLinked = true;
    }

    // 4. Neon DB 업데이트 수행 (폐업·휴업 시 b_stt, b_stt_cd, close_date + 8개 확장 컬럼 정확 반영)
    const resolvedBStt = ntsStatus.b_stt || dbBiz.bStt || "계속사업자";
    const resolvedBSttCd = ntsStatus.b_stt_cd || dbBiz.bSttCd || "01";
    const resolvedCloseDate = ntsStatus.end_dt || dbBiz.closeDate || "";
    const bTypeAdjusted =
      resolvedBSttCd === "03"
        ? "폐업자"
        : resolvedBSttCd === "02"
          ? "휴업자"
          : dbBiz.b_type;
    
    await query(
      `UPDATE businesses 
       SET b_stt = $1,
           b_stt_cd = $2,
           close_date = COALESCE(NULLIF($3, ''), close_date),
           tax_type = $4, 
           tax_type_cd = $5, 
           b_type = $6,
           nps_sbscrb_nmps = $7, 
           new_acqs_nmps = $8, 
           loss_sbscrb_nmps = $9, 
           nps_linked = $10, 
           nts_last_sync_at = CURRENT_TIMESTAMP, 
           nps_last_sync_at = CASE WHEN $11 THEN CURRENT_TIMESTAMP ELSE nps_last_sync_at END,
           rbf_tax_type = COALESCE($13, rbf_tax_type),
           tax_type_change_dt = COALESCE($14, tax_type_change_dt),
           nts_close_date = COALESCE($15, nts_close_date),
           auditor_name = COALESCE($16, auditor_name),
           audit_opinion = COALESCE($17, audit_opinion),
           main_bank = COALESCE($18, main_bank),
           fsc_avg_salary = COALESCE($19, fsc_avg_salary),
           fsc_avg_tenure = COALESCE($20, fsc_avg_tenure)
       WHERE b_no = $12`,
      [
        resolvedBStt,
        resolvedBSttCd,
        resolvedCloseDate,
        ntsStatus.tax_type,
        ntsStatus.tax_type_cd,
        bTypeAdjusted,
        npsSbscrbNmps,
        newAcqsNmps,
        lossSbscrbNmps,
        npsLinked,
        npsSyncSucceeded,
        cleanBNo,
        rbfTaxType,
        taxTypeChangeDt,
        ntsCloseDate,
        refreshedOutline?.auditorName ?? null,
        refreshedOutline?.auditOpinion ?? null,
        refreshedOutline?.mainBank ?? null,
        refreshedOutline?.fscAvgSalary ?? null,
        refreshedOutline?.fscAvgTenure ?? null,
      ]
    );

    // 연도별 이력 테이블의 최신 연도 종업원 수도 업데이트
    if (dbBiz.history && dbBiz.history.length > 0 && npsSbscrbNmps > 0) {
      const latestYear = dbBiz.history[dbBiz.history.length - 1].year;
      await query(
        `UPDATE business_history 
         SET employees = $1 
         WHERE b_no = $2 AND year = $3`,
        [npsSbscrbNmps, cleanBNo, latestYear]
      );
    }

    revalidatePath(`/biz/${cleanBNo}`);
    purgeCloudflarePathsAsync([`/biz/${cleanBNo}`]);

    // 5. 최신 갱신 결과를 포함하여 로컬 DB 데이터 재조회 및 응답
    const updatedBiz = await getBusinessByBNo(cleanBNo);

    return NextResponse.json({
      success: true,
      message: "국세청 및 국민연금 실시간 지표 갱신이 완료되었습니다.",
      data: {
        b_stt: ntsStatus.b_stt,
        b_stt_cd: ntsStatus.b_stt_cd,
        tax_type: ntsStatus.tax_type,
        tax_type_cd: ntsStatus.tax_type_cd,
        npsSbscrbNmps: updatedBiz?.npsSbscrbNmps || 0,
        newAcqsNmps: updatedBiz?.newAcqsNmps || 0,
        lossSbscrbNmps: updatedBiz?.lossSbscrbNmps || 0,
        npsLinked: updatedBiz?.npsLinked || false,
        ntsLastSyncAt: updatedBiz?.ntsLastSyncAt,
        npsLastSyncAt: updatedBiz?.npsLastSyncAt
      }
    });

  } catch (error: unknown) {
    console.error(`[On-Demand Refresh] Error:`, error);
    return NextResponse.json(
      { error: "실시간 정보 갱신 중 서버 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
