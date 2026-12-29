import { after } from "next/server";
import { TEMPLATES } from "@/app/form/templatesData";
import { query } from "@/lib/db";
import { matchesTagRule } from "@/lib/tagRules";
import {
  getDirectoryOverview,
  getQualifyingRegionIndustryCombos,
} from "@/lib/directoryApi";
import { FEATURED_RIVALRIES } from "@/lib/compareConfig";
import { CANONICAL_FORM_TAGS } from "@/lib/structuredData";

export const SITE_URL = "https://www.maumdata.com";

function scheduleBackgroundRefresh(task: () => Promise<unknown>) {
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return;
  }
  try {
    after(async () => {
      await task();
    });
  } catch {
    void task();
  }
}

/**
 * 1969-12-31 / 1970-01-01 Epoch 오염 타임스탬프를 원천 차단하기 위한 최소 유효 기준일
 */
const MIN_VALID_TIMESTAMP_MS = Date.UTC(2020, 0, 1, 0, 0, 0);

/**
 * 사이트맵 · RSS 영구 스냅샷(`system_settings`) 24시간 SWR 설정
 * - 온라인 봇 요청 시 PK 단건 조회(`~1ms`)로 즉시 응답하며, 24시간 경과 시에만 비블로킹 백그라운드 갱신 수행
 */
const SEO_SNAPSHOT_STALE_MS = 24 * 60 * 60 * 1000; // 24시간
const SEO_MEMORY_TTL_MS = 60 * 60 * 1000; // 프로세스 메모리 1시간

const COMPANY_SITEMAP_SHARD_SIZE = 25000;
const MAX_COMPANY_SITEMAP_SHARDS = 30;

const SEO_SNAP_KEYS = {
  sitemapIndexV3: "seo_feed_v3:sitemap_index",
  sitemapIndexLegacyV2: "seo_feed_v2:sitemap_index",
  sitemapCore: "seo_feed_v2:sitemap_core",
  sitemapDirectory: "seo_feed_v2:sitemap_directory",
  sitemapForms: "seo_feed_v1:sitemap_forms",
  sitemapCompaniesShard1: "seo_feed_v2:sitemap_companies",
  rss: "seo_feed_v2:rss",
} as const;

function getCompanyShardSnapKey(shardIndex: number): string {
  if (shardIndex <= 1) return SEO_SNAP_KEYS.sitemapCompaniesShard1;
  return `seo_feed_v3:sitemap_companies_${shardIndex}`;
}

function getCompanyShardPath(shardIndex: number): string {
  return shardIndex <= 1 ? "/sitemap/companies.xml" : `/sitemap/companies-${shardIndex}.xml`;
}

const TIER1_COMPANY_WHERE_SQL = `
  b.b_stt_cd = '01'
  AND b.b_nm IS NOT NULL
  AND b.b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자', '불러오는 중...', '정보 조회 중...')
  AND (
    b.nps_sbscrb_nmps > 0
    OR b.fsc_employees > 0
    OR b.fsc_avg_salary > 0
    OR (b.auditor_name IS NOT NULL AND b.auditor_name <> '')
    OR b.market_board IN ('KOSPI', 'KOSDAQ')
    OR b.listing_status IN ('유가', '코스닥', '코넥스', '상장')
    OR b.latest_revenue > 0
    OR b.has_disclosures = true
    OR b.total_patent_count > 0
    OR (
      b.mail_order_no IS NOT NULL AND b.mail_order_no <> ''
      AND b.homepage IS NOT NULL AND b.homepage NOT IN ('', '-')
      AND b.goods_type IS NOT NULL AND b.goods_type <> ''
    )
  )
  AND NOT EXISTS (SELECT 1 FROM public.invalid_businesses inv WHERE inv.b_no = b.b_no)
`;

const memSeoCache = new Map<string, { data: unknown; expiresAt: number }>();
const seoRefreshInFlight = new Set<string>();

async function saveSeoSnapshot<T>(key: string, data: T): Promise<void> {
  try {
    await query(
      `INSERT INTO public.system_settings (key, value, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET
         value = EXCLUDED.value,
         updated_at = NOW()`,
      [key, JSON.stringify(data)]
    );
  } catch (err) {
    console.warn("[seoFeeds] Failed to save snapshot:", key, err);
  }
}

async function getOrRefreshSeoSnapshot<T>(
  key: string,
  computeFn: () => Promise<T>,
  hydrateFn?: (raw: unknown) => T
): Promise<T> {
  const now = Date.now();
  const memHit = memSeoCache.get(key);
  if (memHit && memHit.expiresAt > now) {
    return memHit.data as T;
  }

  try {
    const snapRes = await query(
      `SELECT value, updated_at FROM public.system_settings WHERE key = $1 LIMIT 1`,
      [key]
    );
    const row = snapRes.rows[0];
    if (row && row.value !== undefined && row.value !== null) {
      const hydrated = hydrateFn ? hydrateFn(row.value) : (row.value as T);
      memSeoCache.set(key, { data: hydrated, expiresAt: now + SEO_MEMORY_TTL_MS });

      const updatedMs = row.updated_at ? new Date(row.updated_at).getTime() : 0;
      if (now - updatedMs > SEO_SNAPSHOT_STALE_MS && !seoRefreshInFlight.has(key)) {
        seoRefreshInFlight.add(key);
        scheduleBackgroundRefresh(async () => {
          try {
            const fresh = await computeFn();
            await saveSeoSnapshot(key, fresh);
            memSeoCache.set(key, { data: fresh, expiresAt: Date.now() + SEO_MEMORY_TTL_MS });
          } catch (e) {
            console.warn("[seoFeeds] SWR refresh failed:", key, e);
          } finally {
            seoRefreshInFlight.delete(key);
          }
        });
      }
      return hydrated;
    }
  } catch (err) {
    console.warn("[seoFeeds] Snapshot lookup fallback:", key, err);
  }

  const fresh = await computeFn();
  await saveSeoSnapshot(key, fresh);
  memSeoCache.set(key, { data: fresh, expiresAt: Date.now() + SEO_MEMORY_TTL_MS });
  return fresh;
}

export interface SitemapEntry {
  loc: string;
  lastmod?: string;
}

export interface RssFeedItem {
  title: string;
  link: string;
  guid: string;
  description: string;
  category: string;
  pubDate: Date;
}

/**
 * XML 1.0 비허용 제어문자 제거 및 표준 특수문자 이스케이프
 */
export function escapeXml(value: string): string {
  return String(value || "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * 실제 DB/Git에 기록된 유효 시각만 파싱하며,
 * 1970년 Epoch 오염값·잘못된 문자열·미래 오염값은 즉시 undefined 처리합니다.
 * (렌더링 시점 new Date() 폴백 절대 금지)
 */
export function parseValidDate(raw: unknown): Date | undefined {
  if (!raw) return undefined;

  let parsed: Date | undefined;

  if (raw instanceof Date) {
    parsed = raw;
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;

    if (/^\d{8}$/.test(trimmed)) {
      const y = Number(trimmed.slice(0, 4));
      const m = Number(trimmed.slice(4, 6)) - 1;
      const d = Number(trimmed.slice(6, 8));
      parsed = new Date(Date.UTC(y, m, d));
    } else if (/^\d{6}$/.test(trimmed)) {
      const y = Number(trimmed.slice(0, 4));
      const m = Number(trimmed.slice(4, 6)) - 1;
      parsed = new Date(Date.UTC(y, m, 1));
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      parsed = new Date(`${trimmed}T00:00:00.000Z`);
    } else {
      parsed = new Date(trimmed);
    }
  } else {
    return undefined;
  }

  const ms = parsed.getTime();
  if (Number.isNaN(ms)) return undefined;
  if (ms < MIN_VALID_TIMESTAMP_MS) return undefined;
  // KST 날짜 문자열('YYYY-MM-DD')의 UTC 시차를 감안해 현재 시각 + 48시간 초과 미래값 차단
  if (ms > Date.now() + 48 * 60 * 60 * 1000) return undefined;

  return parsed;
}

/**
 * W3C Datetime(ISO 8601) 포맷 변환 (유효 시각이 없으면 undefined 반환)
 */
export function toW3CDate(raw: unknown): string | undefined {
  const valid = parseValidDate(raw);
  return valid ? valid.toISOString() : undefined;
}

function pickLatestIsoDate(
  ...candidates: Array<unknown>
): string | undefined {
  let bestMs = 0;
  for (const c of candidates) {
    const d = parseValidDate(c);
    if (d && d.getTime() > bestMs) {
      bestMs = d.getTime();
    }
  }
  return bestMs > 0 ? new Date(bestMs).toISOString() : undefined;
}

function extractLatestLastmod(entries: SitemapEntry[]): string | undefined {
  let bestMs = 0;
  for (const e of entries) {
    if (!e.lastmod) continue;
    const d = parseValidDate(e.lastmod);
    if (d && d.getTime() > bestMs) {
      bestMs = d.getTime();
    }
  }
  return bestMs > 0 ? new Date(bestMs).toISOString() : undefined;
}

/**
 * RSS 2.0 표준 RFC 822(1123) 날짜 포맷 변환
 */
export function toRfc822Date(date: Date): string {
  return date.toUTCString();
}

/**
 * 상권 분석 허브(src/app/stats/market-area/page.tsx)에 공식 수록된 전국 20대 핵심 행정동 코드
 */
const MARKET_AREA_DONG_CODES = [
  "1168064000", // 서울 강남구 역삼1동
  "1168065000", // 서울 강남구 역삼2동
  "1159062000", // 서울 동작구 사당1동
  "1111061500", // 서울 종로구 종로1.2.3.4가동
  "4113565500", // 경기 성남시 분당구 삼평동
  "2820051000", // 인천 남동구 구월1동
  "5111066000", // 강원 춘천시 퇴계동
  "3017064000", // 대전 서구 둔산2동
  "3611056000", // 세종특별자치시 보람동
  "4413356600", // 충남 천안시 서북구 불당1동
  "4311154500", // 충북 청주시 상당구 성안동
  "2635051000", // 부산 해운대구 우1동
  "2726051000", // 대구 수성구 범어1동
  "4812353000", // 경남 창원시 성산구 상남동
  "3114057000", // 울산 남구 삼산동
  "4711157000", // 경북 포항시 남구 제철동
  "1224074500", // 광주 서구 치평동
  "5211173000", // 전북 전주시 완산구 효자5동
  "1213080000", // 전남 여수시 여천동
  "5011066000", // 제주 제주시 노형동
];

/**
 * Sitemap Index(/sitemap.xml)용 하위 사이트맵 목록 및 각 섹션별 실제 최신 수정일 계산
 * - businesses.has_disclosures 영속 컬럼 + system_settings 스냅샷 갱신 시각 활용 (125K business_disclosures 풀스캔 제거)
 */
async function computeSitemapIndexEntries(): Promise<SitemapEntry[]> {
  let coreLastmod: string | undefined;
  let directoryLastmod: string | undefined;
  let formsLastmod: string | undefined;
  let companiesLastmod: string | undefined;

  try {
    const [dbRes, snapMetaRes] = await Promise.all([
      query(`
        SELECT
          (SELECT MAX(created_at) FROM public.document_templates WHERE created_at >= '2020-01-01'::timestamptz AND created_at <= NOW() + INTERVAL '2 days') AS max_tpl_dt,
          (
            SELECT MAX(
              GREATEST(
                CASE WHEN b.nts_last_sync_at >= '2020-01-01'::timestamptz AND b.nts_last_sync_at <= NOW() + INTERVAL '2 days' THEN b.nts_last_sync_at ELSE NULL END,
                CASE WHEN b.nps_last_sync_at >= '2020-01-01'::timestamptz AND b.nps_last_sync_at <= NOW() + INTERVAL '2 days' THEN b.nps_last_sync_at ELSE NULL END,
                CASE WHEN b.dart_last_sync_at >= '2020-01-01'::timestamptz AND b.dart_last_sync_at <= NOW() + INTERVAL '2 days' THEN b.dart_last_sync_at ELSE NULL END,
                CASE WHEN b.fin_last_sync_at >= '2020-01-01'::timestamptz AND b.fin_last_sync_at <= NOW() + INTERVAL '2 days' THEN b.fin_last_sync_at ELSE NULL END
              )
            )
            FROM public.businesses b
            WHERE ${TIER1_COMPANY_WHERE_SQL}
          ) AS max_biz_dt
      `),
      query(
        `SELECT key, updated_at
         FROM public.system_settings
         WHERE key = ANY($1::text[])
            OR key LIKE 'seo_feed_v3:sitemap_companies_%'
         ORDER BY key ASC`,
        [[
          SEO_SNAP_KEYS.sitemapCore,
          SEO_SNAP_KEYS.sitemapDirectory,
          SEO_SNAP_KEYS.sitemapForms,
          SEO_SNAP_KEYS.sitemapCompaniesShard1,
        ]]
      ),
    ]);

    const snapUpdatedMap = new Map<string, string>();
    const extraShardIndices: number[] = [];
    for (const r of snapMetaRes.rows) {
      const k = String(r.key);
      const iso = toW3CDate(r.updated_at);
      if (iso) snapUpdatedMap.set(k, iso);
      const m = /^seo_feed_v3:sitemap_companies_(\d+)$/.exec(k);
      if (m) {
        const idx = Number(m[1]);
        if (idx >= 2 && idx <= MAX_COMPANY_SITEMAP_SHARDS) {
          extraShardIndices.push(idx);
        }
      }
    }
    extraShardIndices.sort((a, b) => a - b);

    const row = dbRes.rows[0];
    const maxTplDt = toW3CDate(row?.max_tpl_dt);
    const maxBizDt = toW3CDate(row?.max_biz_dt);

    formsLastmod = pickLatestIsoDate(maxTplDt, snapUpdatedMap.get(SEO_SNAP_KEYS.sitemapForms));
    companiesLastmod = pickLatestIsoDate(maxBizDt, snapUpdatedMap.get(SEO_SNAP_KEYS.sitemapCompaniesShard1));
    directoryLastmod = pickLatestIsoDate(maxBizDt, snapUpdatedMap.get(SEO_SNAP_KEYS.sitemapDirectory));
    coreLastmod = pickLatestIsoDate(maxBizDt, maxTplDt, snapUpdatedMap.get(SEO_SNAP_KEYS.sitemapCore));

    const indexEntries: SitemapEntry[] = [
      { loc: `${SITE_URL}/sitemap/core.xml`, lastmod: coreLastmod },
      { loc: `${SITE_URL}/sitemap/directory.xml`, lastmod: directoryLastmod || companiesLastmod },
      { loc: `${SITE_URL}/sitemap/forms.xml`, lastmod: formsLastmod },
      { loc: `${SITE_URL}/sitemap/companies.xml`, lastmod: companiesLastmod },
    ];
    for (const idx of extraShardIndices) {
      indexEntries.push({
        loc: `${SITE_URL}${getCompanyShardPath(idx)}`,
        lastmod: pickLatestIsoDate(maxBizDt, snapUpdatedMap.get(getCompanyShardSnapKey(idx))),
      });
    }
    return indexEntries;
  } catch (err) {
    console.error("[seoFeeds] Failed to query sitemap index timestamps:", err);
  }

  return [
    { loc: `${SITE_URL}/sitemap/core.xml`, lastmod: coreLastmod },
    { loc: `${SITE_URL}/sitemap/directory.xml`, lastmod: directoryLastmod || companiesLastmod },
    { loc: `${SITE_URL}/sitemap/forms.xml`, lastmod: formsLastmod },
    { loc: `${SITE_URL}/sitemap/companies.xml`, lastmod: companiesLastmod },
  ];
}

export async function getSitemapIndexEntries(): Promise<SitemapEntry[]> {
  return getOrRefreshSeoSnapshot(SEO_SNAP_KEYS.sitemapIndexV3, computeSitemapIndexEntries);
}

/**
 * 1-1) /sitemap/directory.xml: 실데이터 기업 랭킹 · 전국 업무지구 · 핵심 산업군 디렉토리 허브
 */
async function computeDirectorySitemapEntries(): Promise<SitemapEntry[]> {
  let bizLastmod: string | undefined;
  try {
    const res = await query(`
      SELECT MAX(
        GREATEST(
          CASE WHEN nts_last_sync_at >= '2020-01-01'::timestamptz AND nts_last_sync_at <= NOW() + INTERVAL '2 days' THEN nts_last_sync_at ELSE NULL END,
          CASE WHEN nps_last_sync_at >= '2020-01-01'::timestamptz AND nps_last_sync_at <= NOW() + INTERVAL '2 days' THEN nps_last_sync_at ELSE NULL END,
          CASE WHEN dart_last_sync_at >= '2020-01-01'::timestamptz AND dart_last_sync_at <= NOW() + INTERVAL '2 days' THEN dart_last_sync_at ELSE NULL END,
          CASE WHEN fin_last_sync_at >= '2020-01-01'::timestamptz AND fin_last_sync_at <= NOW() + INTERVAL '2 days' THEN fin_last_sync_at ELSE NULL END
        )
      ) AS max_dt
      FROM public.businesses
      WHERE b_stt_cd = '01'
    `);
    bizLastmod = toW3CDate(res.rows[0]?.max_dt);
  } catch (err) {
    console.error("[seoFeeds] Failed to query directory sitemap timestamp:", err);
  }

  const [overview, combos] = await Promise.all([
    getDirectoryOverview(),
    getQualifyingRegionIndustryCombos().catch(() => []),
  ]);
  const entries: SitemapEntry[] = [
    { loc: `${SITE_URL}/directory`, lastmod: bizLastmod },
  ];

  for (const h of overview.rankingHubs) {
    entries.push({ loc: `${SITE_URL}/directory/ranking/${h.slug}`, lastmod: bizLastmod });
  }
  for (const h of overview.regionHubs) {
    entries.push({ loc: `${SITE_URL}/directory/region/${h.slug}`, lastmod: bizLastmod });
  }
  for (const h of overview.industryHubs) {
    entries.push({ loc: `${SITE_URL}/directory/industry/${h.slug}`, lastmod: bizLastmod });
  }
  for (const c of combos) {
    entries.push({
      loc: `${SITE_URL}/directory/combo/${c.regionSlug}/${c.industrySlug}`,
      lastmod: bizLastmod,
    });
  }
  for (const rv of FEATURED_RIVALRIES) {
    entries.push({ loc: `${SITE_URL}/compare/${rv.pairSlug}`, lastmod: bizLastmod });
  }

  return entries;
}

export async function getDirectorySitemapEntries(): Promise<SitemapEntry[]> {
  return getOrRefreshSeoSnapshot(SEO_SNAP_KEYS.sitemapDirectory, computeDirectorySitemapEntries);
}

/**
 * 1) /sitemap/core.xml: 핵심 서비스 허브, 통계/인사이트, 전국 20대 상권 행정동 리포트
 */
async function computeCoreSitemapEntries(): Promise<SitemapEntry[]> {
  let statsLastmod: string | undefined;
  let formsLastmod: string | undefined;

  try {
    const res = await query(`
      SELECT
        (
          SELECT MAX(
            GREATEST(
              CASE WHEN nts_last_sync_at >= '2020-01-01'::timestamptz AND nts_last_sync_at <= NOW() + INTERVAL '2 days' THEN nts_last_sync_at ELSE NULL END,
              CASE WHEN nps_last_sync_at >= '2020-01-01'::timestamptz AND nps_last_sync_at <= NOW() + INTERVAL '2 days' THEN nps_last_sync_at ELSE NULL END,
              CASE WHEN dart_last_sync_at >= '2020-01-01'::timestamptz AND dart_last_sync_at <= NOW() + INTERVAL '2 days' THEN dart_last_sync_at ELSE NULL END,
              CASE WHEN fin_last_sync_at >= '2020-01-01'::timestamptz AND fin_last_sync_at <= NOW() + INTERVAL '2 days' THEN fin_last_sync_at ELSE NULL END
            )
          )
          FROM public.businesses
          WHERE b_stt_cd = '01'
        ) AS max_biz_sync_dt,
        (SELECT MAX(created_at) FROM public.document_templates WHERE created_at >= '2020-01-01'::timestamptz AND created_at <= NOW() + INTERVAL '2 days') AS max_tpl_dt
    `);
    const row = res.rows[0];
    if (row) {
      statsLastmod = toW3CDate(row.max_biz_sync_dt);
      formsLastmod = toW3CDate(row.max_tpl_dt);
    }
  } catch (err) {
    console.error("[seoFeeds] Failed to query core sitemap timestamps:", err);
  }

  const entries: SitemapEntry[] = [
    { loc: `${SITE_URL}/` },
    { loc: `${SITE_URL}/bulk-check` },
    { loc: `${SITE_URL}/compare`, lastmod: statsLastmod },
    { loc: `${SITE_URL}/form`, lastmod: formsLastmod },
    { loc: `${SITE_URL}/insights`, lastmod: statsLastmod },
    { loc: `${SITE_URL}/stats/market-area` },
    { loc: `${SITE_URL}/stats/distribution`, lastmod: statsLastmod },
    { loc: `${SITE_URL}/stats/new-biz`, lastmod: statsLastmod },
    { loc: `${SITE_URL}/stats/active-rate`, lastmod: statsLastmod },
    { loc: `${SITE_URL}/extension` },
    { loc: `${SITE_URL}/partners` },
    { loc: `${SITE_URL}/terms` },
    { loc: `${SITE_URL}/privacy` },
  ];

  for (const dongCd of MARKET_AREA_DONG_CODES) {
    entries.push({
      loc: `${SITE_URL}/stats/market-area/${dongCd}`,
    });
  }

  return entries;
}

export async function getCoreSitemapEntries(): Promise<SitemapEntry[]> {
  return getOrRefreshSeoSnapshot(SEO_SNAP_KEYS.sitemapCore, computeCoreSitemapEntries);
}

/**
 * 2) /sitemap/forms.xml: 로컬+DB 고유 서식 전체(316종) + 실제 서식이 1건 이상 존재하는 정규화 태그 허브
 */
async function computeFormsSitemapEntries(): Promise<SitemapEntry[]> {
  interface MergedTpl {
    id: string;
    title: string;
    category: string;
    desc: string;
    tags: string[];
    createdAt?: Date;
  }

  const merged = new Map<string, MergedTpl>();

  for (const tpl of TEMPLATES) {
    merged.set(tpl.id, {
      id: tpl.id,
      title: tpl.title,
      category: tpl.category,
      desc: tpl.desc,
      tags: Array.isArray(tpl.tags) ? tpl.tags : [],
    });
  }

  try {
    const res = await query(`
      SELECT id, title, category, description AS desc, tags, created_at
      FROM document_templates
      ORDER BY popular DESC, id ASC
    `);
    for (const row of res.rows) {
      const validCreated = parseValidDate(row.created_at);
      const existing = merged.get(row.id);
      if (existing) {
        if (!existing.createdAt && validCreated) {
          existing.createdAt = validCreated;
        }
      } else if (row.id) {
        merged.set(row.id, {
          id: row.id,
          title: row.title || "",
          category: row.category || "행정",
          desc: row.desc || "",
          tags: Array.isArray(row.tags) ? row.tags : [],
          createdAt: validCreated,
        });
      }
    }
  } catch (err) {
    console.error("[seoFeeds] Failed to query document_templates for sitemap:", err);
  }

  const allTemplates = Array.from(merged.values());
  const entries: SitemapEntry[] = [];

  // 개별 서식 상세 페이지
  for (const tpl of allTemplates) {
    entries.push({
      loc: `${SITE_URL}/form/${encodeURIComponent(tpl.id)}`,
      lastmod: tpl.createdAt ? tpl.createdAt.toISOString() : undefined,
    });
  }

  // 소분류 태그 허브 (실제 매칭 서식이 1건 이상 존재하는 태그만 수록)
  for (const tag of CANONICAL_FORM_TAGS) {
    const matched = allTemplates.filter((tpl) => matchesTagRule(tpl, tag));
    if (matched.length === 0) continue;

    let latestTagMs = 0;
    for (const m of matched) {
      if (m.createdAt && m.createdAt.getTime() > latestTagMs) {
        latestTagMs = m.createdAt.getTime();
      }
    }

    entries.push({
      loc: `${SITE_URL}/form/tag/${encodeURIComponent(tag)}`,
      lastmod: latestTagMs > 0 ? new Date(latestTagMs).toISOString() : undefined,
    });
  }

  return entries;
}

export async function getFormsSitemapEntries(): Promise<SitemapEntry[]> {
  return getOrRefreshSeoSnapshot(SEO_SNAP_KEYS.sitemapForms, computeFormsSitemapEntries);
}

/**
 * 3) /sitemap/companies.xml 및 /sitemap/companies-N.xml:
 * 실데이터(국민연금 가입자 > 0, FSC 종업원/평균급여/외부감사인, 매출 재무제표, DART 공시, 상장 여부, 특허)가
 * 검증된 계속사업자 Tier 1 알짜 기업만 엄선하여 25,000건씩 샤딩 수록 (/biz/[b_no] 품질 게이트 100% 정렬)
 */
async function computeCompanySitemapShardEntries(shardIndex: number): Promise<SitemapEntry[]> {
  if (shardIndex < 1 || shardIndex > MAX_COMPANY_SITEMAP_SHARDS) return [];
  const offset = (shardIndex - 1) * COMPANY_SITEMAP_SHARD_SIZE;
  try {
    const res = await query(
      `SELECT
        b.b_no,
        GREATEST(
          CASE WHEN b.nts_last_sync_at >= '2020-01-01'::timestamptz AND b.nts_last_sync_at <= NOW() + INTERVAL '2 days' THEN b.nts_last_sync_at ELSE NULL END,
          CASE WHEN b.nps_last_sync_at >= '2020-01-01'::timestamptz AND b.nps_last_sync_at <= NOW() + INTERVAL '2 days' THEN b.nps_last_sync_at ELSE NULL END,
          CASE WHEN b.dart_last_sync_at >= '2020-01-01'::timestamptz AND b.dart_last_sync_at <= NOW() + INTERVAL '2 days' THEN b.dart_last_sync_at ELSE NULL END,
          CASE WHEN b.fin_last_sync_at >= '2020-01-01'::timestamptz AND b.fin_last_sync_at <= NOW() + INTERVAL '2 days' THEN b.fin_last_sync_at ELSE NULL END
        ) AS last_sync_at
      FROM public.businesses b
      WHERE ${TIER1_COMPANY_WHERE_SQL}
      ORDER BY b.nps_sbscrb_nmps DESC NULLS LAST, b.latest_revenue DESC NULLS LAST, b.b_no ASC
      LIMIT $1 OFFSET $2`,
      [COMPANY_SITEMAP_SHARD_SIZE, offset]
    );

    const entries: SitemapEntry[] = [];
    for (const row of res.rows) {
      const cleanBNo = String(row.b_no || "").replace(/[^0-9]/g, "");
      if (cleanBNo.length !== 10) continue;

      entries.push({
        loc: `${SITE_URL}/biz/${cleanBNo}`,
        lastmod: toW3CDate(row.last_sync_at),
      });
    }
    return entries;
  } catch (err) {
    console.error(`[seoFeeds] Failed to query Tier 1 companies shard #${shardIndex}:`, err);
    return [];
  }
}

export async function getCompanySitemapShardEntries(shardIndex: number): Promise<SitemapEntry[]> {
  if (!Number.isInteger(shardIndex) || shardIndex < 1 || shardIndex > MAX_COMPANY_SITEMAP_SHARDS) {
    return [];
  }
  const snapKey = getCompanyShardSnapKey(shardIndex);
  if (shardIndex === 1) {
    return getOrRefreshSeoSnapshot(snapKey, () => computeCompanySitemapShardEntries(1));
  }
  // 샤드 2..N은 존재하지 않는 샤드 요청 시 DB/스냅샷에 빈 배열을 영구 캐시하지 않도록 조회 후 저장
  const now = Date.now();
  const memHit = memSeoCache.get(snapKey);
  if (memHit && memHit.expiresAt > now) {
    return memHit.data as SitemapEntry[];
  }
  try {
    const snapRes = await query(
      `SELECT value, updated_at FROM public.system_settings WHERE key = $1 LIMIT 1`,
      [snapKey]
    );
    const row = snapRes.rows[0];
    if (row && Array.isArray(row.value)) {
      const hydrated = row.value as SitemapEntry[];
      memSeoCache.set(snapKey, { data: hydrated, expiresAt: now + SEO_MEMORY_TTL_MS });
      const updatedMs = row.updated_at ? new Date(row.updated_at).getTime() : 0;
      if (now - updatedMs > SEO_SNAPSHOT_STALE_MS && !seoRefreshInFlight.has(snapKey)) {
        seoRefreshInFlight.add(snapKey);
        scheduleBackgroundRefresh(async () => {
          try {
            const fresh = await computeCompanySitemapShardEntries(shardIndex);
            if (fresh.length > 0) {
              await saveSeoSnapshot(snapKey, fresh);
            }
            memSeoCache.set(snapKey, { data: fresh, expiresAt: Date.now() + SEO_MEMORY_TTL_MS });
          } finally {
            seoRefreshInFlight.delete(snapKey);
          }
        });
      }
      return hydrated;
    }
  } catch (err) {
    console.warn("[seoFeeds] Shard snapshot lookup skipped:", snapKey, err);
  }
  return [];
}

export async function getTier1CompanySitemapEntries(): Promise<SitemapEntry[]> {
  return getCompanySitemapShardEntries(1);
}

/**
 * 4) /rss.xml: 신규 출시 기능(실제 Git 출시일 고정) + 최근 추가 DB 표준 서식 + 최근 실제 동기화된 알짜 기업 리포트
 */
async function computeRssFeedItems(): Promise<RssFeedItem[]> {
  const items: RssFeedItem[] = [
    {
      title: "[업데이트] 마음데이타 무료 전자문서·표준서식 300+종 통합 센터 확장 오픈",
      link: `${SITE_URL}/form`,
      guid: `${SITE_URL}/form#update-2026-10-12`,
      description:
        "근로계약서, 사직서, 견적서, 발주서, 차용증, 내용증명 등 300여 종의 필수 기업·행정 표준 양식을 설치나 가입 없이 웹에서 즉시 작성하고 A4 PDF로 인쇄하세요.",
      category: "무료서식",
      pubDate: new Date("2026-10-12T16:39:04.344Z"),
    },
    {
      title: "[서비스안내] 전국 주요 행정동 실시간 상권 분석 및 점포 밀집도 리포트",
      link: `${SITE_URL}/stats/market-area`,
      guid: `${SITE_URL}/stats/market-area#launch-2026-06-11`,
      description:
        "서울 강남·판교·해운대·둔산·노형 등 전국 핵심 행정동 상권의 점포 분포와 업종별 밀집도를 지도 기반으로 분석합니다.",
      category: "상권분석",
      pubDate: new Date("2026-06-11T15:03:25+09:00"),
    },
    {
      title: "[서비스안내] 대한민국 기업 실데이터 인사이트 및 매출·고용 리더보드",
      link: `${SITE_URL}/insights`,
      guid: `${SITE_URL}/insights#launch-2026-06-11`,
      description:
        "국세청 납세상태 검증, 국민연금 가입 임직원 및 DART 재무제표를 실시간 SQL로 집계한 업종·지역별 분포와 상위 기업 리더보드를 확인하세요.",
      category: "데이터인사이트",
      pubDate: new Date("2026-06-11T15:03:25+09:00"),
    },
  ];

  // 최근 등록된 DB 서식 20건 (실제 유효 created_at 보유 항목만)
  try {
    const tplRes = await query(`
      SELECT id, title, category, description, created_at
      FROM document_templates
      WHERE created_at >= '2020-01-01'::timestamptz
      ORDER BY created_at DESC, id ASC
      LIMIT 20
    `);

    for (const row of tplRes.rows) {
      const pubDate = parseValidDate(row.created_at);
      if (!pubDate || !row.id || !row.title) continue;
      const url = `${SITE_URL}/form/${encodeURIComponent(row.id)}`;
      items.push({
        title: `[무료서식] ${row.title} 표준 양식 무료 작성 및 PDF 인쇄`,
        link: url,
        guid: url,
        description:
          row.description ||
          `${row.title} 표준 서식을 웹에서 바로 기입하고 A4 PDF 출력 및 전자서명을 진행할 수 있습니다.`,
        category: `무료서식/${row.category || "행정"}`,
        pubDate,
      });
    }
  } catch (err) {
    console.error("[seoFeeds] Failed to query recent templates for RSS:", err);
  }

  // 최근 실제 공공데이터 동기화가 수행된 Tier 1 알짜 기업 25건 (has_disclosures 영속 컬럼 직결)
  try {
    const bizRes = await query(`
      WITH ranked AS (
        SELECT
          b.b_no,
          b.b_nm,
          b.b_sector,
          b.b_adr,
          b.nps_sbscrb_nmps,
          GREATEST(
            CASE WHEN b.nts_last_sync_at >= '2020-01-01'::timestamptz AND b.nts_last_sync_at <= NOW() + INTERVAL '2 days' THEN b.nts_last_sync_at ELSE NULL END,
            CASE WHEN b.nps_last_sync_at >= '2020-01-01'::timestamptz AND b.nps_last_sync_at <= NOW() + INTERVAL '2 days' THEN b.nps_last_sync_at ELSE NULL END,
            CASE WHEN b.dart_last_sync_at >= '2020-01-01'::timestamptz AND b.dart_last_sync_at <= NOW() + INTERVAL '2 days' THEN b.dart_last_sync_at ELSE NULL END,
            CASE WHEN b.fin_last_sync_at >= '2020-01-01'::timestamptz AND b.fin_last_sync_at <= NOW() + INTERVAL '2 days' THEN b.fin_last_sync_at ELSE NULL END
          ) AS last_sync_at
        FROM public.businesses b
        WHERE b.b_stt_cd = '01'
          AND b.b_nm IS NOT NULL
          AND b.b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자', '불러오는 중...', '정보 조회 중...')
          AND (
            b.nps_sbscrb_nmps > 0
            OR b.market_board IN ('KOSPI', 'KOSDAQ')
            OR b.listing_status IN ('유가', '코스닥', '코넥스', '상장')
            OR b.latest_revenue > 0
            OR b.has_disclosures = true
          )
          AND NOT EXISTS (SELECT 1 FROM public.invalid_businesses inv WHERE inv.b_no = b.b_no)
      )
      SELECT b_no, b_nm, b_sector, b_adr, nps_sbscrb_nmps, last_sync_at
      FROM ranked
      WHERE last_sync_at IS NOT NULL
      ORDER BY last_sync_at DESC, nps_sbscrb_nmps DESC NULLS LAST
      LIMIT 25
    `);

    for (const row of bizRes.rows) {
      const cleanBNo = String(row.b_no || "").replace(/[^0-9]/g, "");
      const pubDate = parseValidDate(row.last_sync_at);
      if (cleanBNo.length !== 10 || !pubDate || !row.b_nm) continue;

      const formattedBNo = cleanBNo.replace(/(\d{3})(\d{2})(\d{5})/, "$1-$2-$3");
      const url = `${SITE_URL}/biz/${cleanBNo}`;
      const details: string[] = ["상태: 계속사업자"];
      if (row.b_sector && row.b_sector !== "-") details.push(`주업종: ${row.b_sector}`);
      if (Number(row.nps_sbscrb_nmps) > 0) {
        details.push(`국민연금 가입자: ${Number(row.nps_sbscrb_nmps).toLocaleString("ko-KR")}명`);
      }
      if (row.b_adr && row.b_adr !== "-") details.push(`소재지: ${row.b_adr}`);

      items.push({
        title: `[기업분석] ${row.b_nm} (${formattedBNo}) 실시간 사업자 상태 및 기업 리포트`,
        link: url,
        guid: url,
        description: `${row.b_nm}(사업자등록번호 ${formattedBNo}) 공공데이터 검증 분석 정보 — ${details.join(" | ")}`,
        category: "기업분석",
        pubDate,
      });
    }
  } catch (err) {
    console.error("[seoFeeds] Failed to query recent Tier 1 companies for RSS:", err);
  }

  items.sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime());
  return items;
}

export async function getRssFeedItems(): Promise<RssFeedItem[]> {
  return getOrRefreshSeoSnapshot(
    SEO_SNAP_KEYS.rss,
    computeRssFeedItems,
    (raw) => {
      if (!Array.isArray(raw)) return [];
      return raw
        .map((item: any) => ({
          title: String(item.title || ""),
          link: String(item.link || ""),
          guid: String(item.guid || ""),
          description: String(item.description || ""),
          category: String(item.category || ""),
          pubDate: new Date(item.pubDate),
        }))
        .filter((item) => !Number.isNaN(item.pubDate.getTime()));
    }
  );
}

export async function refreshRssFeedSnapshot(): Promise<number> {
  const rss = await computeRssFeedItems();
  await saveSeoSnapshot(SEO_SNAP_KEYS.rss, rss);
  return rss.length;
}

/**
 * CLI 시딩 및 24시간 주기 스냅샷 전체 강제 갱신 헬퍼
 * - Neon 0.25 CU RAM/CPU 피크 보호를 위해 6개 무거운 피드를 순차(1건씩) 재구축·저장
 * - sitemap.xml <lastmod>는 방금 재구축된 하위 스냅샷의 최신 유효 ISO 시각을 직접 반영
 */
export async function rebuildAllSeoFeedSnapshots() {
  const sitemapCore = await computeCoreSitemapEntries();
  await saveSeoSnapshot(SEO_SNAP_KEYS.sitemapCore, sitemapCore);
  memSeoCache.set(SEO_SNAP_KEYS.sitemapCore, {
    data: sitemapCore,
    expiresAt: Date.now() + SEO_MEMORY_TTL_MS,
  });

  const sitemapDirectory = await computeDirectorySitemapEntries();
  await saveSeoSnapshot(SEO_SNAP_KEYS.sitemapDirectory, sitemapDirectory);
  memSeoCache.set(SEO_SNAP_KEYS.sitemapDirectory, {
    data: sitemapDirectory,
    expiresAt: Date.now() + SEO_MEMORY_TTL_MS,
  });

  const sitemapForms = await computeFormsSitemapEntries();
  await saveSeoSnapshot(SEO_SNAP_KEYS.sitemapForms, sitemapForms);
  memSeoCache.set(SEO_SNAP_KEYS.sitemapForms, {
    data: sitemapForms,
    expiresAt: Date.now() + SEO_MEMORY_TTL_MS,
  });

  // Neon 0.25 CU OOM 원천 차단: 500K 단일 조회 대신 샤드별(25,000건) 순차 조회 후 즉시 저장
  const shardLastmods: Array<{ shard: number; count: number; lastmod?: string }> = [];
  let totalCompanyEntries = 0;
  for (let s = 1; s <= MAX_COMPANY_SITEMAP_SHARDS; s++) {
    const slice = await computeCompanySitemapShardEntries(s);
    if (slice.length === 0) break;
    const snapKey = getCompanyShardSnapKey(s);
    await saveSeoSnapshot(snapKey, slice);
    memSeoCache.set(snapKey, {
      data: slice,
      expiresAt: Date.now() + SEO_MEMORY_TTL_MS,
    });
    totalCompanyEntries += slice.length;
    shardLastmods.push({
      shard: s,
      count: slice.length,
      lastmod: extractLatestLastmod(slice),
    });
    if (slice.length < COMPANY_SITEMAP_SHARD_SIZE) break;
  }

  const companyShardCount = Math.max(1, shardLastmods.length);

  // 기존에 생성되었다가 현재 샤드 수를 초과한 이전 v3 샤드 정리
  const staleKeysRes = await query(
    `SELECT key FROM public.system_settings WHERE key LIKE 'seo_feed_v3:sitemap_companies_%'`
  );
  const staleKeysToDelete: string[] = [];
  for (const r of staleKeysRes.rows) {
    const m = /^seo_feed_v3:sitemap_companies_(\d+)$/.exec(String(r.key));
    if (m && Number(m[1]) > companyShardCount) {
      staleKeysToDelete.push(String(r.key));
    }
  }
  if (staleKeysToDelete.length > 0) {
    await query(`DELETE FROM public.system_settings WHERE key = ANY($1::text[])`, [staleKeysToDelete]);
  }

  const rss = await computeRssFeedItems();
  await saveSeoSnapshot(SEO_SNAP_KEYS.rss, rss);
  memSeoCache.set(SEO_SNAP_KEYS.rss, {
    data: rss,
    expiresAt: Date.now() + SEO_MEMORY_TTL_MS,
  });

  const rebuiltIso = new Date().toISOString();
  const companiesLastmod = pickLatestIsoDate(shardLastmods[0]?.lastmod, rebuiltIso);
  const directoryLastmod = pickLatestIsoDate(extractLatestLastmod(sitemapDirectory), companiesLastmod, rebuiltIso);
  const formsLastmod = pickLatestIsoDate(extractLatestLastmod(sitemapForms), rebuiltIso);
  const coreLastmod = pickLatestIsoDate(extractLatestLastmod(sitemapCore), companiesLastmod, formsLastmod, rebuiltIso);

  // 무중단 하위 호환: 배포 전 실서버(v2)가 읽는 4개 고정 인덱스 키도 최신 시각으로 병행 갱신
  const legacySitemapIndexV2: SitemapEntry[] = [
    { loc: `${SITE_URL}/sitemap/core.xml`, lastmod: coreLastmod },
    { loc: `${SITE_URL}/sitemap/directory.xml`, lastmod: directoryLastmod },
    { loc: `${SITE_URL}/sitemap/forms.xml`, lastmod: formsLastmod },
    { loc: `${SITE_URL}/sitemap/companies.xml`, lastmod: companiesLastmod },
  ];
  await saveSeoSnapshot(SEO_SNAP_KEYS.sitemapIndexLegacyV2, legacySitemapIndexV2);

  // v3 샤딩 인덱스
  const sitemapIndexV3: SitemapEntry[] = [...legacySitemapIndexV2];
  for (let s = 2; s <= companyShardCount; s++) {
    sitemapIndexV3.push({
      loc: `${SITE_URL}${getCompanyShardPath(s)}`,
      lastmod: pickLatestIsoDate(shardLastmods[s - 1]?.lastmod, rebuiltIso),
    });
  }
  await saveSeoSnapshot(SEO_SNAP_KEYS.sitemapIndexV3, sitemapIndexV3);
  memSeoCache.set(SEO_SNAP_KEYS.sitemapIndexV3, {
    data: sitemapIndexV3,
    expiresAt: Date.now() + SEO_MEMORY_TTL_MS,
  });

  return {
    sitemapIndex: sitemapIndexV3.length,
    sitemapCore: sitemapCore.length,
    sitemapDirectory: sitemapDirectory.length,
    sitemapForms: sitemapForms.length,
    sitemapCompaniesTotal: totalCompanyEntries,
    companyShardCount,
    rss: rss.length,
  };
}

/**
 * Sitemap Index XML 직렬화
 */
export function buildSitemapIndexXml(entries: SitemapEntry[]): string {
  const body = entries
    .map((entry) => {
      const lastmodTag = entry.lastmod ? `\n    <lastmod>${escapeXml(entry.lastmod)}</lastmod>` : "";
      return `  <sitemap>\n    <loc>${escapeXml(entry.loc)}</loc>${lastmodTag}\n  </sitemap>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</sitemapindex>\n`;
}

/**
 * 하위 Sitemap Urlset XML 직렬화
 */
export function buildUrlsetXml(entries: SitemapEntry[]): string {
  const body = entries
    .map((entry) => {
      const lastmodTag = entry.lastmod ? `\n    <lastmod>${escapeXml(entry.lastmod)}</lastmod>` : "";
      return `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>${lastmodTag}\n  </url>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

/**
 * 표준 RSS 2.0 XML 직렬화 (Naver 웹마스터 도구 & Google/RSS 리더 완벽 호환)
 */
export function buildRssXml(items: RssFeedItem[]): string {
  const latestPubDate = items.length > 0 ? toRfc822Date(items[0].pubDate) : undefined;
  const lastBuildTag = latestPubDate ? `\n    <lastBuildDate>${escapeXml(latestPubDate)}</lastBuildDate>` : "";

  const itemsXml = items
    .map(
      (item) => `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.link)}</link>
      <guid isPermaLink="${item.guid === item.link ? "true" : "false"}">${escapeXml(item.guid)}</guid>
      <description>${escapeXml(item.description)}</description>
      <category>${escapeXml(item.category)}</category>
      <pubDate>${escapeXml(toRfc822Date(item.pubDate))}</pubDate>
    </item>`
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>마음데이타 (MaumData) — 기업 분석 · 무료 서식 · 전자계약 업데이트</title>
    <link>${SITE_URL}</link>
    <description>국세청 실시간 사업자 상태 조회, 검증된 기업 재무·고용 분석 리포트, 300+종 무료 전자문서 양식 및 비대면 전자계약 서비스의 최신 소식을 전해드립니다.</description>
    <language>ko</language>
    <atom:link href="${SITE_URL}/rss.xml" rel="self" type="application/rss+xml" />${lastBuildTag}
${itemsXml}
  </channel>
</rss>
`;
}
