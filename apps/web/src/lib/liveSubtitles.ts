/**
 * Free Web On-Device Speech-to-Text (Web Speech API) + Translation helper.
 * Prefers Chrome's built-in on-device Translator API when available, with free server fallback.
 */

export class WebOnDeviceSpeechSession {
  private recognition: any = null;
  private active = false;
  private lang = 'en-US';
  private lastPartial = '';
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private onTranscriptCb: ((text: string, isFinal: boolean) => void) | null = null;
  private onStatusCb: ((active: boolean, reason: string) => void) | null = null;

  static isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  }

  start(
    bcp47Lang: string,
    onTranscript: (text: string, isFinal: boolean) => void,
    onStatus?: (active: boolean, reason: string) => void
  ): boolean {
    this.stop();
    if (!WebOnDeviceSpeechSession.isSupported()) {
      onStatus?.(false, 'unsupported_browser');
      return false;
    }

    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    this.lang = bcp47Lang || 'en-US';
    this.onTranscriptCb = onTranscript;
    this.onStatusCb = onStatus || null;
    this.active = true;
    this.lastPartial = '';

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.lang = this.lang;

    rec.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = String(res?.[0]?.transcript || '').trim();
        if (!transcript) continue;
        if (res.isFinal) {
          this.lastPartial = '';
          this.onTranscriptCb?.(transcript, true);
        } else {
          interim = transcript;
        }
      }
      if (interim && interim !== this.lastPartial) {
        this.lastPartial = interim;
        this.onTranscriptCb?.(interim, false);
      }
    };

    rec.onerror = (ev: any) => {
      const err = String(ev?.error || '');
      if (err === 'not-allowed' || err === 'service-not-allowed' || err === 'audio-capture') {
        this.active = false;
        this.onStatusCb?.(false, err);
      }
    };

    rec.onend = () => {
      if (!this.active) return;
      this.restartTimer = setTimeout(() => {
        if (!this.active || !this.recognition) return;
        try {
          this.recognition.start();
        } catch {}
      }, 250);
    };

    this.recognition = rec;
    try {
      rec.start();
      this.onStatusCb?.(true, 'active');
      return true;
    } catch {
      this.active = false;
      this.recognition = null;
      this.onStatusCb?.(false, 'start_failed');
      return false;
    }
  }

  stop(): void {
    this.active = false;
    this.lastPartial = '';
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.stop();
      } catch {}
      this.recognition = null;
    }
    this.onStatusCb?.(false, 'stopped');
  }
}

const webTranslationCache = new Map<string, string>();
const browserTranslatorCache = new Map<string, any>();

export function normalizeIsoLang(raw?: string | null): string {
  const short = (raw || '').trim().toLowerCase().split(/[-_]/)[0];
  return short || 'en';
}

export async function translateWebSubtitle(
  api: { translateSubtitleText: (text: string, targetLang: string, sourceLang?: string) => Promise<any> },
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<string> {
  const clean = text.trim();
  if (!clean) return '';

  const src = sourceLang && sourceLang !== 'auto' ? normalizeIsoLang(sourceLang) : 'auto';
  const dst = normalizeIsoLang(targetLang);
  if (src !== 'auto' && src === dst) {
    return clean;
  }

  const cacheKey = `${src}|${dst}|${clean}`;
  const hit = webTranslationCache.get(cacheKey);
  if (hit) return hit;

  // 1. Prefer Chrome built-in on-device AI Translator API when supported (100% local & free)
  if (src !== 'auto' && typeof self !== 'undefined') {
    const translatorKey = `${src}->${dst}`;
    try {
      let translator = browserTranslatorCache.get(translatorKey);
      if (!translator) {
        const BuiltinTranslator = (self as any).Translator;
        if (BuiltinTranslator && typeof BuiltinTranslator.create === 'function') {
          const availability =
            typeof BuiltinTranslator.availability === 'function'
              ? await BuiltinTranslator.availability({ sourceLanguage: src, targetLanguage: dst })
              : 'available';
          if (availability && availability !== 'unavailable') {
            translator = await BuiltinTranslator.create({
              sourceLanguage: src,
              targetLanguage: dst,
            });
          }
        } else if ((self as any).ai?.translator?.create) {
          translator = await (self as any).ai.translator.create({
            sourceLanguage: src,
            targetLanguage: dst,
          });
        }
        if (translator) {
          browserTranslatorCache.set(translatorKey, translator);
        }
      }
      if (translator && typeof translator.translate === 'function') {
        const out = String(await translator.translate(clean)).trim();
        if (out) {
          if (webTranslationCache.size > 400) webTranslationCache.clear();
          webTranslationCache.set(cacheKey, out);
          return out;
        }
      }
    } catch {}
  }

  // 2. Fallback to free backend translation helper when browser lacks local Translator API
  try {
    const res = await api.translateSubtitleText(clean, dst, src);
    const out = res?.data?.translatedText;
    if (typeof out === 'string' && out.trim()) {
      if (webTranslationCache.size > 400) webTranslationCache.clear();
      webTranslationCache.set(cacheKey, out.trim());
      return out.trim();
    }
  } catch {}

  return clean;
}
