/**
 * 전역(모든 IP 합산) 외부 공공 API 쿼터 서킷 브레이커 (Sliding-Window Budget Guard)
 *
 * 분산 IP 봇이 IP당 Rate Limit을 우회하여 공용 `DATA_PORTAL_SERVICE_KEY` / `DART_API_KEY`
 * 일일·시간당 쿼터를 고갈시키는 것을 방지합니다.
 * - 버킷 수 상한(128개) 및 버킷당 고정 크기 슬롯(초당 60슬롯 + 분당 60슬롯 = O(1) 메모리)으로
 *   서버리스 환경에서도 메모리 누수 없이 동작합니다.
 */

export interface ExternalApiBudgetOptions {
  maxPerMinute: number;
  maxPerHour: number;
  cost?: number;
}

export interface ExternalApiBudgetResult {
  allowed: boolean;
  retryAfterSec: number;
  remainingMinute: number;
  remainingHour: number;
}

interface TimeSlot {
  tick: number;
  count: number;
}

interface BudgetBucketState {
  minuteSlots: TimeSlot[]; // 60 x 1s slots (1분 슬라이딩 윈도우)
  hourSlots: TimeSlot[];   // 60 x 1m slots (1시간 슬라이딩 윈도우)
  lastUsedAt: number;
}

const MAX_BUDGET_BUCKETS = 128;
const SLOTS_PER_WINDOW = 60;
const STALE_BUCKET_MS = 2 * 60 * 60 * 1000; // 2시간 미사용 버킷 정리 대상

const globalBudgetStore = globalThis as unknown as {
  __maumdataExternalApiBudgetStore?: Map<string, BudgetBucketState>;
};

function getStore(): Map<string, BudgetBucketState> {
  if (!globalBudgetStore.__maumdataExternalApiBudgetStore) {
    globalBudgetStore.__maumdataExternalApiBudgetStore = new Map();
  }
  return globalBudgetStore.__maumdataExternalApiBudgetStore;
}

function createEmptySlots(): TimeSlot[] {
  const slots: TimeSlot[] = new Array(SLOTS_PER_WINDOW);
  for (let i = 0; i < SLOTS_PER_WINDOW; i++) {
    slots[i] = { tick: -1, count: 0 };
  }
  return slots;
}

function getOrCreateBucket(bucket: string, now: number): BudgetBucketState {
  const store = getStore();
  const existing = store.get(bucket);
  if (existing) {
    existing.lastUsedAt = now;
    return existing;
  }

  if (store.size >= MAX_BUDGET_BUCKETS) {
    for (const [key, state] of store.entries()) {
      if (now - state.lastUsedAt > STALE_BUCKET_MS) {
        store.delete(key);
      }
    }
  }
  if (store.size >= MAX_BUDGET_BUCKETS) {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [key, state] of store.entries()) {
      if (state.lastUsedAt < oldestTime) {
        oldestTime = state.lastUsedAt;
        oldestKey = key;
      }
    }
    if (oldestKey) {
      store.delete(oldestKey);
    }
  }

  const created: BudgetBucketState = {
    minuteSlots: createEmptySlots(),
    hourSlots: createEmptySlots(),
    lastUsedAt: now,
  };
  store.set(bucket, created);
  return created;
}

function sumActiveSlots(slots: TimeSlot[], currentTick: number): { total: number; active: TimeSlot[] } {
  const minActiveTick = currentTick - SLOTS_PER_WINDOW + 1;
  let total = 0;
  const active: TimeSlot[] = [];
  for (let i = 0; i < SLOTS_PER_WINDOW; i++) {
    const slot = slots[i];
    if (slot.tick >= minActiveTick && slot.tick <= currentTick && slot.count > 0) {
      total += slot.count;
      active.push(slot);
    }
  }
  return { total, active };
}

function computeRetryAfterSec(
  activeSlots: TimeSlot[],
  deficit: number,
  tickDurationMs: number,
  now: number,
  fallbackSec: number
): number {
  if (deficit <= 0) return 0;
  if (activeSlots.length === 0) return fallbackSec;

  const sorted = activeSlots.slice().sort((a, b) => a.tick - b.tick);
  let freed = 0;
  for (const slot of sorted) {
    freed += slot.count;
    if (freed >= deficit) {
      const expiresAtMs = (slot.tick + SLOTS_PER_WINDOW) * tickDurationMs;
      return Math.max(1, Math.ceil((expiresAtMs - now) / 1000));
    }
  }
  return fallbackSec;
}

function addCostToSlot(slots: TimeSlot[], currentTick: number, cost: number): void {
  const idx = ((currentTick % SLOTS_PER_WINDOW) + SLOTS_PER_WINDOW) % SLOTS_PER_WINDOW;
  const slot = slots[idx];
  if (slot.tick === currentTick) {
    slot.count += cost;
  } else {
    slot.tick = currentTick;
    slot.count = cost;
  }
}

export function consumeExternalApiBudget(
  bucket: string,
  options: ExternalApiBudgetOptions
): ExternalApiBudgetResult {
  const maxPerMinute = Math.max(0, Math.floor(options.maxPerMinute));
  const maxPerHour = Math.max(0, Math.floor(options.maxPerHour));
  const cost = Math.max(1, Math.floor(options.cost ?? 1));

  if (maxPerMinute <= 0 || maxPerHour <= 0) {
    return {
      allowed: false,
      retryAfterSec: 60,
      remainingMinute: 0,
      remainingHour: 0,
    };
  }

  const now = Date.now();
  const state = getOrCreateBucket(bucket, now);

  const nowSec = Math.floor(now / 1000);
  const nowMin = Math.floor(now / 60_000);

  const minuteUsage = sumActiveSlots(state.minuteSlots, nowSec);
  const hourUsage = sumActiveSlots(state.hourSlots, nowMin);

  const minuteDeficit = minuteUsage.total + cost - maxPerMinute;
  const hourDeficit = hourUsage.total + cost - maxPerHour;

  if (minuteDeficit > 0 || hourDeficit > 0) {
    const retryMinute =
      minuteDeficit > 0
        ? computeRetryAfterSec(minuteUsage.active, minuteDeficit, 1000, now, 60)
        : 0;
    const retryHour =
      hourDeficit > 0
        ? computeRetryAfterSec(hourUsage.active, hourDeficit, 60_000, now, 3600)
        : 0;

    return {
      allowed: false,
      retryAfterSec: Math.max(1, retryMinute, retryHour),
      remainingMinute: Math.max(0, maxPerMinute - minuteUsage.total),
      remainingHour: Math.max(0, maxPerHour - hourUsage.total),
    };
  }

  addCostToSlot(state.minuteSlots, nowSec, cost);
  addCostToSlot(state.hourSlots, nowMin, cost);

  return {
    allowed: true,
    retryAfterSec: 0,
    remainingMinute: Math.max(0, maxPerMinute - (minuteUsage.total + cost)),
    remainingHour: Math.max(0, maxPerHour - (hourUsage.total + cost)),
  };
}
