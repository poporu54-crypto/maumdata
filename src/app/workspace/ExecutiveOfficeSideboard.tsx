"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import type { OwnedBusinessSummary } from "@/lib/businessOwnerDb";
import { showAppToast } from "@/lib/appBridge";
import {
  computeProfileChecklist,
  formatBNoDisplay,
  type WorkspaceContractSummary,
} from "./workspaceShared";

interface ExecutiveOfficeSideboardProps {
  userId: string;
  primaryBiz: OwnedBusinessSummary | null;
  contractSummary: WorkspaceContractSummary;
  onOpenVerify: () => void;
  onOpenStudio: (bNo: string) => void;
}

export default function ExecutiveOfficeSideboard({
  userId,
  primaryBiz,
  contractSummary,
  onOpenVerify,
  onOpenStudio,
}: ExecutiveOfficeSideboardProps) {
  const memoStorageKey = `maumdata_office_memo_v1_${userId}`;
  const [memo, setMemo] = useState("");
  const [memoSavedAt, setMemoSavedAt] = useState<string>("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(memoStorageKey);
      if (typeof saved === "string") {
        setMemo(saved.slice(0, 600));
      }
    } catch {
      // ignore storage errors
    }
  }, [memoStorageKey]);

  const handleMemoChange = (val: string) => {
    const trimmed = val.slice(0, 600);
    setMemo(trimmed);
    try {
      localStorage.setItem(memoStorageKey, trimmed);
      setMemoSavedAt(
        new Date().toLocaleTimeString("ko-KR", {
          hour: "2-digit",
          minute: "2-digit",
        })
      );
    } catch {
      // ignore
    }
  };

  const handleCopyReportLink = async () => {
    if (!primaryBiz) return;
    const url = `https://www.maumdata.com/biz/${primaryBiz.bNo}`;
    try {
      await navigator.clipboard.writeText(url);
      showAppToast("공식 기업 리포트 링크가 복사되었습니다.");
    } catch {
      showAppToast(`리포트 주소: ${url}`);
    }
  };

  const checklist = computeProfileChecklist(primaryBiz?.profile);

  return (
    <aside style={{ display: "flex", flexDirection: "column", gap: "18px", minWidth: 0 }}>
      {/* 1. 브랜드 홍보 완성 체크리스트 (또는 인증 온보딩) */}
      <div
        className="card"
        style={{
          padding: "20px",
          borderRadius: "20px",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-card)",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        {primaryBiz ? (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
              <div>
                <div style={{ fontSize: "0.73rem", fontWeight: 800, color: "var(--color-primary)" }}>
                  BRAND & PR READINESS
                </div>
                <h3 style={{ margin: "2px 0 0 0", fontSize: "1rem", fontWeight: 850 }}>
                  브랜드 홍보 완성도
                </h3>
              </div>
              <span
                style={{
                  fontSize: "0.86rem",
                  fontWeight: 900,
                  color: "var(--color-primary)",
                  padding: "4px 10px",
                  borderRadius: "999px",
                  backgroundColor: "var(--color-primary-light)",
                }}
              >
                {checklist.percent}%
              </span>
            </div>

            <div
              style={{
                width: "100%",
                height: "8px",
                borderRadius: "999px",
                backgroundColor: "var(--bg-color-main)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${checklist.percent}%`,
                  height: "100%",
                  borderRadius: "999px",
                  background: "linear-gradient(90deg, #2563eb 0%, #38bdf8 100%)",
                  transition: "width 0.3s ease",
                }}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {checklist.items.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onOpenStudio(primaryBiz.bNo)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    padding: "7px 10px",
                    borderRadius: "10px",
                    border: "1px solid var(--color-border)",
                    backgroundColor: "var(--bg-color-main)",
                    color: item.done ? "var(--color-text-sub)" : "var(--color-text-main)",
                    fontSize: "0.8rem",
                    fontWeight: item.done ? 600 : 750,
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <span>
                    {item.done ? "✅ " : "⬜ "}
                    {item.label}
                  </span>
                  {!item.done && (
                    <span style={{ fontSize: "0.72rem", color: "var(--color-primary)", fontWeight: 800 }}>
                      채우기 ➔
                    </span>
                  )}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div>
              <div style={{ fontSize: "0.73rem", fontWeight: 800, color: "var(--color-primary)" }}>
                FIRST OFFICE SETUP
              </div>
              <h3 style={{ margin: "2px 0 0 0", fontSize: "1rem", fontWeight: 850 }}>
                임원실 시작 3단계
              </h3>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "0.82rem", color: "var(--color-text-sub)" }}>
              <div style={{ padding: "9px 11px", borderRadius: "10px", backgroundColor: "var(--bg-color-main)", border: "1px solid var(--color-border)" }}>
                1. 사업자등록번호 조회 후 공식 인증 신청
              </div>
              <div style={{ padding: "9px 11px", borderRadius: "10px", backgroundColor: "var(--bg-color-main)", border: "1px solid var(--color-border)" }}>
                2. 로고 · 커버 테마 · 채용 공고 배너 꾸미기
              </div>
              <div style={{ padding: "9px 11px", borderRadius: "10px", backgroundColor: "var(--bg-color-main)", border: "1px solid var(--color-border)" }}>
                3. 급여 · 재무 · 밸류에이션 노출 여부 제어
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenVerify}
              style={{
                padding: "10px 14px",
                borderRadius: "10px",
                border: "none",
                backgroundColor: "var(--color-primary)",
                color: "#ffffff",
                fontWeight: 800,
                fontSize: "0.84rem",
                cursor: "pointer",
              }}
            >
              우리 회사 공식 인증 시작하기 ➔
            </button>
          </>
        )}
      </div>

      {/* 2. 임원실 책상 메모장 */}
      <div
        className="card"
        style={{
          padding: "20px",
          borderRadius: "20px",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-card)",
          display: "flex",
          flexDirection: "column",
          gap: "10px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
          <div>
            <div style={{ fontSize: "0.72rem", fontWeight: 800, color: "#d97706" }}>
              EXECUTIVE DESK PAD
            </div>
            <h3 style={{ margin: "2px 0 0 0", fontSize: "0.98rem", fontWeight: 850 }}>
              🗒️ 임원실 책상 메모장
            </h3>
          </div>
          {memo.length > 0 && (
            <button
              type="button"
              onClick={() => handleMemoChange("")}
              style={{
                padding: "4px 8px",
                borderRadius: "7px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-main)",
                color: "var(--color-text-desc)",
                fontSize: "0.72rem",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              비우기
            </button>
          )}
        </div>

        <textarea
          value={memo}
          onChange={(e) => handleMemoChange(e.target.value)}
          rows={4}
          maxLength={600}
          placeholder="거래처 미팅 일정, 계약 체크리스트, 채용 안내 문구 초안 등을 자유롭게 적어두세요. (현재 브라우저에 자동 저장)"
          style={{
            width: "100%",
            padding: "11px 12px",
            borderRadius: "12px",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--bg-color-main)",
            color: "var(--color-text-main)",
            fontSize: "0.84rem",
            lineHeight: 1.55,
            resize: "vertical",
            boxSizing: "border-box",
          }}
        />
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: "0.72rem",
            color: "var(--color-text-desc)",
          }}
        >
          <span>{memoSavedAt ? `자동 저장됨 (${memoSavedAt})` : "입력 즉시 로컬 저장"}</span>
          <span>{memo.length}/600</span>
        </div>
      </div>

      {/* 3. 최근 전자계약 서류함 */}
      <div
        className="card"
        style={{
          padding: "20px",
          borderRadius: "20px",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-card)",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
          <div>
            <div style={{ fontSize: "0.72rem", fontWeight: 800, color: "var(--color-primary)" }}>
              CONTRACT BRIEFCASE
            </div>
            <h3 style={{ margin: "2px 0 0 0", fontSize: "0.98rem", fontWeight: 850 }}>
              📁 최근 전자계약 서류함
            </h3>
          </div>
          <Link
            href="/contracts"
            prefetch={false}
            style={{ fontSize: "0.76rem", fontWeight: 800, color: "var(--color-primary)" }}
          >
            전체 보기 ➔
          </Link>
        </div>

        {contractSummary.recent.length === 0 ? (
          <div
            style={{
              padding: "14px",
              borderRadius: "12px",
              backgroundColor: "var(--bg-color-main)",
              border: "1px dashed var(--color-border)",
              fontSize: "0.81rem",
              color: "var(--color-text-sub)",
              lineHeight: 1.55,
            }}
          >
            아직 체결하거나 발송한 전자계약서가 없습니다.
            <div style={{ marginTop: "8px" }}>
              <Link
                href="/form/contract"
                prefetch={false}
                style={{ fontWeight: 800, color: "var(--color-primary)" }}
              >
                표준 근로계약서 작성하러 가기 ➔
              </Link>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {contractSummary.recent.map((c) => {
              const isCompleted = c.status.toUpperCase() === "COMPLETED";
              return (
                <Link
                  key={c.id}
                  href="/contracts"
                  prefetch={false}
                  style={{
                    padding: "10px 12px",
                    borderRadius: "12px",
                    border: "1px solid var(--color-border)",
                    backgroundColor: "var(--bg-color-main)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "10px",
                    color: "inherit",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: "0.84rem",
                        fontWeight: 800,
                        color: "var(--color-text-main)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {c.title}
                    </div>
                    <div style={{ fontSize: "0.74rem", color: "var(--color-text-desc)", marginTop: "2px" }}>
                      {c.counterparty} · {new Date(c.createdAt).toLocaleDateString("ko-KR")}
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: "0.7rem",
                      fontWeight: 800,
                      padding: "3px 7px",
                      borderRadius: "6px",
                      backgroundColor: isCompleted
                        ? "var(--color-success-bg)"
                        : "var(--color-warning-bg)",
                      color: isCompleted
                        ? "var(--color-success-text)"
                        : "var(--color-warning-text)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {isCompleted ? "체결 완료" : "서명 대기"}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. 디지털 기업 리포트 공유 명함 */}
      {primaryBiz && (
        <div
          style={{
            padding: "20px",
            borderRadius: "20px",
            background: "linear-gradient(145deg, #0f172a 0%, #1e293b 100%)",
            color: "#f8fafc",
            border: "1px solid rgba(148, 163, 184, 0.25)",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.7rem", fontWeight: 800, color: "#93c5fd", letterSpacing: "0.06em" }}>
              OFFICIAL BUSINESS CARD
            </span>
            <span style={{ fontSize: "0.72rem", color: "#cbd5e1" }}>
              {formatBNoDisplay(primaryBiz.bNo)}
            </span>
          </div>
          <div>
            <div style={{ fontSize: "1.08rem", fontWeight: 850, color: "#ffffff" }}>
              {primaryBiz.companyName}
            </div>
            <div style={{ fontSize: "0.78rem", color: "#cbd5e1", marginTop: "3px" }}>
              {primaryBiz.sector || "공식 인증 기업"} · {primaryBiz.role}
            </div>
          </div>
          <div style={{ display: "flex", gap: "8px", paddingTop: "4px" }}>
            <button
              type="button"
              onClick={handleCopyReportLink}
              style={{
                flex: 1,
                padding: "9px 12px",
                borderRadius: "10px",
                border: "none",
                backgroundColor: "#3182f6",
                color: "#ffffff",
                fontSize: "0.8rem",
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              🔗 기업 리포트 링크 복사
            </button>
            <Link
              href={`/biz/${primaryBiz.bNo}`}
              prefetch={false}
              style={{
                padding: "9px 12px",
                borderRadius: "10px",
                border: "1px solid rgba(255,255,255,0.22)",
                backgroundColor: "rgba(255,255,255,0.08)",
                color: "#ffffff",
                fontSize: "0.8rem",
                fontWeight: 700,
              }}
            >
              열기 ↗
            </Link>
          </div>
        </div>
      )}
    </aside>
  );
}
