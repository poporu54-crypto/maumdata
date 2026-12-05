import { ImageResponse } from "next/og";
import { pool } from "@/lib/db";
import { getKoreanOgFonts } from "@/lib/ogFont";
import { getTemplateById } from "../templatesData";

export const runtime = "nodejs";
export const alt = "마음데이타 무료 표준 문서 서식";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 86400;

function truncateText(text: string, maxLen: number): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1)}…`;
}

export default async function FormOpenGraphImage({
  params,
}: {
  params: Promise<{ templateId: string }>;
}) {
  const { templateId } = await params;

  let title = "무료 표준 문서 서식";
  let category = "비즈니스";
  let description =
    "회원가입이나 프로그램 설치 없이 웹에서 바로 작성하고 A4 규격 PDF로 즉시 저장·인쇄할 수 있는 표준 양식입니다.";

  const localTpl = getTemplateById(templateId);
  if (localTpl) {
    title = localTpl.title;
    category = localTpl.category || "행정";
    if (localTpl.desc) description = localTpl.desc;
  } else if (templateId) {
    try {
      const res = await pool.query<{
        title: string | null;
        category: string | null;
        description: string | null;
      }>(
        `SELECT title, category, description
         FROM public.document_templates
         WHERE id = $1
         LIMIT 1`,
        [templateId]
      );
      const row = res.rows[0];
      if (row?.title) {
        title = row.title;
        category = row.category || "행정";
        if (row.description) description = row.description;
      }
    } catch (err) {
      console.warn("[form/opengraph-image] DB query failed:", err);
    }
  }

  const displayTitle = truncateText(title, 24);
  const displayDesc = truncateText(description, 88);
  const titleFontSize =
    displayTitle.length <= 8 ? 58 : displayTitle.length <= 14 ? 48 : displayTitle.length <= 20 ? 40 : 34;

  const featurePills = ["무료 즉시 작성", "A4 원클릭 PDF", "전자서명 · 도장", "로그인 없음"];

  const fontText = [
    "마음데이타 FORM · 무료 서식 센터",
    `${category} 표준 서식`,
    `무료 ${displayTitle} 양식`,
    displayTitle,
    displayDesc,
    ...featurePills,
    "A4 표준규격",
    "인",
    "설치·회원가입 없이 웹에서 바로 작성 및 인쇄",
    "maumdata.com/form",
  ].join("");

  const fonts = await getKoreanOgFonts(fontText);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "linear-gradient(135deg, #0b1328 0%, #15254d 58%, #1e293b 100%)",
          color: "#f8fafc",
          padding: "44px 54px 36px 54px",
          fontFamily: '"Noto Sans KR", sans-serif',
          position: "relative",
        }}
      >
        {/* 상단 포인트 라인 */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: "8px",
            background: "linear-gradient(90deg, #3b82f6 0%, #6366f1 55%, #38bdf8 100%)",
          }}
        />

        {/* 메인 2컬럼 영역 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "44px",
            width: "100%",
            flex: 1,
          }}
        >
          {/* 좌측 텍스트 및 핵심 기능 배지 */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              flex: 1,
              gap: "20px",
            }}
          >
            {/* 브랜드 + 카테고리 배지 */}
            <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "8px 16px",
                  borderRadius: "999px",
                  background: "rgba(59, 130, 246, 0.2)",
                  border: "1px solid rgba(96, 165, 250, 0.4)",
                  color: "#bfdbfe",
                  fontSize: "18px",
                  fontWeight: 700,
                }}
              >
                <span>마음데이타 FORM</span>
              </div>

              <div
                style={{
                  display: "flex",
                  padding: "8px 16px",
                  borderRadius: "999px",
                  background: "rgba(16, 185, 129, 0.16)",
                  border: "1px solid rgba(52, 211, 153, 0.4)",
                  color: "#6ee7b7",
                  fontSize: "18px",
                  fontWeight: 700,
                }}
              >
                {`${category} 표준 서식`}
              </div>
            </div>

            {/* 서식 제목 */}
            <div
              style={{
                fontSize: `${titleFontSize}px`,
                fontWeight: 700,
                color: "#ffffff",
                letterSpacing: "-0.03em",
                lineHeight: 1.18,
              }}
            >
              {displayTitle}
            </div>

            {/* 설명 */}
            <div
              style={{
                fontSize: "22px",
                fontWeight: 400,
                color: "#cbd5e1",
                lineHeight: 1.5,
              }}
            >
              {displayDesc}
            </div>

            {/* 하이라이트 기능 칩 4개 */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginTop: "6px" }}>
              {featurePills.map((pill) => (
                <div
                  key={pill}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    padding: "10px 18px",
                    borderRadius: "12px",
                    background: "rgba(255, 255, 255, 0.08)",
                    border: "1px solid rgba(148, 163, 184, 0.28)",
                    color: "#f1f5f9",
                    fontSize: "18px",
                    fontWeight: 700,
                  }}
                >
                  {pill}
                </div>
              ))}
            </div>
          </div>

          {/* 우측 A4 표준 서식 미리보기 카드 */}
          <div
            style={{
              width: "310px",
              height: "430px",
              borderRadius: "18px",
              background: "#ffffff",
              color: "#0f172a",
              padding: "28px 26px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              boxShadow: "0 24px 60px rgba(0, 0, 0, 0.45)",
              flexShrink: 0,
            }}
          >
            {/* 문서 상단 헤더 */}
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span
                  style={{
                    fontSize: "13px",
                    fontWeight: 700,
                    color: "#2563eb",
                    background: "#eff6ff",
                    padding: "4px 10px",
                    borderRadius: "6px",
                  }}
                >
                  A4 표준규격
                </span>
                <span style={{ fontSize: "13px", fontWeight: 700, color: "#64748b" }}>
                  {category}
                </span>
              </div>

              <div
                style={{
                  fontSize: displayTitle.length <= 10 ? "24px" : "19px",
                  fontWeight: 700,
                  color: "#0f172a",
                  textAlign: "center",
                  padding: "12px 0",
                  borderTop: "2px solid #0f172a",
                  borderBottom: "1px solid #cbd5e1",
                }}
              >
                {truncateText(displayTitle, 14)}
              </div>

              {/* 양식 표 모형 라인 */}
              <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "6px" }}>
                {[
                  { w1: "32%", w2: "62%" },
                  { w1: "32%", w2: "50%" },
                  { w1: "32%", w2: "68%" },
                  { w1: "100%", w2: "" },
                  { w1: "86%", w2: "" },
                  { w1: "72%", w2: "" },
                ].map((line, idx) => (
                  <div key={idx} style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    <div
                      style={{
                        width: line.w1,
                        height: idx < 3 ? "22px" : "12px",
                        borderRadius: "4px",
                        background: idx < 3 ? "#f1f5f9" : "#e2e8f0",
                      }}
                    />
                    {line.w2 && (
                      <div
                        style={{
                          width: line.w2,
                          height: "22px",
                          borderRadius: "4px",
                          background: "#f8fafc",
                          border: "1px solid #e2e8f0",
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* 하단 날인 영역 */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "flex-end",
                gap: "10px",
                borderTop: "1px solid #e2e8f0",
                paddingTop: "14px",
              }}
            >
              <div style={{ width: "92px", height: "12px", borderRadius: "4px", background: "#cbd5e1" }} />
              <div
                style={{
                  width: "40px",
                  height: "40px",
                  borderRadius: "999px",
                  border: "2.5px solid #dc2626",
                  color: "#dc2626",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "18px",
                  fontWeight: 700,
                }}
              >
                인
              </div>
            </div>
          </div>
        </div>

        {/* 푸터 스트립 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(148, 163, 184, 0.22)",
            paddingTop: "16px",
          }}
        >
          <span style={{ fontSize: "18px", fontWeight: 400, color: "#94a3b8" }}>
            설치·회원가입 없이 웹에서 바로 작성 및 인쇄
          </span>
          <span style={{ fontSize: "20px", fontWeight: 700, color: "#60a5fa" }}>
            maumdata.com/form
          </span>
        </div>
      </div>
    ),
    {
      ...size,
      ...(fonts.length > 0 ? { fonts } : {}),
    }
  );
}
