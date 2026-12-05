export interface OgFontConfig {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 700;
  style: "normal";
}

const FONT_FAMILY_NAME = "Noto Sans KR";

/**
 * Google Fonts CSS2가 .woff2 대신 Satori 호환 TrueType(.ttf) URL을 반환하도록
 * 구형 Safari User-Agent를 지정합니다.
 */
const LEGACY_TTF_USER_AGENT =
  "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_8; de-at) AppleWebKit/533.21.1 (KHTML, like Gecko) Version/5.0.5 Safari/533.21.1";

const FALLBACK_OTF_URLS: ReadonlyArray<{ weight: 400 | 700; url: string }> = [
  {
    weight: 400,
    url: "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/public/static/Pretendard-Regular.otf",
  },
  {
    weight: 700,
    url: "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/public/static/Pretendard-Bold.otf",
  },
];

const BASE_CHARS =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz" +
  " ·.,-+%():/|~!?[]₩<>×&" +
  "마음데이타기업분석리포트사업자등록번호계속휴업폐업추정평균연봉공시확인중국민연금가입자임직원연간매출액영업이익과세유형만원억조명개사비교무료표준서식양식즉시작성원클릭전자서명도장로그인없음";

const MAX_SUBSET_CACHE = 64;
const MAX_UNIQUE_CHARS = 420;

declare global {
  var __maumOgFontSubsetCache: Map<string, OgFontConfig[]> | undefined;
  var __maumOgFallbackFontCache: OgFontConfig[] | undefined;
}

function getSubsetCache(): Map<string, OgFontConfig[]> {
  if (!globalThis.__maumOgFontSubsetCache) {
    globalThis.__maumOgFontSubsetCache = new Map<string, OgFontConfig[]>();
  }
  return globalThis.__maumOgFontSubsetCache;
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

async function fetchGoogleFontsSubset(uniqueChars: string): Promise<OgFontConfig[]> {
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
        if (data.byteLength === 0) return null;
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

  return fetched.filter((f): f is OgFontConfig => f !== null);
}

async function fetchFallbackStaticFonts(): Promise<OgFontConfig[]> {
  if (globalThis.__maumOgFallbackFontCache && globalThis.__maumOgFallbackFontCache.length > 0) {
    return globalThis.__maumOgFallbackFontCache;
  }

  const fetched = await Promise.all(
    FALLBACK_OTF_URLS.map(async (item): Promise<OgFontConfig | null> => {
      try {
        const res = await fetch(item.url, {
          signal: AbortSignal.timeout(4500),
        });
        if (!res.ok) return null;
        const data = await res.arrayBuffer();
        if (data.byteLength === 0) return null;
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
    globalThis.__maumOgFallbackFontCache = valid;
  }
  return valid;
}

/**
 * `next/og` (Satori)용 한국어 폰트 로더:
 * 1) 렌더링 텍스트 기준 Google Fonts Noto Sans KR 동적 `.ttf` 서브셋(400/700, ~15-50KB) 우선 로드 + LRU 캐시
 * 2) 장애 시 jsDelivr Pretendard 정적 `.otf` 싱글톤 폴백
 * 3) 네트워크 전면 불가 시에도 빈 배열 반환으로 OG 라우트 크래시 원천 차단
 */
export async function getKoreanOgFonts(text?: string): Promise<OgFontConfig[]> {
  const uniqueChars = buildUniqueChars(text);
  const cache = getSubsetCache();
  const cached = cache.get(uniqueChars);
  if (cached && cached.length > 0) {
    return cached;
  }

  try {
    const subsetFonts = await fetchGoogleFontsSubset(uniqueChars);
    if (subsetFonts.length > 0) {
      if (cache.size >= MAX_SUBSET_CACHE) {
        const firstKey = cache.keys().next().value;
        if (firstKey !== undefined) {
          cache.delete(firstKey);
        }
      }
      cache.set(uniqueChars, subsetFonts);
      return subsetFonts;
    }
  } catch {
    // 폴백으로 진행
  }

  try {
    return await fetchFallbackStaticFonts();
  } catch {
    return [];
  }
}
