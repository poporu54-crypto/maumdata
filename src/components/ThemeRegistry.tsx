"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { syncAppTheme, vibrateDevice } from "@/lib/appBridge";

type Theme = "light" | "dark";

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeRegistry");
  }
  return context;
};

export default function ThemeRegistry({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    let resolvedTheme: Theme = "light";
    try {
      const savedTheme = localStorage.getItem("theme") as Theme | null;
      if (savedTheme === "light" || savedTheme === "dark") {
        resolvedTheme = savedTheme;
      } else if (window.matchMedia?.("(prefers-color-scheme: dark)")?.matches) {
        resolvedTheme = "dark";
      }
    } catch {
      resolvedTheme = "light";
    }
    setTheme(resolvedTheme);
    document.documentElement.setAttribute("data-theme", resolvedTheme);
    syncAppTheme(resolvedTheme);
    setMounted(true);
  }, []);

  const toggleTheme = () => {
    vibrateDevice(15);
    const nextTheme: Theme = theme === "light" ? "dark" : "light";
    setTheme(nextTheme);
    try {
      localStorage.setItem("theme", nextTheme);
    } catch {
      // ignore storage restrictions
    }
    const root = document.documentElement;
    root.classList.add("theme-switching");
    root.setAttribute("data-theme", nextTheme);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        root.classList.remove("theme-switching");
      });
    });
    syncAppTheme(nextTheme);
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
      {mounted && <ThemeButtonPortal theme={theme} toggleTheme={toggleTheme} />}
    </ThemeContext.Provider>
  );
}

function ThemeButtonPortal({ theme, toggleTheme }: { theme: Theme; toggleTheme: () => void }) {
  const [targets, setTargets] = useState<Element[]>([]);

  useEffect(() => {
    const found: Element[] = [];
    const desktopSlot = document.getElementById("theme-toggle-container");
    const mobileSlot = document.getElementById("mobile-theme-toggle-slot");
    if (desktopSlot) found.push(desktopSlot);
    if (mobileSlot) found.push(mobileSlot);
    setTargets(found);
  }, []);

  if (targets.length === 0) return null;

  return (
    <>
      {targets.map((target, idx) =>
        createPortal(
          <button
            key={idx}
            type="button"
            className="theme-toggle-btn"
            onClick={toggleTheme}
            title={theme === "light" ? "다크 모드로 전환" : "라이트 모드로 전환"}
            aria-label={theme === "light" ? "다크 모드로 전환" : "라이트 모드로 전환"}
          >
            {theme === "light" ? (
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            ) : (
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2" />
                <path d="M12 20v2" />
                <path d="m4.93 4.93 1.41 1.41" />
                <path d="m17.66 17.66 1.41 1.41" />
                <path d="M2 12h2" />
                <path d="M20 12h2" />
                <path d="m6.34 17.66-1.41 1.41" />
                <path d="m19.07 4.93-1.41 1.41" />
              </svg>
            )}
          </button>,
          target
        )
      )}
    </>
  );
}
