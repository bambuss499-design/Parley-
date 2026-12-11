const BRIDGE_BASE = "http://127.0.0.1:47821";
const POLL_MS = 900;

let pollTimer = null;
let inFlightPromptId = null;

async function findArenaTab() {
  const tabs = await chrome.tabs.query({
    url: [
      "https://arena.ai/*",
      "https://*.arena.ai/*",
      "https://lmarena.ai/*",
      "https://*.lmarena.ai/*",
    ],
  });
  if (!tabs || tabs.length === 0) return null;
  const active = tabs.find((t) => t.active);
  return active || tabs[0];
}

async function queryTabStatus(tab) {
  try {
    const resp = await chrome.tabs.sendMessage(tab.id, {
      type: "PARLEY_QUERY_STATUS",
    });
    return resp || null;
  } catch {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["content.js"],
      });
      const resp = await chrome.tabs.sendMessage(tab.id, {
        type: "PARLEY_QUERY_STATUS",
      });
      return resp || null;
    } catch {
      return null;
    }
  }
}

async function postBridge(path, bodyObj) {
  const res = await fetch(`${BRIDGE_BASE}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Parley-Bridge": "1",
    },
    body: JSON.stringify(bodyObj),
  });
  return res.json();
}

async function tickBridge() {
  try {
    const tab = await findArenaTab();
    let payload = {
      arenaTabOpen: false,
      agentModeReady: false,
      signedInHint: false,
      tabUrl: null,
      tabTitle: null,
      busy: Boolean(inFlightPromptId),
    };

    if (tab) {
      const st = await queryTabStatus(tab);
      payload = {
        arenaTabOpen: true,
        agentModeReady: Boolean(st?.agentModeReady),
        signedInHint: st ? Boolean(st.signedInHint) : true,
        tabUrl: tab.url || null,
        tabTitle: tab.title || null,
        busy: Boolean(inFlightPromptId || st?.busy),
        // The card the page is asking about, if any. This is what puts the
        // question in the app instead of leaving it in a tab.
        choice: st?.choice || null,
        choiceId: st?.choiceId || null,
      };
    }

    const data = await postBridge("/bridge/heartbeat", payload);

    if (data?.cancelPromptId && tab) {
      if (inFlightPromptId === data.cancelPromptId) {
        inFlightPromptId = null;
      }
      chrome.tabs
        .sendMessage(tab.id, {
          type: "PARLEY_CANCEL_PROMPT",
          promptId: data.cancelPromptId,
        })
        .catch(() => {});
    }

    // The person's auto-answer preference, applied to the tab so the click can
    // happen there rather than waiting for a round trip this page did not have.
    if (tab && typeof data?.choiceAuto === "boolean") {
      chrome.tabs
        .sendMessage(tab.id, { type: "PARLEY_SET_CHOICE_AUTO", enabled: data.choiceAuto })
        .catch(() => {});
    }

    if (data?.choice?.chosen && tab) {
      const { choiceId, chosen } = data.choice;
      try {
        const applied = await chrome.tabs.sendMessage(tab.id, {
          type: "PARLEY_APPLY_CHOICE",
          choiceId,
          chosen,
        });
        // Only acknowledge once the click actually happened. A card that
        // re-rendered before the answer arrived must keep its question.
        if (applied?.ok) {
          await postBridge("/bridge/choice-ack", { choiceId }).catch(() => {});
        }
      } catch {
        // The tab is gone or busy; the question stays pending in the app.
      }
    }

    if (data?.prompt && tab) {
      const job = data.prompt;
      inFlightPromptId = job.promptId;
      chrome.tabs
        .sendMessage(tab.id, {
          type: "PARLEY_SEND_PROMPT",
          prompt: job,
        })
        .catch(async (err) => {
          inFlightPromptId = null;
          await postBridge("/bridge/complete", {
            promptId: job.promptId,
            content: "",
            thinking: "",
            error: `Could not reach arena.ai tab script: ${String(err)}`,
          }).catch(() => {});
        });
    }
  } catch {
    // Parley Desktop may be closed; silently retry next tick
  }
}

function ensurePolling() {
  if (!pollTimer) {
    pollTimer = setInterval(tickBridge, POLL_MS);
  }
  tickBridge();
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("parley-bridge-keepalive", { periodInMinutes: 1 });
  ensurePolling();
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create("parley-bridge-keepalive", { periodInMinutes: 1 });
  ensurePolling();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "parley-bridge-keepalive") {
    ensurePolling();
  }
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === "parley-keepalive") {
    ensurePolling();
    port.onMessage.addListener((msg) => {
      if (msg?.type === "PING") {
        tickBridge();
      }
    });
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "PARLEY_STREAM_UPDATE") {
    postBridge("/bridge/stream", msg.payload).catch(() => {});
    sendResponse({ ok: true });
    return false;
  }

  if (msg?.type === "PARLEY_PROMPT_COMPLETE") {
    if (inFlightPromptId === msg.payload?.promptId) {
      inFlightPromptId = null;
    }
    postBridge("/bridge/complete", msg.payload).catch(() => {});
    sendResponse({ ok: true });
    return false;
  }

  // A chat opened with shift held is a bridge chat. The desktop app is told so
  // the chat can be labelled as one; nothing else about the turn changes.
  if (msg?.type === "PARLEY_CHOICE_SEEN" && msg.payload) {
    // Pushed the moment the card appears, rather than waiting for the next
    // heartbeat. If it fails the heartbeat still finds the same card.
    postBridge("/bridge/choice-seen", msg.payload).catch(() => {});
    return false;
  }

  if (msg?.type === "PARLEY_BRIDGE_CHAT") {
    postBridge("/bridge/bridge-chat", msg.payload || {}).catch(() => {});
    sendResponse({ ok: true });
    return false;
  }

  if (msg?.type === "PARLEY_POPUP_STATUS") {
    (async () => {
      const tab = await findArenaTab();
      const tabStatus = tab ? await queryTabStatus(tab) : null;
      let desktopAlive = false;
      try {
        const res = await fetch(`${BRIDGE_BASE}/bridge/ping`);
        desktopAlive = res.ok;
      } catch {
        desktopAlive = false;
      }
      sendResponse({
        desktopAlive,
        arenaTabOpen: Boolean(tab),
        agentModeReady: Boolean(tabStatus?.agentModeReady),
        signedInHint: tabStatus ? Boolean(tabStatus.signedInHint) : false,
        tabUrl: tab?.url || null,
      });
    })();
    return true;
  }

  return false;
});

ensurePolling();
