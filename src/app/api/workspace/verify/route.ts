import { NextRequest, NextResponse } from "next/server";
import { guardApiRequest } from "@/lib/apiBotGuard";
import {
  checkRateLimit,
  getAuthenticatedContractUser,
  getClientIp,
} from "@/lib/sessionAuth";
import { validateBizrNo } from "@/lib/bizValidation";
import { validateProofImageDimensions } from "@/lib/inputGuard";
import { getBusinessByBNo } from "@/lib/db";
import { isInactiveOrBankruptBusiness } from "@/lib/bizStatusHelpers";
import {
  getNtsCompanyStatus,
  validateNtsBusinessAuthenticity,
} from "@/lib/ntsApi";
import { uploadVerificationProofToR2 } from "@/lib/r2";
import {
  checkEmailDomainMatch,
  createVerificationRequest,
  getUserVerificationRequests,
  isBusinessOwner,
} from "@/lib/businessOwnerDb";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

const MAX_PROOF_BYTES = 5 * 1024 * 1024; // 5MB

const ALLOWED_PROOF_MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/avif": "avif",
  "application/pdf": "pdf",
};

function matchesProofMagicBytes(buf: Buffer, mime: string): boolean {
  if (buf.length < 8) return false;
  if (mime === "image/png") {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mime === "image/jpeg" || mime === "image/jpg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === "image/webp") {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  if (mime === "image/avif") {
    return (
      buf.length >= 12 &&
      buf.subarray(4, 8).toString("ascii") === "ftyp"
    );
  }
  if (mime === "application/pdf") {
    return buf.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  return false;
}

interface ParsedVerifyInput {
  bNo: string;
  applicantName: string;
  applicantRole: string;
  applicantPhone: string;
  submittedCeoName: string;
  submittedStartDt: string;
  note: string;
  proofFile: File | null;
}

async function parseVerifyPayload(req: NextRequest): Promise<ParsedVerifyInput> {
  const contentType = (req.headers.get("content-type") || "").toLowerCase();

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    const rawFile = form.get("proofFile");
    const proofFile =
      rawFile instanceof File && rawFile.size > 0 ? rawFile : null;

    return {
      bNo: String(form.get("bNo") || ""),
      applicantName: String(form.get("applicantName") || ""),
      applicantRole: String(form.get("applicantRole") || ""),
      applicantPhone: String(form.get("applicantPhone") || ""),
      submittedCeoName: String(form.get("submittedCeoName") || ""),
      submittedStartDt: String(form.get("submittedStartDt") || ""),
      note: String(form.get("note") || ""),
      proofFile,
    };
  }

  const body = await req.json().catch(() => ({}));
  return {
    bNo: String(body?.bNo || ""),
    applicantName: String(body?.applicantName || ""),
    applicantRole: String(body?.applicantRole || ""),
    applicantPhone: String(body?.applicantPhone || ""),
    submittedCeoName: String(body?.submittedCeoName || ""),
    submittedStartDt: String(body?.submittedStartDt || ""),
    note: String(body?.note || ""),
    proofFile: null,
  };
}

export async function POST(request: NextRequest) {
  const blocked = guardApiRequest(request, {
    bucket: "workspace_verify_req",
    mode: "same-origin",
    maxRequests: 15,
    windowMs: 60_000,
    rateLimitMessage: "인증 신청 요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요.",
  });
  if (blocked) return blocked;

  const user = getAuthenticatedContractUser(request);
  if (!user) {
    return NextResponse.json(
      { error: "로그인이 필요합니다." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const ip = getClientIp(request);
  const strictLimit = checkRateLimit(
    `workspace_verify_strict:${ip}:${user.id}`,
    5,
    10 * 60_000
  );
  if (!strictLimit.allowed) {
    return NextResponse.json(
      {
        error: `기업 공식 인증 신청은 10분에 최대 5회까지 가능합니다. ${strictLimit.retryAfterSec}초 후 다시 시도해 주세요.`,
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(strictLimit.retryAfterSec),
        },
      }
    );
  }

  try {
    const input = await parseVerifyPayload(request);
    const cleanBNo = input.bNo.replace(/[^0-9]/g, "");
    const cleanStartDt = input.submittedStartDt.replace(/[^0-9]/g, "");
    const applicantName = input.applicantName.trim().slice(0, 80);
    const applicantRole = input.applicantRole.trim().slice(0, 80);
    const applicantPhone = input.applicantPhone
      .replace(/[^0-9+\-\s()]/g, "")
      .trim()
      .slice(0, 40);
    const submittedCeoName = input.submittedCeoName.trim().slice(0, 80);
    const note = input.note.trim().slice(0, 500);

    if (cleanBNo.length !== 10 || !validateBizrNo(cleanBNo)) {
      return NextResponse.json(
        { error: "유효하지 않은 사업자등록번호입니다. 10자리 숫자를 정확히 입력해 주세요." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (cleanStartDt.length > 0 && cleanStartDt.length !== 8) {
      return NextResponse.json(
        { error: "개업일자를 입력하실 경우 8자리 숫자(예: 20200101)로 정확히 입력해 주세요." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if ((submittedCeoName && !cleanStartDt) || (!submittedCeoName && cleanStartDt)) {
      return NextResponse.json(
        {
          error:
            "국세청 3중 진위검증을 사용하려면 대표자 성명과 개업일자(8자리)를 함께 입력해 주세요. 둘 다 비워두고 증빙 서류만 첨부하셔도 신청 가능합니다.",
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (!applicantName || !applicantRole || !applicantPhone) {
      return NextResponse.json(
        { error: "신청자 성명, 직책/부서, 연락처를 모두 입력해 주세요." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // 첨부 증빙서류 사전 검증 (5MB 이하, 허용 MIME + 매직바이트 검사)
    let validatedProof: {
      buffer: Buffer;
      mime: string;
      ext: string;
      filename: string;
    } | null = null;

    if (input.proofFile) {
      if (input.proofFile.size > MAX_PROOF_BYTES) {
        return NextResponse.json(
          { error: "증빙 서류 파일 크기는 최대 5MB까지만 업로드할 수 있습니다." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
      const rawMime = (input.proofFile.type || "").toLowerCase().trim();
      const normalizedMime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
      const ext = ALLOWED_PROOF_MIME_EXT[normalizedMime];
      if (!ext) {
        return NextResponse.json(
          { error: "증빙 서류는 PNG, JPEG, WEBP, AVIF 이미지 또는 PDF 파일만 업로드 가능합니다." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const arrayBuf = await input.proofFile.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      if (!matchesProofMagicBytes(buffer, normalizedMime)) {
        return NextResponse.json(
          { error: "업로드된 파일의 실제 형식이 올바르지 않습니다. 정상적인 이미지 또는 PDF 파일을 첨부해 주세요." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const dimCheck = validateProofImageDimensions(buffer, normalizedMime);
      if (!dimCheck.ok) {
        return NextResponse.json(
          { error: dimCheck.reason },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const safeFilename = (input.proofFile.name || `proof.${ext}`)
        .replace(/[^\w.\-가-힣\s()]/g, "_")
        .trim()
        .slice(0, 120);

      validatedProof = {
        buffer,
        mime: normalizedMime,
        ext,
        filename: safeFilename || `proof.${ext}`,
      };
    }

    // 이미 보유 기업인지 또는 심사 대기 건이 있는지 확인
    const [alreadyOwner, existingRequests, biz] = await Promise.all([
      isBusinessOwner(user.id, cleanBNo),
      getUserVerificationRequests(user.id),
      getBusinessByBNo(cleanBNo),
    ]);

    if (alreadyOwner) {
      return NextResponse.json(
        { error: "이미 공식 관리자로 인증이 완료된 기업입니다. 프로필 스튜디오 탭에서 바로 관리하실 수 있습니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const hasPendingSameBiz = existingRequests.some(
      (r) => r.bNo === cleanBNo && r.status === "PENDING"
    );
    if (hasPendingSameBiz) {
      return NextResponse.json(
        { error: "해당 기업에 대해 이미 심사 대기 중인 인증 신청 건이 있습니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // 기업 존재 및 휴·폐업 / 파산 여부 확인
    if (biz) {
      const inactive = isInactiveOrBankruptBusiness(
        biz.bSttCd,
        biz.bStt,
        biz.p_nm
      );
      if (inactive.isClosed || inactive.isSuspended || inactive.isBankruptCeo) {
        const statusMsg = inactive.isClosed
          ? "폐업 처리된 사업자"
          : inactive.isSuspended
            ? "휴업 상태의 사업자"
            : "파산·청산 절차 중인 법인";
        return NextResponse.json(
          {
            error: `${statusMsg}는 공식 기업 관리자 인증을 신청할 수 없습니다.`,
          },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
    } else {
      const liveStatus = await getNtsCompanyStatus(cleanBNo);
      if (!liveStatus || !liveStatus.b_stt_cd) {
        return NextResponse.json(
          { error: "국세청에 등록된 사업자 정보를 찾을 수 없습니다. 사업자등록번호를 다시 확인해 주세요." },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }
      const inactive = isInactiveOrBankruptBusiness(
        liveStatus.b_stt_cd,
        liveStatus.b_stt,
        null
      );
      if (inactive.isClosed || inactive.isSuspended) {
        const statusMsg = inactive.isClosed
          ? "폐업 처리된 사업자"
          : "휴업 상태의 사업자";
        return NextResponse.json(
          {
            error: `${statusMsg}는 공식 기업 관리자 인증을 신청할 수 없습니다.`,
          },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
    }

    // 사내 공식 이메일 도메인 매칭 검사
    const emailMatched = checkEmailDomainMatch(user.email, biz?.homepage);

    // 국세청 3중 실명·사업자 진위 확인 (대표자 성명 + 개업일자 8자리가 모두 입력된 경우 실행)
    const shouldRunNts = Boolean(submittedCeoName && cleanStartDt.length === 8);
    const ntsRes = shouldRunNts
      ? await validateNtsBusinessAuthenticity({
          bNo: cleanBNo,
          startDt: cleanStartDt,
          pNm: submittedCeoName,
        })
      : null;

    if (ntsRes?.status) {
      const ntsInactive = isInactiveOrBankruptBusiness(
        ntsRes.status.b_stt_cd,
        ntsRes.status.b_stt,
        submittedCeoName
      );
      if (ntsInactive.isClosed || ntsInactive.isSuspended || ntsInactive.isBankruptCeo) {
        return NextResponse.json(
          { error: "국세청 실시간 조회 결과 휴·폐업 또는 비정상 상태의 사업자로 확인되어 신청할 수 없습니다." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
    }

    const ntsValidateCode = ntsRes
      ? ntsRes.code || (ntsRes.valid ? "01" : "02")
      : null;

    // 국세청 3중 검증을 입력하지 않은 상태에서 증빙 서류도 사내 도메인 일치도 없는 경우 서류 첨부 안내
    if (!ntsRes && !validatedProof && !emailMatched) {
      return NextResponse.json(
        {
          error:
            "대표자 성명·개업일자를 입력하시거나 사업자등록증·재직증명서 증빙 서류를 첨부해 주세요.",
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // 국세청 3중 검증이 명확히 불일치("02")이고 증빙서류도, 사내 이메일 도메인 일치도 모두 없는 경우 스팸/도용 방지를 위해 보완 안내 반환
    if (ntsRes && !ntsRes.valid && !validatedProof && !emailMatched) {
      return NextResponse.json(
        {
          error:
            "국세청 사업자 진위확인(대표자 성명·개업일자)이 일치하지 않았습니다. 공동대표·지점 등 사유가 있는 경우 사업자등록증 사본 또는 재직증명서를 첨부해 제출해 주세요.",
          ntsValid: false,
          ntsValidateCode,
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // 증빙서류 R2 업로드 (사업자번호 기준 버전 네이밍: 1378651839.webp / _v1 / _v2)
    let proofR2Key: string | null = null;
    let proofFilename: string | null = null;
    if (validatedProof) {
      const uploaded = await uploadVerificationProofToR2(
        cleanBNo,
        validatedProof.buffer,
        validatedProof.mime,
        validatedProof.ext
      );
      proofR2Key = uploaded?.key ?? null;
      proofFilename = uploaded?.filename ?? `${cleanBNo}.${validatedProof.ext}`;
    }

    const created = await createVerificationRequest({
      bNo: cleanBNo,
      userId: user.id,
      userEmail: user.email,
      applicantName,
      applicantRole,
      applicantPhone,
      submittedCeoName,
      submittedStartDt: cleanStartDt,
      ntsValidateCode,
      emailDomainMatched: emailMatched,
      proofR2Key,
      proofFilename,
      note: note || null,
    });

    return NextResponse.json(
      {
        success: true,
        request: created,
        ntsValid: Boolean(ntsRes?.valid),
        ntsValidateCode,
        emailDomainMatched: emailMatched,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("[/api/workspace/verify] Error:", err);
    return NextResponse.json(
      { error: "기업 공식 인증 신청 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
