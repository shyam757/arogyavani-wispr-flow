import { WARD_7_HOUSEHOLDS } from "@/data/ward-households";
import type { HouseholdMember } from "@/types/clinical";

export interface FormularyMedication {
  id: string;
  genericName: string;
  malayalamName: string;
  therapeuticClass: string;
  brandExamples: string[];
  commonDosages: string[];
  phoneticAliases: string[];
}

export interface SymptomLexiconEntry {
  id: string;
  englishLabel: string;
  malayalamLabel: string;
  canonicalManglish: string;
  isRedFlag: boolean;
  malayalamAliases: string[];
  manglishAliases: string[];
  englishAliases: string[];
}

export const KERALA_PHC_FORMULARY: FormularyMedication[] = [
  {
    id: "telmisartan",
    genericName: "Telmisartan",
    malayalamName: "ടെൽമിസാർട്ടൻ",
    therapeuticClass: "Antihypertensive (ARB)",
    brandExamples: ["Telma", "Telsartan", "Cresar"],
    commonDosages: ["20mg", "40mg", "80mg"],
    phoneticAliases: [
      "telmisartan",
      "telma",
      "thelma",
      "talma",
      "tell ma",
      "telmi",
      "telsartan",
      "cresar",
      "tell me sartan",
      "telmi sartan",
      "ടെൽമിസാർട്ടൻ",
      "ടെൽമിസർട്ടൻ",
      "ടെൽമിസാർട്ടാൻ",
      "ടെൽമ",
    ],
  },
  {
    id: "amlodipine",
    genericName: "Amlodipine",
    malayalamName: "അംലോഡിപ്പിൻ",
    therapeuticClass: "Antihypertensive (CCB)",
    brandExamples: ["Amlong", "Stamlo", "Amlokind"],
    commonDosages: ["2.5mg", "5mg", "10mg"],
    phoneticAliases: [
      "amlodipine",
      "amlodipin",
      "amlong",
      "amlo",
      "stamlo",
      "amlokind",
      "amlo dipine",
      "am long",
      "അംലോഡിപ്പിൻ",
      "അംലോഡിപൈൻ",
      "അംലോഡിപിൻ",
      "അമലോഡിപിൻ",
      "അമലോഡിപൈൻ",
      "അമലോഡിപ്പിൻ",
      "അംലോങ്",
      "അംലോംഗ്",
      "സ്റ്റാംലോ",
    ],
  },
  {
    id: "metformin",
    genericName: "Metformin",
    malayalamName: "മെറ്റ്ഫോർമിൻ",
    therapeuticClass: "Oral Antidiabetic (Biguanide)",
    brandExamples: ["Glycomet", "Glucophage", "Okamet"],
    commonDosages: ["500mg", "850mg", "1000mg"],
    phoneticAliases: [
      "metformin",
      "glycomet",
      "glyco met",
      "glucophage",
      "okamet",
      "met formin",
      "met for min",
      "metphormin",
      "sugar gulika",
      "shugar gulika",
      "ഷുഗർ ഗുളിക",
      "പ്രമേഹ ഗുളിക",
      "മെറ്റ്ഫോർമിൻ",
      "മെറ്റ്ഫോമിൻ",
      "ഗ്ലൈക്കോമെറ്റ്",
      "ഗ്ലൈക്കൊമെറ്റ്",
    ],
  },
  {
    id: "glimepiride",
    genericName: "Glimepiride",
    malayalamName: "ഗ്ലിമെപിറൈഡ്",
    therapeuticClass: "Oral Antidiabetic (Sulfonylurea)",
    brandExamples: ["Amaryl", "Glimestar", "Glimisave"],
    commonDosages: ["1mg", "2mg", "4mg"],
    phoneticAliases: [
      "glimepiride",
      "amaryl",
      "amaril",
      "glimi",
      "glimepride",
      "glimestar",
      "glimisave",
      "ഗ്ലിമെപിറൈഡ്",
      "ഗ്ലിമിപ്രൈഡ്",
      "ഗ്ലിമിപിറൈഡ്",
      "അമറിൽ",
      "അമരിൽ",
    ],
  },
  {
    id: "losartan",
    genericName: "Losartan",
    malayalamName: "ലോസാർട്ടൻ",
    therapeuticClass: "Antihypertensive (ARB)",
    brandExamples: ["Losar", "Losakind", "Repace"],
    commonDosages: ["25mg", "50mg"],
    phoneticAliases: [
      "losartan",
      "losar",
      "lozar",
      "low sartan",
      "losakind",
      "repace",
      "ലോസാർട്ടൻ",
      "ലൊസാർട്ടൻ",
      "ലോസാർ",
      "ലൊസാർ",
    ],
  },
  {
    id: "atorvastatin",
    genericName: "Atorvastatin",
    malayalamName: "അറ്റോർവാസ്റ്റാറ്റിൻ",
    therapeuticClass: "Lipid-Lowering Statin",
    brandExamples: ["Atorva", "Lipitor", "Storvas"],
    commonDosages: ["10mg", "20mg", "40mg"],
    phoneticAliases: [
      "atorvastatin",
      "atorva",
      "lipitor",
      "storvas",
      "atorva statin",
      "cholesterol gulika",
      "അറ്റോർവാസ്റ്റാറ്റിൻ",
      "അറ്റൊർവാസ്റ്റാറ്റിൻ",
      "അറ്റോർവ",
    ],
  },
  {
    id: "insulin",
    genericName: "Insulin",
    malayalamName: "ഇൻസുലിൻ",
    therapeuticClass: "Injectable Antidiabetic",
    brandExamples: ["Human Mixtard", "Mixtard", "Actrapid", "Insugen"],
    commonDosages: ["8U", "10U", "12U", "16U", "20U"],
    phoneticAliases: [
      "insulin",
      "mixtard",
      "human mixtard",
      "actrapid",
      "insugen",
      "ഇൻസുലിൻ",
      "മിക്സ്റ്റാർഡ്",
    ],
  },
  {
    id: "paracetamol",
    genericName: "Paracetamol",
    malayalamName: "പാരസെറ്റമോൾ",
    therapeuticClass: "Analgesic / Antipyretic",
    brandExamples: ["Dolo", "Dolo 650", "Crocin", "Calpol"],
    commonDosages: ["500mg", "650mg"],
    phoneticAliases: [
      "paracetamol",
      "dolo",
      "dolo 650",
      "para",
      "crocin",
      "calpol",
      "para cetamol",
      "പാരസെറ്റമോൾ",
      "പാരസെറ്റമോൽ",
      "ഡോളോ",
    ],
  },
];

export const ANTIHYPERTENSIVE_GENERICS = new Set([
  "Telmisartan",
  "Amlodipine",
  "Losartan",
]);

export const SYMPTOM_LEXICON: SymptomLexiconEntry[] = [
  {
    id: "dizziness",
    englishLabel: "Dizziness",
    malayalamLabel: "തലകറക്കം",
    canonicalManglish: "thala karakkam",
    isRedFlag: false,
    malayalamAliases: [
      "തലകറക്കം",
      "തല കറക്കം",
      "തലചുറ്റൽ",
      "തല ചുറ്റൽ",
      "കണ്ണടിച്ചു പോകുന്നു",
      "ഡിസിനസ്",
      "വെർട്ടിഗോ",
    ],
    manglishAliases: [
      "thala karakkam",
      "thalakarakkam",
      "tala karakam",
      "talakarakam",
      "thala chuttal",
      "thalachuttal",
      "tala chutal",
      "kannaadichu pokunnu",
      "kannadichu pokunnu",
    ],
    englishAliases: ["dizziness", "dizzy", "giddiness", "vertigo"],
  },
  {
    id: "pedal_edema",
    englishLabel: "Pedal Edema",
    malayalamLabel: "കാലിൽ നീര്",
    canonicalManglish: "kaalil neeru",
    isRedFlag: false,
    malayalamAliases: [
      "കാലിൽ നീര്",
      "കാലിന് നീര്",
      "കാൽ നീര്",
      "പാദത്തിൽ നീര്",
      "നീരുവീക്കം",
      "കാലിൽ വീക്കം",
      "കാൽ വീക്കം",
      "നീര്",
      "എഡീമ",
      "ഇഡീമ",
      "വീക്കം",
      "സ്വെല്ലിംഗ്",
    ],
    manglishAliases: [
      "kaalil neeru",
      "kalil neeru",
      "kalil niru",
      "kaalil niru",
      "kaal neeru",
      "kaal veekkam",
      "kal veekam",
      "neeruveekkam",
      "neeru veekkam",
      "kaalil veekkam",
      "paadathil neeru",
      "neeru",
    ],
    englishAliases: [
      "pedal edema",
      "pedal oedema",
      "edema",
      "oedema",
      "leg swelling",
      "foot swelling",
      "swollen feet",
      "ankle swelling",
      "swelling",
    ],
  },
  {
    id: "chest_pain",
    englishLabel: "Chest Pain",
    malayalamLabel: "നെഞ്ചുവേദന",
    canonicalManglish: "nenju vedana",
    isRedFlag: true,
    malayalamAliases: [
      "നെഞ്ചുവേദന",
      "നെഞ്ച് വേദന",
      "നെഞ്ചു വേദന",
      "നെഞ്ചിൽ വേദന",
      "നെഞ്ചെരിച്ചിൽ",
      "ചെസ്റ്റ് പെയിൻ",
    ],
    manglishAliases: [
      "nenju vedana",
      "nenjuvedana",
      "nenjuvedhana",
      "nenju vedhana",
      "nenjil vedana",
      "nenju erichil",
      "nenjerichil",
      "chest vedana",
    ],
    englishAliases: [
      "chest pain",
      "chest tightness",
      "chest heaviness",
      "angina",
    ],
  },
  {
    id: "shortness_of_breath",
    englishLabel: "Shortness of Breath",
    malayalamLabel: "ശ്വാസംമുട്ടൽ",
    canonicalManglish: "shwasam muttal",
    isRedFlag: true,
    malayalamAliases: [
      "ശ്വാസംമുട്ടൽ",
      "ശ്വാസമുട്ടൽ",
      "ശ്വാസം മുട്ടൽ",
      "ശ്വാസ മുട്ടൽ",
      "കിതപ്പ്",
      "ഡിസ്പ്നിയ",
      "ബ്രെത്ത്ലെസ്നസ്",
    ],
    manglishAliases: [
      "shwasam muttal",
      "shwasammuttal",
      "swasam muttal",
      "swasammuttal",
      "shwasam mutal",
      "swasam mutal",
      "kithappu",
      "kitappu",
    ],
    englishAliases: [
      "shortness of breath",
      "breathlessness",
      "difficulty breathing",
      "dyspnea",
    ],
  },
  {
    id: "blurred_vision",
    englishLabel: "Blurred Vision",
    malayalamLabel: "കാഴ്ച മങ്ങൽ",
    canonicalManglish: "kazhcha mangal",
    isRedFlag: false,
    malayalamAliases: [
      "കാഴ്ച മങ്ങൽ",
      "കാഴ്ചമങ്ങൽ",
      "കണ്ണ് മങ്ങൽ",
      "കണ്ണിൽ മങ്ങൽ",
      "ബ്ലേർഡ് വിഷൻ",
    ],
    manglishAliases: [
      "kazhcha mangal",
      "kazhchamangal",
      "kacha mangal",
      "kachamangal",
      "kannu mangal",
      "kazhcha kuravu",
    ],
    englishAliases: ["blurred vision", "blurry vision", "vision blur"],
  },
  {
    id: "severe_fatigue",
    englishLabel: "Severe Fatigue",
    malayalamLabel: "ക്ഷീണം",
    canonicalManglish: "ksheenam",
    isRedFlag: false,
    malayalamAliases: ["ക്ഷീണം", "വലിയ ക്ഷീണം", "തളർച്ച", "ഫാറ്റിഗ്"],
    manglishAliases: [
      "ksheenam",
      "sheenam",
      "valiya ksheenam",
      "athiksheenam",
      "thalarcca",
      "thalarcha",
      "talarcca",
    ],
    englishAliases: [
      "severe fatigue",
      "fatigue",
      "extreme weakness",
      "exhaustion",
    ],
  },
  {
    id: "numbness_tingling",
    englishLabel: "Numbness / Tingling",
    malayalamLabel: "തരിപ്പ് / മരവിപ്പ്",
    canonicalManglish: "kaal tharippu",
    isRedFlag: false,
    malayalamAliases: [
      "കാൽ തരിപ്പ്",
      "കാലിൽ തരിപ്പ്",
      "തരിപ്പ്",
      "മരവിപ്പ്",
      "കാൽ മരവിപ്പ്",
    ],
    manglishAliases: [
      "kaal tharippu",
      "kal tharippu",
      "kal tarippu",
      "tharippu",
      "tarippu",
      "maravippu",
      "kaal maravippu",
    ],
    englishAliases: [
      "numbness",
      "tingling",
      "foot numbness",
      "neuropathy",
      "pins and needles",
    ],
  },
];

const MANGLISH_CLINICAL_DICTIONARY_TERMS = [
  "ArogyaVani",
  "RBS",
  "FBS",
  "SpO2",
  "mmHg",
  "mg/dL",
  "alla",
  "venda",
  "maatti",
  "gulika",
  "sugar gulika",
  "BP gulika",
  "marunnu",
  "kazhikkunnilla",
  "kazhikkunnundu",
  "nirthi",
  "mudangi",
  "theernnu",
  "theernnupoyi",
  "kazhinju",
  "stock illa",
  "marannu",
  "idakkidakku",
  "oru divasam",
  "randu divasam",
  "moonu divasam",
  "naalu divasam",
  "anju divasam",
  "oru azhcha",
  "thala karakkam",
  "thala chuttal",
  "kaalil neeru",
  "kaal veekkam",
  "neeruveekkam",
  "nenju vedana",
  "nenju erichil",
  "shwasam muttal",
  "kithappu",
  "kazhcha mangal",
  "kannu mangal",
  "ksheenam",
  "thalarcha",
  "kaal tharippu",
  "maravippu",
] as const;

/**
 * Builds a deduplicated flat array of Kerala PHC drugs, brand aliases,
 * colloquial Manglish clinical/symptom vocabulary, and Ward 7 patient names.
 */
export function buildWisprDictionaryContext(
  households: readonly HouseholdMember[] = WARD_7_HOUSEHOLDS,
): string[] {
  const terms = new Set<string>();

  for (const med of KERALA_PHC_FORMULARY) {
    terms.add(med.genericName);
    for (const brand of med.brandExamples) {
      terms.add(brand);
    }
  }

  for (const clinicalTerm of MANGLISH_CLINICAL_DICTIONARY_TERMS) {
    terms.add(clinicalTerm);
  }

  for (const symptom of SYMPTOM_LEXICON) {
    terms.add(symptom.canonicalManglish);
    terms.add(symptom.malayalamLabel);
  }

  for (const member of households) {
    terms.add(member.name);
    terms.add(member.malayalamName);
  }

  return Array.from(terms);
}

/**
 * Formats the Wispr dictionary terms as a clean newline-delimited list ready for
 * 1-click clipboard paste into Wispr Flow's Personal Dictionary tab.
 */
export function formatWisprPersonalDictionaryText(
  households: readonly HouseholdMember[] = WARD_7_HOUSEHOLDS,
): string {
  return buildWisprDictionaryContext(households).join("\n");
}
