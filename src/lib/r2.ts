import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

/**
 * Cloudflare R2 S3 호환 클라이언트 인스턴스 팩토리
 */
export function getR2Client(): S3Client | null {
  const accountId = (process.env.R2_ACCOUNT_ID || "").trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || "").trim();

  if (!accountId || !accessKeyId || !secretAccessKey) {
    return null;
  }

  return new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
}

/**
 * 계약서 PDF를 Cloudflare R2의 contracts/ 폴더에 안전하게 영구 저장합니다.
 */
export async function uploadContractPdfToR2(
  contractId: string,
  pdfBuffer: Buffer
): Promise<string | null> {
  const bucketName = process.env.R2_BUCKET_NAME || "maumdata";
  const client = getR2Client();

  if (!client) {
    return null;
  }

  const key = `contracts/${contractId}.pdf`;

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: pdfBuffer,
        ContentType: "application/pdf",
      })
    );
    return key;
  } catch (err) {
    console.error("[R2] PDF 업로드 실패:", err);
    return null;
  }
}

/**
 * 계약서 불변 원본 스냅샷(서명 이미지, 감사 로그, 전체 본문 데이터)을 Cloudflare R2에 영구 보관합니다.
 * 체결 완료본(COMPLETED)은 별도 불변 키에 조건부 쓰기(IfNoneMatch: "*")로 덮어쓰기를 원천 차단합니다.
 */
export async function uploadContractSnapshotToR2(
  contractId: string,
  snapshotData: any
): Promise<string | null> {
  const bucketName = process.env.R2_BUCKET_NAME || "maumdata";
  const client = getR2Client();

  if (!client) {
    return null;
  }

  const isCompleted = snapshotData?.status === "COMPLETED";
  const key = isCompleted
    ? `contracts/${contractId}/completed.json`
    : `contracts/${contractId}/created.json`;

  try {
    const bodyStr = JSON.stringify(
      {
        ...snapshotData,
        archivedAt: new Date().toISOString(),
        platform: "MaumData E-Contract Vault",
      },
      null,
      2
    );

    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: Buffer.from(bodyStr, "utf-8"),
        ContentType: "application/json; charset=utf-8",
        ...(isCompleted ? { IfNoneMatch: "*" } : {}),
      })
    );
    return key;
  } catch (err) {
    console.error("[R2] 스냅샷 보관 실패:", err);
    return null;
  }
}

/**
 * 기업 공식 인증 신청 증빙서류(사업자등록증 사본·재직증명서 등)를 Cloudflare R2에
 * 사업자등록번호 기반 파일명(`1378651839.webp`, 중복 시 `1378651839_v1.webp`, `1378651839_v2.webp`)으로 안전하게 보관합니다.
 */
export async function uploadVerificationProofToR2(
  bNo: string,
  fileBuffer: Buffer,
  contentType: string,
  ext: string
): Promise<{ key: string; filename: string } | null> {
  const bucketName = process.env.R2_BUCKET_NAME || "maumdata";
  const client = getR2Client();
  if (!client) {
    return null;
  }

  const safeBNo = bNo.replace(/[^0-9]/g, "").slice(0, 10);
  const safeExt = ext.replace(/[^a-z0-9]/gi, "").toLowerCase() || "webp";
  if (safeBNo.length !== 10) return null;

  const prefix = `verifications/${safeBNo}`;
  const usedStems = new Set<string>();
  let maxVersion = 0;

  try {
    const listed = await client.send(
      new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: prefix,
        MaxKeys: 200,
      })
    );
    for (const item of listed.Contents || []) {
      const k = item.Key || "";
      if (!k.startsWith(prefix)) continue;
      const base = k.slice("verifications/".length);
      const dotIdx = base.lastIndexOf(".");
      const stem = dotIdx > 0 ? base.slice(0, dotIdx) : base;
      if (stem === safeBNo) {
        usedStems.add(stem);
      } else if (stem.startsWith(`${safeBNo}_v`)) {
        usedStems.add(stem);
        const verNum = parseInt(stem.slice(safeBNo.length + 2), 10);
        if (Number.isFinite(verNum) && verNum > maxVersion) {
          maxVersion = verNum;
        }
      }
    }
  } catch (err) {
    console.warn("[R2] 기존 증빙서류 목록 조회 중 경고 (버전 폴백 진행):", err);
  }

  let candidateStem = usedStems.has(safeBNo)
    ? `${safeBNo}_v${maxVersion + 1}`
    : safeBNo;

  for (let attempt = 0; attempt < 6; attempt++) {
    const filename = `${candidateStem}.${safeExt}`;
    const key = `verifications/${filename}`;
    try {
      await client.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: key,
          Body: fileBuffer,
          ContentType: contentType,
          IfNoneMatch: "*",
        })
      );
      return { key, filename };
    } catch (err: any) {
      const statusCode = err?.$metadata?.httpStatusCode;
      const code = err?.name || err?.Code || "";
      if (statusCode === 412 || code === "PreconditionFailed" || code === "ConditionalRequestConflict") {
        const currentVer = candidateStem.startsWith(`${safeBNo}_v`)
          ? parseInt(candidateStem.slice(safeBNo.length + 2), 10) || maxVersion
          : 0;
        candidateStem = `${safeBNo}_v${currentVer + 1}`;
        continue;
      }
      console.error("[R2] 인증 증빙서류 업로드 실패:", err);
      return null;
    }
  }

  return null;
}

/**
 * 관리자 심사 화면에서 Cloudflare R2에 저장된 기업 인증 증빙서류를 안전하게 읽어옵니다.
 */
export async function readVerificationProofFromR2(
  rawKey: string
): Promise<{ buffer: Buffer; contentType: string } | null> {
  const key = String(rawKey || "").trim().replace(/^\/+/, "");
  if (!key.startsWith("verifications/") || key.includes("..")) {
    return null;
  }

  const bucketName = process.env.R2_BUCKET_NAME || "maumdata";
  const client = getR2Client();
  if (!client) {
    return null;
  }

  try {
    const res = await client.send(
      new GetObjectCommand({
        Bucket: bucketName,
        Key: key,
      })
    );
    if (!res.Body) return null;
    const byteArray = await res.Body.transformToByteArray();
    const ext = key.split(".").pop()?.toLowerCase() || "";
    const fallbackType =
      ext === "webp"
        ? "image/webp"
        : ext === "avif"
          ? "image/avif"
          : ext === "png"
            ? "image/png"
            : ext === "pdf"
              ? "application/pdf"
              : "image/jpeg";
    return {
      buffer: Buffer.from(byteArray),
      contentType: res.ContentType || fallbackType,
    };
  } catch (err) {
    console.error("[R2] 인증 증빙서류 조회 실패:", err);
    return null;
  }
}
