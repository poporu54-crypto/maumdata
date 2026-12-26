"use client";

import React, { useMemo, useState } from "react";
import { estimateNetMonthlySalary2026 } from "@/lib/salaryEstimator";
import { saveOrDownloadBlob, showAppToast, vibrateDevice } from "@/lib/appBridge";

export interface CompareShareCompanySummary {
  name: string;
  bNo: string;
  marketBoard: "KOSPI" | "KOSDAQ" | null;
  employees: number;
  estimatedSalaryManwon: number | null;
  estimatedSalaryLabel: string | null;
  disclosedSalaryManwon?: number | null;
  disclosedSalaryLabel?: string | null;
  revenueLabel: string;
  opMarginLabel: string;
  patentLabel: string;
}

type SalaryBasisMode = "disclosed" | "nps";

export default function CompareShareCardClient({
  companyA,
  companyB,
}: {
  companyA: CompareShareCompanySummary;
  companyB: CompareShareCompanySummary;
}) {
  const hasAnyDisclosed = Boolean(
    (companyA.disclosedSalaryManwon && companyA.disclosedSalaryManwon > 0) ||
      (companyB.disclosedSalaryManwon && companyB.disclosedSalaryManwon > 0)
  );
  const [saving, setSaving] = useState(false);
  const [salaryMode, setSalaryMode] = useState<SalaryBasisMode>(
    hasAnyDisclosed ? "disclosed" : "nps"
  );

  const pickSalary = (c: CompareShareCompanySummary) => {
    if (salaryMode === "disclosed" && c.disclosedSalaryManwon && c.disclosedSalaryLabel) {
      return {
        manwon: c.disclosedSalaryManwon,
        label: c.disclosedSalaryLabel,
        sourceLabel: "금융위 공시",
      };
    }
    if (c.estimatedSalaryManwon && c.estimatedSalaryLabel) {
      return {
        manwon: c.estimatedSalaryManwon,
        label: c.estimatedSalaryLabel,
        sourceLabel: "국민연금 추정",
      };
    }
    return { manwon: null, label: null, sourceLabel: null };
  };

  const salA = pickSalary(companyA);
  const salB = pickSalary(companyB);

  const netA = useMemo(
    () => (salA.manwon ? estimateNetMonthlySalary2026(salA.manwon) : null),
    [salA.manwon]
  );
  const netB = useMemo(
    () => (salB.manwon ? estimateNetMonthlySalary2026(salB.manwon) : null),
    [salB.manwon]
  );

  const netDiffWon = netA && netB ? netA.netMonthlyWon - netB.netMonthlyWon : null;

  const handleSavePng = async () => {
    if (saving || typeof document === "undefined") return;
    setSaving(true);
    vibrateDevice(25);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 675;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("NO_CANVAS");

      // Background gradient
      const bg = ctx.createLinearGradient(0, 0, 1200, 675);
      bg.addColorStop(0, "#0f172a");
      bg.addColorStop(0.5, "#172554");
      bg.addColorStop(1, "#0f172a");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1200, 675);

      // Subtle glow circles
      ctx.fillStyle = "rgba(59, 130, 246, 0.16)";
      ctx.beginPath();
      ctx.arc(190, 120, 220, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(16, 185, 129, 0.12)";
      ctx.beginPath();
      ctx.arc(1020, 560, 240, 0, Math.PI * 2);
      ctx.fill();

      // Header
      ctx.fillStyle = "#93c5fd";
      ctx.font = "700 22px 'Pretendard', 'Malgun Gothic', sans-serif";
      ctx.fillText("MAUMDATA 1:1 SPEC COMPARE", 64, 68);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 20px 'Pretendard', 'Malgun Gothic', sans-serif";
      ctx.textAlign = "right";
      ctx.fillText("maumdata.com", 1136, 68);
      ctx.textAlign = "left";

      // Title
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 42px 'Pretendard', 'Malgun Gothic', sans-serif";
      const titleA = companyA.name.length > 14 ? `${companyA.name.slice(0, 14)}…` : companyA.name;
      const titleB = companyB.name.length > 14 ? `${companyB.name.slice(0, 14)}…` : companyB.name;
      ctx.fillText(titleA, 64, 146);

      ctx.fillStyle = "#60a5fa";
      ctx.font = "800 28px 'Pretendard', 'Malgun Gothic', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("VS", 600, 142);

      ctx.fillStyle = "#ffffff";
      ctx.font = "800 42px 'Pretendard', 'Malgun Gothic', sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(titleB, 1136, 146);
      ctx.textAlign = "left";

      // Badges
      if (companyA.marketBoard) {
        ctx.fillStyle = "#38bdf8";
        ctx.font = "700 18px 'Pretendard', 'Malgun Gothic', sans-serif";
        ctx.fillText(`${companyA.marketBoard} · ${companyA.bNo}`, 64, 178);
      }
      if (companyB.marketBoard) {
        ctx.fillStyle = "#34d399";
        ctx.font = "700 18px 'Pretendard', 'Malgun Gothic', sans-serif";
        ctx.textAlign = "right";
        ctx.fillText(`${companyB.marketBoard} · ${companyB.bNo}`, 1136, 178);
        ctx.textAlign = "left";
      }

      // Metric rows
      const rows = [
        {
          label: "상시 임직원",
          a: companyA.employees > 0 ? `${companyA.employees.toLocaleString("ko-KR")}명` : "-",
          b: companyB.employees > 0 ? `${companyB.employees.toLocaleString("ko-KR")}명` : "-",
        },
        {
          label: salaryMode === "disclosed" ? "평균연봉 (공시우선)" : "추정 평균연봉 (연금)",
          a: salA.label ? `${salA.label}` : "-",
          b: salB.label ? `${salB.label}` : "-",
        },
        {
          label: "예상 세후 월급 (2026)",
          a: netA ? `약 ${netA.netMonthlyWon.toLocaleString("ko-KR")}원` : "-",
          b: netB ? `약 ${netB.netMonthlyWon.toLocaleString("ko-KR")}원` : "-",
        },
        {
          label: "결산 매출액",
          a: companyA.revenueLabel,
          b: companyB.revenueLabel,
        },
        {
          label: "영업이익률",
          a: companyA.opMarginLabel,
          b: companyB.opMarginLabel,
        },
        {
          label: "특허 보유·출원",
          a: companyA.patentLabel,
          b: companyB.patentLabel,
        },
      ];

      rows.forEach((row, i) => {
        const y = 216 + i * 64;
        ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.03)";
        ctx.fillRect(64, y, 1072, 54);

        ctx.fillStyle = "#f8fafc";
        ctx.font = "700 24px 'Pretendard', 'Malgun Gothic', sans-serif";
        ctx.fillText(row.a, 92, y + 35);

        ctx.fillStyle = "#94a3b8";
        ctx.font = "700 20px 'Pretendard', 'Malgun Gothic', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(row.label, 600, y + 34);

        ctx.fillStyle = "#f8fafc";
        ctx.font = "700 24px 'Pretendard', 'Malgun Gothic', sans-serif";
        ctx.textAlign = "right";
        ctx.fillText(row.b, 1108, y + 35);
        ctx.textAlign = "left";
      });

      // Footer note
      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 17px 'Pretendard', 'Malgun Gothic', sans-serif";
      ctx.fillText(
        salaryMode === "disclosed"
          ? "※ 금융위 공시 평균급여 우선(미공시 시 국민연금 역산) 및 2026년 4대보험(국민 4.75%, 건보 3.595%, 장기요양 13.14%, 고용 0.9%) 근사 기준"
          : "※ 국민연금 고지액 역산 추정 연봉(상한 약 7,908만원) 및 2026년 4대보험 간이 근사 기준",
        64,
        636
      );

      await new Promise<void>((resolve, reject) => {
        canvas.toBlob(async (blob) => {
          if (!blob) {
            reject(new Error("BLOB_FAIL"));
            return;
          }
          const safeFile = `maumdata_compare_${companyA.bNo}_vs_${companyB.bNo}.png`;
          await saveOrDownloadBlob({
            blob,
            fileName: safeFile,
            mimeType: "image/png",
          });
          resolve();
        }, "image/png");
      });

      showAppToast("비교 요약 카드 PNG 이미지를 저장했습니다.");
    } catch {
      showAppToast("이미지 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      className="card"
      style={{
        padding: "24px",
        borderRadius: "20px",
        border: "1px solid var(--color-border)",
        backgroundColor: "var(--bg-color-card)",
        marginBottom: "28px",
        display: "flex",
        flexDirection: "column",
        gap: "16px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div>
          <h2
            style={{
              margin: 0,
              fontSize: "1.12rem",
              fontWeight: 850,
              color: "var(--color-text-main)",
            }}
          >
            💰 2026년 4대보험 기준 예상 세후 월 실수령액 비교
          </h2>
          <p
            style={{
              margin: "4px 0 0 0",
              fontSize: "0.8rem",
              color: "var(--color-text-desc)",
              wordBreak: "keep-all",
            }}
          >
            {salaryMode === "disclosed"
              ? "금융위 공시 1인 평균급여 우선(미공시 시 국민연금 추정) · 본인 1인 · 비과세 식대 20만원 가정 근사치입니다."
              : "국민연금 추정 평균연봉 기준(상한 연 약 7,908만원 한계 있음) · 본인 1인 · 비과세 식대 20만원 가정 근사치입니다."}
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
          {hasAnyDisclosed && (
            <div
              style={{
                display: "inline-flex",
                padding: "3px",
                borderRadius: "999px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-main)",
              }}
            >
              {(
                [
                  { key: "disclosed", label: "🏛️ 공시 급여 우선" },
                  { key: "nps", label: "📊 국민연금 추정" },
                ] as const
              ).map((opt) => {
                const active = salaryMode === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setSalaryMode(opt.key)}
                    style={{
                      padding: "6px 11px",
                      borderRadius: "999px",
                      border: "none",
                      backgroundColor: active ? "var(--color-primary)" : "transparent",
                      color: active ? "#ffffff" : "var(--color-text-sub)",
                      fontSize: "0.76rem",
                      fontWeight: 700,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleSavePng()}
            disabled={saving}
            style={{
              padding: "10px 16px",
              borderRadius: "10px",
              border: "1px solid var(--color-primary)",
              backgroundColor: "var(--color-primary)",
              color: "#ffffff",
              fontSize: "0.84rem",
              fontWeight: 800,
              cursor: saving ? "wait" : "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {saving ? "이미지 생성 중..." : "📸 스펙 비교 카드 PNG 저장"}
          </button>
        </div>
      </div>

      {(netA || netB) && (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))",
              gap: "12px",
            }}
          >
            {[
              { company: companyA, net: netA, sal: salA, tone: "var(--color-info-text)" },
              { company: companyB, net: netB, sal: salB, tone: "var(--color-success-text)" },
            ].map(({ company, net, sal, tone }) => (
              <div
                key={company.bNo}
                style={{
                  padding: "16px 18px",
                  borderRadius: "14px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-main)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                  <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--color-text-sub)" }}>
                    {company.name}
                  </div>
                  {sal.sourceLabel && sal.label && (
                    <span
                      style={{
                        fontSize: "0.68rem",
                        fontWeight: 700,
                        padding: "2px 7px",
                        borderRadius: "999px",
                        backgroundColor: "var(--bg-color-card)",
                        border: "1px solid var(--color-border)",
                        color: sal.sourceLabel === "금융위 공시" ? "var(--color-info-text)" : "var(--color-text-desc)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      연 {sal.label} ({sal.sourceLabel})
                    </span>
                  )}
                </div>
                <div style={{ fontSize: "1.45rem", fontWeight: 900, color: net ? tone : "var(--color-text-desc)" }}>
                  {net ? `월 약 ${net.netMonthlyWon.toLocaleString("ko-KR")}원` : "연봉 미연동"}
                </div>
                {net && (
                  <div style={{ fontSize: "0.76rem", color: "var(--color-text-desc)", lineHeight: 1.5 }}>
                    세전 월 {net.grossMonthlyWon.toLocaleString("ko-KR")}원 · 공제 합계{" "}
                    {net.totalDeductionWon.toLocaleString("ko-KR")}원
                    <br />
                    (연금 {net.nationalPensionWon.toLocaleString("ko-KR")} · 건보+요양{" "}
                    {(net.healthInsuranceWon + net.longTermCareWon).toLocaleString("ko-KR")} · 고용{" "}
                    {net.employmentInsuranceWon.toLocaleString("ko-KR")} · 소득세 등{" "}
                    {(net.incomeTaxWon + net.localIncomeTaxWon).toLocaleString("ko-KR")})
                  </div>
                )}
              </div>
            ))}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "8px",
              fontSize: "0.82rem",
              color: "var(--color-text-sub)",
            }}
          >
            <span>
              {netDiffWon !== null && netDiffWon !== 0 ? (
                <>
                  예상 세후 월 실수령 차이:{" "}
                  <strong style={{ color: "var(--color-primary)" }}>
                    {netDiffWon > 0 ? companyA.name : companyB.name}
                  </strong>
                  이(가) 월 약{" "}
                  <strong>{Math.abs(netDiffWon).toLocaleString("ko-KR")}원</strong> 더 높습니다.
                </>
              ) : (
                "실제 연봉·부양가족 수·비과세 항목에 따라 수령액이 달라집니다."
              )}
            </span>
            <a
              href="https://www.maumcalc.com"
              target="_blank"
              rel="noopener"
              style={{
                fontWeight: 700,
                color: "var(--color-primary)",
                textDecoration: "none",
                whiteSpace: "nowrap",
              }}
            >
              마음계산기에서 정밀 계산 ↗
            </a>
          </div>
        </>
      )}
    </section>
  );
}
