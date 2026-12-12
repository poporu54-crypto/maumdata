import { TEMPLATES } from "@/app/form/templatesData";
import { query } from "@/lib/db";
import { matchesTagRule } from "@/lib/tagRules";

export interface TemplateSummary {
  id: string;
  title: string;
  category: string;
  desc: string;
  popular: boolean;
  tags: string[];
  fieldLabels: string[];
  totalFields: number;
}

function summarizeFields(fields: any[] | undefined | null): {
  fieldLabels: string[];
  totalFields: number;
} {
  if (!Array.isArray(fields) || fields.length === 0) {
    return { fieldLabels: [], totalFields: 0 };
  }
  const nonList = fields.filter((f) => f && f.type !== "list" && typeof f.label === "string");
  return {
    fieldLabels: nonList.slice(0, 4).map((f) => f.label),
    totalFields: fields.length,
  };
}

let cachedAllTemplateSummaries: TemplateSummary[] | null = null;
let cachedAllTemplateSummariesMap: Map<string, TemplateSummary> | null = null;
let cachedAllTemplateSummariesAt = 0;
let inFlightAllTemplateSummaries: Promise<TemplateSummary[]> | null = null;
const TEMPLATE_SUMMARIES_TTL_MS = 10 * 60 * 1000; // 10분 서버 인메모리 캐시

/**
 * 서버 전용: 로컬(TEMPLATES) + DB(document_templates) 전체 서식을 병합한 뒤,
 * 무거운 본문 레이아웃(layout)과 초기값(initialValues)을 완전히 제거하고
 * 목록/태그 카드 렌더링에 필요한 최소 요약 데이터만 반환합니다.
 */
export async function getAllTemplateSummariesServer(): Promise<TemplateSummary[]> {
  const now = Date.now();
  if (cachedAllTemplateSummaries && now - cachedAllTemplateSummariesAt < TEMPLATE_SUMMARIES_TTL_MS) {
    return cachedAllTemplateSummaries;
  }

  const loadTask = async (): Promise<TemplateSummary[]> => {
    const merged = new Map<string, TemplateSummary>();

    for (const tpl of TEMPLATES) {
      const { fieldLabels, totalFields } = summarizeFields(tpl.fields);
      merged.set(tpl.id, {
        id: tpl.id,
        title: tpl.title,
        category: tpl.category,
        desc: tpl.desc,
        popular: Boolean(tpl.popular),
        tags: Array.isArray(tpl.tags) ? tpl.tags : [],
        fieldLabels,
        totalFields,
      });
    }

    try {
      const res = await query(
        `SELECT
           id,
           title,
           category,
           description AS desc,
           popular,
           tags,
           CASE
             WHEN jsonb_typeof(fields) = 'array' THEN jsonb_array_length(fields)
             ELSE 0
           END AS total_fields,
           COALESCE(
             (
               SELECT jsonb_agg(lbl)
               FROM (
                 SELECT elem->>'label' AS lbl
                 FROM jsonb_array_elements(
                   CASE WHEN jsonb_typeof(fields) = 'array' THEN fields ELSE '[]'::jsonb END
                 ) AS elem
                 WHERE COALESCE(elem->>'type', '') <> 'list'
                   AND elem->>'label' IS NOT NULL
                 LIMIT 4
               ) sub
             ),
             '[]'::jsonb
           ) AS field_labels
         FROM document_templates
         ORDER BY popular DESC, title ASC`
      );
      for (const row of res.rows) {
        if (!merged.has(row.id)) {
          const fieldLabels = Array.isArray(row.field_labels)
            ? row.field_labels.filter((l: unknown): l is string => typeof l === "string").slice(0, 4)
            : [];
          const totalFields = Number(row.total_fields) || 0;
          merged.set(row.id, {
            id: row.id,
            title: row.title || "",
            category: row.category || "행정",
            desc: row.desc || "",
            popular: Boolean(row.popular),
            tags: Array.isArray(row.tags) ? row.tags : [],
            fieldLabels,
            totalFields,
          });
        }
      }
    } catch (err) {
      console.error("[formSummaries] Failed to load DB template summaries:", err);
    }

    const list = Array.from(merged.values());
    cachedAllTemplateSummaries = list;
    cachedAllTemplateSummariesMap = merged;
    cachedAllTemplateSummariesAt = Date.now();
    return list;
  };

  if (!inFlightAllTemplateSummaries) {
    inFlightAllTemplateSummaries = loadTask().finally(() => {
      inFlightAllTemplateSummaries = null;
    });
  }

  if (cachedAllTemplateSummaries) {
    return cachedAllTemplateSummaries;
  }

  return inFlightAllTemplateSummaries;
}

/**
 * 서버 전용: 단일 templateId의 경량 서식 요약 조회 (OG 이미지 등 단건 메타/존재 확인용)
 * 10분 서버 메모리 맵(O(1)) 조회로 무효한 ID 봇 스캔 시 DB 쿼리 폭탄을 원천 차단합니다.
 */
export async function getTemplateSummaryByIdServer(
  templateId: string
): Promise<TemplateSummary | null> {
  const cleanId = (templateId || "").trim();
  if (!cleanId || cleanId.length > 120) {
    return null;
  }
  await getAllTemplateSummariesServer();
  return cachedAllTemplateSummariesMap?.get(cleanId) ?? null;
}

/**
 * 서버 전용: 특정 태그에 부합하는 경량 서식 요약 목록 반환
 */
export async function getTagTemplateSummariesServer(tag: string): Promise<TemplateSummary[]> {
  const all = await getAllTemplateSummariesServer();
  return all.filter((tpl) => matchesTagRule(tpl, tag));
}

/**
 * 서버 전용: 서식 상세 하단 내부 링크용 동일 카테고리 추천 서식 조회 (초경량 쿼리)
 */
export async function getRelatedTemplateSummariesServer(
  category: string,
  excludeId: string,
  limit: number = 8
): Promise<Pick<TemplateSummary, "id" | "title" | "category" | "desc" | "popular">[]> {
  const merged = new Map<string, Pick<TemplateSummary, "id" | "title" | "category" | "desc" | "popular">>();

  for (const tpl of TEMPLATES) {
    if (tpl.id !== excludeId && tpl.category === category) {
      merged.set(tpl.id, {
        id: tpl.id,
        title: tpl.title,
        category: tpl.category,
        desc: tpl.desc,
        popular: Boolean(tpl.popular),
      });
    }
  }

  try {
    const res = await query(
      `SELECT id, title, category, description AS desc, popular
       FROM document_templates
       WHERE category = $1 AND id != $2
       ORDER BY popular DESC, title ASC
       LIMIT $3`,
      [category, excludeId, limit]
    );
    for (const row of res.rows) {
      if (!merged.has(row.id)) {
        merged.set(row.id, {
          id: row.id,
          title: row.title || "",
          category: row.category || category,
          desc: row.desc || "",
          popular: Boolean(row.popular),
        });
      }
    }
  } catch (err) {
    console.error("[formSummaries] Failed to load related template summaries:", err);
  }

  return Array.from(merged.values()).slice(0, limit);
}
