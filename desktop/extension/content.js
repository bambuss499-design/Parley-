(() => {
  if (window.__parleyBridgeLoaded) return;
  window.__parleyBridgeLoaded = true;

  let keepalivePort = null;
  let activePromptId = null;
  let cancelRequested = false;
  // Arena appends a "Was this task successful?" card with Yes and No buttons
  // when a turn ends. Parley used to press Yes automatically, on the reasoning
  // that the question is noise. It is not: it is a question the page is asking
  // the person, the click is attributed to them, and a card that answers itself
  // is worse than one that sits there. The card is now only recognised, never
  // clicked: it marks the end of a turn, and its text stays out of the answer.

  function findTaskSuccessContainer() {
    const all = Array.from(document.querySelectorAll("div, section, form, aside, [role='dialog']"));
    let best = null;
    let bestLen = Infinity;
    for (const el of all) {
      if (!isVisible(el)) continue;
      const txt = (el.innerText || "").trim();
      if (
        txt.length > 12 &&
        txt.length < 600 &&
        /was\s+this\s+task\s+successful\??/i.test(txt) &&
        /\byes\b/i.test(txt) &&
        /\bno\b/i.test(txt)
      ) {
        if (txt.length < bestLen) {
          best = el;
          bestLen = txt.length;
        }
      }
    }
    return best;
  }

  /**
   * Shift-click "New chat" and the chat you get is a Parley bridge chat.
   *
   * The page cannot be told to open a chat "for the extension": what it has is a
   * button. So the button is watched, and a shift-click is recorded before the
   * page handles it. The next prompt sent to this tab then carries the bridge
   * instructions, which is what makes that chat a bridge chat into Parley.
   * Nothing is clicked on the person's behalf and nothing is intercepted: the
   * click still does exactly what it would have done.
   */
  let shiftNewChatPending = false;
  let shiftNewChatAt = 0;

  function findNewChatControls() {
    return Array.from(document.querySelectorAll('button, a, [role="button"], [role="menuitem"]')).filter((el) => {
      if (!isVisible(el)) return false;
      const label = `${el.getAttribute("aria-label") || ""} ${el.getAttribute("title") || ""} ${el.innerText || ""}`.trim();
      return /^(new\s*(chat|conversation)|start\s*(a\s*)?new\s*chat)$/i.test(label) || /\bnew\s*(chat|conversation)\b/i.test(label);
    });
  }

  function armShiftNewChat() {
    // Capture phase: read the modifier before the page can act on the click, and
    // never call preventDefault, because the page must still open the chat.
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (!event.shiftKey) return;
        const target = event.target;
        if (!target || !typeof_has_closest(target)) return;
        const control = target.closest('button, a, [role="button"], [role="menuitem"]');
        if (!control) return;
        const label = `${control.getAttribute("aria-label") || ""} ${control.getAttribute("title") || ""} ${control.innerText || ""}`.trim();
        if (/\bnew\s*(chat|conversation)\b/i.test(label)) {
          shiftNewChatPending = true;
          shiftNewChatAt = Date.now();
        }
      },
      true
    );
  }

  function typeof_has_closest(node) {
    return typeof node.closest === "function";
  }

  /** True once, if a shift-clicked New chat happened recently. */
  function consumeShiftNewChat() {
    if (!shiftNewChatPending) return false;
    shiftNewChatPending = false;
    // A shift-click that was never followed by a prompt goes stale, so a chat
    // opened long afterwards is not silently treated as a bridge chat.
    return Date.now() - shiftNewChatAt < 10 * 60 * 1000;
  }

  armShiftNewChat();

  function connectKeepalive() {
    try {
      keepalivePort = chrome.runtime.connect({ name: "parley-keepalive" });
      keepalivePort.onDisconnect.addListener(() => {
        keepalivePort = null;
        setTimeout(connectKeepalive, 2000);
      });
    } catch {
      setTimeout(connectKeepalive, 3000);
    }
  }
  connectKeepalive();

  setInterval(() => {
    try {
      keepalivePort?.postMessage({ type: "PING" });
    } catch {
      // ignore
    }
  }, 1800);

  function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function findAgentControls() {
    const candidates = Array.from(
      document.querySelectorAll('button, a, [role="tab"], [role="menuitem"], [role="option"], label')
    );
    return candidates.filter((el) => {
      if (!isVisible(el)) return false;
      const txt = (el.innerText || el.getAttribute("aria-label") || "").trim();
      return /^(agent(\s+mode)?)$/i.test(txt) || /\bagent\s+mode\b/i.test(txt);
    });
  }

  function isAgentControlSelected(el) {
    if (!el) return false;
    const ariaSel = el.getAttribute("aria-selected");
    const ariaPressed = el.getAttribute("aria-pressed");
    const dataState = el.getAttribute("data-state");
    const cls = (el.className || "").toString().toLowerCase();
    return (
      ariaSel === "true" ||
      ariaPressed === "true" ||
      dataState === "active" ||
      dataState === "checked" ||
      cls.includes("active") ||
      cls.includes("selected")
    );
  }

  function detectSignedIn() {
    const bodyText = (document.body?.innerText || "").slice(0, 2500);
    const hasLoginModal = Array.from(document.querySelectorAll('[role="dialog"]')).some((d) =>
      isVisible(d) && /(sign in|log in|continue with google)/i.test(d.innerText || "")
    );
    if (hasLoginModal) return false;
    if (findTaskSuccessContainer()) return true;
    const composer = findComposerInput();
    if (!composer && /(sign in|log in)\b/i.test(bodyText)) {
      return false;
    }
    return true;
  }

  function detectAgentMode() {
    const urlLower = window.location.href.toLowerCase();
    if (urlLower.includes("agent")) return true;

    const agentControls = findAgentControls();
    if (agentControls.some(isAgentControlSelected)) {
      return true;
    }

    // Check if an explicit non-agent mode tab (Battle / Side-by-Side / Direct) is visibly active
    const nonAgentActive = Array.from(
      document.querySelectorAll('button[aria-selected="true"], [role="tab"][aria-selected="true"], [data-state="active"]')
    ).some((el) =>
      /(battle|side[-\s]?by[-\s]?side|direct\s*chat|compare)/i.test(el.innerText || "")
    );
    if (nonAgentActive) return false;

    // Fallback: check page headers/badges mentioning Agent Mode
    const header = document.querySelector("header, nav, main");
    if (header && /\bagent(\s+mode)?\b/i.test(header.innerText || "")) {
      return true;
    }
    return false;
  }

  async function ensureAgentMode() {
    if (detectAgentMode()) return true;
    const controls = findAgentControls();
    for (const ctrl of controls) {
      if (!isAgentControlSelected(ctrl)) {
        ctrl.click();
        await new Promise((r) => setTimeout(r, 450));
        if (detectAgentMode()) return true;
      }
    }
    return detectAgentMode();
  }

  function findComposerInput() {
    const textareas = Array.from(document.querySelectorAll("textarea")).filter(
      (el) => !el.disabled && isVisible(el)
    );
    if (textareas.length > 0) {
      // Prefer largest visible textarea
      textareas.sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width);
      return textareas[0];
    }
    const editables = Array.from(
      document.querySelectorAll(
        '[contenteditable="true"], [contenteditable=""], [role="textbox"]:not([aria-disabled="true"])'
      )
    ).filter(isVisible);
    if (editables.length > 0) {
      return editables[editables.length - 1];
    }
    return null;
  }

  async function waitForComposerInput(timeoutMs = 4500) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const el = findComposerInput();
      if (el) return el;
      await new Promise((r) => setTimeout(r, 180));
    }
    return findComposerInput();
  }

  function findSendButton(inputEl) {
    const form = inputEl?.closest("form");
    const scope = form || inputEl?.parentElement?.parentElement || document;
    const btns = Array.from(scope.querySelectorAll("button")).filter(
      (b) => !b.disabled && isVisible(b)
    );

    const exact = btns.find((b) => {
      const lbl = `${b.getAttribute("aria-label") || ""} ${b.getAttribute("title") || ""} ${b.innerText || ""}`;
      return b.type === "submit" || /\bsend\b|\bsubmit\b/i.test(lbl);
    });
    if (exact) return exact;

    // Fallback: last small icon button inside composer container
    const iconBtns = btns.filter((b) => b.querySelector("svg") && !/attach|upload|mic|voice|image/i.test(b.getAttribute("aria-label") || ""));
    return iconBtns.length > 0 ? iconBtns[iconBtns.length - 1] : null;
  }

  function findStopButton() {
    const btns = Array.from(document.querySelectorAll("button")).filter(isVisible);
    return btns.find((b) => {
      const lbl = `${b.getAttribute("aria-label") || ""} ${b.getAttribute("title") || ""} ${b.innerText || ""}`;
      return /\bstop(\s+generating|\s+streaming)?\b|\bcancel\b/i.test(lbl);
    }) || null;
  }

  function setInputValue(el, text) {
    el.focus();
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      const proto =
        el.tagName === "TEXTAREA"
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
      if (descriptor && descriptor.set) {
        descriptor.set.call(el, text);
      } else {
        el.value = text;
      }
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(el);
      selection.removeAllRanges();
      selection.addRange(range);
      document.execCommand("insertText", false, text);
      el.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
    }
  }

  async function pasteImagesIfPresent(el, dataUrls) {
    if (!dataUrls || dataUrls.length === 0) return;
    try {
      const dt = new DataTransfer();
      for (let i = 0; i < dataUrls.length; i++) {
        const res = await fetch(dataUrls[i]);
        const blob = await res.blob();
        const ext = (blob.type.split("/")[1] || "png").replace("jpeg", "jpg");
        dt.items.add(new File([blob], `parley-attach-${i + 1}.${ext}`, { type: blob.type || "image/png" }));
      }
      const pasteEvent = new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: dt,
      });
      el.dispatchEvent(pasteEvent);
      await new Promise((r) => setTimeout(r, 350));
    } catch {
      // Continue with text even if clipboard image injection isn't supported
    }
  }

  function isUserContainer(el) {
    if (!el) return false;
    return Boolean(
      el.matches('[data-message-author-role="user"], [data-role="user"], [data-testid*="user" i]') ||
      el.closest('[data-message-author-role="user"], [data-role="user"]')
    );
  }

  function getMessageContainers() {
    const selectors = [
      '[data-message-author-role="assistant"]',
      '[data-role="assistant"]',
      '[data-testid*="assistant" i]',
      'article',
      '.prose',
      '[class*="assistant" i]',
      '[class*="markdown" i]',
    ];
    for (const sel of selectors) {
      const found = Array.from(document.querySelectorAll(sel)).filter(
        (el) =>
          isVisible(el) &&
          !isUserContainer(el) &&
          (el.innerText || "").trim().length > 0 &&
          !el.closest("nav, header, form")
      );
      if (found.length > 0) {
        return found;
      }
    }
    return [];
  }

  function nodeToMarkdown(node) {
    if (!node) return "";
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent || "";
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return "";

    const tag = node.tagName.toLowerCase();
    if (tag === "script" || tag === "style" || tag === "svg" || tag === "button") {
      return "";
    }
    if (tag === "br") return "\n";

    if (tag === "pre") {
      const codeEl = node.querySelector("code");
      const cls = codeEl?.className || "";
      const m = /language-([\w-]+)/.exec(cls);
      const lang = m ? m[1] : "";
      const raw = (codeEl ? codeEl.innerText : node.innerText) || "";
      return `\n\`\`\`${lang}\n${raw.replace(/\n+$/, "")}\n\`\`\`\n\n`;
    }

    if (tag === "code" && node.parentElement?.tagName.toLowerCase() !== "pre") {
      return `\`${node.textContent || ""}\``;
    }

    const inner = Array.from(node.childNodes).map(nodeToMarkdown).join("");

    switch (tag) {
      case "h1":
        return `\n# ${inner.trim()}\n\n`;
      case "h2":
        return `\n## ${inner.trim()}\n\n`;
      case "h3":
        return `\n### ${inner.trim()}\n\n`;
      case "h4":
        return `\n#### ${inner.trim()}\n\n`;
      case "strong":
      case "b":
        return `**${inner}**`;
      case "em":
      case "i":
        return `*${inner}*`;
      case "a": {
        const href = node.getAttribute("href");
        return href ? `[${inner}](${href})` : inner;
      }
      case "li":
        return `- ${inner.trim()}\n`;
      case "ul":
      case "ol":
        return `\n${inner}\n`;
      case "blockquote":
        return (
          "\n" +
          inner
            .trim()
            .split("\n")
            .map((l) => `> ${l}`)
            .join("\n") +
          "\n\n"
        );
      case "p":
        return `${inner.trim()}\n\n`;
      default:
        return inner;
    }
  }

  function extractMessageParts(el) {
    if (!el) return { content: "", thinking: "" };
    const clone = el.cloneNode(true);
    let thinking = "";

    const thinkEls = clone.querySelectorAll(
      'details, [class*="think" i], [class*="reason" i], [data-testid*="reason" i]'
    );
    thinkEls.forEach((t) => {
      const txt = (t.innerText || "").trim();
      if (txt) thinking += (thinking ? "\n\n" : "") + txt;
      t.remove();
    });

    // Strip any embedded "Was this task successful?" feedback card from assistant text
    clone.querySelectorAll("div, section, form").forEach((d) => {
      const txt = (d.textContent || "").trim();
      if (
        txt.length < 400 &&
        /was\s+this\s+task\s+successful\??/i.test(txt) &&
        /\byes\b/i.test(txt) &&
        /\bno\b/i.test(txt)
      ) {
        d.remove();
      }
    });

    const content = nodeToMarkdown(clone)
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    return { content, thinking };
  }

  async function runPromptJob(job) {
    const promptId = job.promptId;
    activePromptId = promptId;
    cancelRequested = false;
    // A chat opened with shift held is a bridge chat: the turn is tagged so the
    // transcript in Parley can say which chat it belongs to, and the tag is
    // cleared so it applies to the first message after the shift-click only.
    const bridgeChat = consumeShiftNewChat();
    if (bridgeChat) {
      chrome.runtime.sendMessage({ type: "PARLEY_BRIDGE_CHAT", payload: { promptId } });
    }

    const sendError = (errorMsg) => {
      activePromptId = null;
      chrome.runtime.sendMessage({
        type: "PARLEY_PROMPT_COMPLETE",
        payload: { promptId, content: "", thinking: "", error: errorMsg },
      });
    };

    if (!detectSignedIn()) {
      sendError("Please sign in to arena.ai inside your browser tab first.");
      return;
    }

    if (job.requireAgentMode) {
      const okAgent = await ensureAgentMode();
      if (!okAgent) {
        sendError(
          "Experimental bridge is Agent Mode Only — switch your open arena.ai tab to Agent Mode and try again."
        );
        return;
      }
    }

    const inputEl = await waitForComposerInput(4500);
    if (!inputEl) {
      sendError("Could not locate the message input box on arena.ai.");
      return;
    }

    const beforeNodes = new Set(getMessageContainers());
    const beforeLast = Array.from(beforeNodes).pop();
    const beforeLastText = beforeLast ? (beforeLast.innerText || "").trim() : "";

    await pasteImagesIfPresent(inputEl, job.images);
    setInputValue(inputEl, job.text || "");
    await new Promise((r) => setTimeout(r, 120));

    const sendBtn = findSendButton(inputEl);
    if (sendBtn) {
      sendBtn.click();
    } else {
      inputEl.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          code: "Enter",
          keyCode: 13,
          which: 13,
          bubbles: true,
          cancelable: true,
        })
      );
    }

    // Watch response appear & stream cleanly back to Parley Desktop
    const startedAt = Date.now();
    let lastSig = "";
    let stableSince = 0;
    let sawGeneration = false;
    let latestParts = { content: "", thinking: "" };

    while (Date.now() - startedAt < 240_000) {
      if (cancelRequested || activePromptId !== promptId) {
        const stop = findStopButton();
        if (stop) stop.click();
        return;
      }

      await new Promise((r) => setTimeout(r, 280));

      const currentNodes = getMessageContainers();
      const sentNorm = (job.text || "").trim();
      const freshNodes = currentNodes.filter(
        (n) => !beforeNodes.has(n) && (n.innerText || "").trim() !== sentNorm
      );
      let targetNode = freshNodes.length > 0 ? freshNodes[freshNodes.length - 1] : null;
      if (!targetNode && currentNodes.length > 0) {
        const tail = currentNodes[currentNodes.length - 1];
        const tailTxt = (tail.innerText || "").trim();
        if (tailTxt !== beforeLastText && tailTxt !== sentNorm) {
          targetNode = tail;
        }
      }

      const generating = Boolean(findStopButton());
      if (generating) sawGeneration = true;

      if (targetNode) {
        const parts = extractMessageParts(targetNode);
        const sig = `${parts.thinking}|||${parts.content}`;
        if (sig !== lastSig && (parts.content || parts.thinking)) {
          lastSig = sig;
          latestParts = parts;
          stableSince = Date.now();
          sawGeneration = true;

          chrome.runtime.sendMessage({
            type: "PARLEY_STREAM_UPDATE",
            payload: {
              promptId,
              content: parts.content,
              thinking: parts.thinking,
              statusText: generating ? "Arena Agent working in background tab…" : null,
            },
          });
        } else if (sawGeneration && !generating) {
          if (stableSince === 0) stableSince = Date.now();
          const feedbackAppeared = Boolean(findTaskSuccessContainer());
          if (feedbackAppeared || Date.now() - stableSince >= 1450) {
            activePromptId = null;
            chrome.runtime.sendMessage({
              type: "PARLEY_PROMPT_COMPLETE",
              payload: {
                promptId,
                content: latestParts.content,
                thinking: latestParts.thinking,
                error: null,
              },
            });
            return;
          }
        }
      } else if (!generating && Date.now() - startedAt > 25_000) {
        sendError("Timed out waiting for Arena Agent response on the background tab.");
        return;
      }
    }

    activePromptId = null;
    chrome.runtime.sendMessage({
      type: "PARLEY_PROMPT_COMPLETE",
      payload: {
        promptId,
        content: latestParts.content,
        thinking: latestParts.thinking,
        error: latestParts.content ? null : "Arena response timed out after 4 minutes.",
      },
    });
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "PARLEY_QUERY_STATUS") {
      sendResponse({
        arenaTabOpen: true,
        agentModeReady: detectAgentMode(),
        signedInHint: detectSignedIn(),
        busy: Boolean(activePromptId),
        shiftNewChatArmed: shiftNewChatPending,
      });
      return false;
    }

    if (msg?.type === "PARLEY_CANCEL_PROMPT") {
      if (!msg.promptId || msg.promptId === activePromptId) {
        cancelRequested = true;
        activePromptId = null;
        const stop = findStopButton();
        if (stop) stop.click();
      }
      sendResponse({ ok: true });
      return false;
    }

    if (msg?.type === "PARLEY_SEND_PROMPT" && msg.prompt) {
      if (activePromptId) {
        sendResponse({ ok: false, error: "Busy" });
        return false;
      }
      void runPromptJob(msg.prompt);
      sendResponse({ ok: true });
      return false;
    }

    return false;
  });
})();
