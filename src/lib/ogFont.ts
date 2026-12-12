export interface OgFontConfig {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 700;
  style: "normal";
}

const FONT_FAMILY_NAME = "Noto Sans KR";
const FIXED_FONT_CACHE_KEY = "maumdata_og_kr_v1";
const FIXED_FONT_RETRY_COOLDOWN_MS = 60 * 1000;

/**
 * Google Fonts CSS2가 .woff2 대신 Satori 호환 TrueType(.ttf) URL을 반환하도록
 * 구형 Safari User-Agent를 지정합니다. (한자 포함 또는 정적 CDN 장애 시에만 보조 폴백 사용)
 */
const LEGACY_TTF_USER_AGENT =
  "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_8; de-at) AppleWebKit/533.21.1 (KHTML, like Gecko) Version/5.0.5 Safari/533.21.1";

/**
 * 콜드 스타트 시 1회만 로드하여 프로세스 전역 캐시(`maumdata_og_kr_v1`)에 영구 보관할
 * 고정 한국어 폰트 소스 (Satori 호환 WOFF / OTF — 전체 현대 한글 11,172자 + 영문/숫자/기호/"…" 포함).
 */
const STATIC_FONT_TIERS: ReadonlyArray<ReadonlyArray<{ weight: 400 | 700; url: string }>> = [
  [
    {
      weight: 400,
      url: "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/woff/Pretendard-Regular.woff",
    },
    {
      weight: 700,
      url: "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/woff/Pretendard-Bold.woff",
    },
  ],
  [
    {
      weight: 400,
      url: "https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/woff-subset/Pretendard-Regular.subset.woff",
    },
    {
      weight: 700,
      url: "https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/woff-subset/Pretendard-Bold.subset.woff",
    },
  ],
  [
    {
      weight: 400,
      url: "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/public/static/Pretendard-Regular.otf",
    },
    {
      weight: 700,
      url: "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/public/static/Pretendard-Bold.otf",
    },
  ],
];

const BASE_CHARS =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz" +
  " ·….,-+%():/|~!?[]₩<>×&" +
  "마음데이타기업분석리포트사업자등록번호계속휴업폐업추정평균연봉공시확인중국민연금가입자임직원연간매출액영업이익과세유형만원억조명개사비교무료표준서식양식즉시작성원클릭전자서명도장로그인없음";

const CJK_IDEOGRAPH_REGEX = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;

const MAX_SUBSET_CACHE = 64;
const MAX_UNIQUE_CHARS = 420;

declare global {
  var __maumOgFixedFontCache: Map<string, OgFontConfig[]> | undefined;
  var __maumOgFixedFontInFlight: Promise<OgFontConfig[]> | undefined;
  var __maumOgFixedFontFailedAt: number | undefined;
  var __maumOgFontSubsetCache: Map<string, OgFontConfig[]> | undefined;
}

function getFixedFontCache(): Map<string, OgFontConfig[]> {
  if (!globalThis.__maumOgFixedFontCache) {
    globalThis.__maumOgFixedFontCache = new Map<string, OgFontConfig[]>();
  }
  return globalThis.__maumOgFixedFontCache;
}

function getSubsetCache(): Map<string, OgFontConfig[]> {
  if (!globalThis.__maumOgFontSubsetCache) {
    globalThis.__maumOgFontSubsetCache = new Map<string, OgFontConfig[]>();
  }
  return globalThis.__maumOgFontSubsetCache;
}

/**
 * 응답 바이트가 HTML 에러 페이지 등이 아닌 실제 Satori 지원 폰트(WOFF / OTF / TTF)인지 검증합니다.
 */
function isValidSatoriFontBuffer(data: ArrayBuffer): boolean {
  if (data.byteLength < 1024) return false;
  const view = new Uint8Array(data, 0, 4);
  const sig = String.fromCharCode(view[0], view[1], view[2], view[3]);
  // WOFF ("wOFF"), OpenType CFF ("OTTO"), TrueType (\x00\x01\x00\x00 or "true")
  if (sig === "wOFF" || sig === "OTTO" || sig === "true") return true;
  if (view[0] === 0x00 && view[1] === 0x01 && view[2] === 0x00 && view[3] === 0x00) {
    return true;
  }
  return false;
}

function buildUniqueChars(text?: string): string {
  const combined = `${BASE_CHARS}${text || ""}`;
  const seen = new Set<string>();
  const chars: string[] = [];

  for (const ch of combined) {
    if (ch === "\n" || ch === "\r" || ch === "\t") continue;
    // 서로게이트/이모지 제외 (Satori 폰트 서브셋 오류 방지)
    const cp = ch.codePointAt(0) ?? 0;
    if (cp > 0xffff) continue;
    if (!seen.has(ch)) {
      seen.add(ch);
      chars.push(ch);
      if (chars.length >= MAX_UNIQUE_CHARS) break;
    }
  }

  return chars.sort().join("");
}

async function fetchFixedKoreanFontSet(): Promise<OgFontConfig[]> {
  const fixedCache = getFixedFontCache();
  const cached = fixedCache.get(FIXED_FONT_CACHE_KEY);
  if (cached && cached.length > 0) {
    return cached;
  }

  const failedAt = globalThis.__maumOgFixedFontFailedAt ?? 0;
  if (failedAt > 0 && Date.now() - failedAt < FIXED_FONT_RETRY_COOLDOWN_MS) {
    return [];
  }

  if (globalThis.__maumOgFixedFontInFlight) {
    return globalThis.__maumOgFixedFontInFlight;
  }

  const loadPromise = (async (): Promise<OgFontConfig[]> => {
    for (const tier of STATIC_FONT_TIERS) {
      const fetched = await Promise.all(
        tier.map(async (item): Promise<OgFontConfig | null> => {
          try {
            const res = await fetch(item.url, {
              signal: AbortSignal.timeout(5000),
            });
            if (!res.ok) return null;
            const data = await res.arrayBuffer();
            if (!isValidSatoriFontBuffer(data)) return null;
            return {
              name: FONT_FAMILY_NAME,
              data,
              weight: item.weight,
              style: "normal",
            };
          } catch {
            return null;
          }
        })
      );

      const valid = fetched.filter((f): f is OgFontConfig => f !== null);
      if (valid.length === tier.length) {
        fixedCache.set(FIXED_FONT_CACHE_KEY, valid);
        globalThis.__maumOgFixedFontFailedAt = 0;
        return valid;
      }
      // 최소 1개라도 성공한 경우에도 다음 티어 실패 시 대비할 수 있으나, 400/700 완전체 우선 확보
      if (valid.length > 0 && tier === STATIC_FONT_TIERS[STATIC_FONT_TIERS.length - 1]) {
        fixedCache.set(FIXED_FONT_CACHE_KEY, valid);
        globalThis.__maumOgFixedFontFailedAt = 0;
        return valid;
      }
    }

    globalThis.__maumOgFixedFontFailedAt = Date.now();
    return [];
  })().finally(() => {
    globalThis.__maumOgFixedFontInFlight = undefined;
  });

  globalThis.__maumOgFixedFontInFlight = loadPromise;
  return loadPromise;
}

async function fetchGoogleFontsSubset(uniqueChars: string): Promise<OgFontConfig[]> {
  const cache = getSubsetCache();
  const cached = cache.get(uniqueChars);
  if (cached && cached.length > 0) {
    return cached;
  }

  const cssUrl = `https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;700&text=${encodeURIComponent(
    uniqueChars
  )}`;

  const cssRes = await fetch(cssUrl, {
    headers: {
      "User-Agent": LEGACY_TTF_USER_AGENT,
    },
    signal: AbortSignal.timeout(3500),
  });

  if (!cssRes.ok) {
    return [];
  }

  const cssText = await cssRes.text();
  const faceRegex = /@font-face\s*\{([\s\S]*?)\}/g;
  const targets: Array<{ weight: 400 | 700; url: string }> = [];

  let match: RegExpExecArray | null;
  while ((match = faceRegex.exec(cssText)) !== null) {
    const block = match[1];
    const weightMatch = block.match(/font-weight:\s*(\d+)/);
    const urlMatch = block.match(
      /src:\s*url\((https?:\/\/[^)]+)\)\s*format\(['"](?:truetype|opentype|woff)['"]\)/
    );
    if (!weightMatch || !urlMatch) continue;
    const w = Number(weightMatch[1]);
    if (w !== 400 && w !== 700) continue;
    targets.push({ weight: w, url: urlMatch[1] });
  }

  if (targets.length === 0) {
    return [];
  }

  const fetched = await Promise.all(
    targets.map(async (item): Promise<OgFontConfig | null> => {
      try {
        const res = await fetch(item.url, {
          signal: AbortSignal.timeout(3500),
        });
        if (!res.ok) return null;
        const data = await res.arrayBuffer();
        if (!isValidSatoriFontBuffer(data)) return null;
        return {
          name: FONT_FAMILY_NAME,
          data,
          weight: item.weight,
          style: "normal",
        };
      } catch {
        return null;
      }
    })
  );

  const valid = fetched.filter((f): f is OgFontConfig => f !== null);
  if (valid.length > 0) {
    if (cache.size >= MAX_SUBSET_CACHE) {
      const firstKey = cache.keys().next().value;
      if (firstKey !== undefined) {
        cache.delete(firstKey);
      }
    }
    cache.set(uniqueChars, valid);
  }
  return valid;
}

/**
 * `next/og` (Satori)용 한국어 폰트 로더:
 * 1) 콜드 스타트 시 1회 로드 후 단일 상수 키(`maumdata_og_kr_v1`)로 전역 캐싱되는 고정 Pretendard WOFF(400/700) 우선 반환
 *    ➔ 기업·비교·서식·지역×업종 페이지별 외부 Google Fonts 3회 반복 호출 원천 제거 (웜 히트율 ~100%)
 * 2) 상호명 등에 한자(CJK Ideograph)가 포함된 예외 케이스 또는 정적 CDN 장애 시에만 Google Fonts Noto Sans KR 동적 서브셋 폴백
 * 3) 네트워크 전면 불가 시에도 빈 배열 반환으로 OG 라우트 크래시 원천 차단
 */
export async function getKoreanOgFonts(text?: string): Promise<OgFontConfig[]> {
  const needsCjkIdeographs = Boolean(text && CJK_IDEOGRAPH_REGEX.test(text));

  if (!needsCjkIdeographs) {
    try {
      const fixedFonts = await fetchFixedKoreanFontSet();
      if (fixedFonts.length > 0) {
        return fixedFonts;
      }
    } catch {
      // Google Fonts 서브셋 폴백 진행
    }
  }

  try {
    const uniqueChars = buildUniqueChars(text);
    const subsetFonts = await fetchGoogleFontsSubset(uniqueChars);
    if (subsetFonts.length > 0) {
      return subsetFonts;
    }
  } catch {
    // 고정 폰트 재시도 또는 빈 배열 폴백
  }

  if (needsCjkIdeographs) {
    try {
      const fixedFonts = await fetchFixedKoreanFontSet();
      if (fixedFonts.length > 0) {
        return fixedFonts;
      }
    } catch {
      // 무시
    }
  }

  return [];
}
