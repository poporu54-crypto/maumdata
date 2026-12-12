import { query } from "@/lib/db";

const DEFAULT_INDEXNOW_KEY = "acd41360cdad21e591956cb37edb7e50";
const INDEXNOW_HUB_ENDPOINT = "https://api.indexnow.org/IndexNow";
const INDEXNOW_NAVER_ENDPOINT = "https://searchadvisor.naver.com/indexnow";
const LAST_SUBMIT_SETTING_KEY = "indexnow_last_submit_v1";

const SITE_ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.maumdata.com")
  .trim()
  .replace(/\/+$/, "");

function resolveCanonicalHost(): string {
  try {
    return new URL(SITE_ORIGIN).hostname.toLowerCase();
  } catch {
    return "www.maumdata.com";
  }
}

export const INDEXNOW_HOST = resolveCanonicalHost();
export const INDEXNOW_KEY = (process.env.INDEXNOW_KEY || DEFAULT_INDEXNOW_KEY).trim();
export const INDEXNOW_KEY_LOCATION = `https://${INDEXNOW_HOST}/${INDEXNOW_KEY}.txt`;

const BLOCKED_PATH_PREFIXES = [
  "/api/",
  "/admin",
  "/sign/",
  "/search",
  "/contracts",
  "/_next/",
];

/**
 * 상대 경로 또는 루트 도메인 URL을 canonical 호스트(`https://www.maumdata.com/...`)로 정규화하고,
 * `noindex` 경로와 외부 도메인 URL을 원천 차단합니다.
 */
export function normalizeIndexNowUrls(rawUrls: string[]): string[] {
  const unique = new Set<string>();

  for (const raw of rawUrls) {
    const trimmed = String(raw || "").trim();
    if (!trimmed) continue;

    let parsed: URL;
    try {
      if (trimmed.startsWith("/")) {
        parsed = new URL(trimmed, `https://${INDEXNOW_HOST}`);
      } else {
        parsed = new URL(trimmed);
      }
    } catch {
      continue;
    }

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") continue;
    const hostLower = parsed.hostname.toLowerCase();
    if (hostLower !== INDEXNOW_HOST && hostLower !== "maumdata.com" && hostLower !== "www.maumdata.com") {
      continue;
    }

    // 항상 canonical HTTPS 호스트로 통일 (301 리다이렉트 URL 제출 방지)
    parsed.protocol = "https:";
    parsed.hostname = INDEXNOW_HOST;
    parsed.port = "";
    parsed.hash = "";

    const pathname = parsed.pathname || "/";
    if (BLOCKED_PATH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix))) {
      continue;
    }

    unique.add(parsed.toString());
    if (unique.size >= 10_000) break;
  }

  return Array.from(unique);
}

export interface IndexNowSubmitOptions {
  source?: string;
  force?: boolean;
  timeoutMs?: number;
}

export interface IndexNowSubmitResult {
  attempted: boolean;
  ok: boolean;
  status: number | null;
  hubStatus?: number | null;
  naverStatus?: number | null;
  submittedCount: number;
  naverSubmittedCount?: number;
  skippedReason?: string;
  error?: string;
}

async function recordIndexNowSubmitLog(payload: {
  submittedAt: string;
  source: string;
  ok: boolean;
  status: number | null;
  hubStatus: number | null;
  naverStatus: number | null;
  submittedCount: number;
  naverSubmittedCount: number;
  sampleUrls: string[];
  error?: string;
}): Promise<void> {
  await query(
    `INSERT INTO public.system_settings (key, value, updated_at)
     VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET
       value = EXCLUDED.value,
       updated_at = NOW()`,
    [LAST_SUBMIT_SETTING_KEY, JSON.stringify(payload)]
  ).catch((err) => console.warn("[indexNow] Failed to save last submit log:", err));
}

async function postIndexNowBatch(
  endpoint: string,
  batch: string[],
  timeoutMs: number,
  label: string
): Promise<{ status: number | null; accepted: number; error?: string }> {
  if (batch.length === 0) {
    return { status: null, accepted: 0 };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Accept: "application/json, text/plain, */*",
      },
      body: JSON.stringify({
        host: INDEXNOW_HOST,
        key: INDEXNOW_KEY,
        keyLocation: INDEXNOW_KEY_LOCATION,
        urlList: batch,
      }),
      cache: "no-store",
      signal: controller.signal,
    });

    if (res.status === 200 || res.status === 202) {
      return { status: res.status, accepted: batch.length };
    }
    const errText = await res.text().catch(() => "");
    const error = `${label} HTTP ${res.status}${errText ? `: ${errText.slice(0, 140)}` : ""}`;
    console.warn(`[indexNow] Non-success response (${label}):`, error);
    return { status: res.status, accepted: 0, error };
  } catch (err: any) {
    const error = `${label} ${err?.name === "AbortError" ? "timeout" : String(err?.message || err)}`;
    console.warn(`[indexNow] Submit failed (${label}):`, error);
    return { status: null, accepted: 0, error };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * IndexNow 공용 허브(`api.indexnow.org`)와 네이버 전용 엔드포인트(`searchadvisor.naver.com/indexnow`)로
 * URL 배치 색인 요청을 동시 병렬 전송합니다.
 * - Bing, Naver(직송), Yandex, Seznam, Yep에 지연 없이 즉시 전파됩니다.
 * - 네이버는 루트(`/`) 단독 전송 시 422를 반환하므로 네이버 배치에서는 하위 콘텐츠 경로만 선별합니다.
 * - 개발 환경(`NODE_ENV !== "production"`)에서는 `force: true`가 아니면 자동 스킵합니다.
 */
export async function submitUrlsToIndexNow(
  rawUrls: string[],
  options: IndexNowSubmitOptions = {}
): Promise<IndexNowSubmitResult> {
  const source = options.source || "manual";
  const force = Boolean(options.force);
  const timeoutMs = Math.max(1500, options.timeoutMs ?? 5000);

  if (!INDEXNOW_KEY) {
    return {
      attempted: false,
      ok: false,
      status: null,
      submittedCount: 0,
      skippedReason: "missing_key",
    };
  }

  const urls = normalizeIndexNowUrls(rawUrls);
  if (urls.length === 0) {
    return {
      attempted: false,
      ok: true,
      status: null,
      submittedCount: 0,
      skippedReason: "empty_urls",
    };
  }

  if (process.env.NODE_ENV !== "production" && !force) {
    return {
      attempted: false,
      ok: true,
      status: null,
      submittedCount: 0,
      skippedReason: "non_production",
    };
  }

  // 배치당 최대 500개씩 분할 전송 (IndexNow 상한 10,000개 이내)
  const chunkSize = 500;
  let lastHubStatus: number | null = null;
  let lastNaverStatus: number | null = null;
  let hubAccepted = 0;
  let naverAccepted = 0;
  const errors: string[] = [];

  for (let i = 0; i < urls.length; i += chunkSize) {
    const batch = urls.slice(i, i + chunkSize);
    // 네이버 IndexNow는 루트(`/`) 단독 전송 시 422를 반환하므로 실제 콘텐츠 경로만 추출
    const naverBatch = batch.filter((u) => {
      try {
        return new URL(u).pathname !== "/";
      } catch {
        return false;
      }
    });

    const [hubRes, naverRes] = await Promise.all([
      postIndexNowBatch(INDEXNOW_HUB_ENDPOINT, batch, timeoutMs, `hub:${source}`),
      naverBatch.length > 0
        ? postIndexNowBatch(INDEXNOW_NAVER_ENDPOINT, naverBatch, timeoutMs, `naver:${source}`)
        : Promise.resolve({ status: null, accepted: 0, error: undefined }),
    ]);

    if (hubRes.status !== null) lastHubStatus = hubRes.status;
    if (naverRes.status !== null) lastNaverStatus = naverRes.status;
    hubAccepted += hubRes.accepted;
    naverAccepted += naverRes.accepted;
    if (hubRes.error) errors.push(hubRes.error);
    if (naverRes.error) errors.push(naverRes.error);
  }

  const primaryAccepted = Math.max(hubAccepted, naverAccepted);
  const primaryStatus = lastNaverStatus === 200 || lastNaverStatus === 202
    ? lastNaverStatus
    : lastHubStatus ?? lastNaverStatus;
  const ok = hubAccepted > 0 || naverAccepted > 0;
  const errorSummary = errors.length > 0 ? errors.join(" | ") : undefined;

  await recordIndexNowSubmitLog({
    submittedAt: new Date().toISOString(),
    source,
    ok,
    status: primaryStatus,
    hubStatus: lastHubStatus,
    naverStatus: lastNaverStatus,
    submittedCount: primaryAccepted,
    naverSubmittedCount: naverAccepted,
    sampleUrls: urls.slice(0, 8),
    ...(errorSummary ? { error: errorSummary } : {}),
  });

  return {
    attempted: true,
    ok,
    status: primaryStatus,
    hubStatus: lastHubStatus,
    naverStatus: lastNaverStatus,
    submittedCount: primaryAccepted,
    naverSubmittedCount: naverAccepted,
    ...(errorSummary ? { error: errorSummary } : {}),
  };
}

/**
 * 사업자등록번호(10자리) 배열을 `/biz/<bNo>` URL로 변환하여 IndexNow에 일괄 제출합니다.
 */
export async function submitBizNosToIndexNow(
  rawBNos: string[],
  options: IndexNowSubmitOptions = {}
): Promise<IndexNowSubmitResult> {
  const urls = rawBNos
    .map((v) => String(v || "").replace(/[^0-9]/g, ""))
    .filter((v) => v.length === 10)
    .map((bNo) => `https://${INDEXNOW_HOST}/biz/${bNo}`);

  return submitUrlsToIndexNow(urls, options);
}

/**
 * 핵심 랜딩/허브 페이지 + 최근 동기화된 유효 기업 URL 목록을 수집합니다.
 */
export async function collectCoreAndRecentIndexNowUrls(recentBizLimit = 50): Promise<string[]> {
  const safeLimit = Math.min(500, Math.max(0, Math.floor(recentBizLimit)));
  const corePaths = [
    "/",
    "/directory",
    "/compare",
    "/bulk-check",
    "/form",
    "/insights",
    "/stats/active-rate",
    "/stats/new-biz",
    "/stats/distribution",
    "/stats/market-area",
    "/extension",
    "/partners",
  ];

  const urls = corePaths.map((p) => `https://${INDEXNOW_HOST}${p}`);

  if (safeLimit > 0) {
    try {
      const res = await query(
        `SELECT b_no
         FROM public.businesses
         WHERE b_stt_cd = '01'
           AND b_nm IS NOT NULL
           AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
           AND nts_last_sync_at IS NOT NULL
           AND (
             nps_sbscrb_nmps > 0
             OR COALESCE(latest_revenue, 0) > 0
             OR market_board IN ('KOSPI', 'KOSDAQ')
             OR (dart_code IS NOT NULL AND dart_code <> '')
           )
         ORDER BY nts_last_sync_at DESC
         LIMIT $1`,
        [safeLimit]
      );
      for (const row of res.rows) {
        const clean = String(row.b_no || "").replace(/[^0-9]/g, "");
        if (clean.length === 10) {
          urls.push(`https://${INDEXNOW_HOST}/biz/${clean}`);
        }
      }
    } catch (err) {
      console.warn("[indexNow] Failed to load recent businesses:", err);
    }
  }

  return normalizeIndexNowUrls(urls);
}
