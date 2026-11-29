import {
  SYMPTOM_LEXICON,
  type SymptomLexiconEntry,
} from "@/lib/clinical/formulary";

export interface ColloquialNormalizationResult {
  normalizedText: string;
  replacements: Array<{ spoken: string; canonical: string }>;
}

const NUMBER_LOOKAHEAD =
  "(?=\\s*(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*(?:\\d|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|ഒന്ന്|രണ്ട്|മൂന്ന്|നാല്|അഞ്ച്|ആറ്|ഏഴ്|എട്ട്|ഒമ്പത്|പത്ത്|ഇരുപ|മുപ്പ|നാൽപ്പ|നാല്പ|അമ്പ|അൻപ|അറുപ|എഴുപ|എൺപ|തൊണ്ണൂ|നൂറ|നൂറ്റ|ഇരുന്നൂ))";

interface HomophoneRule {
  label: string;
  regex: RegExp;
  replace: string | ((substring: string, ...args: string[]) => string);
}

const COLLOQUIAL_HOMOPHONE_RULES: HomophoneRule[] = [
  // 1. Drug compound phrases BEFORE generic sugar/BP normalization so "sugar gulika" isn't split
  {
    label: "Metformin (sugar gulika)",
    regex:
      /(?<![\p{L}\p{M}\p{N}])(?:shugar|suger|shuger|sugar|ഷുഗർ|പ്രമേഹം?)\s*(?:gulika|guliga|ഗുളിക)(?![\p{L}\p{M}\p{N}])/giu,
    replace: "sugar gulika",
  },
  {
    label: "BP Tablet (BP gulika)",
    regex:
      /(?<![\p{L}\p{M}\p{N}])(?:b\.?\s*p\.?|baby|bee\s*pee|pressure|ബി\.?പി\.?|പ്രഷർ|ബ്ലഡ്\s*പ്രഷർ)\s*(?:gulika|guliga|tablet|ഗുളിക)(?![\p{L}\p{M}\p{N}])/giu,
    replace: "bp gulika",
  },

  // 2. Vital Keyword Homophones (guarded by BP/number lookahead so normal words never misfire)
  {
    label: "BP",
    regex: new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}])(?:baby|bee\\s*pee|beepee|b\\s+p|v\\s*p|p\\s*p|blood\\s*cher|bloodcher|bled\\s+pressure)(?![\\p{L}\\p{M}\\p{N}])${NUMBER_LOOKAHEAD}`,
      "giu",
    ),
    replace: "BP",
  },
  {
    label: "RBS",
    regex: /(?<![\p{L}\p{M}\p{N}])r\.?\s+b\.?\s+s\.?(?![\p{L}\p{M}\p{N}])/giu,
    replace: "RBS",
  },
  {
    label: "FBS",
    regex: /(?<![\p{L}\p{M}\p{N}])f\.?\s+b\.?\s+s\.?(?![\p{L}\p{M}\p{N}])/giu,
    replace: "FBS",
  },
  {
    label: "random sugar",
    regex:
      /(?<![\p{L}\p{M}\p{N}])random\s+(?:shugar|suger|shuger|shoogar)(?![\p{L}\p{M}\p{N}])/giu,
    replace: "random sugar",
  },
  {
    label: "fasting sugar",
    regex:
      /(?<![\p{L}\p{M}\p{N}])fasting\s+(?:shugar|suger|shuger|shoogar)(?![\p{L}\p{M}\p{N}])/giu,
    replace: "fasting sugar",
  },
  {
    label: "sugar",
    regex:
      /(?<![\p{L}\p{M}\p{N}])(?:shugar|suger|shuger|shoogar)(?![\p{L}\p{M}\p{N}])/giu,
    replace: "sugar",
  },
  {
    label: "pulse",
    regex:
      /(?<![\p{L}\p{M}\p{N}])(?:puls|pals|heart\s+beat|heartbeat)(?![\p{L}\p{M}\p{N}])/giu,
    replace: "pulse",
  },
  {
    label: "SpO2",
    regex:
      /(?<![\p{L}\p{M}\p{N}])(?:s\s+p\s+o\s*2|spo\s+2|sp\s*02|oxygen\s+level)(?![\p{L}\p{M}\p{N}])/giu,
    replace: "SpO2",
  },
  {
    label: "SpO2",
    regex: new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}])o2(?![\\p{L}\\p{M}\\p{N}])${NUMBER_LOOKAHEAD}`,
      "giu",
    ),
    replace: "SpO2",
  },

  // 3. Colloquial Self-Correction Homophones ("150 allah 128", "150 ella 128", "150 a la 128", "150 illa 128", "150 maatti 128")
  //    Guarded between numeric/BP tokens so symptom negation ("neeru illa") is NEVER touched!
  {
    label: "alla (correction)",
    regex:
      /(\d(?:\s*(?:\/|by|over)\s*\d{1,3})?\s*[,;:.…-]*\s*)(allah|ella|a\s+la|ala|illa|wenda|maatti|matti|maati|മാറ്റി)(\s*[,;:.…-]*\s*)(?=(?:bp|sugar|pulse|spo2|\d|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|ഒന്ന്|രണ്ട്|മൂന്ന്|നാല്|അഞ്ച്|ആറ്|ഏഴ്|എട്ട്|ഒമ്പത്|പത്ത്|നൂറ|നൂറ്റ|തൊണ്ണൂ))/giu,
    replace: (_m: string, g1: string, _g2: string, g3: string) =>
      `${g1}alla${g3}`,
  },

  // 4. Colloquial Medication Homophones
  {
    label: "Telma",
    regex:
      /(?<![\p{L}\p{M}\p{N}])(?:tell\s+ma|thelma|talma)(?![\p{L}\p{M}\p{N}])/giu,
    replace: "Telma",
  },
  {
    label: "Amlong",
    regex: /(?<![\p{L}\p{M}\p{N}])am\s+long(?![\p{L}\p{M}\p{N}])/giu,
    replace: "Amlong",
  },
  {
    label: "Metformin",
    regex: /(?<![\p{L}\p{M}\p{N}])met\s+for\s+min(?![\p{L}\p{M}\p{N}])/giu,
    replace: "Metformin",
  },
  {
    label: "Glycomet",
    regex: /(?<![\p{L}\p{M}\p{N}])glyco\s+met(?![\p{L}\p{M}\p{N}])/giu,
    replace: "Glycomet",
  },

  // 5. Colloquial Malayalam Duration Variants
  {
    label: "7 days (oru azhcha)",
    regex:
      /(?<![\p{L}\p{M}\p{N}])(?:oru\s+azhcha|orazhcha|oru\s+aazhcha|oraazhcha)(?![\p{L}\p{M}\p{N}])/giu,
    replace: "7 days",
  },
  {
    label: "14 days (randu azhcha)",
    regex:
      /(?<![\p{L}\p{M}\p{N}])(?:randu|rantu|rendu)\s+(?:azhcha|aazhcha)(?![\p{L}\p{M}\p{N}])/giu,
    replace: "14 days",
  },
  {
    label: "3 (munu)",
    regex:
      /(?<![\p{L}\p{M}\p{N}])(?:munu|munnu)(?=\s*(?:divasam|divasamaayi|days?))(?![\p{L}\p{M}\p{N}])/giu,
    replace: "3",
  },
  {
    label: "2 (rantu)",
    regex:
      /(?<![\p{L}\p{M}\p{N}])rantu(?=\s*(?:divasam|divasamaayi|days?))(?![\p{L}\p{M}\p{N}])/giu,
    replace: "2",
  },
  {
    label: "6 (aru)",
    regex:
      /(?<![\p{L}\p{M}\p{N}])aru(?=\s*(?:divasam|divasamaayi|days?))(?![\p{L}\p{M}\p{N}])/giu,
    replace: "6",
  },

  // 6. Colloquial Adherence Verb Distortions
  {
    label: "kazhikkunnilla (stopped)",
    regex:
      /(?<![\p{L}\p{M}\p{N}])(?:kalikunilla|karikunilla|kazhikunilla|kalikkunnilla|karikkunnilla|kalichilla|kazhikkilla|kalikkilla|nirtti)(?![\p{L}\p{M}\p{N}])/giu,
    replace: "kazhikkunnilla",
  },
  {
    label: "theernnu (out of stock)",
    regex:
      /(?<![\p{L}\p{M}\p{N}])(?:thirnu|teernu|thirnnu|thirnupoyi|teernupoyi|kalinju)(?![\p{L}\p{M}\p{N}])/giu,
    replace: "theernnu",
  },
  {
    label: "missed doses",
    regex:
      /(?<![\p{L}\p{M}\p{N}])(?:idakkidakku|kure\s+divasamaayi)(?![\p{L}\p{M}\p{N}])/giu,
    replace: "marannu",
  },
  {
    label: "kazhikkunnundu (regular)",
    regex:
      /(?<![\p{L}\p{M}\p{N}])(?:kazhikkunnund|kalikunund|kalikkunnundu|kazhikunund)(?![\p{L}\p{M}\p{N}])/giu,
    replace: "kazhikkunnundu",
  },
];

/**
 * Normalizes Wispr Flow / Web Speech colloquial Manglish homophones and ASR
 * phonetic distortions before clinical slot extraction.
 */
export function normalizeColloquialSpeech(
  rawText: string,
): ColloquialNormalizationResult {
  if (!rawText) {
    return { normalizedText: "", replacements: [] };
  }

  let current = rawText;
  const replacements: Array<{ spoken: string; canonical: string }> = [];

  for (const rule of COLLOQUIAL_HOMOPHONE_RULES) {
    current = current.replace(rule.regex, (...args) => {
      const matched = args[0] as string;
      const out =
        typeof rule.replace === "function"
          ? rule.replace(matched, ...(args.slice(1) as string[]))
          : rule.replace;

      if (out.toLowerCase() !== matched.toLowerCase()) {
        const spokenDisplay =
          typeof rule.replace === "function" && typeof args[2] === "string"
            ? args[2].trim()
            : matched.trim();
        replacements.push({
          spoken: spokenDisplay,
          canonical: rule.label,
        });
      }
      return out;
    });
  }

  return {
    normalizedText: current,
    replacements,
  };
}

/**
 * Normalizes Manglish/English spelling variations into a phonetic skeleton
 * (collapsing aspirates th->t, kh->k, dh->d, bh->b, sh->s, zh->l, v->w,
 * long/double vowels aa->a, ee->i, oo->u, and geminate consonants kk->k).
 */
export function toManglishPhoneticSkeleton(phrase: string): string {
  return phrase
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/zh/g, "l")
    .replace(/th/g, "t")
    .replace(/dh/g, "d")
    .replace(/kh/g, "k")
    .replace(/gh/g, "g")
    .replace(/bh/g, "b")
    .replace(/ph/g, "f")
    .replace(/sh/g, "s")
    .replace(/ch/g, "c")
    .replace(/aa/g, "a")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/ou/g, "u")
    .replace(/y/g, "i")
    .replace(/w/g, "v")
    .replace(/z/g, "s")
    .replace(/([a-z])\1+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function buildCharTrigrams(str: string): Set<string> {
  const padded = `  ${str} `;
  const set = new Set<string>();
  for (let i = 0; i <= padded.length - 3; i++) {
    set.add(padded.slice(i, i + 3));
  }
  return set;
}

function trigramDiceSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const triA = buildCharTrigrams(a);
  const triB = buildCharTrigrams(b);
  if (triA.size === 0 || triB.size === 0) return 0;

  let intersection = 0;
  for (const t of triA) {
    if (triB.has(t)) intersection += 1;
  }
  return (2 * intersection) / (triA.size + triB.size);
}

function levenshteinSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) {
      prev[j] = curr[j];
    }
  }

  return 1 - prev[b.length] / maxLen;
}

/**
 * Combined Trigram + Levenshtein phonetic similarity score in [0, 1].
 */
export function computeColloquialSimilarity(a: string, b: string): number {
  const skelA = toManglishPhoneticSkeleton(a);
  const skelB = toManglishPhoneticSkeleton(b);
  if (!skelA || !skelB) return 0;
  if (skelA === skelB) return 1;

  const tri = trigramDiceSimilarity(skelA, skelB);
  const lev = levenshteinSimilarity(skelA, skelB);
  return 0.5 * tri + 0.5 * lev;
}

const FUZZY_SYMPTOM_IGNORE_WORDS = new Set([
  "patient",
  "pressure",
  "blood",
  "random",
  "fasting",
  "sugar",
  "glucose",
  "pulse",
  "oxygen",
  "saturation",
  "regular",
  "regularly",
  "taking",
  "stopped",
  "missed",
  "morning",
  "evening",
  "house",
  "number",
  "tablet",
  "tablets",
  "medicine",
  "medicines",
  "marunnu",
  "gulika",
  "actually",
  "correction",
  "change",
  "update",
  "hundred",
  "thousand",
  "twenty",
  "thirty",
  "forty",
  "fifty",
  "sixty",
  "seventy",
  "eighty",
  "ninety",
  "raghavan",
  "shantha",
  "abdul",
  "kareem",
  "mariamma",
  "sukumaran",
  "naseema",
  "telmisartan",
  "telma",
  "thelma",
  "amlodipine",
  "amlong",
  "stamlo",
  "metformin",
  "glycomet",
  "glimepiride",
  "amaryl",
  "losartan",
  "losar",
  "atorvastatin",
  "atorva",
  "insulin",
  "mixtard",
  "paracetamol",
  "kazhikkunnilla",
  "kazhikkunnundu",
  "theernnu",
  "marannu",
  "mudangi",
  "divasam",
  "divasamaayi",
]);

export interface FuzzySymptomWindowHit {
  entry: SymptomLexiconEntry;
  matchedPhrase: string;
  startIndex: number;
  endIndex: number;
  similarity: number;
}

/**
 * Scans 1-word and 2-word Latin Manglish windows across `text` using
 * trigram + Levenshtein phonetic similarity (`similarity >= 0.72` for 2-word
 * phrases, `>= 0.78` for single-word terms) to catch dialect & Wispr variations.
 */
export function findFuzzyManglishSymptomHits(
  text: string,
): FuzzySymptomWindowHit[] {
  const wordTokens: Array<{ word: string; start: number; end: number }> = [];
  const wordRegex = /[A-Za-z]{3,}/g;
  for (const m of text.matchAll(wordRegex)) {
    if (m.index !== undefined) {
      wordTokens.push({
        word: m[0],
        start: m.index,
        end: m.index + m[0].length,
      });
    }
  }

  if (wordTokens.length === 0) {
    return [];
  }

  const hits: FuzzySymptomWindowHit[] = [];

  for (const entry of SYMPTOM_LEXICON) {
    const latinTargets = [
      ...entry.manglishAliases,
      ...entry.englishAliases,
    ].filter((t) => /^[A-Za-z\s]+$/.test(t) && t.length >= 6);

    // Check 2-word windows first (e.g. "tala karakam", "kalil niru", "kacha mangal")
    for (let i = 0; i < wordTokens.length - 1; i++) {
      const w1 = wordTokens[i];
      const w2 = wordTokens[i + 1];
      // Must not cross sentence punctuation
      const between = text.slice(w1.end, w2.start);
      if (/[.!?,;\n]/.test(between)) continue;
      if (
        FUZZY_SYMPTOM_IGNORE_WORDS.has(w1.word.toLowerCase()) &&
        FUZZY_SYMPTOM_IGNORE_WORDS.has(w2.word.toLowerCase())
      ) {
        continue;
      }

      const candidatePhrase = `${w1.word} ${w2.word}`;
      if (candidatePhrase.length < 8) continue;

      let bestSim = 0;
      for (const target of latinTargets) {
        if (!target.includes(" ") && target.length < 9) continue;
        const sim = computeColloquialSimilarity(candidatePhrase, target);
        if (sim > bestSim) bestSim = sim;
      }

      if (bestSim >= 0.72) {
        hits.push({
          entry,
          matchedPhrase: text.slice(w1.start, w2.end),
          startIndex: w1.start,
          endIndex: w2.end,
          similarity: bestSim,
        });
      }
    }

    // Check 1-word windows (e.g. "talakarakam", "neeruveekkam", "sheenam", "tarippu")
    for (const w of wordTokens) {
      const lower = w.word.toLowerCase();
      if (w.word.length < 6 || FUZZY_SYMPTOM_IGNORE_WORDS.has(lower)) {
        continue;
      }

      let bestSim = 0;
      for (const target of latinTargets) {
        if (target.includes(" ") && target.replace(/\s+/g, "").length > w.word.length + 3) {
          continue;
        }
        const sim = computeColloquialSimilarity(w.word, target);
        if (sim > bestSim) bestSim = sim;
      }

      if (bestSim >= 0.78) {
        hits.push({
          entry,
          matchedPhrase: w.word,
          startIndex: w.start,
          endIndex: w.end,
          similarity: bestSim,
        });
      }
    }
  }

  return hits;
}
