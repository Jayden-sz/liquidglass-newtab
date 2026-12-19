/**
 * W5 §4.2：按住说话的浏览器 Web Speech 语音输入封装（默认关闭，由设置显式开启）。
 * 注意：Web Speech 的识别可能由浏览器厂商的在线服务处理，不能称为“全本地”；
 * 硬上限 60 秒；失败不写日志/不埋点，调用方保留手动输入兜底。
 */

export const VOICE_MAX_MS = 60_000;

interface SpeechAlternativeLike {
  transcript: string;
}

interface SpeechResultLike {
  isFinal: boolean;
  0: SpeechAlternativeLike;
  1?: SpeechAlternativeLike;
}

interface SpeechResultEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechResultEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export function voiceInputSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export interface VoiceSessionOptions {
  lang?: string;
  onStart?: () => void;
  onInterim?: (text: string) => void;
  onFinal?: (text: string) => void;
  onError?: (code: string) => void;
  onEnd?: () => void;
}

export interface VoiceSession {
  stop: () => void;
  abort: () => void;
}

export function startVoiceInput(options: VoiceSessionOptions): VoiceSession | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) return null;
  let recognition: SpeechRecognitionLike;
  try {
    recognition = new Ctor();
  } catch {
    return null;
  }
  let done = false;
  let finalText = '';
  let interimText = '';
  let timer = 0;

  const cleanup = () => {
    if (timer) window.clearTimeout(timer);
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
    recognition.onstart = null;
  };
  const finish = () => {
    if (done) return;
    done = true;
    cleanup();
    const text = (finalText || interimText).trim();
    if (text) options.onFinal?.(text);
    options.onEnd?.();
  };

  recognition.lang = options.lang || (navigator.language || 'zh-CN');
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  recognition.onstart = () => options.onStart?.();
  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const item = event.results[i];
      const text = item[0]?.transcript || '';
      if (item.isFinal) finalText += text;
      else interim += text;
    }
    interimText = interim;
    options.onInterim?.((finalText + interim).trim());
  };
  recognition.onerror = (event) => {
    const code = event.error || 'unknown';
    if (code !== 'aborted' && code !== 'no-speech') options.onError?.(code);
    finish();
  };
  recognition.onend = () => finish();

  try {
    recognition.start();
  } catch {
    cleanup();
    return null;
  }
  timer = window.setTimeout(() => {
    try {
      recognition.stop();
    } catch {
      finish();
    }
  }, VOICE_MAX_MS);

  return {
    stop: () => {
      try {
        recognition.stop();
      } catch {
        finish();
      }
    },
    abort: () => {
      try {
        recognition.abort();
      } catch {
        // ignore
      }
      finish();
    },
  };
}

export function decodeVoiceError(code: string, locale: 'zh-CN' | 'en-US'): string {
  if (locale === 'en-US') {
    if (code === 'not-allowed' || code === 'service-not-allowed') return 'Microphone permission was denied. You can keep typing manually.';
    if (code === 'no-speech') return 'No speech detected. Please try again or type manually.';
    if (code === 'network') return 'Speech service is unavailable. Type manually instead.';
    return 'Voice input failed. You can type manually.';
  }
  if (code === 'not-allowed' || code === 'service-not-allowed') return '麦克风权限被拒绝，可以直接手动输入';
  if (code === 'no-speech') return '没有听到声音，可以重试或直接手动输入';
  if (code === 'network') return '语音识别服务不可用，可以手动输入';
  return '语音输入失败，可以直接手动输入';
}