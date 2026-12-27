import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  isCloudflarePurgeConfigured,
  purgeCloudflareEverything,
} from "@/lib/cloudflare-purge";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BODY_BYTES = 64 * 1024; // 64KB

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

function verifyVercelSignature(rawBody: string, signature: string, secret: string): boolean {
  if (!signature || !secret) return false;
  const expectedHex = crypto
    .createHmac("sha1", secret)
    .update(rawBody, "utf8")
    .digest("hex");

  const sigBuf = Buffer.from(signature.trim().toLowerCase(), "utf8");
  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), "utf8");
  if (sigBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}

export async function POST(req: NextRequest) {
  const secret = (process.env.VERCEL_WEBHOOK_SECRET || "").trim();
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "VERCEL_WEBHOOK_SECRET is not configured" },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader) {
    const parsedLength = Number(contentLengthHeader);
    if (Number.isFinite(parsedLength) && parsedLength > MAX_BODY_BYTES) {
      return NextResponse.json(
        { ok: false, error: "Payload Too Large" },
        { status: 413, headers: NO_STORE_HEADERS }
      );
    }
  }

  let rawBody = "";
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to read request body" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json(
      { ok: false, error: "Payload Too Large" },
      { status: 413, headers: NO_STORE_HEADERS }
    );
  }

  const signature = (req.headers.get("x-vercel-signature") || "").trim();
  if (!verifyVercelSignature(rawBody, signature, secret)) {
    return NextResponse.json(
      { ok: false, error: "Invalid signature" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  let payload: Record<string, any> | null = null;
  try {
    payload = rawBody ? (JSON.parse(rawBody) as Record<string, any>) : {};
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const eventType = String(payload?.type || "").trim();
  const target = String(
    payload?.payload?.target || payload?.payload?.deployment?.target || ""
  )
    .trim()
    .toLowerCase();
  const deploymentId = String(
    payload?.payload?.deployment?.id || payload?.payload?.id || ""
  ).trim();

  const shouldPurge =
    eventType === "deployment.promoted" ||
    (eventType === "deployment.succeeded" && target === "production");

  if (!shouldPurge) {
    return NextResponse.json(
      { ok: true, skipped: true, event: eventType, target },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  if (!isCloudflarePurgeConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        skipped: true,
        error: "Cloudflare purge env vars are not configured",
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const ok = await purgeCloudflareEverything();
  console.log(
    `[VercelDeployWebhook] event=${eventType} deployment=${deploymentId || "unknown"} target=${target || "production"} purge_ok=${ok}`
  );

  return NextResponse.json(
    { ok, mode: "everything", event: eventType, deploymentId },
    { status: ok ? 200 : 502, headers: NO_STORE_HEADERS }
  );
}

export async function GET() {
  return NextResponse.json(
    { error: "Method Not Allowed" },
    { status: 405, headers: { ...NO_STORE_HEADERS, Allow: "POST" } }
  );
}
