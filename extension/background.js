const PROD_API_BASE = "https://www.maumdata.com";
// 크롬 웹스토어 정식 등록 후 고정 ID(32자)를 입력하면 우선 사용되며, 비워두면 chrome.runtime.id로 자동 연결됩니다.
const CHROME_WEB_STORE_ID = "";
const REVIEW_STATE_KEY = "mdReviewPromptState_v1";
const REVIEW_MIN_OPENS = 5;

let reviewStateQueue = Promise.resolve();

function withReviewStateLock(task) {
  const run = reviewStateQueue.then(task, task);
  reviewStateQueue = run.catch(() => {});
  return run;
}

function getChromeStoreReviewUrl() {
  const extId = String(CHROME_WEB_STORE_ID || chrome.runtime?.id || "").trim();
  if (!extId) {
    return `${PROD_API_BASE}/extension`;
  }
  return `https://chromewebstore.google.com/detail/${encodeURIComponent(extId)}/reviews`;
}

function getExtensionFeedbackUrl() {
  return `${PROD_API_BASE}/?feedback=1&source=extension`;
}

function createDefaultReviewState() {
  return {
    openCount: 0,
    ahaCount: 0,
    shown: false,
    action: null,
    shownAt: null,
    actedAt: null,
  };
}

async function readReviewState() {
  const stored = await chrome.storage.local.get([REVIEW_STATE_KEY]);
  const raw = stored && stored[REVIEW_STATE_KEY];
  if (!raw || typeof raw !== "object") {
    return createDefaultReviewState();
  }
  return {
    ...createDefaultReviewState(),
    ...raw,
  };
}

function isAllowedExtensionActionUrl(url) {
  return (
    typeof url === "string" &&
    (url.startsWith("https://chromewebstore.google.com/") ||
      url.startsWith("https://www.maumdata.com/"))
  );
}

// API 호출 헬퍼 (실서버 전용 호출)
async function fetchFromMaumData(path) {
  const res = await fetch(`${PROD_API_BASE}${path}`, {
    method: "GET",
    headers: { "Accept": "application/json" }
  });
  if (res.ok || res.status === 404 || res.status === 400) {
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  }
  throw new Error(`HTTP ${res.status}`);
}

// 컨텍스트 메뉴 등록
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "maumdata-quick-biz-search",
      title: "⚡ 마음데이타 레이어 팝업으로 기업 조회",
      contexts: ["selection"]
    });
  });
});

// 우클릭 컨텍스트 메뉴 클릭 시 현재 페이지에 레이어 팝업 모달 즉시 표시
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "maumdata-quick-biz-search") {
    const text = info.selectionText ? info.selectionText.trim() : "";
    if (!text) return;

    await chrome.storage.local.set({
      draggedText: text,
      lastUpdated: Date.now()
    });

    if (tab && tab.id) {
      chrome.tabs.sendMessage(tab.id, {
        type: "OPEN_MAUMDATA_LAYER_MODAL",
        query: text
      }).catch(() => {
        // content script가 동작하지 않는 특수 페이지(chrome:// 등)에서는 새 탭으로 연결
        const cleanNum = text.replace(/[^0-9]/g, "");
        const destUrl = cleanNum.length === 10
          ? `${PROD_API_BASE}/biz/${cleanNum}`
          : `${PROD_API_BASE}/search?q=${encodeURIComponent(text)}`;
        chrome.tabs.create({ url: destUrl });
      });
    }
  }
});

// Content Script 및 Popup 메시지 핸들러
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "SAVE_DRAGGED_QUERY") {
    const text = (message.text || "").trim();
    chrome.storage.local.set({
      draggedText: text,
      lastUpdated: Date.now()
    }).then(() => sendResponse({ ok: true }));
    return true;
  }

  if (message.type === "API_GET_BIZ_DETAIL") {
    const bNo = (message.bNo || "").replace(/[^0-9]/g, "");
    fetchFromMaumData(`/api/extension/biz/${bNo}`)
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, status: 500, error: err.message }));
    return true;
  }

  if (message.type === "API_SEARCH_BIZ") {
    const q = (message.query || "").trim();
    fetchFromMaumData(`/api/extension/search?query=${encodeURIComponent(q)}`)
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, status: 500, error: err.message }));
    return true;
  }

  if (message.type === "REVIEW_RECORD_OPEN") {
    withReviewStateLock(async () => {
      const state = await readReviewState();
      if (state.shown) {
        return { ok: true, alreadyShown: true };
      }
      state.openCount += 1;
      await chrome.storage.local.set({ [REVIEW_STATE_KEY]: state });
      return { ok: true, openCount: state.openCount };
    })
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (message.type === "REVIEW_CLAIM_AHA_PROMPT") {
    withReviewStateLock(async () => {
      const state = await readReviewState();
      if (state.shown === true || state.action !== null) {
        return { shouldShow: false };
      }
      state.ahaCount += 1;
      if (state.openCount >= REVIEW_MIN_OPENS) {
        state.shown = true;
        state.shownAt = Date.now();
        await chrome.storage.local.set({ [REVIEW_STATE_KEY]: state });
        return {
          shouldShow: true,
          reviewUrl: getChromeStoreReviewUrl(),
          feedbackUrl: getExtensionFeedbackUrl(),
        };
      }
      await chrome.storage.local.set({ [REVIEW_STATE_KEY]: state });
      return { shouldShow: false, openCount: state.openCount };
    })
      .then((result) => sendResponse(result))
      .catch(() => sendResponse({ shouldShow: false }));
    return true;
  }

  if (message.type === "REVIEW_RECORD_ACTION") {
    withReviewStateLock(async () => {
      const state = await readReviewState();
      state.shown = true;
      state.action = String(message.action || "dismissed");
      state.actedAt = Date.now();
      await chrome.storage.local.set({ [REVIEW_STATE_KEY]: state });
      if (isAllowedExtensionActionUrl(message.openUrl)) {
        await chrome.tabs.create({ url: message.openUrl });
      }
      return { ok: true };
    })
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
});
