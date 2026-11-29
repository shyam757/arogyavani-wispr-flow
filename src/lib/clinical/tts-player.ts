import type { BilingualReadbackOutput } from "@/lib/clinical/readback";

export type ReadbackLanguageMode = "en-ml" | "ml" | "en";

const INDIAN_FEMALE_VOICE_TOKENS = [
  "neerja",
  "heera",
  "veena",
  "lekha",
  "google हिन्दी",
  "kajal",
  "priya",
  "ananya",
  "raveena",
  "aditi",
  "swara",
  "sapna",
];

const GENERAL_FEMALE_VOICE_TOKENS = [
  "zira",
  "samantha",
  "victoria",
  "karen",
  "aria",
  "jenny",
  "sara",
  "sonia",
  "hazel",
  "female",
];

const MALE_VOICE_TOKENS = [
  "ravi",
  "prabhat",
  "rishi",
  "madhur",
  "valluvar",
  "midhun",
  "david",
  "mark",
  "george",
  "james",
  "guy",
  "daniel",
  "alex",
];

let activePlaybackToken = 0;
let activeAudioEl: HTMLAudioElement | null = null;
let speakingState = false;
const stateListeners = new Set<() => void>();

function setSpeakingState(next: boolean): void {
  if (speakingState === next) return;
  speakingState = next;
  for (const listener of stateListeners) {
    listener();
  }
}

export function subscribeReadbackSpeaking(listener: () => void): () => void {
  stateListeners.add(listener);
  return () => {
    stateListeners.delete(listener);
  };
}

export function getReadbackSpeakingSnapshot(): boolean {
  return speakingState;
}

export function getReadbackServerSnapshot(): boolean {
  return false;
}

function isLikelyMaleVoice(voice: SpeechSynthesisVoice): boolean {
  const lower = voice.name.toLowerCase();
  if (/\bmale\b/.test(lower)) return true;
  return MALE_VOICE_TOKENS.some((tok) => lower.includes(tok));
}

async function ensureVoicesLoaded(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return [];
  }

  const immediate = window.speechSynthesis.getVoices();
  if (immediate.length > 0) {
    return immediate;
  }

  return new Promise<SpeechSynthesisVoice[]>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener("voiceschanged", finish);
      resolve(window.speechSynthesis.getVoices());
    };

    window.speechSynthesis.addEventListener("voiceschanged", finish);
    window.setTimeout(finish, 650);
  });
}

function selectIndianFemaleEnglishVoice(
  voices: SpeechSynthesisVoice[],
): { voice: SpeechSynthesisVoice | null; isAuthenticIndianFemale: boolean } {
  // 1. Named Indian female voices (Microsoft Neerja, Microsoft Heera, Veena, Lekha, Google हिन्दी, etc.)
  for (const token of INDIAN_FEMALE_VOICE_TOKENS) {
    const match = voices.find(
      (v) => v.name.toLowerCase().includes(token) && !isLikelyMaleVoice(v),
    );
    if (match) {
      return { voice: match, isAuthenticIndianFemale: true };
    }
  }

  // 2. Any en-IN voice that is not a known male voice (e.g., Google English (India) female)
  const enInNonMale = voices.find(
    (v) =>
      v.lang.toLowerCase().replace("_", "-") === "en-in" &&
      !isLikelyMaleVoice(v),
  );
  if (enInNonMale) {
    return { voice: enInNonMale, isAuthenticIndianFemale: true };
  }

  // 3. Any explicit female English voice (Zira, Samantha, Google UK English Female, etc.)
  for (const token of GENERAL_FEMALE_VOICE_TOKENS) {
    const match = voices.find(
      (v) =>
        v.lang.toLowerCase().startsWith("en") &&
        v.name.toLowerCase().includes(token) &&
        !isLikelyMaleVoice(v),
    );
    if (match) {
      return { voice: match, isAuthenticIndianFemale: false };
    }
  }

  // 4. Any non-male English voice
  const anyNonMaleEn = voices.find(
    (v) => v.lang.toLowerCase().startsWith("en") && !isLikelyMaleVoice(v),
  );
  if (anyNonMaleEn) {
    return { voice: anyNonMaleEn, isAuthenticIndianFemale: false };
  }

  return { voice: voices[0] ?? null, isAuthenticIndianFemale: false };
}

function selectMalayalamFemaleVoice(
  voices: SpeechSynthesisVoice[],
): SpeechSynthesisVoice | null {
  const mlVoices = voices.filter((v) =>
    v.lang.toLowerCase().startsWith("ml"),
  );
  if (mlVoices.length === 0) return null;

  const sobhana = mlVoices.find((v) =>
    v.name.toLowerCase().includes("sobhana"),
  );
  if (sobhana) return sobhana;

  const googleMl = mlVoices.find((v) =>
    v.name.toLowerCase().includes("google"),
  );
  if (googleMl) return googleMl;

  const nonMaleMl = mlVoices.find((v) => !isLikelyMaleVoice(v));
  return nonMaleMl ?? mlVoices[0];
}

function playCloudTtsEndpoint(
  lang: "en-IN" | "ml",
  text: string,
  token: number,
): Promise<boolean> {
  if (typeof window === "undefined") {
    return Promise.resolve(false);
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return Promise.resolve(false);
  }

  return new Promise<boolean>((resolve) => {
    const url = `/api/tts?lang=${encodeURIComponent(lang)}&text=${encodeURIComponent(text)}`;
    const audio = new Audio(url);
    audio.preload = "auto";
    audio.playbackRate = lang === "ml" ? 1.0 : 0.98;
    activeAudioEl = audio;

    let finished = false;
    const settle = (ok: boolean) => {
      if (finished) return;
      finished = true;
      if (activeAudioEl === audio) {
        activeAudioEl = null;
      }
      resolve(ok);
    };

    audio.onended = () => settle(true);
    audio.onerror = () => settle(false);

    if (token !== activePlaybackToken) {
      audio.pause();
      settle(false);
      return;
    }

    const playPromise = audio.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => settle(false));
    }
  });
}

function speakWithBrowserVoice(
  text: string,
  lang: string,
  voice: SpeechSynthesisVoice | null,
  rate: number,
  pitch: number,
  token: number,
): Promise<boolean> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return Promise.resolve(false);
  }
  if (token !== activePlaybackToken) {
    return Promise.resolve(false);
  }

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    if (voice) {
      utterance.voice = voice;
    }
    utterance.rate = rate;
    utterance.pitch = pitch;

    utterance.onend = () => finish(true);
    utterance.onerror = () => finish(false);

    window.speechSynthesis.speak(utterance);
  });
}

function pauseBetweenLanguages(ms: number, token: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(() => {
      resolve();
    }, token === activePlaybackToken ? ms : 0);
  });
}

/**
 * Stops any ongoing browser `speechSynthesis` or `/api/tts` audio element playback immediately.
 */
export function stopClinicalReadbackAudio(): void {
  activePlaybackToken += 1;
  if (activeAudioEl) {
    activeAudioEl.pause();
    activeAudioEl.src = "";
    activeAudioEl = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  setSpeakingState(false);
}

/**
 * Plays the clinical readback in an Indian Woman's voice across English + Malayalam:
 * - `"en-ml"` (default): Speaks English summary first, followed immediately by Malayalam.
 * - `"ml"`: Speaks Malayalam summary only.
 * - `"en"`: Speaks Indian-English summary only.
 *
 * Malayalam Fallback Chain (NEVER silent):
 * 1. Native OS/Browser `ml-IN` female voice (`Microsoft Sobhana` / `Google മലയാളം`) if installed.
 * 2. Zero-key `/api/tts?lang=ml` Google Indian female Malayalam neural voice when online.
 * 3. Offline fallback: `malayalamPhoneticFallbackText` spoken via the Indian female `en-IN` voice.
 */
export async function playClinicalReadbackAudio(
  readback: BilingualReadbackOutput,
  mode: ReadbackLanguageMode = "en-ml",
): Promise<void> {
  stopClinicalReadbackAudio();
  const myToken = ++activePlaybackToken;
  setSpeakingState(true);

  try {
    const voices = await ensureVoicesLoaded();
    if (myToken !== activePlaybackToken) return;

    const { voice: enFemaleVoice, isAuthenticIndianFemale } =
      selectIndianFemaleEnglishVoice(voices);
    const mlNativeVoice = selectMalayalamFemaleVoice(voices);

    if (mode === "en" || mode === "en-ml") {
      let playedEn = false;
      // Prefer OS Indian female voice (e.g. Microsoft Neerja / Heera / Veena) for instant zero-latency;
      // if the OS has no Indian female voice installed, try /api/tts?lang=en-IN first for authentic Indian accent!
      if (isAuthenticIndianFemale && enFemaleVoice) {
        playedEn = await speakWithBrowserVoice(
          readback.englishText,
          "en-IN",
          enFemaleVoice,
          0.96,
          1.05,
          myToken,
        );
      } else {
        playedEn = await playCloudTtsEndpoint(
          "en-IN",
          readback.englishText,
          myToken,
        );
        if (!playedEn && myToken === activePlaybackToken) {
          playedEn = await speakWithBrowserVoice(
            readback.englishText,
            "en-IN",
            enFemaleVoice,
            0.96,
            1.05,
            myToken,
          );
        }
      }
      void playedEn;
    }

    if (myToken !== activePlaybackToken) return;

    if (mode === "en-ml") {
      await pauseBetweenLanguages(220, myToken);
    }

    if (myToken !== activePlaybackToken) return;

    if (mode === "ml" || mode === "en-ml") {
      let playedMl = false;

      if (mlNativeVoice) {
        playedMl = await speakWithBrowserVoice(
          readback.malayalamScriptText,
          "ml-IN",
          mlNativeVoice,
          0.95,
          1.04,
          myToken,
        );
      }

      if (!playedMl && myToken === activePlaybackToken) {
        playedMl = await playCloudTtsEndpoint(
          "ml",
          readback.malayalamScriptText,
          myToken,
        );
      }

      // Offline ultimate guarantee: phonetic Manglish spoken clearly on the Indian female en-IN voice
      if (!playedMl && myToken === activePlaybackToken) {
        await speakWithBrowserVoice(
          readback.malayalamPhoneticFallbackText,
          "en-IN",
          enFemaleVoice,
          0.92,
          1.05,
          myToken,
        );
      }
    }
  } finally {
    if (myToken === activePlaybackToken) {
      setSpeakingState(false);
    }
  }
}
