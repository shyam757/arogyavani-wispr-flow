/**
 * Complete Malayalam spoken number converter (0 – 9999), covering:
 * - Malayalam Unicode digits (൦–൯) and Unicode subscripts/superscripts (₀–₉, ⁰–⁹)
 * - Standalone units (ഒന്ന്..ഒമ്പത്), teens (പതിനൊന്ന്..പത്തൊമ്പത്), tens (ഇരുപത്..തൊണ്ണൂറ്),
 *   hundreds (നൂറ്..തൊള്ളായിരം), and thousand (ആയിരം)
 * - Space-separated compound numbers ("നൂറ്റി മുപ്പത്തഞ്ച്" -> 135, "തൊണ്ണൂറ്റി ഒമ്പത്" -> 99,
 *   "തൊണ്ണൂറ്റി നാല്" -> 94, "നൂറ്റി ഇരുപത്" -> 120)
 * - Fused sandhi compound words ("മുപ്പത്തഞ്ച്" -> 35, "തൊണ്ണൂറ്റൊമ്പത്" -> 99,
 *   "നൂറ്റമ്പത്" -> 150, "നൂറ്റിമുപ്പത്തഞ്ച്" -> 135)
 */

interface MalayalamNumberEntry {
  value: number;
  magnitude: 1000 | 100 | 10 | 1;
  isAdditivePrefix: boolean;
}

const SUBSCRIPT_SUPERSCRIPT_DIGITS: Record<string, string> = {
  "₀": "0",
  "₁": "1",
  "₂": "2",
  "₃": "3",
  "₄": "4",
  "₅": "5",
  "₆": "6",
  "₇": "7",
  "₈": "8",
  "₉": "9",
  "⁰": "0",
  "¹": "1",
  "²": "2",
  "³": "3",
  "⁴": "4",
  "⁵": "5",
  "⁶": "6",
  "⁷": "7",
  "⁸": "8",
  "⁹": "9",
};

const MALAYALAM_UNICODE_DIGITS: Record<string, string> = {
  "൦": "0",
  "൧": "1",
  "൨": "2",
  "൩": "3",
  "൪": "4",
  "൫": "5",
  "൬": "6",
  "൭": "7",
  "൮": "8",
  "൯": "9",
};

/**
 * Normalizes legacy chillu sequences (e.g. ന് + ZWJ -> ൻ), strips stray ZWNJ/ZWJ,
 * and converts Unicode subscript/superscript/Malayalam digits into ASCII digits.
 */
export function normalizeUnicodeScriptArtifacts(input: string): string {
  if (!input) return "";

  return input
    .replace(/ന്\u200D/g, "ൻ")
    .replace(/ര്\u200D/g, "ർ")
    .replace(/ല്\u200D/g, "ൽ")
    .replace(/ള്\u200D/g, "ൾ")
    .replace(/ണ്\u200D/g, "ൺ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[₀-₉⁰-⁹]/g, (ch) => SUBSCRIPT_SUPERSCRIPT_DIGITS[ch] ?? ch)
    .replace(/[൦-൯]/g, (ch) => MALAYALAM_UNICODE_DIGITS[ch] ?? ch);
}

function buildMalayalamNumberLexicon(): Map<string, MalayalamNumberEntry> {
  const map = new Map<string, MalayalamNumberEntry>();

  const register = (
    forms: string[],
    value: number,
    magnitude: 1000 | 100 | 10 | 1,
    isAdditivePrefix: boolean,
  ) => {
    for (const f of forms) {
      map.set(f, { value, magnitude, isAdditivePrefix });
    }
  };

  // 0
  register(["പൂജ്യം"], 0, 1, false);

  // Units 1–9
  const unitDefs: Array<{
    val: number;
    standalone: string[];
    afterConsonantStemSuffixes: string[];
    afterVowelStemSuffixes: string[];
  }> = [
    {
      val: 1,
      standalone: ["ഒന്ന്", "ഒന്നു"],
      afterConsonantStemSuffixes: ["ൊന്ന്", "ൊന്നു"],
      afterVowelStemSuffixes: ["യൊന്ന്", "യൊന്നു"],
    },
    {
      val: 2,
      standalone: ["രണ്ട്", "രണ്ടു"],
      afterConsonantStemSuffixes: [],
      afterVowelStemSuffixes: ["രണ്ട്", "രണ്ടു"],
    },
    {
      val: 3,
      standalone: ["മൂന്ന്", "മൂന്നു"],
      afterConsonantStemSuffixes: [],
      afterVowelStemSuffixes: ["മൂന്ന്", "മൂന്നു"],
    },
    {
      val: 4,
      standalone: ["നാല്", "നാലു"],
      afterConsonantStemSuffixes: [],
      afterVowelStemSuffixes: ["നാല്", "നാലു"],
    },
    {
      val: 5,
      standalone: ["അഞ്ച്", "അഞ്ചു"],
      afterConsonantStemSuffixes: ["ഞ്ച്", "ഞ്ചു"],
      afterVowelStemSuffixes: ["യഞ്ച്", "യഞ്ചു"],
    },
    {
      val: 6,
      standalone: ["ആറ്", "ആറു"],
      afterConsonantStemSuffixes: ["ാറ്", "ാറു"],
      afterVowelStemSuffixes: ["യാറ്", "യാറു"],
    },
    {
      val: 7,
      standalone: ["ഏഴ്", "ഏഴു"],
      afterConsonantStemSuffixes: ["േഴ്", "േഴു"],
      afterVowelStemSuffixes: ["യേഴ്", "യേഴു"],
    },
    {
      val: 8,
      standalone: ["എട്ട്", "എട്ടു"],
      afterConsonantStemSuffixes: ["െട്ട്", "െട്ടു"],
      afterVowelStemSuffixes: ["യെട്ട്", "യെട്ടു"],
    },
    {
      val: 9,
      standalone: ["ഒമ്പത്", "ഒമ്പതു", "ഒൻപത്", "ഒൻപതു"],
      afterConsonantStemSuffixes: ["ൊമ്പത്", "ൊമ്പതു", "ൊൻപത്", "ൊൻപതു"],
      afterVowelStemSuffixes: ["യൊമ്പത്", "യൊമ്പതു", "യൊൻപത്", "യൊൻപതു"],
    },
  ];

  for (const u of unitDefs) {
    register(u.standalone, u.val, 1, false);
  }

  // 10 & Teens 11–19
  register(["പത്ത്", "പത്തു"], 10, 10, false);
  register(["പതിനൊന്ന്", "പതിനൊന്നു"], 11, 1, false);
  register(["പന്ത്രണ്ട്", "പന്ത്രണ്ടു", "പണ്ട്രണ്ട്"], 12, 1, false);
  register(["പതിമൂന്ന്", "പതിമൂന്നു"], 13, 1, false);
  register(["പതിനാല്", "പതിനാലു"], 14, 1, false);
  register(["പതിനഞ്ച്", "പതിനഞ്ചു"], 15, 1, false);
  register(["പതിനാറ്", "പതിനാറു"], 16, 1, false);
  register(["പതിനേഴ്", "പതിനേഴു"], 17, 1, false);
  register(["പതിനെട്ട്", "പതിനെട്ടു"], 18, 1, false);
  register(["പത്തൊമ്പത്", "പത്തൊമ്പതു", "പത്തൊൻപത്", "പത്തൊൻപതു"], 19, 1, false);

  // Tens 20–90 (exact + additive stems + fused 21–99)
  const tensDefs: Array<{
    val: number;
    exact: string[];
    stemI: string[];
    stemConsonant: string[];
  }> = [
    {
      val: 20,
      exact: ["ഇരുപത്", "ഇരുപതു"],
      stemI: ["ഇരുപത്തി"],
      stemConsonant: ["ഇരുപത്ത"],
    },
    {
      val: 30,
      exact: ["മുപ്പത്", "മുപ്പതു"],
      stemI: ["മുപ്പത്തി"],
      stemConsonant: ["മുപ്പത്ത"],
    },
    {
      val: 40,
      exact: ["നാൽപ്പത്", "നാൽപ്പതു", "നാല്പത്", "നാല്പതു", "നാൽപത്", "നാൽപതു"],
      stemI: ["നാൽപ്പത്തി", "നാല്പത്തി", "നാൽപത്തി"],
      stemConsonant: ["നാൽപ്പത്ത", "നാല്പത്ത", "നാൽപത്ത"],
    },
    {
      val: 50,
      exact: ["അമ്പത്", "അമ്പതു", "അൻപത്", "അൻപതു"],
      stemI: ["അമ്പത്തി", "അൻപത്തി"],
      stemConsonant: ["അമ്പത്ത", "അൻപത്ത"],
    },
    {
      val: 60,
      exact: ["അറുപത്", "അറുപതു"],
      stemI: ["അറുപത്തി"],
      stemConsonant: ["അറുപത്ത"],
    },
    {
      val: 70,
      exact: ["എഴുപത്", "എഴുപതു"],
      stemI: ["എഴുപത്തി"],
      stemConsonant: ["എഴുപത്ത"],
    },
    {
      val: 80,
      exact: ["എൺപത്", "എൺപതു", "എമ്പത്", "എമ്പതു"],
      stemI: ["എൺപത്തി", "എമ്പത്തി"],
      stemConsonant: ["എൺപത്ത", "എമ്പത്ത"],
    },
    {
      val: 90,
      exact: ["തൊണ്ണൂറ്", "തൊണ്ണൂറു"],
      stemI: ["തൊണ്ണൂറ്റി"],
      stemConsonant: ["തൊണ്ണൂറ്റ"],
    },
  ];

  const fusedTwoDigitWords: Array<{ word: string; value: number }> = [];

  for (const t of tensDefs) {
    register(t.exact, t.val, 10, false);
    register(t.stemI, t.val, 10, true);

    for (const u of unitDefs) {
      const combinedVal = t.val + u.val;
      const fusedForms: string[] = [];

      for (const sCons of t.stemConsonant) {
        for (const suf of u.afterConsonantStemSuffixes) {
          fusedForms.push(`${sCons}${suf}`);
        }
      }
      for (const sI of t.stemI) {
        for (const suf of u.afterVowelStemSuffixes) {
          fusedForms.push(`${sI}${suf}`);
        }
      }

      register(fusedForms, combinedVal, 1, false);
      for (const fw of fusedForms) {
        fusedTwoDigitWords.push({ word: fw, value: combinedVal });
      }
    }
  }

  // Hundreds 100–900 (exact + additive stems + common fused 101–999 forms)
  const hundredsDefs: Array<{
    val: number;
    exact: string[];
    stemI: string[];
    stemConsonant: string[];
  }> = [
    {
      val: 100,
      exact: ["നൂറ്", "നൂറു", "ഒരുനൂറ്"],
      stemI: ["നൂറ്റി"],
      stemConsonant: ["നൂറ്റ"],
    },
    {
      val: 200,
      exact: ["ഇരുന്നൂറ്", "ഇരുന്നൂറു"],
      stemI: ["ഇരുന്നൂറ്റി"],
      stemConsonant: ["ഇരുന്നൂറ്റ"],
    },
    {
      val: 300,
      exact: ["മുന്നൂറ്", "മുന്നൂറു"],
      stemI: ["മുന്നൂറ്റി"],
      stemConsonant: ["മുന്നൂറ്റ"],
    },
    {
      val: 400,
      exact: ["നാനൂറ്", "നാനൂറു", "നാന്നൂറ്", "നാന്നൂറു"],
      stemI: ["നാനൂറ്റി", "നാന്നൂറ്റി"],
      stemConsonant: ["നാനൂറ്റ", "നാന്നൂറ്റ"],
    },
    {
      val: 500,
      exact: ["അഞ്ഞൂറ്", "അഞ്ഞൂറു"],
      stemI: ["അഞ്ഞൂറ്റി"],
      stemConsonant: ["അഞ്ഞൂറ്റ"],
    },
    {
      val: 600,
      exact: ["അറുന്നൂറ്", "അറുന്നൂറു", "അറുനൂറ്"],
      stemI: ["അറുന്നൂറ്റി", "അറുനൂറ്റി"],
      stemConsonant: ["അറുന്നൂറ്റ", "അറുനൂറ്റ"],
    },
    {
      val: 700,
      exact: ["എഴുന്നൂറ്", "എഴുന്നൂറു", "എഴുനൂറ്"],
      stemI: ["എഴുന്നൂറ്റി", "എഴുനൂറ്റി"],
      stemConsonant: ["എഴുന്നൂറ്റ", "എഴുനൂറ്റ"],
    },
    {
      val: 800,
      exact: ["എണ്ണൂറ്", "എണ്ണൂറു"],
      stemI: ["എണ്ണൂറ്റി"],
      stemConsonant: ["എണ്ണൂറ്റ"],
    },
    {
      val: 900,
      exact: ["തൊള്ളായിരം"],
      stemI: ["തൊള്ളായിരത്തി"],
      stemConsonant: ["തൊള്ളായിരത്ത"],
    },
  ];

  for (const h of hundredsDefs) {
    register(h.exact, h.val, 100, false);
    register(h.stemI, h.val, 100, true);

    // Fused hundred + exact tens (e.g. നൂറ്റിയിരുപത് = 120, നൂറ്റമ്പത് = 150, നൂറ്റെൺപത് = 180, നൂറ്റിമുപ്പത് = 130)
    for (const t of tensDefs) {
      for (const sI of h.stemI) {
        for (const tEx of t.exact) {
          if (/^[ഇഈഎഏ]/.test(tEx)) {
            register([`${sI}യ${tEx.slice(0)}`], h.val + t.val, 10, false);
          } else if (!/^[അആഒഓ]/.test(tEx)) {
            register([`${sI}${tEx}`], h.val + t.val, 10, false);
          }
        }
      }
      // Vowel sandhi on അമ്പത് / എൺപത് / ഇരുപത് / അറുപത് / എഴുപത്
      for (const sCons of h.stemConsonant) {
        if (t.val === 20) register([`${sCons}ിരുപത്`, `${h.stemI[0]}യിരുപത്`], h.val + 20, 10, false);
        if (t.val === 50) register([`${sCons}മ്പത്`, `${sCons}ൻപത്`], h.val + 50, 10, false);
        if (t.val === 60) register([`${sCons}റുപത്`], h.val + 60, 10, false);
        if (t.val === 70) register([`${sCons}െഴുപത്`], h.val + 70, 10, false);
        if (t.val === 80) register([`${sCons}െൺപത്`, `${sCons}െമ്പത്`], h.val + 80, 10, false);
      }
    }

    // Fused hundred + consonant-initial two-digit words (e.g. നൂറ്റിമുപ്പത്തഞ്ച് = 135)
    for (const fw of fusedTwoDigitWords) {
      if (!/^[അആഇഈഉഊഎഏഐഒഓഔ]/.test(fw.word)) {
        for (const sI of h.stemI) {
          register([`${sI}${fw.word}`], h.val + fw.value, 1, false);
        }
      }
    }

    // Fused hundred + units (e.g. നൂറ്റൊന്ന് = 101, നൂറ്റഞ്ച് = 105)
    for (const u of unitDefs) {
      for (const sCons of h.stemConsonant) {
        for (const suf of u.afterConsonantStemSuffixes) {
          register([`${sCons}${suf}`], h.val + u.val, 1, false);
        }
      }
      for (const sI of h.stemI) {
        for (const suf of u.afterVowelStemSuffixes) {
          register([`${sI}${suf}`], h.val + u.val, 1, false);
        }
      }
    }
  }

  // Thousand (1000)
  register(["ആയിരം", "ഒരായിരം"], 1000, 1000, false);
  register(["ആയിരത്തി"], 1000, 1000, true);

  return map;
}

const MALAYALAM_NUMBER_LEXICON = buildMalayalamNumberLexicon();

/**
 * Converts contiguous Malayalam spoken number sequences into Arabic numerals.
 * Examples:
 * - "നൂറ്റി മുപ്പത്തഞ്ച്" -> "135"
 * - "തൊണ്ണൂറ്റി ഒമ്പത്" -> "99"
 * - "നൂറ്റി ഇരുപത് അല്ല, തൊണ്ണൂറ്" -> "120 അല്ല, 90"
 * - "തൊണ്ണൂറ്റി നാല്" -> "94"
 * - "രണ്ട്" -> "2"
 */
const MALAYALAM_TRANSLITERATED_ENGLISH_NUMBERS: Array<{
  pattern: RegExp;
  replacement: string;
}> = [
  { pattern: /(?<![\p{L}\p{M}\p{N}])സീറോ(?![\p{L}\p{M}\p{N}])/gu, replacement: "zero" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])വൺ(?![\p{L}\p{M}\p{N}])/gu, replacement: "one" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])(?:ടു|ടൂ)(?![\p{L}\p{M}\p{N}])/gu, replacement: "two" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])ത്രീ(?![\p{L}\p{M}\p{N}])/gu, replacement: "three" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])ഫോർ(?![\p{L}\p{M}\p{N}])/gu, replacement: "four" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])ഫൈവ്(?![\p{L}\p{M}\p{N}])/gu, replacement: "five" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])സിക്സ്(?![\p{L}\p{M}\p{N}])/gu, replacement: "six" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])(?:സെവൻ|സെവൻ്റ്)(?![\p{L}\p{M}\p{N}])/gu, replacement: "seven" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])(?:എയ്റ്റ്|എയിറ്റ്)(?![\p{L}\p{M}\p{N}])/gu, replacement: "eight" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])(?:നയൻ|നൈൻ)(?![\p{L}\p{M}\p{N}])/gu, replacement: "nine" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])ടെൻ(?![\p{L}\p{M}\p{N}])/gu, replacement: "ten" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])ഇലവൻ(?![\p{L}\p{M}\p{N}])/gu, replacement: "eleven" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])ട്വൽവ്(?![\p{L}\p{M}\p{N}])/gu, replacement: "twelve" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])തേർട്ടീൻ(?![\p{L}\p{M}\p{N}])/gu, replacement: "thirteen" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])ഫോർട്ടീൻ(?![\p{L}\p{M}\p{N}])/gu, replacement: "fourteen" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])ഫിഫ്റ്റീൻ(?![\p{L}\p{M}\p{N}])/gu, replacement: "fifteen" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])സിക്സ്റ്റീൻ(?![\p{L}\p{M}\p{N}])/gu, replacement: "sixteen" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])സെവന്റീൻ(?![\p{L}\p{M}\p{N}])/gu, replacement: "seventeen" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])എയ്റ്റീൻ(?![\p{L}\p{M}\p{N}])/gu, replacement: "eighteen" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])നയന്റീൻ(?![\p{L}\p{M}\p{N}])/gu, replacement: "nineteen" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])(?:ട്വന്റി|ട്വൻ്റി)(?![\p{L}\p{M}\p{N}])/gu, replacement: "twenty" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])(?:തേർട്ടി|തേട്ടി)(?![\p{L}\p{M}\p{N}])/gu, replacement: "thirty" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])(?:ഫോർട്ടി|ഫോട്ടി)(?![\p{L}\p{M}\p{N}])/gu, replacement: "forty" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])ഫിഫ്റ്റി(?![\p{L}\p{M}\p{N}])/gu, replacement: "fifty" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])സിക്സ്റ്റി(?![\p{L}\p{M}\p{N}])/gu, replacement: "sixty" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])(?:സെവന്റി|സെവൻ്റി)(?![\p{L}\p{M}\p{N}])/gu, replacement: "seventy" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])(?:എയ്റ്റി|എയിറ്റി)(?![\p{L}\p{M}\p{N}])/gu, replacement: "eighty" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])(?:നയന്റി|നൈന്റി|നയൻ്റി)(?![\p{L}\p{M}\p{N}])/gu, replacement: "ninety" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])(?:ഹൺഡ്രഡ്|ഹൻഡ്രഡ്|ഹണ്ട്രഡ്)(?![\p{L}\p{M}\p{N}])/gu, replacement: "hundred" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])(?:തൗസൻഡ്|തൗസന്റ്)(?![\p{L}\p{M}\p{N}])/gu, replacement: "thousand" },
  { pattern: /(?<![\p{L}\p{M}\p{N}])പോയിന്റ്(?![\p{L}\p{M}\p{N}])/gu, replacement: "point" },
];

export function convertMalayalamSpokenNumbers(input: string): string {
  let cleaned = normalizeUnicodeScriptArtifacts(input);

  // Convert English number words written in Malayalam script (e.g. "ഫൈവ് ഹൺഡ്രഡ്" -> "five hundred")
  for (const item of MALAYALAM_TRANSLITERATED_ENGLISH_NUMBERS) {
    cleaned = cleaned.replace(item.pattern, item.replacement);
  }

  // Pre-convert common idiomatic time phrases before general number replacement
  const withIdioms = cleaned
    .replace(
      /(?<![\p{L}\p{M}\p{N}])(?:ഒരാഴ്ച|ഒരു\s+ആഴ്ച)(?![\p{L}\p{M}\p{N}])/gu,
      "7 ദിവസം",
    )
    .replace(
      /(?<![\p{L}\p{M}\p{N}])(?:രണ്ടാഴ്ച|രണ്ട്\s+ആഴ്ച)(?![\p{L}\p{M}\p{N}])/gu,
      "14 ദിവസം",
    )
    .replace(
      /(?<![\p{L}\p{M}\p{N}])ഒരു(?=\s+(?:ദിവസം|ദിവസമായി|ഗുളിക|യൂണിറ്റ്|നേരം|തവണ))(?![\p{L}\p{M}\p{N}])/gu,
      "1",
    )
    .replace(
      /(?<![\p{L}\p{M}\p{N}])ഒരു(?=\s+നൂറ്)(?![\p{L}\p{M}\p{N}])/gu,
      "",
    );

  // Match whitespace-separated runs of Malayalam words
  const malayalamRunRegex =
    /[\u0D00-\u0D7F]+(?:\s+[\u0D00-\u0D7F]+)*/gu;

  return withIdioms.replace(malayalamRunRegex, (run) => {
    const words = run.split(/(\s+)/); // Keep exact whitespace tokens at odd indices
    const wordTokens: string[] = [];
    const spaceAfter: string[] = [];

    for (let i = 0; i < words.length; i += 2) {
      wordTokens.push(words[i]);
      spaceAfter.push(words[i + 1] ?? "");
    }

    const outParts: string[] = [];
    let idx = 0;

    while (idx < wordTokens.length) {
      const entry = MALAYALAM_NUMBER_LEXICON.get(wordTokens[idx]);
      if (!entry) {
        outParts.push(wordTokens[idx] + spaceAfter[idx]);
        idx += 1;
        continue;
      }

      let total = entry.value;
      let canChain = entry.isAdditivePrefix;
      let currentMag = entry.magnitude;
      let lastConsumedIdx = idx;
      idx += 1;

      while (canChain && idx < wordTokens.length) {
        const nextEntry = MALAYALAM_NUMBER_LEXICON.get(wordTokens[idx]);
        if (!nextEntry || nextEntry.magnitude >= currentMag) {
          break;
        }
        total += nextEntry.value;
        canChain = nextEntry.isAdditivePrefix;
        currentMag = nextEntry.magnitude;
        lastConsumedIdx = idx;
        idx += 1;
      }

      outParts.push(String(total) + spaceAfter[lastConsumedIdx]);
    }

    return outParts.join("");
  });
}
