/**
 * 마음데이타 전자계약 보관함: 회원 세션 & 로컬 캐싱 헬퍼
 */

const STORAGE_KEY = "maumdata_recent_contracts_v1";
const TOKENS_STORAGE_KEY = "maumdata_recent_contract_tokens_v2";
const USER_STORAGE_KEY = "maumdata_contract_user_v1";

export interface LocalContractRef {
  id: string;
  signToken: string;
}

export interface ContractUser {
  id: string;
  email: string;
  name: string;
  company?: string;
  provider: "kakao" | "google" | "naver" | "quick";
  sessionToken?: string;
}

export function isNativeAppWebView(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.userAgent !== "string") {
    return false;
  }
  return /MAUMDATA_APP|MAUMDATA_IOS/i.test(navigator.userAgent);
}

export function getLoggedInUser(): ContractUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.id !== "string" || typeof parsed.email !== "string") {
      return null;
    }
    if (!isNativeAppWebView() && Object.prototype.hasOwnProperty.call(parsed, "sessionToken")) {
      const { sessionToken: _omit, ...safeUser } = parsed as ContractUser;
      void _omit;
      try {
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(safeUser));
      } catch {
        // 프라이빗 모드 등 저장소 쓰기 불가 환경 안전 무시
      }
      return safeUser;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setLoggedInUser(user: ContractUser | null): void {
  if (typeof window === "undefined") return;
  try {
    if (user) {
      let payloadToStore: ContractUser = user;
      if (!isNativeAppWebView() && Object.prototype.hasOwnProperty.call(user, "sessionToken")) {
        const { sessionToken: _omit, ...safeUser } = user;
        void _omit;
        payloadToStore = safeUser;
      }
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(payloadToStore));
    } else {
      localStorage.removeItem(USER_STORAGE_KEY);
    }
    window.dispatchEvent(new Event("maumdata-auth-change"));
  } catch (e) {
    console.warn("Failed to set user in local storage", e);
  }
}

export function getContractAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  const user = getLoggedInUser();
  if (isNativeAppWebView() && user?.sessionToken) {
    headers["Authorization"] = `Bearer ${user.sessionToken}`;
  }
  return headers;
}

export function saveContractToLocal(contractId: string, signToken?: string): void {
  if (typeof window === "undefined" || !contractId) return;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    const filtered = list.filter((id) => id !== contractId);
    filtered.unshift(contractId);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered.slice(0, 50)));

    if (signToken && typeof signToken === "string" && signToken.trim().length > 0) {
      const rawRefs = localStorage.getItem(TOKENS_STORAGE_KEY);
      const refs: LocalContractRef[] = rawRefs ? JSON.parse(rawRefs) : [];
      const nextRefs = refs.filter((r) => r && r.id !== contractId);
      nextRefs.unshift({ id: contractId, signToken: signToken.trim() });
      localStorage.setItem(TOKENS_STORAGE_KEY, JSON.stringify(nextRefs.slice(0, 50)));
    }
  } catch (e) {
    console.warn("Failed to save contract to local storage", e);
  }
}

export function getLocalContractIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function getLocalContractRefs(): LocalContractRef[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(TOKENS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is LocalContractRef =>
          Boolean(item && typeof item.id === "string" && typeof item.signToken === "string")
      )
      .slice(0, 50);
  } catch {
    return [];
  }
}

export function removeContractFromLocal(contractId: string): void {
  if (typeof window === "undefined" || !contractId) return;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const list: string[] = JSON.parse(raw);
      const filtered = list.filter((id) => id !== contractId);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
    }
    const rawRefs = localStorage.getItem(TOKENS_STORAGE_KEY);
    if (rawRefs) {
      const refs: LocalContractRef[] = JSON.parse(rawRefs);
      const nextRefs = refs.filter((r) => r && r.id !== contractId);
      localStorage.setItem(TOKENS_STORAGE_KEY, JSON.stringify(nextRefs));
    }
  } catch {
    // ignore
  }
}
