function setPill(id, ok, yesText, noText) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = ok ? yesText : noText;
  el.className = `pill ${ok ? "ok" : "warn"}`;
}

chrome.runtime.sendMessage({ type: "PARLEY_POPUP_STATUS" }, (st) => {
  if (!st) return;
  setPill("desktop-st", st.desktopAlive, "Connected", "Open Parley");
  setPill("tab-st", st.arenaTabOpen, "Open", "Not Open");
  setPill("agent-st", st.agentModeReady, "Ready", "Switch to Agent");
});

document.getElementById("open-arena")?.addEventListener("click", () => {
  chrome.tabs.create({ url: "https://arena.ai", active: true });
});
