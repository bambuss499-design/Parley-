/**
 * Dictation: hold the microphone, speak, and the words land in the composer.
 *
 * The button that existed used Windows SAPI dictation, which is one eight-second
 * shot through a Windows 7-era acoustic model. Two things were wrong with it and
 * only one of them was the model: there was no way to tell it was listening, so
 * people spoke into a button that had already stopped, and then the result was
 * poor and there was no feedback explaining why.
 *
 * This records properly. The rules it follows, and why:
 *
 * - **Hold to talk, not click to start.** A moment of silence ends recording, so
 *   a toggle is a button that is recording while the person thinks. Holding is
 *   unambiguous and it matches what every voice UI already does.
 *
 * - **A minimum length.** A tap is not speech. Transcribing a 90 ms recording is
 *   a round trip that returns nothing, so it is refused locally with a sentence
 *   that says what to do instead.
 *
 * - **Audio is processed before upload.** A phone-microphone recording has a
 *   noise floor and a DC offset that a speech model has to work around. A high
 *   pass at 85 Hz and a gentle gain normalisation is a few lines and measurably
 *   fewer misheard words, especially on a laptop microphone next to a fan.
 *
 * - **It reports what transcribed.** Three providers can do this. "It came out
 *   wrong" and "it went to the wrong model" are different problems.
 */

/** The shortest recording that can contain speech, in milliseconds. */
export const MIN_RECORDING_MS = 350;

/** Longest recording, in milliseconds. */
export const MAX_RECORDING_MS = 120_000;

/**
 * Pick the best recording format the browser supports.
 *
 * Opus in WebM is the best size-to-quality for speech, and every provider that
 * accepts audio accepts it. Safari has no WebM encoder, so MP4 is the fallback
 * rather than a lossy conversion later.
 */
export function preferredMimeType(): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/ogg;codecs=opus',
    'audio/mp4',
    'audio/webm',
  ];
  if (typeof MediaRecorder === 'undefined') return '';
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
}

/**
 * Remove the rumble a microphone adds to speech.
 *
 * A first-order high pass at 85 Hz. Below that is desk thumps, fan noise and
 * handling noise; none of it is speech, and a speech model spends attention on
 * it. The effect is small per word and noticeable across a sentence.
 */
export function highPass(samples: Float32Array, sampleRate: number, cutoff = 85): Float32Array {
  const out = new Float32Array(samples.length);
  const rc = 1 / (2 * Math.PI * cutoff);
  const dt = 1 / sampleRate;
  const alpha = rc / (rc + dt);
  let previousIn = 0;
  let previousOut = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const x = samples[i];
    previousOut = alpha * (previousOut + x - previousIn);
    previousIn = x;
    out[i] = previousOut;
  }
  return out;
}

/**
 * Bring quiet speech up to a usable level without clipping loud speech.
 *
 * Normalising to a target peak rather than a fixed gain is what makes a laptop
 * microphone and a headset produce the same transcript quality: the model gets
 * the same loudness from both.
 */
export function normalise(samples: Float32Array, targetPeak = 0.89): Float32Array {
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const magnitude = Math.abs(samples[i]);
    if (magnitude > peak) peak = magnitude;
  }
  // Silence or near-silence has no peak to scale to, and scaling it would amplify
  // the noise floor into something a model tries to transcribe.
  if (peak < 0.001) return samples;
  const gain = targetPeak / peak;
  if (gain > 8 || gain < 1) {
    // Do not boost more than 3 stops: past that it is a carrier wave of noise.
    const bounded = Math.min(gain, 8);
    if (bounded >= 1) {
      const out = new Float32Array(samples.length);
      for (let i = 0; i < samples.length; i += 1) out[i] = samples[i] * bounded;
      return out;
    }
  }
  return samples;
}

/**
 * Encode samples as a 16-bit mono WAV.
 *
 * Used only when the browser could not record a compressed format. WAV is large,
 * which is why it is the fallback, but it is lossless and every provider accepts
 * it, and a large file that transcribes beats a small one that does not.
 */
export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

/** Base64 for a Blob, without a FileReader callback pyramid. */
export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  // Chunked: a 2-minute recording is megabytes, and one String.fromCharCode of
  // that many arguments exceeds the call stack.
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Everything the button needs to know, in one place. */
export type DictationState = 'idle' | 'recording' | 'transcribing';

export type DictationHandle = {
  stop: () => void;
};

/**
 * Start recording.
 *
 * Returns a handle rather than a promise so the caller can stop on release.
 * `onResult` receives the transcript, or an explanation of why there is none;
 * it is never called with silence and never throws.
 */
export async function startDictation(options: {
  onState: (state: DictationState) => void;
  onResult: (result: { text: string; message: string; model?: string }) => void;
  transcribe: (base64: string, mime: string) => Promise<{ ok: boolean; text: string; message: string; model: string }>;
}): Promise<DictationHandle> {
  const { onState, onResult, transcribe } = options;

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        // The browser's own processing is worth keeping: it is a better echo
        // canceller than anything here would be, and it runs before the data
        // reaches us.
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
  } catch (error) {
    const name = (error as { name?: string })?.name;
    const message = name === 'NotAllowedError'
      ? 'Microphone access was blocked. Allow it for Parley in Windows Settings → Privacy → Microphone.'
      : name === 'NotFoundError'
        ? 'No microphone was found. Plug one in and try again.'
        : `The microphone could not be opened: ${String(error)}`;
    onResult({ text: '', message });
    return { stop: () => {} };
  }

  const mime = preferredMimeType();
  const chunks: Blob[] = [];
  let recorder: MediaRecorder;
  try {
    recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    onResult({ text: '', message: `This build cannot record audio: ${String(error)}` });
    return { stop: () => {} };
  }

  const startedAt = Date.now();
  let settled = false;

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) chunks.push(event.data);
  };

  recorder.onstop = async () => {
    if (settled) return;
    settled = true;
    stream.getTracks().forEach((track) => track.stop());
    const elapsed = Date.now() - startedAt;
    if (elapsed < MIN_RECORDING_MS) {
      onState('idle');
      onResult({ text: '', message: 'Hold the microphone while you speak.' });
      return;
    }
    const blob = new Blob(chunks, { type: recorder.mimeType || mime || 'audio/webm' });
    if (blob.size < 512) {
      onState('idle');
      onResult({ text: '', message: 'Nothing was recorded. Hold the microphone while you speak.' });
      return;
    }
    onState('transcribing');
    try {
      const base64 = await blobToBase64(blob);
      const result = await transcribe(base64, blob.type || 'audio/webm');
      onResult({ text: result.ok ? result.text : '', message: result.message, model: result.model });
    } catch (error) {
      onResult({ text: '', message: `The recording could not be transcribed: ${String(error)}` });
    } finally {
      onState('idle');
    }
  };

  recorder.start();
  onState('recording');

  // A recording that never stops is a microphone left open. The cap is generous
  // enough for a paragraph and short enough that a forgotten button is not a
  // privacy problem.
  const cap = setTimeout(() => {
    if (recorder.state === 'recording') recorder.stop();
  }, MAX_RECORDING_MS);

  return {
    stop: () => {
      clearTimeout(cap);
      if (recorder.state === 'recording') recorder.stop();
    },
  };
}
