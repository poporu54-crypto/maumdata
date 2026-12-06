"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

interface SyncTriggerProps {
  bNo: string;
  isNew?: boolean;
}

export default function SyncTrigger({ bNo, isNew }: SyncTriggerProps) {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "syncing" | "success" | "error">("idle");
  const [message, setMessage] = useState("");
  const [canRetry, setCanRetry] = useState(false);

  const isMountedRef = useRef(true);
  const runIdRef = useRef(0);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  const clearScheduledTimers = useCallback(() => {
    for (const t of timersRef.current) {
      clearTimeout(t);
    }
    timersRef.current = [];
  }, []);

  const scheduleDelay = useCallback((ms: number) => {
    return new Promise<void>((resolve) => {
      const id = setTimeout(() => {
        timersRef.current = timersRef.current.filter((t) => t !== id);
        resolve();
      }, ms);
      timersRef.current.push(id);
    });
  }, []);

  const executeSync = useCallback(
    async (attempt: number, activeRunId: number) => {
      if (!isMountedRef.current || runIdRef.current !== activeRunId) return;

      setStatus("syncing");
      setCanRetry(false);
      setMessage(
        attempt === 1
          ? "국세청 및 공공 데이터베이스 실시간 연동을 시작합니다..."
          : "공공기관 응답이 지연되어 자동으로 다시 조회하고 있습니다..."
      );

      try {
        if (attempt === 1) {
          await scheduleDelay(800);
          if (!isMountedRef.current || runIdRef.current !== activeRunId) return;
          setMessage("기업 기본 정보 및 재무 지표를 빌드하는 중입니다. 잠시만 기다려 주세요...");
        }

        const response = await fetch(`/api/biz/${bNo}/sync`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
        });

        let result: any = null;
        try {
          result = await response.json();
        } catch {
          result = null;
        }

        if (!isMountedRef.current || runIdRef.current !== activeRunId) return;

        const isTransientFailure =
          response.status === 503 ||
          !response.ok ||
          !result ||
          result.success !== true;

        if (isTransientFailure) {
          const serverReason =
            result?.message ||
            result?.error ||
            (response.status === 503
              ? "국세청 및 공공기관 API 응답이 일시적으로 지연되고 있습니다."
              : "실시간 기업 정보 조회에 실패했습니다.");

          if (attempt === 1 && (response.status === 503 || result?.success === false)) {
            setMessage("공공기관 응답이 지연되어 2.5초 후 자동으로 한 번 더 조회합니다...");
            await scheduleDelay(2500);
            if (!isMountedRef.current || runIdRef.current !== activeRunId) return;
            await executeSync(2, activeRunId);
            return;
          }

          setStatus("error");
          setCanRetry(true);
          setMessage(serverReason);
          return;
        }

        if (result.isInvalid) {
          setStatus("error");
          setCanRetry(false);
          setMessage(
            "조회 결과 국세청에 등록되지 않은 사업자등록번호로 확인되었습니다. 잠시 후 안내 창으로 이동합니다."
          );
          const id = setTimeout(() => {
            if (isMountedRef.current) router.refresh();
          }, 2000);
          timersRef.current.push(id);
        } else {
          setStatus("success");
          setCanRetry(false);
          setMessage("실시간 동기화가 성공적으로 완료되었습니다! 잠시 후 화면이 갱신됩니다.");
          const id = setTimeout(() => {
            if (isMountedRef.current) router.refresh();
          }, 1500);
          timersRef.current.push(id);
        }
      } catch (err: any) {
        if (!isMountedRef.current || runIdRef.current !== activeRunId) return;
        if (attempt === 1) {
          setMessage("네트워크 응답이 지연되어 2.5초 후 자동으로 다시 조회합니다...");
          await scheduleDelay(2500);
          if (!isMountedRef.current || runIdRef.current !== activeRunId) return;
          await executeSync(2, activeRunId);
          return;
        }
        setStatus("error");
        setCanRetry(true);
        setMessage(err?.message || "정보 수집 중 일시적인 통신 오류가 발생했습니다.");
        console.error("[Sync Error]", err);
      }
    },
    [bNo, router, scheduleDelay]
  );

  useEffect(() => {
    isMountedRef.current = true;
    if (!isNew) return;

    const currentRunId = ++runIdRef.current;
    void executeSync(1, currentRunId);

    return () => {
      isMountedRef.current = false;
      clearScheduledTimers();
    };
  }, [bNo, isNew, executeSync, clearScheduledTimers]);

  const handleManualRetry = () => {
    clearScheduledTimers();
    const currentRunId = ++runIdRef.current;
    void executeSync(1, currentRunId);
  };

  if (!isNew || status === "idle") return null;

  const getThemeStyles = () => {
    switch (status) {
      case "syncing":
        return {
          borderColor: "rgba(49, 130, 246, 0.4)",
          textColor: "var(--color-text-main)",
          barColor: "linear-gradient(90deg, #3182f6, #60a5fa)",
          spinnerBorder: "#3182f6",
        };
      case "success":
        return {
          borderColor: "rgba(45, 202, 115, 0.4)",
          textColor: "var(--color-success)",
          barColor: "#2dca73",
          spinnerBorder: "#2dca73",
        };
      case "error":
        return {
          borderColor: "rgba(240, 68, 56, 0.4)",
          textColor: "var(--color-danger)",
          barColor: "#f04438",
          spinnerBorder: "#f04438",
        };
    }
  };

  const theme = getThemeStyles();

  return (
    <div
      style={{
        position: "relative",
        padding: "20px 24px",
        borderRadius: "16px",
        backgroundColor: "var(--bg-color-card)",
        backdropFilter: "blur(16px)",
        WebkitBackdropFilter: "blur(16px)",
        border: `1px solid ${theme.borderColor}`,
        boxShadow: "var(--shadow-sm)",
        display: "flex",
        flexDirection: "column",
        gap: "14px",
        overflow: "hidden",
        transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
        marginBottom: "24px",
      }}
    >
      {status === "syncing" && (
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            height: "4px",
            width: "100%",
            background: "rgba(49, 130, 246, 0.08)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              position: "relative",
              height: "100%",
              width: "35%",
              background: theme.barColor,
              borderRadius: "2px",
              animation: "mdSyncProgressPulse 1.8s infinite ease-in-out",
            }}
          />
        </div>
      )}

      {status !== "syncing" && (
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            height: "4px",
            width: "100%",
            background: theme.barColor,
            transition: "width 0.5s ease-out",
          }}
        />
      )}

      <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
        <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
          {status === "syncing" ? (
            <div
              style={{
                width: "22px",
                height: "22px",
                border: "3px solid rgba(49, 130, 246, 0.15)",
                borderTop: `3px solid ${theme.spinnerBorder}`,
                borderRadius: "50%",
                animation: "mdSyncSpin 0.8s linear infinite",
              }}
            />
          ) : status === "success" ? (
            <div
              style={{
                width: "22px",
                height: "22px",
                borderRadius: "50%",
                backgroundColor: "rgba(45, 202, 115, 0.15)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#2dca73",
                fontWeight: 800,
                fontSize: "0.85rem",
              }}
            >
              ✓
            </div>
          ) : (
            <div
              style={{
                width: "22px",
                height: "22px",
                borderRadius: "50%",
                backgroundColor: "rgba(240, 68, 56, 0.15)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#f04438",
                fontWeight: 800,
                fontSize: "0.85rem",
              }}
            >
              !
            </div>
          )}
        </div>

        <div style={{ flex: 1, minWidth: "200px" }}>
          <div
            style={{
              fontSize: "0.95rem",
              fontWeight: 700,
              color: theme.textColor,
              lineHeight: 1.4,
              transition: "all 0.3s ease",
            }}
          >
            {message}
          </div>
          {status === "syncing" && (
            <div
              style={{
                fontSize: "0.78rem",
                color: "var(--color-text-desc)",
                marginTop: "4px",
                fontWeight: 500,
              }}
            >
              * 국세청 및 공공기관 API로부터 실시간 기업 정보를 불러오고 있습니다. 완료 즉시 화면이 자동으로 갱신됩니다.
            </div>
          )}
        </div>

        {status === "error" && canRetry && (
          <button
            type="button"
            onClick={handleManualRetry}
            style={{
              padding: "9px 16px",
              borderRadius: "10px",
              border: "1px solid var(--color-primary)",
              backgroundColor: "var(--color-primary)",
              color: "#ffffff",
              fontSize: "0.84rem",
              fontWeight: 800,
              cursor: "pointer",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            🔄 다시 조회하기
          </button>
        )}
      </div>

      <style>{`
        @keyframes mdSyncSpin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        @keyframes mdSyncProgressPulse {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(300%); }
        }
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.55; }
        }
      `}</style>
    </div>
  );
}
