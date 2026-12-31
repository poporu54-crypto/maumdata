/**
 * 공통 입력 보안(XSS/SSTI 마크업 차단) 및 업로드/서명 이미지 해상도·매직바이트 검증 유틸
 */

const MALICIOUS_TAG_RE =
  /<\s*\/?\s*(?:script|iframe|object|embed|svg|img|video|audio|math|details|marquee|body|html|head|meta|link|style|form|input|button|textarea|select|base|applet|template)\b/i;

const INLINE_EVENT_HANDLER_RE =
  /\bon(?:error|load|click|dblclick|mouseover|mouseenter|focus|blur|input|change|submit|toggle|pointerenter|animationstart)\s*=/i;

const DANGEROUS_URI_SCHEME_RE = /(?:javascript|vbscript)\s*:|data\s*:\s*text\/html/i;

const SSTI_PROBE_RE =
  /\{\{\s*\d+\s*[*+\-/]\s*\d+\s*\}\}|\$\{\s*\d+\s*[*+\-/]\s*\d+\s*\}/;

const SIGNATURE_DATA_URL_RE =
  /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=\s]+)$/;

export function containsMaliciousMarkup(value: unknown): boolean {
  if (typeof value !== "string" || value.length === 0) {
    return false;
  }
  return (
    MALICIOUS_TAG_RE.test(value) ||
    INLINE_EVENT_HANDLER_RE.test(value) ||
    DANGEROUS_URI_SCHEME_RE.test(value) ||
    SSTI_PROBE_RE.test(value)
  );
}

export function hasMaliciousValueDeep(input: unknown, maxDepth = 4): boolean {
  if (maxDepth < 0 || input === null || input === undefined) {
    return false;
  }
  if (typeof input === "string") {
    return containsMaliciousMarkup(input);
  }
  if (Array.isArray(input)) {
    for (const item of input) {
      if (hasMaliciousValueDeep(item, maxDepth - 1)) {
        return true;
      }
    }
    return false;
  }
  if (typeof input === "object") {
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (containsMaliciousMarkup(k) || hasMaliciousValueDeep(v, maxDepth - 1)) {
        return true;
      }
    }
  }
  return false;
}

function isPngMagic(buf: Buffer): boolean {
  return (
    buf.length >= 24 &&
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

function isJpegMagic(buf: Buffer): boolean {
  return buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function isWebpMagic(buf: Buffer): boolean {
  return (
    buf.length >= 16 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

function parsePngDimensions(buf: Buffer): { width: number; height: number } | null {
  if (!isPngMagic(buf)) return null;
  if (buf.subarray(12, 16).toString("ascii") !== "IHDR") return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (width <= 0 || height <= 0) return null;
  return { width, height };
}

function parseWebpDimensions(buf: Buffer): { width: number; height: number } | null {
  if (!isWebpMagic(buf)) return null;
  const chunkType = buf.subarray(12, 16).toString("ascii");

  if (chunkType === "VP8X" && buf.length >= 30) {
    const width = (buf[24] | (buf[25] << 8) | (buf[26] << 16)) + 1;
    const height = (buf[27] | (buf[28] << 8) | (buf[29] << 16)) + 1;
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (chunkType === "VP8 " && buf.length >= 30) {
    // Keyframe start code check (bytes 23..25: 0x9d 0x01 0x2a)
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) {
      return null;
    }
    const width = buf.readUInt16LE(26) & 0x3fff;
    const height = buf.readUInt16LE(28) & 0x3fff;
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (chunkType === "VP8L" && buf.length >= 25) {
    if (buf[20] !== 0x2f) return null;
    const bits = buf.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return width > 0 && height > 0 ? { width, height } : null;
  }

  return null;
}

function parseJpegDimensions(buf: Buffer): { width: number; height: number } | null {
  if (!isJpegMagic(buf)) return null;
  let offset = 2;
  while (offset + 4 <= buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < buf.length && buf[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buf.length) break;
    const marker = buf[offset];
    offset += 1;

    // Standalone markers (TEM, RST0..7, SOI, EOI)
    if (marker === 0x01 || marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (offset + 2 > buf.length) break;
    const segmentLength = buf.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buf.length) break;

    const isSofMarker =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);

    if (isSofMarker) {
      if (offset + 7 > buf.length) return null;
      const height = buf.readUInt16BE(offset + 3);
      const width = buf.readUInt16BE(offset + 5);
      return width > 0 && height > 0 ? { width, height } : null;
    }

    offset += segmentLength;
  }
  return null;
}

export function getImageDimensionsFromBuffer(
  buf: Buffer,
  mime: string
): { width: number; height: number } | null {
  const normalized = mime.toLowerCase().trim();
  if (normalized === "image/png") return parsePngDimensions(buf);
  if (normalized === "image/webp") return parseWebpDimensions(buf);
  if (normalized === "image/jpeg" || normalized === "image/jpg") return parseJpegDimensions(buf);
  return null;
}

export function validateSignatureDataUrl(
  val: unknown
):
  | { ok: true; byteLength: number; width: number; height: number }
  | { ok: false; reason: string } {
  if (typeof val !== "string" || val.length === 0 || val.length > 700_000) {
    return { ok: false, reason: "유효한 전자서명 이미지 형식이 아닙니다." };
  }

  const match = val.match(SIGNATURE_DATA_URL_RE);
  if (!match) {
    return { ok: false, reason: "PNG, JPEG, WebP 형식의 전자서명 이미지만 허용됩니다." };
  }

  const mime = `image/${match[1].toLowerCase()}`;
  const cleanB64 = match[2].replace(/\s+/g, "");
  let buf: Buffer;
  try {
    buf = Buffer.from(cleanB64, "base64");
  } catch {
    return { ok: false, reason: "전자서명 이미지 데이터를 해석할 수 없습니다." };
  }

  if (buf.length < 250 || buf.length > 520_000) {
    return {
      ok: false,
      reason: "전자서명 이미지 크기가 정상 범위(250B~520KB)를 벗어났습니다.",
    };
  }

  const dims = getImageDimensionsFromBuffer(buf, mime);
  if (!dims) {
    return { ok: false, reason: "전자서명 이미지의 실제 파일 헤더가 유효하지 않습니다." };
  }

  if (dims.width < 32 || dims.height < 32 || dims.width > 4096 || dims.height > 4096) {
    return {
      ok: false,
      reason: "전자서명 이미지 해상도가 정상 범위(32×32~4096×4096)를 벗어났습니다.",
    };
  }

  return { ok: true, byteLength: buf.length, width: dims.width, height: dims.height };
}

export function validateProofImageDimensions(
  buf: Buffer,
  mime: string
): { ok: true } | { ok: false; reason: string } {
  if (buf.length < 256) {
    return {
      ok: false,
      reason: "증빙 서류 파일 크기가 너무 작습니다. 정상적인 원본 파일을 첨부해 주세요.",
    };
  }

  const normalized = mime.toLowerCase().trim();
  if (normalized === "image/png" || normalized === "image/jpeg" || normalized === "image/webp") {
    const dims = getImageDimensionsFromBuffer(buf, normalized);
    if (!dims) {
      return {
        ok: false,
        reason: "증빙 이미지 해상도를 확인할 수 없습니다. 정상적인 이미지 파일을 첨부해 주세요.",
      };
    }
    if (dims.width < 120 || dims.height < 120 || dims.width > 12000 || dims.height > 12000) {
      return {
        ok: false,
        reason: "증빙 이미지는 최소 120×120 이상의 정상 해상도 파일만 업로드할 수 있습니다.",
      };
    }
  }

  return { ok: true };
}
