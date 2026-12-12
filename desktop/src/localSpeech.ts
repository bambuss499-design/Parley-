/**
 * Speech to text, on the machine, with no key and no model to download.
 *
 * The hosted path worked and needed an API key, which is the wrong trade for
 * "put what I say in the box": dictation is not a task worth a subscription, and
 * a button that refuses to work until a key is added is a button that does not
 * work.
 *
 * Windows and Edge ship a speech recogniser that is already installed and
 * already running. It is the same class of thing Chrome's Web Speech API exposes
 * and it needs no setup. This uses it first, and only falls back to a hosted
 * model when it is genuinely unavailable.
 *
 * The reason it is not the only path: in a Tauri webview the Web Speech API is
 * not guaranteed. WebView2 does implement it, but an older runtime or a machine
 * with no speech pack installed can refuse, and the failure arrives as a
 * network error that says nothing useful. So both exist, and the local one is
 * tried first because it is free and immediate.
 */

/** What the browser shipped recogniser needs, without depending on its types. */
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
};

type RecognitionCtor = new () => SpeechRecognitionLike;

/**
 * The recogniser this build has, or null.
 *
 * Both the standard name and the webkit prefix are checked: WebView2 and Chromium
 * expose the prefixed one, and some builds expose only that.
 */
export function browserRecognition(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Is the shipped recogniser usable here?
 *
 * Checked once, at render, so the button can say which path it will take rather
 * than failing after the person has spoken a whole sentence.
 */
export function localSpeechAvailable(): boolean {
  return browserRecognition() !== null;
}

/** Why a recogniser error means, in words that suggest what to do. */
export function describeSpeechError(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone access was blocked. Allow it for Parley in Windows Settings → Privacy → Microphone, then try again.';
    case 'no-speech':
      return 'No speech was heard. Hold the button and speak, then release.';
    case 'audio-capture':
      return 'No microphone was found. Plug one in and try again.';
    case 'network':
      // The shipped recogniser is local, but its error names are inherited from
      // the cloud version of the API and "network" is what it reports when the
      // speech service is missing on this machine. Saying "check your internet"
      // here would send someone to the wrong settings page.
      return 'The speech service on this machine is not available. Add an OpenAI or Groq key in Settings → AI providers to dictate with a hosted model instead.';
    case 'aborted':
      return '';
    default:
      return `The microphone stopped: ${code}. Try again.`;
  }
}

export type LocalDictation = {
  /** Stop listening and finish with whatever was heard. */
  finish: () => void;
  /** Give up without producing text. */
  cancel: () => void;
};

/**
 * Listen with the shipped recogniser.
 *
 * `onFinal` is called exactly once, with the transcript or an explanation. The
 * recognised text accumulates across results rather than being replaced: a
 * sentence is delivered in pieces, and taking the last piece alone drops the
 * beginning of it.
 */
export function startLocalDictation(options: {
  onInterim: (text: string) => void;
  onFinal: (result: { text: string; message: string }) => void;
}): LocalDictation {
  const Ctor = browserRecognition();
  if (!Ctor) {
    options.onFinal({
      text: '',
      message: 'This build has no browser speech recogniser. Add an OpenAI or Groq key in Settings → AI providers.',
    });
    return { finish: () => {}, cancel: () => {} };
  }

  const recognition = new Ctor();
  // Continuous, so a pause mid-sentence does not end the take. The person
  // controls the end by releasing the button, not by breathing wrong.
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  recognition.lang = navigator.language || 'en-US';

  let finalText = '';
  let settled = false;
  const settle = (text: string, message: string) => {
    if (settled) return;
    settled = true;
    options.onFinal({ text, message });
  };

  recognition.onresult = (event: any) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      const transcript = result[0]?.transcript ?? '';
      if (result.isFinal) finalText += `${transcript} `;
      else interim += transcript;
    }
    // Show the running text so the person can see it is working. It is not
    // committed to the composer until the take ends, so a wrong guess can be
    // dropped without editing anything.
    options.onInterim(`${finalText} ${interim}`.trim());
  };

  recognition.onerror = (event: any) => {
    const message = describeSpeechError(String(event?.error ?? 'unknown'));
    // An `aborted` error is the normal result of stopping on purpose, so it is
    // not an error to report.
    if (!message) return settle(finalText.trim(), '');
    settle('', message);
  };

  recognition.onend = () => {
    // Ended without the person releasing (silence timeout, or the service
    // stopping). Deliver whatever was heard rather than losing it.
    settle(finalText.trim(), '');
  };

  try {
    recognition.start();
  } catch (error) {
    settle('', `The microphone could not start: ${String(error)}`);
  }

  return {
    finish: () => {
      try { recognition.stop(); } catch { /* already stopped */ }
    },
    cancel: () => {
      try { recognition.abort(); } catch { /* already stopped */ }
    },
  };
}

/**
 * Clean up dictated text.
 *
 * The same small set of fixes the hosted path uses, because the same mistakes
 * come out of any recogniser: duplicated spaces at every pause, and a clause
 * with no terminal punctuation, which reads to a model as an unfinished thought.
 */
export function tidyDictation(raw: string): string {
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return '';
  if (/[.!?:;,`)\]]$/.test(text)) return text;
  return `${text}.`;
}
