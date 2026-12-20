(() => {
  if (window.__parleyBridgeLoaded) return;
  window.__parleyBridgeLoaded = true;

  let keepalivePort = null;
  let activePromptId = null;
  let cancelRequested = false;
  // Identity for a card element, so two cards with identical words are still
  // two questions. Declared here because the reader below runs before the
  // helper that used to hold it.
  let cardSerial = 0;
  const cardIds = new WeakMap();
  const INSTRUCTIONS_MARKER = "--- Parley instructions (not written by you) ---";
  const INSTRUCTIONS_END = "--- end Parley instructions ---";
  const HIDDEN_ATTR = "data-parley-hidden";
  /**
   * Phrases taken from the instructions actually submitted.
   *
   * Matching only the marker was not enough: the page renders the block through
   * markdown, which splits it into separate paragraphs, so an element can hold a
   * sentence of the prompt without ever holding the marker. These come from the
   * text itself, so any fragment of it is recognised wherever it lands.
   */
  let instructionSentinels = [];

  function derivedSentinels(instructions) {
    const clean = (instructions || "").replace(/\s+/g, " ").trim();
    if (!clean) return [];
    const out = [];
    // The opening clause is the most distinctive part and is what renders first.
    if (clean.length >= 24) out.push(clean.slice(0, 48));
    // Plus a few interior sentences, for a renderer that reflows the block.
    const parts = clean.split(/(?<=[.!?])\s+/).filter((p) => p.length > 30);
    for (const part of parts.slice(0, 4)) out.push(part.slice(0, 44));
    return out.filter((value, index) => out.indexOf(value) === index);
  }

  /**
   * Hide the instruction block in the tab, so only the person's words are on
   * screen.
   *
   * The instructions have to be in the submitted text: the tab has no system
   * channel and the model needs them every turn or it forgets what it is. But
   * nobody needs to read them, and a wall of prompt above every message is what
   * made the chat look broken.
   *
   * So the text is sent and the element that renders it is hidden. The model
   * reads what was submitted; the person sees their own sentence.
   */
  function hideInstructionEcho() {
    sweepInstructionNodes();
    if (hideObserverStarted) return;
    hideObserverStarted = true;
    try {
      const root = document.body || document.documentElement;
      if (!root) return;
      let scheduled = null;
      new MutationObserver(() => {
        if (scheduled) return;
        scheduled = setTimeout(() => {
          scheduled = null;
          try {
            sweepInstructionNodes();
            const box = document.activeElement;
            if (box && box.isContentEditable) hideInstructionsInComposer(box);
          } catch { /* page changed under us */ }
        }, 60);
      }).observe(root, { childList: true, subtree: true });
    } catch {
      // No observer: the sweep still runs once per prompt.
    }
  }

  let hideObserverStarted = false;

  /**
   * Sweep repeatedly for a few seconds after a send.
   *
   * The message bubble is rendered after the click, and it is rendered in
   * pieces: the markdown rule, the paragraph, the closing line. The
   * MutationObserver catches it, but it debounces at 300ms while the block
   * arrives over a second or more, so a person watching the screen still sees
   * the prompt flash. Sweeping on a short timer as well closes that window
   * without keeping an interval alive forever.
   */
  function startInstructionEchoSweep() {
    hideInstructionEcho();
    const startedAt = Date.now();
    const tick = () => {
      try { sweepInstructionNodes(); } catch { /* page changed under us */ }
      if (Date.now() - startedAt > 6000) return;
      setTimeout(tick, 120);
    };
    setTimeout(tick, 120);
  }

  /**
   * Hide the smallest element that contains the marker.
   *
   * Smallest, because the marker and the person's sentence usually render as
   * sibling blocks in one message. Hiding the message would hide what they wrote.
   */
  /**
   * The instruction block, removed from any text that leaves this tab.
   *
   * The block is inside the submitted message on purpose: the model has to read
   * it. It is hidden on screen on purpose: the person should not. Neither of
   * those stops the extension reading it back, and the read-back is what showed
   * the instructions as if the model had replied with them. Extraction walks
   * text nodes, and text nodes do not know about `display:none`; the reply
   * scanner then sent the block to Parley labelled as the answer.
   */
  function stripInstructionEcho(text) {
    if (!text) return text || "";
    // Cut from the start of the marker's line, so the block takes its own line
    // breaks with it and the text on either side keeps the line it was written
    // on. Cutting at the marker instead leaves a blank line behind on every
    // reply, which is a smaller version of the same mess.
    const markerAt = text.indexOf(INSTRUCTIONS_MARKER);
    if (markerAt < 0) return text;
    const lineStart = text.lastIndexOf("\n", markerAt) + 1;
    const head = text.slice(0, lineStart);
    const endAt = text.indexOf(INSTRUCTIONS_END, markerAt);
    const tail =
      endAt < 0 ? "" : text.slice(endAt + INSTRUCTIONS_END.length).replace(/^[ \t]*\n?/, "");
    return (head + tail).replace(/\n{3,}/g, "\n\n").trim();
  }

  /** True for the person's own turn, which carries the block it was sent with. */
  function carriesInstructionEcho(el) {
    return Boolean(el && (el.textContent || "").includes(INSTRUCTIONS_MARKER));
  }

  /**
   * Does this text look like the instruction marker, even partly?
   *
   * The full-string check was the bug: the page renders the submitted block
   * through markdown, which turns `---` into a rule and splits the rest into
   * separate paragraphs, so no single element ever held the whole marker and
   * nothing was ever hidden. The person then read a wall of Parley prompt at the
   * top of their own message.
   *
   * Matching the distinctive half is enough and is what survives the split: a
   * paragraph that ends with "Parley instructions" or starts with "(not written
   * by you)" is the marker's remains. A false positive would hide a sentence the
   * person typed containing that exact wording, which costs a visible line; a
   * false negative leaves the prompt on screen, which is the reported bug.
   */
  /**
   * @param text  the node's text
   * @param inComposer  true when the node is inside the message box, where the
   *   person's own words live and a loose match is not acceptable
   */
  function looksLikeInstructionText(text, inComposer = false) {
    const value = (text || "").replace(/\s+/g, " ").trim();
    if (!value) return false;
    if (value.includes(INSTRUCTIONS_MARKER)) return true;
    if (value.includes(INSTRUCTIONS_END)) return true;
    if (
      /parley instructions/i.test(value) ||
      /not written by you/i.test(value) ||
      /^---?\s*end parley/i.test(value)
    ) {
      return true;
    }
    // Any fragment of the instructions we actually sent. This is the check that
    // works when the renderer splits the block into paragraphs and strips the
    // marker: the prompt's own words are still the prompt's own words.
    //
    // Only ever applied to the transcript, never to the composer. In the composer
    // the person's own sentence sits in the same tree as the instructions, and a
    // sentinel is a slice of prompt text: a match there hides their message and
    // then the send has nothing to send. That is a worse failure than showing a
    // prompt.
    if (!inComposer) {
      for (const sentinel of instructionSentinels) {
        if (sentinel && value.includes(sentinel)) return true;
      }
    }
    return false;
  }

  /**
   * Hide the instruction block inside the message box itself.
   *
   * The box is contenteditable, so the text we insert is rendered as markup
   * before it is ever sent. Sweeping the transcript afterwards does nothing for
   * that: the wall of prompt is visible in the composer, which is where the
   * person was looking, and it disappears the instant they press send. That is
   * the flash.
   *
   * The block is kept in the DOM and merely made transparent rather than
   * removed, and the caret is left on the person's own text, because the text
   * still has to be there when send is pressed.
   */
  function hideInstructionsInComposer(box) {
    if (!box) return;
    let guard = 0;
    for (const el of box.querySelectorAll("p, div, span, pre, li, br, h1, h2, h3")) {
      if (guard++ > 4000) break;
      if (el.getAttribute(HIDDEN_ATTR) === "1") continue;
      const text = el.textContent || "";
      if (!looksLikeInstructionText(text, true)) continue;
      let hasMatchingChild = false;
      for (const child of el.children) {
        if (looksLikeInstructionText(child.textContent || "", true)) { hasMatchingChild = true; break; }
      }
      if (hasMatchingChild) continue;
      // Invisible, but NOT display:none.
      //
      // `innerText` returns "" for a display:none node, and the page may read
      // the box at submit time. Hiding it that way could silently delete the
      // instructions from the message, which would break Studio mode in exactly
      // the way the guard is meant to preserve. Collapsing the box instead keeps
      // the text readable to the page while leaving nothing on screen.
      el.setAttribute(HIDDEN_ATTR, "1");
      el.style.setProperty("position", "absolute", "important");
      el.style.setProperty("width", "1px", "important");
      el.style.setProperty("height", "1px", "important");
      el.style.setProperty("overflow", "hidden", "important");
      el.style.setProperty("opacity", "0", "important");
      el.style.setProperty("pointer-events", "none", "important");
    }
    // The marker's own dashes render as a rule or a stray line in the box.
    for (const rule of box.querySelectorAll("hr")) {
      if (rule.previousElementSibling && rule.previousElementSibling.getAttribute(HIDDEN_ATTR) === "1") {
        rule.style.setProperty("position", "absolute", "important");
        rule.style.setProperty("height", "0", "important");
        rule.style.setProperty("opacity", "0", "important");
      }
    }
  }

  function sweepInstructionNodes() {
    let deepest = [];
    for (const el of document.querySelectorAll("p, pre, div, span, li, h1, h2, h3, hr")) {
      if (el.getAttribute(HIDDEN_ATTR) === "1") continue;
      const text = el.textContent || "";
      if (!looksLikeInstructionText(text)) continue;
      // Hide the innermost element that carries the text, not every ancestor:
      // hiding an ancestor hides the person's own sentence with it, because the
      // marker and their words render as siblings in one message container.
      let hasMatchingChild = false;
      for (const child of el.children) {
        if (looksLikeInstructionText(child.textContent || "")) { hasMatchingChild = true; break; }
      }
      if (!hasMatchingChild) deepest.push(el);
    }
    for (const el of deepest) {
      el.setAttribute(HIDDEN_ATTR, "1");
      el.style.display = "none";
    }
    // A horizontal rule directly above the first hidden node is the `---` the
    // markdown renderer made from the marker's own dashes. It is not the
    // person's, it is what is left of the block, and it reads as a stray line.
    const first = deepest[0];
    if (first && first.previousElementSibling && first.previousElementSibling.tagName === "HR") {
      first.previousElementSibling.style.display = "none";
    }
  }
  // Arena appends a "Was this task successful?" card with Yes and No buttons
  // when a turn ends.
  //
  // Parley used to press Yes automatically, on the reasoning that the question
  // is noise. It is not: it is a question the page is asking the person, the
  // click is attributed to them, and someone who wants to say no should be able
  // to. But making the person leave the app, find the tab and click it
  // themselves is also wrong, because they are working in Parley.
  //
  // So the card is neither pressed on their behalf nor left for them to find.
  // It is reported to the app as a question with its options, the person picks
  // one in Parley, and only then is the matching button pressed. Nothing here
  // decides anything: this side reads the card and obeys the answer.
  const CHOICE_AUTO_KEY = "parleyChoiceAuto";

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
        // Two short clickable labels must exist. Checking the container's text
        // for the words is not enough: a card laid out with inline-flex renders
        // as "successful?YesNo", where neither word has a boundary on both sides
        // and no regex over that string can tell "YesNo" from "Yes" + "No"
        // without guessing. The buttons are separate elements, so ask them.
        hasShortLabels(el)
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
   * The card the page is asking about, as a question with its options.
   *
   * The options are read from the card rather than assumed to be Yes and No:
   * the page owns the wording, and a card that eventually says "Perfect" and
   * "Not quite" should still work. The id is derived from the question text and
   * the option labels, so the same card keeps the same id across heartbeats and
   * a new card looks like a new question.
   */
  try {
    choiceAutoMode = localStorage.getItem(CHOICE_AUTO_KEY) === "1";
  } catch {
    // No storage: auto mode simply starts off.
  }

  /**
   * Does this element contain at least two short clickable labels?
   *
   * Yes and No are the labels today, but the page owns the wording and the
   * question may be phrased differently later. What matters is that there are
   * buttons with brief text, because those are the options the card offers.
   */
  function hasShortLabels(el) {
    const buttons = el.querySelectorAll('button, [role="button"], [role="option"], a');
    let count = 0;
    for (const button of buttons) {
      if (!isVisible(button) || button.disabled) continue;
      const label = (button.innerText || button.textContent || "").replace(/\s+/g, " ").trim();
      if (label.length > 0 && label.length <= 24) count += 1;
      if (count >= 2) return true;
    }
    return false;
  }

  function readTaskSuccessCard() {
    const card = findTaskSuccessContainer();
    if (!card) return null;
    const question =
      (Array.from(card.querySelectorAll("p, div, span, h1, h2, h3, h4, label"))
        .map((el) => (el.innerText || "").trim())
        .find((txt) => /was\s+this\s+task\s+successful\??/i.test(txt))) ||
      "Was this task successful?";

    const clickable = Array.from(
      card.querySelectorAll('button, [role="button"], [role="option"], [role="menuitem"], a')
    ).filter((el) => {
      if (!isVisible(el) || el.disabled) return false;
      const label = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
      // Short labels only: a card's own body text must not become an option.
      return label.length > 0 && label.length <= 24;
    });

    const options = [];
    for (const el of clickable) {
      const label = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
      if (!options.includes(label)) options.push(label);
    }
    if (options.length === 0) return null;

    // The id has to tell one card from the next. It cannot be the question text:
    // Arena asks the same question after every turn, so a hash of the wording
    // meant every later card had the same id as the first one, which had already
    // been answered and was therefore skipped. The card was then never reported,
    // which is why the picker "did not work" almost every time.
    //
    // The element is the identity. A weak map gives each card element a number
    // that lives exactly as long as the element does, so a re-rendered card is a
    // new question and the same card asked twice is not.
    if (!cardIds.has(card)) cardIds.set(card, ++cardSerial);
    const id = `card-${cardIds.get(card)}`;
    return { card, question, options, choiceId: id, buttons: clickable };
  }


  // The decision handed back by the app, applied once.
  let appliedChoiceId = null;
  let choiceAutoMode = false;

  /**
   * Press the button the person chose in Parley.
   *
   * `chosen` is matched against the label that was reported, so the app never
   * has to know a selector and this never clicks a button it was not told about.
   */
  function applyChoice(choiceId, chosen) {
    if (!choiceId || !chosen) return false;
    if (appliedChoiceId === choiceId && wasJustAnswered(choiceId)) return false;
    const live = readTaskSuccessCard();
    if (!live) return false;

    // The id identifies the element that was reported, and the page re-renders
    // between reporting it and the answer arriving. Requiring an exact id match
    // meant the answer came back, the card was on screen, the button was there,
    // and nothing happened.
    //
    // So: if the id still matches, this is certainly the same card. If it does
    // not, the button is only pressed when the label exists in the card that is
    // actually on screen, which is still strictly narrower than clicking Yes
    // somewhere on the page. A card that has gone produces no button, and no
    // click.
    const button = live.buttons.find(
      (el) => (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim() === chosen
    );
    if (!button) return false;
    appliedChoiceId = choiceId;
    rememberAnswer(choiceId, chosen);
    button.click();
    return true;
  }

  /**
   * Tell the app the moment a card appears, instead of waiting to be asked.
   *
   * The heartbeat would find it within a second or two, which is fine until the
   * person is watching for it and it is not there. This is the same information
   * by the shorter route; the heartbeat remains the fallback for the case where
   * the page renders the card before this observer exists.
   */
  let announcedChoiceId = null;
  function announceChoiceIfAny() {
    // No `activePromptId` guard: it stays set until the job clears it, and the
    // card can render before that. Guarding on it announced the first card and
    // dropped every later one.
    const asked = reportableChoice();
    if (!asked.choice) {
      if (!asked.choiceId) announcedChoiceId = null;
      return;
    }
    if (asked.choiceId === announcedChoiceId) return;
    announcedChoiceId = asked.choiceId;
    chrome.runtime.sendMessage({
      type: "PARLEY_CHOICE_SEEN",
      payload: asked.choice,
    });
  }

  // Answers already given, so a re-rendered card is not answered twice.
  const answeredCards = new Map();

  function rememberAnswer(choiceId, chosen) {
    // Bounded by time as well as count. A card id belongs to one element, and
    // elements are replaced; an entry that never expires is a card that can
    // never be asked about again. That is how the picker stopped working after
    // the first turn: the map filled with ids that could never match again.
    answeredCards.set(choiceId, { chosen, at: Date.now() });
    if (answeredCards.size > 40) {
      let oldestId = null;
      let oldestAt = Infinity;
      for (const [id, entry] of answeredCards) {
        if (entry.at < oldestAt) { oldestAt = entry.at; oldestId = id; }
      }
      if (oldestId) answeredCards.delete(oldestId);
    }
  }

  /** True only while the card that was answered is still the one on screen. */
  function wasJustAnswered(choiceId) {
    const entry = answeredCards.get(choiceId);
    if (!entry) return false;
    // Long enough to stop a double click, short enough that the next card, which
    // is a different element, is never mistaken for this one.
    if (Date.now() - entry.at > 8000) {
      answeredCards.delete(choiceId);
      return false;
    }
    return true;
  }

  /**
   * What to report on the next heartbeat.
   *
   * When the person has asked Parley to answer automatically, the card is
   * reported as already decided and the click happens on this side. That is the
   * old behaviour, but chosen by the person rather than assumed.
   */
  function reportableChoice() {
    const live = readTaskSuccessCard();
    if (!live) return { choice: null, choiceId: null };
    if (wasJustAnswered(live.choiceId)) return { choice: null, choiceId: live.choiceId };

    // Auto mode is the old behaviour, but chosen by the person. It answers the
    // yes option here rather than waiting a heartbeat, so the card does not sit
    // on screen for a second and a half looking unanswered.
    if (choiceAutoMode) {
      const yes = live.options.find((label) => /^\s*(yes|yep|yeah|correct)\b/i.test(label));
      if (yes && applyChoice(live.choiceId, yes)) {
        return { choice: null, choiceId: live.choiceId };
      }
    }
    return {
      choice: {
        choiceId: live.choiceId,
        prompt: live.question,
        options: live.options,
        chosen: null,
        note: choiceAutoMode ? "Answering Yes automatically (set in Parley)." : "",
      },
      choiceId: live.choiceId,
    };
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

  /** Is the "was this task successful?" card on screen right now? */
  function taskCardIsBlocking() {
    const card = readTaskSuccessCard();
    if (!card) return false;
    // Answered already and just waiting to be removed: it no longer intercepts
    // clicks, so it is not a reason to wait.
    return !wasJustAnswered(card.choiceId);
  }

  /**
   * The composer's text, with the hidden instruction block left out.
   *
   * `innerText` includes nodes hidden with `opacity: 0`, which is how the
   * instruction block is hidden inside the box. Reading `innerText` directly
   * would therefore report the box as full for as long as the instructions were
   * in it, and the send could never be confirmed.
   */
  function composerText(inputEl) {
    if (!inputEl) return "";
    if (inputEl.value !== undefined && inputEl.tagName !== "DIV") {
      return (inputEl.value || "").trim();
    }
    // Walk the rendered children and skip the ones this extension hid.
    let text = "";
    for (const node of inputEl.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.textContent || "";
        continue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      if (node.getAttribute && node.getAttribute(HIDDEN_ATTR) === "1") continue;
      const inner = node.innerText;
      if (typeof inner === "string") text += ` ${inner}`;
    }
    // A placeholder is rendered as its own child node, not as content.
    return text.replace(/\s+/g, " ").trim();
  }

  /**
   * The composer's text, with the hidden instruction block left out.
   *
   * `innerText` includes nodes hidden with `opacity: 0`, which is how the
   * instruction block is hidden inside the box. Reading `innerText` alone would
   * report the box as full for as long as the instructions were in it.
   */
  function composerText(inputEl) {
    if (!inputEl) return "";
    if (inputEl.value !== undefined && inputEl.tagName !== "DIV") {
      return (inputEl.value || "").trim();
    }
    let text = "";
    for (const node of inputEl.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.textContent || "";
        continue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      if (node.getAttribute && node.getAttribute(HIDDEN_ATTR) === "1") continue;
      const inner = node.innerText;
      if (typeof inner === "string") text += ` ${inner}`;
    }
    return text.replace(/\s+/g, " ").trim();
  }

  /**
   * Does the composer look empty?
   *
   * Being wrong here in the "still full" direction only costs one more press, so
   * this stays simple on purpose. A clever DOM walk that misses an unanticipated
   * shape reports a full box forever and the send loop never settles.
   */
  function composerIsEmpty(inputEl) {
    if (!inputEl) return true;
    if (inputEl.value !== undefined && inputEl.tagName !== "DIV") {
      return (inputEl.value || "").trim().length === 0;
    }
    return composerText(inputEl).length === 0;
  }

  /** Is a send visibly under way? Any one of these is proof enough. */
  function sendIsUnderway(inputEl) {
    if (composerIsEmpty(inputEl)) return true;
    // A stop control only exists while a reply is being generated, so it is the
    // strongest possible signal that the message went.
    if (findStopButton()) return true;
    return false;
  }

  /**
   * Press send until it takes.
   *
   * The previous attempt at this was worse than the bug it fixed: it waited up to
   * ninety seconds for the question card, then returned a failure that ended the
   * turn. If the card detector was wrong for any reason, nothing was ever sent.
   *
   * The card does not need to be detected at all. A press that lands on the card
   * is harmless - it does nothing - so the loop simply presses again. When the
   * card is answered and leaves, the next press works. No detection, no wait, no
   * way to refuse to send.
   *
   * The first press always happens immediately, as it did before any of this.
   */
  async function sendComposedMessage(inputEl, options) {
    const hasImages = options.hasImages === true;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    // Press, look, press again. Roughly twenty seconds of patience, which is far
    // more than a card takes to be answered and far less than a person waiting
    // for nothing.
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const btn = findSendButton(inputEl);
      if (btn) {
        try { btn.click(); } catch { /* the node went away under us */ }
      }
      try {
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
      } catch { /* detached */ }

      await sleep(320);
      if (sendIsUnderway(inputEl)) return true;
      // A card, a slow page or an upload in progress: give it room, then try
      // again. Pressing twice by accident is harmless; not pressing is not.
      await sleep(attempt < 3 ? 400 : 900);
    }

    // Images take time to upload and the box may not clear until they finish.
    if (hasImages) return true;

    // Last look, with a longer settle. Even then the message may well have gone -
    // a composer that keeps its text after a send is a page quirk, not a failure -
    // so this reports false only to explain itself, never to abandon the turn.
    await sleep(1200);
    return sendIsUnderway(inputEl);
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
          // The person's own turn carries the instruction block. It is hidden on
          // screen but its text is still in the DOM, so it must never be a
          // candidate: reading it back is what showed the instructions as if the
          // model had written them.
          !carriesInstructionEcho(el) &&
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

    // Strip any embedded "Was this task successful?" feedback card from the
    // answer text. `textContent` concatenates children with no separator, so the
    // same reasoning as findTaskSuccessContainer applies: the question identifies
    // the card, and its buttons are what prove it offers a choice. Testing for the
    // words "yes" and "no" here would miss "successful?YesNo" and leak the card
    // into the answer.
    clone.querySelectorAll("div, section, form").forEach((d) => {
      const txt = (d.textContent || "").trim();
      if (
        txt.length < 400 &&
        /was\s+this\s+task\s+successful\??/i.test(txt) &&
        d.querySelector("button, [role='button']")
      ) {
        d.remove();
      }
    });

    const content = stripInstructionEcho(
      nodeToMarkdown(clone).replace(/\n{3,}/g, "\n\n")
    ).trim();

    return { content, thinking: stripInstructionEcho(thinking) };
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
      // Best effort, and it never refuses.
      //
      // This used to end the turn with an error when the tab was not in Agent
      // Mode. Direct mode is a supported mode, so refusing here meant refusing
      // to send at all - the same failure as the card gate, for the same reason:
      // a mode check is not worth a lost message. If the switch takes, good; if
      // it does not, the send goes out anyway.
      await ensureAgentMode();
    }

    const inputEl = await waitForComposerInput(4500);
    if (!inputEl) {
      sendError("Could not locate the message input box on arena.ai.");
      return;
    }

    const beforeNodes = new Set(getMessageContainers());
    const beforeLast = Array.from(beforeNodes).pop();
    const beforeLastText = beforeLast ? (beforeLast.innerText || "").trim() : "";

    // Instructions ride with the job but never into the composer as a message
    // of their own. Everything typed here is a visible turn in the tab and is
    // resent on the next one, so the Studio system prompt used to appear in the
    // person's own chat, in full, over and over.
    //
    // The tab has no separate system channel, so the instructions are carried
    // above the message behind a marker. They go out on every turn: skipping the
    // resend is what made the model forget it was a Studio chat on message two.
    // The rendered block is hidden by hideInstructionEcho(), so the person does
    // not read it, but the model still receives it.
    const instructions = typeof job.instructions === "string" ? job.instructions.trim() : "";
    // Remembered before the send, so the sweep can find the echo afterwards.
    //
    // Cleared when this turn carries no instructions. Left behind, the previous
    // turn's prompt text became the matching rule for every later turn, and a
    // normal chat could then have its own words hidden as if they were a prompt.
    instructionSentinels = instructions ? derivedSentinels(instructions) : [];
    let composed = job.text || "";
    if (instructions) {
      // Every turn. Skipping the resend is what broke the mode: on the second
      // message the model had no idea it was a Studio chat, so it answered like
      // a plain chat model and said Studio was not offered there.
      composed = `${INSTRUCTIONS_MARKER}\n${instructions}\n${INSTRUCTIONS_END}\n\n${composed}`;
      hideInstructionEcho();
      startInstructionEchoSweep();
    }

    await pasteImagesIfPresent(inputEl, job.images);
    // Order matters, and it was wrong.
    //
    // `setInputValue` replaces the whole box. Hiding first did nothing at all,
    // because the nodes it hid were thrown away by the write that followed. The
    // only useful call is the one after the write.
    setInputValue(inputEl, composed);
    hideInstructionsInComposer(inputEl);
    // The echo has not been rendered yet at this point, so the sweep that was
    // just requested finds nothing. This is the one that fires after the send.
    startInstructionEchoSweep();
    await new Promise((r) => setTimeout(r, 120));

    // Send, and make sure it was actually sent.
    //
    // This used to be one unconditional click. Two things went wrong with that.
    // The page shows a "was this task successful?" card after every turn, and it
    // covers the composer; a click landing while that card is up is swallowed, so
    // the text stayed in the box and the person had to press send themselves. And
    // even on a clean click nothing verified that the message left: the code went
    // straight to watching for a reply that would never come, and the turn timed
    // out 240 seconds later with no explanation.
    //
    // So the send is now a loop that waits for the card to clear, presses, and
    // checks the composer went empty. If it did not, it says so and tries again.
    const sent = await sendComposedMessage(inputEl, { hasImages: job.images.length > 0 });
    if (!sent) {
      // An unconfirmed send is not proof of a failed one. Saying "could not send"
      // and ending the turn was the bug that stopped every message: a wrong
      // reading of the composer refused a message that had already gone.
      //
      // So this does not end the turn. It carries on to watch for the reply, and
      // records the doubt. If a reply arrives, the send happened. If nothing
      // arrives, the timeout message is the accurate one.
      chrome.runtime.sendMessage({
        type: "PARLEY_STREAM_UPDATE",
        payload: {
          promptId,
          content: "",
          thinking: "",
          note: "The message may not have left the arena.ai tab. If nothing happens, press send there.",
        },
      });
    }

    // Watch response appear & stream cleanly back to Parley Desktop.
    //
    // The baseline is taken BEFORE the send and reused here. Confirming the send
    // takes a few hundred milliseconds, and a quick reply can start rendering in
    // that gap; re-snapshotting now would treat that reply as already-there and
    // never see it as new.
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
      const sentNorm = composed.trim();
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

  // A card is a DOM change, so the observer is the right trigger. It is also
  // cheap: reportableChoice() does one query and returns immediately when there
  // is no card, which is the usual case.
  try {
    const root = document.body || document.documentElement;
    if (root) {
      let scheduled = null;
      new MutationObserver(() => {
        if (scheduled) return;
        scheduled = setTimeout(() => {
          scheduled = null;
          try { announceChoiceIfAny(); } catch { /* the page changed under us */ }
        }, 400);
      }).observe(root, { childList: true, subtree: true });
    }
  } catch {
    // No observer: the heartbeat still reports the card.
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "PARLEY_QUERY_STATUS") {
      const asked = reportableChoice();
      sendResponse({
        arenaTabOpen: true,
        agentModeReady: detectAgentMode(),
        signedInHint: detectSignedIn(),
        busy: Boolean(activePromptId),
        shiftNewChatArmed: shiftNewChatPending,
        // The question the page is showing, with its real option labels, so the
        // app can offer them rather than assuming Yes and No.
        choice: asked.choice,
        choiceId: asked.choiceId,
      });
      return false;
    }

    if (msg?.type === "PARLEY_APPLY_CHOICE") {
      // The person answered in Parley. Press exactly that button, if the card is
      // still the one they were looking at.
      const ok = applyChoice(msg.choiceId, msg.chosen);
      sendResponse({ ok });
      return false;
    }

    if (msg?.type === "PARLEY_SET_CHOICE_AUTO") {
      choiceAutoMode = Boolean(msg.enabled);
      try {
        if (msg.enabled) localStorage.setItem(CHOICE_AUTO_KEY, "1");
        else localStorage.removeItem(CHOICE_AUTO_KEY);
      } catch {
        // Storage is optional; the mode still applies to this page.
      }
      sendResponse({ ok: true, enabled: choiceAutoMode });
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
