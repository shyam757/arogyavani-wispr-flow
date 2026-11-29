import { WARD_7_HOUSEHOLDS } from "@/data/ward-households";
import {
  ANTIHYPERTENSIVE_GENERICS,
  KERALA_PHC_FORMULARY,
  SYMPTOM_LEXICON,
  type FormularyMedication,
} from "@/lib/clinical/formulary";
import {
  convertMalayalamSpokenNumbers,
  normalizeUnicodeScriptArtifacts,
} from "@/lib/clinical/malayalam-numbers";
import {
  findFuzzyManglishSymptomHits,
  normalizeColloquialSpeech,
} from "@/lib/clinical/phonetics";
import type {
  AdherenceStatus,
  BloodSugarType,
  ExtractedVitalField,
  HouseholdMember,
  MedicationMention,
  ParsedClinicalVisit,
  SymptomMatch,
  VisitRecord,
  VitalMentionCounts,
  WisprVoiceActionCommand,
} from "@/types/clinical";

export type { ParsedClinicalVisit, WisprVoiceActionCommand };

const CORRECTION_MARKER_PATTERN =
  "(?:no\\s+sorry|sorry\\s+no|alla\\s+sorry|venda\\s+sorry|sorry\\s+actually|no\\s+wait|actually|sorry|allah|ella|a\\s+la|ala|alla|wenda|venda|maatti|matti|maati|wait|thappu|മാറ്റി|മാറിപ്പോയി|അല്ല(?:\\s*,?\\s*സോറി)?|വേണ്ട|സോറി|no)";

const DISPLAY_SELF_CORRECTION_MARKER =
  "(?:no\\s+sorry|sorry\\s+no|alla\\s+sorry|venda\\s+sorry|sorry\\s+actually|no\\s+wait|allah|ella|a\\s+la|ala|alla|wenda|venda|maatti|matti|maati|മാറ്റി|മാറിപ്പോയി|അല്ല(?:\\s*,?\\s*സോറി)?|വേണ്ട)";

const BP_KEYWORD_PATTERN =
  "(?:b\\.?p\\.?|blood\\s+pressure|ബ്ലഡ്\\s*പ്രഷർ|ബി\\.?പി\\.?|രക്തസമ്മർദ്ദം|പ്രഷർ|pressure)";

const FBS_KEYWORD_PATTERN =
  "(?:f\\.?b\\.?s\\.?|fasting\\s+(?:blood\\s+)?(?:sugar|glucose)(?:\\s+(?:sugar|glucose|level))*|verum\\s+vayattil\\s+sugar|വെറും\\s*വയറ്റിൽ\\s*ഷുഗർ|ഫാസ്റ്റിംഗ്\\s*(?:ബ്ലഡ്\\s*)?(?:ഷുഗർ|ഗ്ലൂക്കോസ്)?|ഫാസ്റ്റിങ്\\s*ഷുഗർ)";

const EXPLICIT_RBS_KEYWORD_PATTERN =
  "(?:r\\.?b\\.?s\\.?|g\\.?r\\.?b\\.?s\\.?|random\\s+(?:blood\\s+)?(?:sugar|glucose)(?:\\s+(?:sugar|glucose|level))*|റാൻഡം\\s*(?:ബ്ലഡ്\\s*)?(?:ഷുഗർ|ഗ്ലൂക്കോസ്))";

const GENERIC_SUGAR_KEYWORD_PATTERN =
  "(?:(?:blood|ബ്ലഡ്)\\s*(?:glucose|sugar|ഗ്ലൂക്കോസ്|ഷുഗർ)(?:\\s+(?:sugar|glucose|level|ഷുഗർ|ഗ്ലൂക്കോസ്|ലെവൽ|അളവ്))*|(?:sugar|glucose|ഷുഗർ|ഗ്ലൂക്കോസ്)(?:\\s+(?:sugar|glucose|level|ഷുഗർ|ഗ്ലൂക്കോസ്|ലെവൽ|അളവ്))*)";

const ALL_SUGAR_KEYWORD_PATTERN = `(?:${FBS_KEYWORD_PATTERN}|${EXPLICIT_RBS_KEYWORD_PATTERN}|${GENERIC_SUGAR_KEYWORD_PATTERN})`;

const PULSE_KEYWORD_PATTERN =
  "(?:pulse\\s+rate|pulse|heart\\s+rate|h\\.?r\\.?|പൾസ്\\s*റേറ്റ്|പൾസ്|ഹൃദയമിടിപ്പ്|മിടിപ്പ്)";

const SPO2_KEYWORD_PATTERN =
  "(?:sp\\s*o\\s*2(?:\\s+(?:saturation|level|സാച്ചുറേഷൻ|ലെവൽ|അളവ്))*|s\\.?p\\.?o\\.?2(?:\\s+(?:saturation|level|സാച്ചുറേഷൻ|ലെവൽ|അളവ്))*|oxygen\\s+(?:saturation|level|സാച്ചുറേഷൻ|ലെവൽ|അളവ്)|o2\\s+(?:saturation|level|സാച്ചുറേഷൻ)|ഓക്സിജൻ\\s*(?:സാച്ചുറേഷൻ|അളവ്|ലെവൽ)?|സാച്ചുറേഷൻ|saturation|oxygen|എസ്പിഒടു(?:\\s*സാച്ചുറേഷൻ)?)";

const ENGLISH_UNITS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
};

const ENGLISH_ZERO: Record<string, number> = {
  zero: 0,
  oh: 0,
};

const ENGLISH_TEENS: Record<string, number> = {
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const ENGLISH_TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fourty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const MANGLISH_SPOKEN_NUMBERS: Array<{
  pattern: RegExp;
  replacement: string;
}> = [
  {
    pattern:
      /(?<![\p{L}\p{M}\p{N}])(?:oru\s+aazhcha|oraazhcha|one\s+week|a\s+week)(?![\p{L}\p{M}\p{N}])/giu,
    replacement: "7 days",
  },
  {
    pattern:
      /(?<![\p{L}\p{M}\p{N}])(?:randu\s+aazhcha|randaazhcha|two\s+weeks)(?![\p{L}\p{M}\p{N}])/giu,
    replacement: "14 days",
  },
  {
    pattern:
      /(?<![\p{L}\p{M}\p{N}])oru(?=\s*(?:divasamaayi|divasam|days?|weeks?|aazhcha|gulika|tablet))(?![\p{L}\p{M}\p{N}])/giu,
    replacement: "1",
  },
  {
    pattern: /(?<![\p{L}\p{M}\p{N}])onnu(?![\p{L}\p{M}\p{N}])/giu,
    replacement: "1",
  },
  {
    pattern: /(?<![\p{L}\p{M}\p{N}])(?:randu|rendu)(?![\p{L}\p{M}\p{N}])/giu,
    replacement: "2",
  },
  {
    pattern: /(?<![\p{L}\p{M}\p{N}])(?:moonu|moonnu)(?![\p{L}\p{M}\p{N}])/giu,
    replacement: "3",
  },
  {
    pattern: /(?<![\p{L}\p{M}\p{N}])(?:naalu|nalu)(?![\p{L}\p{M}\p{N}])/giu,
    replacement: "4",
  },
  {
    pattern: /(?<![\p{L}\p{M}\p{N}])(?:anju|anchu)(?![\p{L}\p{M}\p{N}])/giu,
    replacement: "5",
  },
  {
    pattern: /(?<![\p{L}\p{M}\p{N}])aaru(?![\p{L}\p{M}\p{N}])/giu,
    replacement: "6",
  },
  {
    pattern: /(?<![\p{L}\p{M}\p{N}])ezhu(?![\p{L}\p{M}\p{N}])/giu,
    replacement: "7",
  },
  {
    pattern: /(?<![\p{L}\p{M}\p{N}])ettu(?![\p{L}\p{M}\p{N}])/giu,
    replacement: "8",
  },
  {
    pattern: /(?<![\p{L}\p{M}\p{N}])onpathu(?![\p{L}\p{M}\p{N}])/giu,
    replacement: "9",
  },
  {
    pattern: /(?<![\p{L}\p{M}\p{N}])pathu(?![\p{L}\p{M}\p{N}])/giu,
    replacement: "10",
  },
];

const NON_DRUG_STOPWORDS = new Set([
  "patient",
  "pressure",
  "fasting",
  "random",
  "morning",
  "evening",
  "tablet",
  "tablets",
  "medicine",
  "medicines",
  "marunnu",
  "gulika",
  "regular",
  "regularly",
  "taking",
  "stopped",
  "missed",
  "symptom",
  "symptoms",
  "dizziness",
  "fatigue",
  "vision",
  "breath",
  "saturation",
  "glucose",
  "correction",
  "actually",
  "change",
  "divasam",
  "divasamaayi",
  "kazhikkunnilla",
  "kazhikkunnundu",
  "theernnu",
]);

function isCoreEnglishNumberWord(w: string): boolean {
  return (
    w in ENGLISH_UNITS ||
    w in ENGLISH_ZERO ||
    w in ENGLISH_TEENS ||
    w in ENGLISH_TENS ||
    w === "hundred" ||
    w === "thousand"
  );
}

function consumeSingleSpokenEnglishNumber(
  tokens: string[],
  start: number,
): { value: number; consumed: number } | null {
  const first = tokens[start];
  if (!first || first === "and" || first === "oh") {
    return null;
  }

  if (
    first === "hundred" ||
    first === "thousand" ||
    tokens[start + 1] === "hundred" ||
    tokens[start + 1] === "thousand"
  ) {
    let idx = start;
    let total = 0;
    let current = 0;

    if (first in ENGLISH_UNITS || first in ENGLISH_TEENS || first in ENGLISH_TENS) {
      current =
        ENGLISH_UNITS[first] ?? ENGLISH_TEENS[first] ?? ENGLISH_TENS[first] ?? 0;
      idx += 1;
    } else {
      current = 1;
    }

    while (
      idx < tokens.length &&
      (tokens[idx] === "thousand" || tokens[idx] === "hundred")
    ) {
      const mult = tokens[idx] === "thousand" ? 1000 : 100;
      total += current * mult;
      current = 0;
      idx += 1;

      if (
        tokens[idx] === "and" &&
        tokens[idx + 1] &&
        isCoreEnglishNumberWord(tokens[idx + 1])
      ) {
        idx += 1;
      }

      const nextTok = tokens[idx];
      if (!nextTok) break;

      if (nextTok in ENGLISH_TENS) {
        current += ENGLISH_TENS[nextTok];
        idx += 1;
        if (tokens[idx] && tokens[idx] in ENGLISH_UNITS) {
          current += ENGLISH_UNITS[tokens[idx]];
          idx += 1;
        }
        break;
      }
      if (nextTok in ENGLISH_TEENS) {
        current += ENGLISH_TEENS[nextTok];
        idx += 1;
        break;
      }
      if (nextTok in ENGLISH_UNITS) {
        current += ENGLISH_UNITS[nextTok];
        idx += 1;
        if (tokens[idx] !== "hundred") {
          break;
        }
      }
    }

    return { value: total + current, consumed: idx - start };
  }

  if (first in ENGLISH_UNITS) {
    const u1 = ENGLISH_UNITS[first];
    const second = tokens[start + 1];
    const third = tokens[start + 2];

    if (second && second in ENGLISH_TENS) {
      const tensVal = ENGLISH_TENS[second];
      if (third && third in ENGLISH_UNITS) {
        return { value: u1 * 100 + tensVal + ENGLISH_UNITS[third], consumed: 3 };
      }
      return { value: u1 * 100 + tensVal, consumed: 2 };
    }

    if (second && second in ENGLISH_TEENS) {
      return { value: u1 * 100 + ENGLISH_TEENS[second], consumed: 2 };
    }

    if (
      second &&
      second in ENGLISH_ZERO &&
      third &&
      (third in ENGLISH_UNITS || third in ENGLISH_ZERO)
    ) {
      const u3 = ENGLISH_UNITS[third] ?? ENGLISH_ZERO[third] ?? 0;
      return { value: u1 * 100 + u3, consumed: 3 };
    }

    if (second && second in ENGLISH_UNITS) {
      const u2 = ENGLISH_UNITS[second];
      if (third && (third in ENGLISH_UNITS || third in ENGLISH_ZERO)) {
        const u3 = ENGLISH_UNITS[third] ?? ENGLISH_ZERO[third] ?? 0;
        return { value: u1 * 100 + u2 * 10 + u3, consumed: 3 };
      }
      return { value: u1 * 10 + u2, consumed: 2 };
    }

    return { value: u1, consumed: 1 };
  }

  if (first in ENGLISH_TENS) {
    const tensVal = ENGLISH_TENS[first];
    const second = tokens[start + 1];
    if (second && second in ENGLISH_UNITS) {
      return { value: tensVal + ENGLISH_UNITS[second], consumed: 2 };
    }
    return { value: tensVal, consumed: 1 };
  }

  if (first in ENGLISH_TEENS) {
    return { value: ENGLISH_TEENS[first], consumed: 1 };
  }

  if (first === "zero") {
    return { value: 0, consumed: 1 };
  }

  return null;
}

function convertEnglishNumberRuns(input: string): string {
  const dehyphenated = input.replace(
    /\b(twenty|thirty|forty|fourty|fifty|sixty|seventy|eighty|ninety)-(one|two|three|four|five|six|seven|eight|nine)\b/gi,
    "$1 $2",
  );

  const numberRunRegex =
    /\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fourty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)(?:\s+(?:and|zero|oh|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fourty|fifty|sixty|seventy|eighty|ninety|hundred|thousand))*\b/gi;

  return dehyphenated.replace(numberRunRegex, (matchedRun) => {
    const rawTokens = matchedRun.trim().split(/\s+/);
    const lowerTokens = rawTokens.map((t) => t.toLowerCase());
    const out: string[] = [];
    let i = 0;

    while (i < lowerTokens.length) {
      const parsed = consumeSingleSpokenEnglishNumber(lowerTokens, i);
      if (parsed) {
        out.push(String(parsed.value));
        i += parsed.consumed;
      } else {
        out.push(rawTokens[i]);
        i += 1;
      }
    }

    return out.join(" ");
  });
}

/**
 * Formats incoming voice dictation (Wispr Flow paste or SpeechRecognition) for clean
 * display in the notes box:
 * 1. Converts spoken Malayalam, Manglish, and English number words into Arabic digits
 *    (e.g. "നൂറ്റി മുപ്പത്തഞ്ച്" -> "135", "തൊണ്ണൂറ്റി ഒമ്പത്" -> "99", "SpO₂" -> "SpO2").
 * 2. Resolves inline "alla / അല്ല / venda / വേണ്ട" number self-corrections so discarded
 *    numbers before "alla" do not linger next to the corrected value
 *    (e.g. "Pulse rate: നൂറ്റി ഇരുപത് അല്ല, തൊണ്ണൂറ്" -> "Pulse rate: 90").
 */
export function formatVoiceTranscriptForDisplay(rawText: string): string {
  if (!rawText) {
    return "";
  }

  let out = convertMalayalamSpokenNumbers(rawText);

  for (const rule of MANGLISH_SPOKEN_NUMBERS) {
    out = out.replace(rule.pattern, rule.replacement);
  }

  out = convertEnglishNumberRuns(out);
  out = out.replace(/\b(\d+)\s+point\s+(\d+)\b/gi, "$1.$2");

  const sep = "(?:over|slash|by|bai|ബൈ|ഓവർ|സ്ലാഷ്|\\/)";

  // 1. Full BP pair self-correction: "150/90 അല്ല, 128/82" -> "128/82"
  out = out.replace(
    new RegExp(
      `\\b\\d{1,3}\\s*${sep}\\s*\\d{1,3}\\s*[,;:.…-]*\\s*${DISPLAY_SELF_CORRECTION_MARKER}\\s*[,;:.…-]*\\s*(\\d{1,3}\\s*${sep}\\s*\\d{1,3})`,
      "giu",
    ),
    "$1",
  );

  // 2. Systolic self-correction before BP pair: "150 അല്ല, 128/82" -> "128/82"
  out = out.replace(
    new RegExp(
      `\\b\\d{1,3}\\s*[,;:.…-]*\\s*${DISPLAY_SELF_CORRECTION_MARKER}\\s*[,;:.…-]*\\s*(\\d{1,3}\\s*${sep}\\s*\\d{1,3})`,
      "giu",
    ),
    "$1",
  );

  // 3. Single number self-correction: "120 അല്ല, 90" -> "90"
  out = out.replace(
    new RegExp(
      `\\b\\d{1,4}(?:\\.\\d+)?\\s*[,;:.…-]*\\s*${DISPLAY_SELF_CORRECTION_MARKER}\\s*[,;:.…-]*\\s*(\\d{1,4}(?:\\.\\d+)?)`,
      "giu",
    ),
    "$1",
  );

  return out;
}

/**
 * Internal pre-processor before clinical slot extraction: converts Malayalam,
 * Manglish, and English number words to digits and normalizes BP separators to "X/Y".
 */
export function normalizeSpokenNumbers(text: string): string {
  if (!text) {
    return "";
  }

  // 1. Convert Malayalam script compound numbers, chillus, and SpO₂ subscripts
  let out = convertMalayalamSpokenNumbers(text);

  // 2. Convert Manglish number words
  for (const rule of MANGLISH_SPOKEN_NUMBERS) {
    out = out.replace(rule.pattern, rule.replacement);
  }

  // 3. Normalize Manglish/Malayalam day & week words ("3 divasamaayi" -> "3 days", "ഒരാഴ്ച" -> "7 days")
  out = out.replace(
    /(?<![\p{L}\p{M}\p{N}])(?:ഒരാഴ്ച|ഒരു\s*ആഴ്ച)(?![\p{L}\p{M}\p{N}])/gu,
    "7 days",
  );
  out = out.replace(
    /(?<![\p{L}\p{M}\p{N}])(?:രണ്ടാഴ്ച|(?:രണ്ട്|2)\s*ആഴ്ച)(?![\p{L}\p{M}\p{N}])/gu,
    "14 days",
  );
  out = out.replace(
    /(\d+)\s*(?:divasamaayi|divasam|ദിവസമായി|ദിവസം)(?![\p{L}\p{M}\p{N}])/giu,
    "$1 days",
  );

  // 4. Convert English & Indian-English spoken number sequences ("one sixty four" -> "164")
  out = convertEnglishNumberRuns(out);

  // 5. Convert spoken decimals ("2 point 5" -> "2.5")
  out = out.replace(/\b(\d+)\s+point\s+(\d+)\b/gi, "$1.$2");

  // 6. Normalize explicit spoken BP separators ("164 over 98", "164 slash 98", "164 by 98") -> "164/98"
  out = out.replace(
    /(\d{1,3})\s*(?:over|slash|by|bai|ബൈ|ഓവർ|സ്ലാഷ്|\/)\s*(\d{1,3})(?!\s*(?:\/\s*\d|[uU]\b|mg\b))/giu,
    "$1/$2",
  );

  // 7. Normalize space- or comma-separated BP after BP keyword + self-correction ("ബിപി 150 അല്ല 164 98")
  const bpCorrSpaceRegex = new RegExp(
    `(${BP_KEYWORD_PATTERN}\\s*(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*\\d{1,3}\\s*[,;:.…-]*\\s*${CORRECTION_MARKER_PATTERN}\\s*[,;:.…-]*\\s*)(\\d{1,3})(?:\\s+|,\\s*)(\\d{1,3})(?!\\s*(?:\\/|\\d|mg|%|bpm|days?))`,
    "giu",
  );
  out = out.replace(bpCorrSpaceRegex, "$1$2/$3");

  // 8. Normalize space- or comma-separated BP directly after BP keyword ("bp 164 98", "Blood pressure: 135, 85")
  const bpDirectSpaceRegex = new RegExp(
    `(${BP_KEYWORD_PATTERN}\\s*(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*)(\\d{1,3})(?:\\s+|,\\s*)(\\d{1,3})(?!\\s*(?:\\/|\\d|mg|%|bpm|days?))`,
    "giu",
  );
  out = out.replace(bpDirectSpaceRegex, "$1$2/$3");

  return out;
}

function stripEdgePunctuation(input: string): string {
  return input
    .trim()
    .replace(/^[\s,.;:!?'"“”‘’()-]+|[\s,.;:!?'"“”‘’()-]+$/gu, "")
    .trim();
}

function hasClinicalVisitContent(text: string): boolean {
  const normalized = normalizeSpokenNumbers(text);
  const vitalOrClinicalCue = new RegExp(
    `(?:${BP_KEYWORD_PATTERN}|${ALL_SUGAR_KEYWORD_PATTERN}|${PULSE_KEYWORD_PATTERN}|${SPO2_KEYWORD_PATTERN}|\\d{1,3}\\/\\d{1,3}|kazhikkunnilla|കഴിക്കുന്നില്ല|നിർത്തി|theernnu|തീർന്നു|thala\\s*karakkam|തലകറക്കം|nenju\\s*vedana|നെഞ്ചുവേദന|shwasam\\s*muttal|ശ്വാസംമുട്ടൽ|ശ്വാസമുട്ടൽ|kaalil\\s*neeru|കാലിൽ\\s*നീര്)`,
    "iu",
  );
  return vitalOrClinicalCue.test(normalized);
}

/**
 * Detects hands-free spoken workflow commands dictated via Wispr Flow or mic.
 */
export function detectWisprVoiceActionCommand(
  transcript: string,
): WisprVoiceActionCommand | null {
  const cleaned = stripEdgePunctuation(normalizeUnicodeScriptArtifacts(transcript));
  if (!cleaned) {
    return null;
  }

  if (
    /^(?:please\s+)?(?:confirm\s+and\s+save|confirm\s+save|save\s+visit|save\s+record|save\s+entry|സേവ്\s*ചെയ്യുക|റെക്കോർഡ്\s*സേവ്\s*ചെയ്യുക|save\s+cheyyuka|save\s+cheyyu)$/iu.test(
      cleaned,
    )
  ) {
    return { action: "SAVE_VISIT" };
  }

  if (
    /^(?:please\s+)?(?:read\s*back|read\s+it\s+back|read\s+summary|repeat|repeat\s+summary|വായിക്കുക|വായിച്ചു\s*കേൾപ്പിക്കുക|vayikkuka)$/iu.test(
      cleaned,
    )
  ) {
    return { action: "READ_BACK" };
  }

  if (
    /^(?:go\s+to\s+)?(?:next\s+house|next\s+household|next\s+patient|next\s+member|അടുത്ത\s*വീട്|അടുത്ത\s*രോഗി|adutha\s+veedu)$/iu.test(
      cleaned,
    )
  ) {
    return { action: "NEXT_HOUSE" };
  }

  const patchPrefixMatch = cleaned.match(
    /^(?:correction|തിരുത്തൽ|update|fix)\s*[:,-]?\s+(.+)$/iu,
  );
  if (patchPrefixMatch?.[1]) {
    return {
      action: "PATCH_VISIT",
      patchText: patchPrefixMatch[1].trim(),
    };
  }

  const changeToMatch = cleaned.match(
    /^(?:change|set|modify|correct)\s+(.+)$/iu,
  );
  if (changeToMatch?.[1]) {
    return {
      action: "PATCH_VISIT",
      patchText: changeToMatch[1].trim(),
    };
  }

  if (!hasClinicalVisitContent(cleaned)) {
    const normalizedHouse = normalizeSpokenNumbers(cleaned);
    const selectHouseMatch = normalizedHouse.match(
      /^(?:select\s+|open\s+|go\s+to\s+)?(?:house(?:\s+number|\s+no\.?)?|veedu|വീട്)\s*#?\s*(.+)$/iu,
    );
    if (selectHouseMatch?.[1]) {
      return {
        action: "SELECT_HOUSE",
        query: stripEdgePunctuation(selectHouseMatch[1]),
      };
    }
  }

  return null;
}

interface SpanRange {
  start: number;
  end: number;
}

function overlapsAnySpan(spans: SpanRange[], start: number, end: number): boolean {
  return spans.some((s) => start < s.end && end > s.start);
}

function updateVitalChronologically(
  current: ExtractedVitalField<number> | null,
  nextValue: number,
  rawMatchedText: string,
  unit: string,
  confidence: number,
  inlineStruckOut?: number,
): ExtractedVitalField<number> {
  if (inlineStruckOut !== undefined && inlineStruckOut !== nextValue) {
    return {
      value: nextValue,
      previousStruckOutValue: inlineStruckOut,
      rawMatchedText,
      unit,
      confidence,
    };
  }

  if (current && current.value !== nextValue) {
    return {
      value: nextValue,
      previousStruckOutValue: current.value,
      rawMatchedText,
      unit,
      confidence,
    };
  }

  return {
    value: nextValue,
    ...(current?.previousStruckOutValue !== undefined
      ? { previousStruckOutValue: current.previousStruckOutValue }
      : {}),
    rawMatchedText,
    unit,
    confidence,
  };
}

function extractHouseMentionChronological(normalizedText: string): string | undefined {
  const validWardHouses = new Set(WARD_7_HOUSEHOLDS.map((m) => m.houseNumber));
  const houseRegex =
    /(?:house(?:\s+number|\s+no\.?)?|veedu|വീട്|ഹൗസ്(?:\s*നമ്പർ)?)\s*#?\s*(\d{2,4}[A-Za-z]?)/giu;
  let lastValidHouse: string | undefined;
  let lastAnyHouse: string | undefined;

  for (const match of normalizedText.matchAll(houseRegex)) {
    if (match[1]) {
      const candidate = match[1].trim();
      lastAnyHouse = candidate;
      if (validWardHouses.has(candidate)) {
        lastValidHouse = candidate;
      }
    }
  }
  if (lastValidHouse) {
    return lastValidHouse;
  }

  // Match Ward 7 patient name (e.g. "രാഘവൻ ചേട്ടൻ" -> 112, "സുകുമാരൻ" -> 124)
  let latestNameIdx = -1;
  let matchedHouseByName: string | undefined;
  for (const member of WARD_7_HOUSEHOLDS) {
    for (const nameVariant of [member.malayalamName, member.name]) {
      const idx = normalizedText
        .toLowerCase()
        .lastIndexOf(nameVariant.toLowerCase());
      if (idx > latestNameIdx) {
        latestNameIdx = idx;
        matchedHouseByName = member.houseNumber;
      }
    }
  }
  return matchedHouseByName ?? lastAnyHouse;
}

interface BpCandidateHit {
  index: number;
  end: number;
  raw: string;
  sys: number;
  dia: number | null;
  oldSys?: number;
  oldDia?: number;
  confidence: number;
}

function extractBloodPressureChronological(
  normalizedText: string,
  consumedSpans: SpanRange[],
): {
  systolicBp: ExtractedVitalField<number> | null;
  diastolicBp: ExtractedVitalField<number> | null;
  sysMentions: number;
  diaMentions: number;
} {
  const localBpSpans: SpanRange[] = [];
  const hits: BpCandidateHit[] = [];

  const collectMatches = (
    regex: RegExp,
    builder: (m: RegExpExecArray) => Omit<BpCandidateHit, "index" | "end" | "raw">,
  ) => {
    for (const m of normalizedText.matchAll(regex)) {
      if (m.index === undefined) continue;
      const start = m.index;
      const end = start + m[0].length;
      if (overlapsAnySpan(localBpSpans, start, end)) continue;
      localBpSpans.push({ start, end });
      consumedSpans.push({ start, end });
      hits.push({
        index: start,
        end,
        raw: m[0].trim(),
        ...builder(m),
      });
    }
  };

  // 1. Full pair inline correction: "150/90 alla 128/82"
  collectMatches(
    new RegExp(
      `(?:(?:change|set|update)\\s+)?(?:${BP_KEYWORD_PATTERN}\\s*(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*)?(\\d{1,3})\\/(\\d{1,3})\\s*[,;:.…-]*\\s*${CORRECTION_MARKER_PATTERN}\\s*[,;:.…-]*\\s*(?:${BP_KEYWORD_PATTERN}\\s*)?(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*(\\d{1,3})\\/(\\d{1,3})`,
      "giu",
    ),
    (m) => ({
      oldSys: Number.parseInt(m[1], 10),
      oldDia: Number.parseInt(m[2], 10),
      sys: Number.parseInt(m[3], 10),
      dia: Number.parseInt(m[4], 10),
      confidence: 0.96,
    }),
  );

  // 2. Systolic inline correction before pair: "BP 150 alla 128/82"
  collectMatches(
    new RegExp(
      `(?:(?:change|set|update)\\s+)?(?:${BP_KEYWORD_PATTERN}\\s*(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*)?(\\d{1,3})\\s*[,;:.…-]*\\s*${CORRECTION_MARKER_PATTERN}\\s*[,;:.…-]*\\s*(?:${BP_KEYWORD_PATTERN}\\s*)?(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*(\\d{1,3})\\/(\\d{1,3})`,
      "giu",
    ),
    (m) => ({
      oldSys: Number.parseInt(m[1], 10),
      sys: Number.parseInt(m[2], 10),
      dia: Number.parseInt(m[3], 10),
      confidence: 0.95,
    }),
  );

  // 3. Diastolic inline correction after pair: "BP 164/88 alla 98"
  collectMatches(
    new RegExp(
      `(?:(?:change|set|update)\\s+)?(?:${BP_KEYWORD_PATTERN}\\s*(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*)?(\\d{1,3})\\/(\\d{1,3})\\s*[,;:.…-]*\\s*${CORRECTION_MARKER_PATTERN}\\s*[,;:.…-]*\\s*(\\d{1,3})(?!\\s*\\/)`,
      "giu",
    ),
    (m) => ({
      sys: Number.parseInt(m[1], 10),
      oldDia: Number.parseInt(m[2], 10),
      dia: Number.parseInt(m[3], 10),
      confidence: 0.95,
    }),
  );

  // 4. Standard BP pair ("164/98", "change bp to 132/84", "132/84 aanu bp")
  collectMatches(
    new RegExp(
      `(?:(?:change|set|update)\\s+)?(?:${BP_KEYWORD_PATTERN}\\s*(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*)?(\\d{1,3})\\/(\\d{1,3})(?:\\s*(?:mmhg)?\\s*(?:aanu|ആണ്|is|was)?\\s*${BP_KEYWORD_PATTERN})?(?!\\s*(?:\\/\\s*\\d|[uU]\\b|mg\\b))`,
      "giu",
    ),
    (m) => ({
      sys: Number.parseInt(m[1], 10),
      dia: Number.parseInt(m[2], 10),
      confidence: 0.96,
    }),
  );

  // 5. Single-number systolic BP with mandatory BP keyword + inline self-correction:
  //    e.g. "Blood pressure: 150 അല്ല, 135."
  collectMatches(
    new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}])(?:(?:change|set|update)\\s+)?${BP_KEYWORD_PATTERN}\\s*(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*(\\d{1,3})\\s*[,;:.…-]*\\s*${CORRECTION_MARKER_PATTERN}\\s*[,;:.…-]*\\s*(\\d{1,3})(?!\\s*(?:\\/|\\d|mg|%|bpm))`,
      "giu",
    ),
    (m) => ({
      oldSys: Number.parseInt(m[1], 10),
      sys: Number.parseInt(m[2], 10),
      dia: null,
      confidence: 0.9,
    }),
  );

  // 6. Single-number systolic BP with mandatory BP keyword:
  //    e.g. "Blood pressure: 135." (when speaker dictates systolic BP alone)
  collectMatches(
    new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}])(?:(?:change|set|update)\\s+)?${BP_KEYWORD_PATTERN}\\s*(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*(\\d{1,3})(?!\\s*(?:\\/|\\d|mg|%|bpm))`,
      "giu",
    ),
    (m) => ({
      sys: Number.parseInt(m[1], 10),
      dia: null,
      confidence: 0.88,
    }),
  );

  hits.sort((a, b) => a.index - b.index);

  let systolicBp: ExtractedVitalField<number> | null = null;
  let diastolicBp: ExtractedVitalField<number> | null = null;
  let sysMentions = 0;
  let diaMentions = 0;

  for (const hit of hits) {
    sysMentions += 1;
    systolicBp = updateVitalChronologically(
      systolicBp,
      hit.sys,
      hit.raw,
      "mmHg",
      hit.confidence,
      hit.oldSys,
    );
    if (hit.dia !== null) {
      diaMentions += 1;
      diastolicBp = updateVitalChronologically(
        diastolicBp,
        hit.dia,
        hit.raw,
        "mmHg",
        hit.confidence,
        hit.oldDia,
      );
    }
  }

  return {
    systolicBp,
    diastolicBp,
    sysMentions,
    diaMentions,
  };
}

interface ScalarVitalHit {
  index: number;
  raw: string;
  value: number;
  oldValue?: number;
  confidence: number;
  sugarSubtype?: BloodSugarType;
}

function detectSugarSubtypeFromMatch(rawMatch: string): BloodSugarType | undefined {
  if (new RegExp(FBS_KEYWORD_PATTERN, "iu").test(rawMatch)) {
    return "FBS";
  }
  if (new RegExp(EXPLICIT_RBS_KEYWORD_PATTERN, "iu").test(rawMatch)) {
    return "RBS";
  }
  return undefined;
}

function extractBloodSugarChronological(
  normalizedText: string,
  consumedSpans: SpanRange[],
): {
  bloodSugarMgDl: ExtractedVitalField<number> | null;
  bloodSugarType: BloodSugarType;
  sugarMentions: number;
} {
  const localSpans: SpanRange[] = [];
  const hits: ScalarVitalHit[] = [];

  const registerMatches = (
    regex: RegExp,
    builder: (m: RegExpExecArray) => Omit<ScalarVitalHit, "index" | "raw">,
  ) => {
    for (const m of normalizedText.matchAll(regex)) {
      if (m.index === undefined) continue;
      const start = m.index;
      const end = start + m[0].length;
      if (
        overlapsAnySpan(consumedSpans, start, end) ||
        overlapsAnySpan(localSpans, start, end)
      ) {
        continue;
      }
      localSpans.push({ start, end });
      consumedSpans.push({ start, end });
      hits.push({
        index: start,
        raw: m[0].trim(),
        ...builder(m),
      });
    }
  };

  // 1. Keyword -> Inline Self-Correction ("Blood glucose: 180 അല്ല, 99", "sugar 240 no sorry 142")
  registerMatches(
    new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}])(?:(?:change|set|update)\\s+)?(${ALL_SUGAR_KEYWORD_PATTERN})\\s*(?:level\\s*)?(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*(\\d{1,4})(?:\\s*mg\\/?dl|\\s*mg)?\\s*[,;:.…-]*\\s*${CORRECTION_MARKER_PATTERN}\\s*[,;:.…-]*\\s*(?:(?:${ALL_SUGAR_KEYWORD_PATTERN})\\s*)?(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*(\\d{1,4})(?!\\s*\\/\\s*\\d)`,
      "giu",
    ),
    (m) => ({
      oldValue: Number.parseInt(m[2], 10),
      value: Number.parseInt(m[3], 10),
      confidence: 0.96,
      sugarSubtype: detectSugarSubtypeFromMatch(m[0]),
    }),
  );

  // 2. Number -> Inline Self-Correction -> Keyword ("240 alla 142 aanu sugar")
  registerMatches(
    new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}\\/])(\\d{1,4})\\s*[,;:.…-]*\\s*${CORRECTION_MARKER_PATTERN}\\s*[,;:.…-]*\\s*(\\d{1,4})\\s*(?:mg\\/?dl|mg)?\\s*(?:aanu|ആണ്|is|was)?\\s*(${ALL_SUGAR_KEYWORD_PATTERN})(?![\\p{L}\\p{M}\\p{N}])`,
      "giu",
    ),
    (m) => ({
      oldValue: Number.parseInt(m[1], 10),
      value: Number.parseInt(m[2], 10),
      confidence: 0.94,
      sugarSubtype: detectSugarSubtypeFromMatch(m[0]),
    }),
  );

  // 3. Keyword -> Standard Number ("Blood glucose: 99", "random sugar 242", "sugar is 142")
  registerMatches(
    new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}])(?:(?:change|set|update)\\s+)?(${ALL_SUGAR_KEYWORD_PATTERN})\\s*(?:level\\s*)?(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*(\\d{1,4})(?!\\s*\\/\\s*\\d)`,
      "giu",
    ),
    (m) => ({
      value: Number.parseInt(m[2], 10),
      confidence: 0.96,
      sugarSubtype: detectSugarSubtypeFromMatch(m[0]),
    }),
  );

  // 4. Number -> Keyword ("242 aanu sugar", "242 mg sugar")
  registerMatches(
    new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}\\/])(\\d{1,4})\\s*(?:mg\\/?dl|mg)?\\s*(?:aanu|ആണ്|is|was)?\\s*(${ALL_SUGAR_KEYWORD_PATTERN})(?![\\p{L}\\p{M}\\p{N}])`,
      "giu",
    ),
    (m) => ({
      value: Number.parseInt(m[1], 10),
      confidence: 0.94,
      sugarSubtype: detectSugarSubtypeFromMatch(m[0]),
    }),
  );

  hits.sort((a, b) => a.index - b.index);

  let bloodSugarMgDl: ExtractedVitalField<number> | null = null;
  let bloodSugarType: BloodSugarType = new RegExp(
    `(?<![\\p{L}\\p{M}\\p{N}])${FBS_KEYWORD_PATTERN}(?![\\p{L}\\p{M}\\p{N}])`,
    "iu",
  ).test(normalizedText)
    ? "FBS"
    : "RBS";

  for (const hit of hits) {
    if (hit.sugarSubtype) {
      bloodSugarType = hit.sugarSubtype;
    }
    bloodSugarMgDl = updateVitalChronologically(
      bloodSugarMgDl,
      hit.value,
      hit.raw,
      "mg/dL",
      hit.confidence,
      hit.oldValue,
    );
  }

  return {
    bloodSugarMgDl,
    bloodSugarType,
    sugarMentions: hits.length,
  };
}

function extractPulseChronological(
  normalizedText: string,
  consumedSpans: SpanRange[],
): { pulseBpm: ExtractedVitalField<number> | null; pulseMentions: number } {
  const localSpans: SpanRange[] = [];
  const hits: ScalarVitalHit[] = [];

  const registerMatches = (
    regex: RegExp,
    builder: (m: RegExpExecArray) => Omit<ScalarVitalHit, "index" | "raw">,
  ) => {
    for (const m of normalizedText.matchAll(regex)) {
      if (m.index === undefined) continue;
      const start = m.index;
      const end = start + m[0].length;
      if (
        overlapsAnySpan(consumedSpans, start, end) ||
        overlapsAnySpan(localSpans, start, end)
      ) {
        continue;
      }
      localSpans.push({ start, end });
      consumedSpans.push({ start, end });
      hits.push({ index: start, raw: m[0].trim(), ...builder(m) });
    }
  };

  // Note comma after അല്ല ("Pulse rate: 120 അല്ല, 90") is handled by [,;:.…-]* after CORRECTION_MARKER_PATTERN
  registerMatches(
    new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}])(?:(?:change|set|update)\\s+)?${PULSE_KEYWORD_PATTERN}\\s*(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*(\\d{1,3})(?:\\s*bpm)?\\s*[,;:.…-]*\\s*${CORRECTION_MARKER_PATTERN}\\s*[,;:.…-]*\\s*(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*(\\d{1,3})(?:\\s*bpm)?`,
      "giu",
    ),
    (m) => ({
      oldValue: Number.parseInt(m[1], 10),
      value: Number.parseInt(m[2], 10),
      confidence: 0.95,
    }),
  );

  registerMatches(
    new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}])(?:(?:change|set|update)\\s+)?${PULSE_KEYWORD_PATTERN}\\s*(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*(\\d{1,3})(?:\\s*bpm)?`,
      "giu",
    ),
    (m) => ({
      value: Number.parseInt(m[1], 10),
      confidence: 0.95,
    }),
  );

  registerMatches(
    new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}\\/])(\\d{1,3})\\s*(?:bpm|(?:bpm\\s*)?(?:aanu|ആണ്|is|was)?\\s*${PULSE_KEYWORD_PATTERN})(?![\\p{L}\\p{M}\\p{N}])`,
      "giu",
    ),
    (m) => ({
      value: Number.parseInt(m[1], 10),
      confidence: 0.92,
    }),
  );

  hits.sort((a, b) => a.index - b.index);

  let pulseBpm: ExtractedVitalField<number> | null = null;
  for (const hit of hits) {
    pulseBpm = updateVitalChronologically(
      pulseBpm,
      hit.value,
      hit.raw,
      "bpm",
      hit.confidence,
      hit.oldValue,
    );
  }

  return { pulseBpm, pulseMentions: hits.length };
}

function extractSpo2Chronological(
  normalizedText: string,
  consumedSpans: SpanRange[],
): { spo2Percent: ExtractedVitalField<number> | null; spo2Mentions: number } {
  const localSpans: SpanRange[] = [];
  const hits: ScalarVitalHit[] = [];

  const registerMatches = (
    regex: RegExp,
    builder: (m: RegExpExecArray) => Omit<ScalarVitalHit, "index" | "raw">,
  ) => {
    for (const m of normalizedText.matchAll(regex)) {
      if (m.index === undefined) continue;
      const start = m.index;
      const end = start + m[0].length;
      if (
        overlapsAnySpan(consumedSpans, start, end) ||
        overlapsAnySpan(localSpans, start, end)
      ) {
        continue;
      }
      localSpans.push({ start, end });
      consumedSpans.push({ start, end });
      hits.push({ index: start, raw: m[0].trim(), ...builder(m) });
    }
  };

  registerMatches(
    new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}])(?:(?:change|set|update)\\s+)?${SPO2_KEYWORD_PATTERN}\\s*(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*(\\d{1,3})\\s*(?:%|ശതമാനം|പെർസെന്റ്|percent)?\\s*[,;:.…-]*\\s*${CORRECTION_MARKER_PATTERN}\\s*[,;:.…-]*\\s*(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*(\\d{1,3})\\s*(?:%|ശതമാനം|പെർസെന്റ്|percent)?`,
      "giu",
    ),
    (m) => ({
      oldValue: Number.parseInt(m[1], 10),
      value: Number.parseInt(m[2], 10),
      confidence: 0.95,
    }),
  );

  registerMatches(
    new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}])(?:(?:change|set|update)\\s+)?${SPO2_KEYWORD_PATTERN}\\s*(?:is|was|to|aanu|ആണ്|:|-|=)?\\s*(\\d{1,3})\\s*(?:%|ശതമാനം|പെർസെന്റ്|percent)?`,
      "giu",
    ),
    (m) => ({
      value: Number.parseInt(m[1], 10),
      confidence: 0.95,
    }),
  );

  registerMatches(
    new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}\\/])(\\d{1,3})\\s*(?:%|ശതമാനം|പെർസെന്റ്|percent)?\\s*(?:aanu|ആണ്|is|was)?\\s*${SPO2_KEYWORD_PATTERN}(?![\\p{L}\\p{M}\\p{N}])`,
      "giu",
    ),
    (m) => ({
      value: Number.parseInt(m[1], 10),
      confidence: 0.92,
    }),
  );

  hits.sort((a, b) => a.index - b.index);

  let spo2Percent: ExtractedVitalField<number> | null = null;
  for (const hit of hits) {
    spo2Percent = updateVitalChronologically(
      spo2Percent,
      hit.value,
      hit.raw,
      "%",
      hit.confidence,
      hit.oldValue,
    );
  }

  return { spo2Percent, spo2Mentions: hits.length };
}

function normalizePhoneticKey(word: string): string {
  return word
    .toLowerCase()
    .replace(/ph/g, "f")
    .replace(/th/g, "t")
    .replace(/z/g, "s")
    .replace(/v/g, "w")
    .replace(/y/g, "i")
    .replace(/(.)\1+/g, "$1")
    .replace(/[^a-z0-9\u0D00-\u0D7F]/g, "");
}

function normalizeMalayalamPhoneticKey(word: string): string {
  return word
    .replace(/ൊ/g, "ോ")
    .replace(/െ/g, "േ")
    .replace(/ൈ/g, "ി")
    .replace(/ീ/g, "ി")
    .replace(/ൂ/g, "ു")
    .replace(/ാ/g, "")
    .replace(/പ്പ/g, "പ")
    .replace(/റ്റ/g, "ട")
    .replace(/ക്ക/g, "ക")
    .replace(/ത്ത/g, "ത")
    .replace(/ന്ന/g, "ന")
    .replace(/ല്ല/g, "ല")
    .replace(/്/g, "");
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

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
  return prev[b.length];
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const CHILLU_SANDHI_MAP: Record<string, string> = {
  "ൽ": "(?:ൽ|ല)",
  "ൾ": "(?:ൾ|ള)",
  "ൻ": "(?:ൻ|ന)",
  "ർ": "(?:ർ|ര)",
  "ൺ": "(?:ൺ|ണ)",
};

function buildMalayalamStemPattern(phrase: string): string {
  // Strip trailing anusvara (ം), virama/chandrakkala (്), or samvruthokaram (ു)
  // so "കാലിൽ നീര്" matches "കാലിൽ നീര്", "കാലിൽ നീരുണ്ട്", AND "കാലിൽ നീരും"!
  const stripped = phrase.replace(/[ം്ു]+$/u, "");
  const lastChar = stripped.slice(-1);
  if (lastChar in CHILLU_SANDHI_MAP) {
    return `${escapeRegExp(stripped.slice(0, -1))}${CHILLU_SANDHI_MAP[lastChar]}`;
  }
  return escapeRegExp(stripped);
}

function extractDaysStopped(clause: string): number | undefined {
  const numericDaysMatch = clause.match(
    /(?<![\p{L}\p{M}\p{N}])(\d{1,3})\s*(?:days?|divasamaayi|divasam|ദിവസമായി|ദിവസം)(?![\p{L}\p{M}\p{N}])/iu,
  );
  if (numericDaysMatch) {
    return Number.parseInt(numericDaysMatch[1], 10);
  }

  const numericWeeksMatch = clause.match(
    /(?<![\p{L}\p{M}\p{N}])(\d{1,2})\s*(?:weeks?|aazhcha|ആഴ്ച|ആഴ്ചയായി)(?![\p{L}\p{M}\p{N}])/iu,
  );
  if (numericWeeksMatch) {
    return Number.parseInt(numericWeeksMatch[1], 10) * 7;
  }

  return undefined;
}

function detectExplicitAdherenceCue(
  clause: string,
  daysStopped: number | undefined,
): { status: AdherenceStatus; isExplicit: boolean } {
  const cuePatterns: Array<{ status: AdherenceStatus; regex: RegExp }> = [
    {
      status: "out_of_stock",
      regex:
        /(?:theernnu\s*poyi|theernnupoyi|theernnu|theernu|kazhinju\s*poyi|kazhinju|kayyil\s*illa|kayyililla|stock\s*illa|stock\s*out|vangiyilla|medichilla|kittiyilla|ഔട്ട്\s*ഓഫ്\s*സ്റ്റോക്ക്|ഔട്ട്\s*ഓഫ്\s*സ്റ്റോക്കാണ്|സ്റ്റോക്ക്\s*ഔട്ട്|നോ\s*സ്റ്റോക്ക്|സ്റ്റോക്കില്ല|സ്റ്റോക്ക്\s*ഇല്ല|സ്റ്റോക്ക്\s*തീർന്നു|തീർന്നുപോയി|തീർന്നു|കഴിഞ്ഞുപോയി|കഴിഞ്ഞു|കയ്യിലില്ല|കൈയ്യിലില്ല|കയ്യിൽ\s*ഇല്ല|മരുന്നില്ല|മരുന്ന്\s*ഇല്ല|ഗുളികയില്ല|ഗുളിക\s*ഇല്ല|വാങ്ങിയില്ല|വാങ്ങിയിട്ടില്ല|വാങ്ങാൻ\s*പറ്റിയില്ല|കിട്ടിയില്ല|out\s+of\s+stock|no\s+stock|ran\s+out|finished|tablets?\s+over|need[s]?\s+refill)/giu,
    },
    {
      status: "stopped",
      regex:
        /(?:kazhikkunnilla|kazhikunnilla|kazhichilla|edukkunnilla|nirthi|niruthi|nirtti|(?<!idakkide\s+)mudangi|സ്റ്റോപ്പ്\s*ചെയ്തു|സ്റ്റോപ്പ്\s*ആക്കി|സ്റ്റോപ്പ്ഡ്|സ്റ്റോപ്പ്|കഴിക്കുന്നത്\s*നിർത്തി|കഴിക്കുന്നില്ല|എടുക്കുന്നില്ല|കഴിച്ചില്ല|നിർത്തി|(?<!ഇടയ്ക്കിടെ\s+)മുടങ്ങി|stopped|not\s+taking|discontinued|hasn't\s+taken|has\s+not\s+taken)/giu,
    },
    {
      status: "missed_doses",
      regex:
        /(?:marannu\s*poyi|marannupoyi|marannu|idakkide\s*mudangi|idakkide|idakkidakku|innale\s+kazhichilla|മിസ്സ്\s*ചെയ്തു|മിസ്സായി|മിസ്ഡ്|മിസ്സ്|സ്കിപ്പ്|മറന്നുപോയി|മറന്നു|ഇടയ്ക്കിടെ\s*മുടങ്ങി|ഇടയ്ക്കിടെ|ഇന്നലെ\s*കഴിച്ചില്ല|missed|forgot|irregular|skipped|skipping)/giu,
    },
    {
      status: "regular",
      regex:
        /(?:kazhikkunnundu|edukkunnundu|krithyamaayi|mudangathe|റെഗുലറായി|റെഗുലർ|കഴിക്കുന്നുണ്ട്|എടുക്കുന്നുണ്ട്|കൃത്യമായി|സ്റ്റാർട്ട്\s*ചെയ്തു|തുടങ്ങി|(?<!not\s+)taking|regularly|regular|continuing|compliant)/giu,
    },
  ];

  let latestMatchIndex = -1;
  let winningStatus: AdherenceStatus | null = null;

  for (const cue of cuePatterns) {
    for (const m of clause.matchAll(cue.regex)) {
      if (m.index !== undefined && m.index >= latestMatchIndex) {
        latestMatchIndex = m.index;
        winningStatus = cue.status;
      }
    }
  }

  if (winningStatus === "missed_doses" && daysStopped !== undefined && daysStopped >= 3) {
    return { status: "stopped", isExplicit: true };
  }

  if (winningStatus) {
    return { status: winningStatus, isExplicit: true };
  }

  if (daysStopped !== undefined && daysStopped >= 2) {
    return { status: "stopped", isExplicit: true };
  }

  return { status: "regular", isExplicit: false };
}

function extractDosageInSubClause(
  afterDrugSlice: string,
  beforeDrugSlice: string,
  med: FormularyMedication,
): string | undefined {
  const explicitRegex =
    /(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|u|units?|യൂണിറ്റ്|മില്ലിഗ്രാം)(?![\p{L}\p{M}\p{N}])/iu;

  const afterExplicit = afterDrugSlice.match(
    /^\s*(?:tablet\s+|ഗുളിക\s+)?(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|u|units?|യൂണിറ്റ്|മില്ലിഗ്രാം)(?![\p{L}\p{M}\p{N}])/iu,
  );
  if (afterExplicit) {
    const rawUnit = afterExplicit[2].toLowerCase();
    const unit =
      rawUnit.startsWith("u") || rawUnit === "യൂണിറ്റ്"
        ? "U"
        : rawUnit === "മില്ലിഗ്രാം"
          ? "mg"
          : rawUnit;
    return `${afterExplicit[1]}${unit}`;
  }

  const bareNumberAfter = afterDrugSlice.match(
    /^\s*(\d+(?:\.\d+)?)(?!\d|\s*(?:\/|days?|bpm|%))/iu,
  );
  if (bareNumberAfter) {
    const numStr = bareNumberAfter[1];
    const defaultUnit = med.id === "insulin" ? "U" : "mg";
    const candidate = `${numStr}${defaultUnit}`;
    if (
      med.commonDosages.includes(candidate) ||
      [
        1, 2, 2.5, 4, 5, 8, 10, 12, 16, 20, 25, 40, 50, 80, 500, 650, 850, 1000,
      ].includes(Number.parseFloat(numStr))
    ) {
      return candidate;
    }
  }

  const beforeExplicit = beforeDrugSlice.match(
    new RegExp(`${explicitRegex.source}\\s*$`, "iu"),
  );
  if (beforeExplicit) {
    const rawUnit = beforeExplicit[2].toLowerCase();
    const unit =
      rawUnit.startsWith("u") || rawUnit === "യൂണിറ്റ്"
        ? "U"
        : rawUnit === "മില്ലിഗ്രാം"
          ? "mg"
          : rawUnit;
    return `${beforeExplicit[1]}${unit}`;
  }

  return undefined;
}

const GENERIC_BP_TABLET_MED: FormularyMedication = {
  id: "antihypertensive_generic",
  genericName: "Antihypertensive (BP Tablet)",
  malayalamName: "ബിപി ഗുളിക",
  therapeuticClass: "Antihypertensive",
  brandExamples: ["BP Gulika"],
  commonDosages: ["5mg", "10mg", "25mg", "40mg", "50mg"],
  phoneticAliases: ["bp gulika", "ബിപി ഗുളിക", "pressure gulika"],
};

interface ClauseDrugHit {
  med: FormularyMedication;
  spokenName: string;
  startIndex: number;
  endIndex: number;
  confidence: number;
  defaultDosage?: string;
}

function resolvePatientBpMed(patientContext?: HouseholdMember): {
  med: FormularyMedication;
  defaultDosage?: string;
} {
  if (patientContext) {
    const prescribedBp = patientContext.prescribedMeds.find((rx) =>
      ANTIHYPERTENSIVE_GENERICS.has(rx.genericName),
    );
    if (prescribedBp) {
      const formularyMatch = KERALA_PHC_FORMULARY.find(
        (f) => f.genericName === prescribedBp.genericName,
      );
      if (formularyMatch) {
        return { med: formularyMatch, defaultDosage: prescribedBp.dosage };
      }
    }
  }
  return { med: GENERIC_BP_TABLET_MED };
}

function findDrugHitsInSegment(
  segment: string,
  patientContext?: HouseholdMember,
): ClauseDrugHit[] {
  const hits: ClauseDrugHit[] = [];
  const usedSpans: SpanRange[] = [];

  // 0. Colloquial "BP gulika / ബിപി ഗുളിക / pressure gulika" mapped to patient's BP med
  const bpGulikaRegex =
    /(?<![\p{L}\p{M}\p{N}])(?:bp\s+gulika|ബി\.?പി\.?\s*ഗുളിക|പ്രഷർ\s*ഗുളിക|pressure\s+(?:gulika|tablet))(?![\p{L}\p{M}\p{N}])/giu;
  for (const bpMatch of segment.matchAll(bpGulikaRegex)) {
    if (bpMatch.index === undefined) continue;
    const start = bpMatch.index;
    const end = start + bpMatch[0].length;
    if (overlapsAnySpan(usedSpans, start, end)) continue;
    usedSpans.push({ start, end });
    const resolved = resolvePatientBpMed(patientContext);
    hits.push({
      med: resolved.med,
      spokenName: bpMatch[0],
      startIndex: start,
      endIndex: end,
      confidence: 0.92,
      defaultDosage: resolved.defaultDosage,
    });
  }

  for (const med of KERALA_PHC_FORMULARY) {
    const sortedAliases = [...med.phoneticAliases].sort(
      (a, b) => b.length - a.length,
    );
    let foundExact = false;

    for (const alias of sortedAliases) {
      const regex = new RegExp(
        `(?<![\\p{L}\\p{M}\\p{N}])${escapeRegExp(alias)}(?![\\p{L}\\p{M}\\p{N}])`,
        "giu",
      );
      for (const match of segment.matchAll(regex)) {
        if (match.index === undefined) continue;
        const start = match.index;
        const end = start + match[0].length;
        if (overlapsAnySpan(usedSpans, start, end)) continue;

        usedSpans.push({ start, end });
        const isExact =
          alias.toLowerCase() === med.genericName.toLowerCase() ||
          med.brandExamples.some(
            (b) => b.toLowerCase() === alias.toLowerCase(),
          ) ||
          alias === med.malayalamName;

        hits.push({
          med,
          spokenName: match[0],
          startIndex: start,
          endIndex: end,
          confidence: isExact ? 0.98 : 0.93,
        });
        foundExact = true;
      }
    }

    if (foundExact) continue;

    // Fuzzy fallback for Malayalam script vowel/geminate variations
    const mlWordRegex = /[\u0D00-\u0D7F]{4,}/gu;
    for (const mlMatch of segment.matchAll(mlWordRegex)) {
      if (mlMatch.index === undefined) continue;
      const token = mlMatch[0];
      const start = mlMatch.index;
      const end = start + token.length;
      if (overlapsAnySpan(usedSpans, start, end)) continue;

      const tokenMlKey = normalizeMalayalamPhoneticKey(token);
      const mlCandidates = med.phoneticAliases.filter((a) =>
        /[\u0D00-\u0D7F]/.test(a),
      );
      let matchedMl = false;
      for (const cand of mlCandidates) {
        const candKey = normalizeMalayalamPhoneticKey(cand);
        const dist = levenshteinDistance(tokenMlKey, candKey);
        if (dist <= 1 && Math.max(tokenMlKey.length, candKey.length) >= 4) {
          usedSpans.push({ start, end });
          hits.push({
            med,
            spokenName: token,
            startIndex: start,
            endIndex: end,
            confidence: 0.89,
          });
          matchedMl = true;
          break;
        }
      }
      if (matchedMl) break;
    }

    // Fuzzy phonetic fallback for Latin ASR misspellings
    const wordRegex = /[A-Za-z]{5,}/g;
    for (const wordMatch of segment.matchAll(wordRegex)) {
      if (wordMatch.index === undefined) continue;
      const token = wordMatch[0];
      const lowerToken = token.toLowerCase();
      if (NON_DRUG_STOPWORDS.has(lowerToken)) continue;

      const start = wordMatch.index;
      const end = start + token.length;
      if (overlapsAnySpan(usedSpans, start, end)) continue;

      const tokenKey = normalizePhoneticKey(lowerToken);
      let bestScore = 0;

      for (const candidate of [med.genericName, ...med.brandExamples]) {
        if (!/^[A-Za-z]+$/.test(candidate) || candidate.length < 5) continue;
        const candKey = normalizePhoneticKey(candidate);
        const dist = levenshteinDistance(tokenKey, candKey);
        const maxLen = Math.max(tokenKey.length, candKey.length);
        const similarity = 1 - dist / maxLen;
        if (dist <= 2 && similarity >= 0.76 && similarity > bestScore) {
          bestScore = similarity;
        }
      }

      if (bestScore > 0) {
        usedSpans.push({ start, end });
        hits.push({
          med,
          spokenName: token,
          startIndex: start,
          endIndex: end,
          confidence: Number(Math.min(0.9, bestScore).toFixed(2)),
        });
      }
    }
  }

  hits.sort((a, b) => a.startIndex - b.startIndex);
  return hits;
}

function extractMedicationsChronological(
  normalizedText: string,
  patientContext?: HouseholdMember,
): {
  medications: MedicationMention[];
  medicationMentions: Record<string, number>;
} {
  // Split first by hard sentence boundaries so comma/"and" drug lists inside one sentence
  // ("Metformin 500, Amlodipine 5 out of stock") can share a trailing adherence cue!
  const sentences = normalizedText
    .split(/[.!?\n;]+/u)
    .map((s) => s.trim())
    .filter(Boolean);

  const medMap = new Map<string, MedicationMention>();
  const explicitByGeneric = new Map<string, boolean>();
  const medicationMentions: Record<string, number> = {};

  for (const sentence of sentences) {
    const clauses = sentence
      .split(
        /(?:,|\b(?:pakshe|but|and)\b|(?<![\p{L}\p{M}\p{N}])(?:പക്ഷേ|പിന്നെ)(?![\p{L}\p{M}\p{N}]))/iu,
      )
      .map((c) => c.trim())
      .filter(Boolean);

    const pendingBareGenericsInSentence: string[] = [];

    for (const clause of clauses) {
      const hits = findDrugHitsInSegment(clause, patientContext);

      // Handle general non-specific medication stockout/adherence clauses
      // e.g. "ചില മരുന്നുകൾ ഔട്ട് ഓഫ് സ്റ്റോക്കാണ്" / "some medicines are out of stock"
      if (hits.length === 0) {
        const generalCue = detectExplicitAdherenceCue(
          clause,
          extractDaysStopped(clause),
        );
        if (
          generalCue.isExplicit &&
          generalCue.status !== "regular" &&
          /(?:marunnu|marunnukal|gulika|medicine|medicines|tablets?|മരുന്ന്|മരുന്നുകൾ|ഗുളിക|ഗുളികകൾ)/iu.test(
            clause,
          )
        ) {
          // Apply to any drugs in the current sentence or earlier non-explicit drugs
          const targets =
            pendingBareGenericsInSentence.length > 0
              ? pendingBareGenericsInSentence
              : Array.from(medMap.keys()).filter(
                  (g) => !explicitByGeneric.get(g),
                );
          for (const g of targets) {
            const existing = medMap.get(g);
            if (existing) {
              medMap.set(g, {
                ...existing,
                adherenceStatus: generalCue.status,
              });
              explicitByGeneric.set(g, true);
            }
          }
          pendingBareGenericsInSentence.length = 0;
        }
        continue;
      }

      for (let i = 0; i < hits.length; i++) {
        const hit = hits[i];
        const subStart = i === 0 ? 0 : hits[i - 1].endIndex;
        const subEnd =
          i + 1 < hits.length ? hits[i + 1].startIndex : clause.length;

        const subClause = clause.slice(subStart, subEnd);
        const beforeSlice = clause.slice(subStart, hit.startIndex);
        const afterSlice = clause.slice(hit.endIndex, subEnd);

        const embeddedDose = hit.spokenName.match(/(\d+)\s*(mg|u)?$/i);
        const extractedDose = embeddedDose
          ? `${embeddedDose[1]}${embeddedDose[2] ? embeddedDose[2].toLowerCase() : hit.med.id === "insulin" ? "U" : "mg"}`
          : extractDosageInSubClause(afterSlice, beforeSlice, hit.med);

        const daysStopped = extractDaysStopped(subClause);
        const cueResult = detectExplicitAdherenceCue(subClause, daysStopped);

        const generic = hit.med.genericName;
        medicationMentions[generic] = (medicationMentions[generic] ?? 0) + 1;

        const previousEntry = medMap.get(generic);
        const finalDosage =
          extractedDose ?? hit.defaultDosage ?? previousEntry?.dosage;
        const finalDaysStopped =
          cueResult.status === "regular"
            ? undefined
            : (daysStopped ?? previousEntry?.daysStopped);

        medMap.set(generic, {
          spokenName: hit.spokenName,
          matchedGenericName: generic,
          brandExamples: hit.med.brandExamples,
          ...(finalDosage ? { dosage: finalDosage } : {}),
          adherenceStatus: cueResult.status,
          ...(finalDaysStopped !== undefined
            ? { daysStopped: finalDaysStopped }
            : {}),
          confidence: hit.confidence,
        });

        if (cueResult.isExplicit) {
          explicitByGeneric.set(generic, true);
          // Propagate explicit status to bare comma/"and"-joined drugs earlier in the SAME sentence!
          for (const bareGen of pendingBareGenericsInSentence) {
            const bareEntry = medMap.get(bareGen);
            if (bareEntry) {
              medMap.set(bareGen, {
                ...bareEntry,
                adherenceStatus: cueResult.status,
                ...(finalDaysStopped !== undefined
                  ? { daysStopped: finalDaysStopped }
                  : {}),
              });
              explicitByGeneric.set(bareGen, true);
            }
          }
          pendingBareGenericsInSentence.length = 0;
        } else {
          if (!explicitByGeneric.has(generic)) {
            explicitByGeneric.set(generic, false);
          }
          pendingBareGenericsInSentence.push(generic);
        }
      }
    }
  }

  return {
    medications: Array.from(medMap.values()),
    medicationMentions,
  };
}

function isNegatedSymptomAt(
  text: string,
  matchStart: number,
  matchEnd: number,
): boolean {
  const before = text.slice(Math.max(0, matchStart - 32), matchStart);
  const after = text.slice(matchEnd, Math.min(text.length, matchEnd + 28));

  if (
    /(?:^|[\s,.;:!?-])(?:no|not|without|denies|zero|never)(?:\s+(?:any|more|longer))?\s+$/iu.test(
      before,
    )
  ) {
    return true;
  }

  if (
    /^\s*(?:onnum\s*illa|onnumilla|illa|kuravundu|kuravaanu|is\s+not\s+there|not\s+there|not\s+present|gone|subsided|maari|മാറി|കുറവുണ്ട്|കുറവാണ്|ഒന്നുമില്ല|ഇല്ല)(?![\p{L}\p{M}\p{N}])/iu.test(
      after,
    )
  ) {
    return true;
  }

  return false;
}

function extractSymptomsChronological(normalizedText: string): {
  symptoms: SymptomMatch[];
  symptomMentions: Record<string, number>;
} {
  interface ChronologicalSymptomEvent {
    index: number;
    entryId: string;
    englishLabel: string;
    malayalamLabel: string;
    matchedPhrase: string;
    isRedFlag: boolean;
    negated: boolean;
  }

  const events: ChronologicalSymptomEvent[] = [];
  const globalMatchedSpans: SpanRange[] = [];

  for (const entry of SYMPTOM_LEXICON) {
    const allPhrases = [
      ...entry.malayalamAliases,
      ...entry.manglishAliases,
      ...entry.englishAliases,
    ].sort((a, b) => b.length - a.length);

    const localSpans: SpanRange[] = [];

    for (const phrase of allPhrases) {
      const isMalayalam = /[\u0D00-\u0D7F]/.test(phrase);
      const regex = isMalayalam
        ? new RegExp(
            `(?<![\\p{L}\\p{M}\\p{N}])${buildMalayalamStemPattern(phrase)}(?:ം|[\\p{L}\\p{M}]{0,6})?`,
            "giu",
          )
        : new RegExp(
            `(?<![\\p{L}\\p{M}\\p{N}])${escapeRegExp(phrase)}(?![\\p{L}\\p{M}\\p{N}])`,
            "giu",
          );

      for (const match of normalizedText.matchAll(regex)) {
        if (match.index === undefined) continue;
        const start = match.index;
        const end = start + match[0].length;
        if (overlapsAnySpan(localSpans, start, end)) continue;

        localSpans.push({ start, end });
        globalMatchedSpans.push({ start, end });
        events.push({
          index: start,
          entryId: entry.id,
          englishLabel: entry.englishLabel,
          malayalamLabel: entry.malayalamLabel,
          matchedPhrase: match[0],
          isRedFlag: entry.isRedFlag,
          negated: isNegatedSymptomAt(normalizedText, start, end),
        });
      }
    }
  }

  // Phonetic Trigram + Levenshtein fuzzy Manglish fallback (similarity >= 0.72)
  const fuzzyHits = findFuzzyManglishSymptomHits(normalizedText).sort(
    (a, b) => b.similarity - a.similarity,
  );
  for (const fh of fuzzyHits) {
    if (overlapsAnySpan(globalMatchedSpans, fh.startIndex, fh.endIndex)) {
      continue;
    }
    globalMatchedSpans.push({ start: fh.startIndex, end: fh.endIndex });
    events.push({
      index: fh.startIndex,
      entryId: fh.entry.id,
      englishLabel: fh.entry.englishLabel,
      malayalamLabel: fh.entry.malayalamLabel,
      matchedPhrase: fh.matchedPhrase,
      isRedFlag: fh.entry.isRedFlag,
      negated: isNegatedSymptomAt(normalizedText, fh.startIndex, fh.endIndex),
    });
  }

  events.sort((a, b) => a.index - b.index);

  const activeSymptoms = new Map<string, SymptomMatch>();
  const symptomMentions: Record<string, number> = {};

  for (const ev of events) {
    symptomMentions[ev.entryId] = (symptomMentions[ev.entryId] ?? 0) + 1;
    if (ev.negated) {
      activeSymptoms.delete(ev.entryId);
    } else {
      activeSymptoms.set(ev.entryId, {
        id: ev.entryId,
        englishLabel: ev.englishLabel,
        malayalamLabel: ev.malayalamLabel,
        matchedPhrase: ev.matchedPhrase,
        isRedFlag: ev.isRedFlag,
      });
    }
  }

  return {
    symptoms: Array.from(activeSymptoms.values()),
    symptomMentions,
  };
}

export function parseClinicalVisitTranscript(
  transcript: string,
  patientContext?: HouseholdMember,
): ParsedClinicalVisit {
  const rawTranscript = transcript.trim();
  const colloquial = normalizeColloquialSpeech(rawTranscript);
  const normalizedTranscript = normalizeSpokenNumbers(
    colloquial.normalizedText,
  );
  const consumedSpans: SpanRange[] = [];

  const detectedHouseQuery =
    extractHouseMentionChronological(normalizedTranscript);

  const { systolicBp, diastolicBp, sysMentions, diaMentions } =
    extractBloodPressureChronological(normalizedTranscript, consumedSpans);

  const { bloodSugarMgDl, bloodSugarType, sugarMentions } =
    extractBloodSugarChronological(normalizedTranscript, consumedSpans);

  const { pulseBpm, pulseMentions } = extractPulseChronological(
    normalizedTranscript,
    consumedSpans,
  );

  const { spo2Percent, spo2Mentions } = extractSpo2Chronological(
    normalizedTranscript,
    consumedSpans,
  );

  const { medications, medicationMentions } = extractMedicationsChronological(
    normalizedTranscript,
    patientContext,
  );

  const { symptoms, symptomMentions } =
    extractSymptomsChronological(normalizedTranscript);

  const mentionCounts: VitalMentionCounts = {
    systolicBp: sysMentions,
    diastolicBp: diaMentions,
    bloodSugarMgDl: sugarMentions,
    pulseBpm: pulseMentions,
    spo2Percent: spo2Mentions,
    medications: medicationMentions,
    symptoms: symptomMentions,
  };

  return {
    rawTranscript,
    normalizedTranscript,
    ...(colloquial.replacements.length > 0
      ? { colloquialReplacements: colloquial.replacements }
      : {}),
    ...(detectedHouseQuery ? { detectedHouseQuery } : {}),
    systolicBp,
    diastolicBp,
    bloodSugarMgDl,
    bloodSugarType,
    pulseBpm,
    spo2Percent,
    medications,
    symptoms,
    mentionCounts,
  };
}

export function applyVoiceCorrectionPatch<
  T extends ParsedClinicalVisit | VisitRecord,
>(
  currentVisit: T,
  patchTranscript: string,
  patientContext?: HouseholdMember,
): T {
  const trimmedPatch = patchTranscript.trim();
  if (!trimmedPatch) {
    return currentVisit;
  }

  const baseRaw = currentVisit.rawTranscript.trim();
  const combinedTranscript = baseRaw
    ? `${baseRaw.replace(/[.!?\s]+$/, "")}. ${trimmedPatch}`
    : trimmedPatch;

  const reparsed = parseClinicalVisitTranscript(
    combinedTranscript,
    patientContext,
  );

  const cmd = detectWisprVoiceActionCommand(trimmedPatch);
  const patchOnlyParsed = parseClinicalVisitTranscript(
    cmd?.action === "PATCH_VISIT" ? cmd.patchText : trimmedPatch,
    patientContext,
  );

  const resolvePatchedVital = (
    prevField: ExtractedVitalField<number> | null,
    reparsedField: ExtractedVitalField<number> | null,
    patchOnlyField: ExtractedVitalField<number> | null,
  ): ExtractedVitalField<number> | null => {
    const incoming = patchOnlyField ?? reparsedField;
    if (!incoming) {
      return prevField;
    }
    if (prevField && prevField.value !== incoming.value) {
      return {
        ...incoming,
        previousStruckOutValue: prevField.value,
      };
    }
    return reparsedField ?? incoming;
  };

  const medMap = new Map<string, MedicationMention>();
  for (const m of currentVisit.medications) {
    medMap.set(m.matchedGenericName, m);
  }
  for (const m of reparsed.medications) {
    medMap.set(m.matchedGenericName, m);
  }

  const hasExplicitSugarType = new RegExp(
    `(?<![\\p{L}\\p{M}\\p{N}])(?:${FBS_KEYWORD_PATTERN}|${EXPLICIT_RBS_KEYWORD_PATTERN})(?![\\p{L}\\p{M}\\p{N}])`,
    "iu",
  ).test(normalizeSpokenNumbers(trimmedPatch));

  return {
    ...currentVisit,
    rawTranscript: combinedTranscript,
    systolicBp: resolvePatchedVital(
      currentVisit.systolicBp,
      reparsed.systolicBp,
      patchOnlyParsed.systolicBp,
    ),
    diastolicBp: resolvePatchedVital(
      currentVisit.diastolicBp,
      reparsed.diastolicBp,
      patchOnlyParsed.diastolicBp,
    ),
    bloodSugarMgDl: resolvePatchedVital(
      currentVisit.bloodSugarMgDl,
      reparsed.bloodSugarMgDl,
      patchOnlyParsed.bloodSugarMgDl,
    ),
    bloodSugarType: hasExplicitSugarType
      ? patchOnlyParsed.bloodSugarType
      : currentVisit.bloodSugarType,
    pulseBpm: resolvePatchedVital(
      currentVisit.pulseBpm,
      reparsed.pulseBpm,
      patchOnlyParsed.pulseBpm,
    ),
    spo2Percent: resolvePatchedVital(
      currentVisit.spo2Percent,
      reparsed.spo2Percent,
      patchOnlyParsed.spo2Percent,
    ),
    medications: Array.from(medMap.values()),
    symptoms: baseRaw ? reparsed.symptoms : patchOnlyParsed.symptoms,
  };
}
