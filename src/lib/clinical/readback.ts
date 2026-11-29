import {
  KERALA_PHC_FORMULARY,
  SYMPTOM_LEXICON,
} from "@/lib/clinical/formulary";
import {
  evaluateClinicalTriage,
  validatePhysiologicalBounds,
} from "@/lib/clinical/guardrails";
import type {
  GuardrailIssue,
  HouseholdMember,
  MedicationMention,
  ParsedClinicalVisit,
  TriageResult,
  VisitRecord,
} from "@/types/clinical";

export interface ReadbackOptions {
  member?: HouseholdMember;
  guardrailIssues?: GuardrailIssue[];
  triage?: TriageResult;
}

export interface BilingualReadbackOutput {
  englishText: string;
  malayalamScriptText: string;
  malayalamPhoneticFallbackText: string;
  hasBlockingGuardrail: boolean;
}

export interface ClinicalReadbackOutput extends BilingualReadbackOutput {
  malayalamText: string;
  bilingualText: string;
}

const DRUG_MALAYALAM_MAP = new Map<string, string>(
  KERALA_PHC_FORMULARY.map((m) => [m.genericName, m.malayalamName]),
);
DRUG_MALAYALAM_MAP.set("Antihypertensive (BP Tablet)", "ബിപി");

const SYMPTOM_MANGLISH_MAP = new Map<string, string>(
  SYMPTOM_LEXICON.map((s) => [s.id, s.canonicalManglish]),
);

function formatSpokenDosageEnglish(dosage?: string): string {
  if (!dosage) return "";
  return dosage
    .replace(/(\d+(?:\.\d+)?)\s*mg$/i, "$1 milligram")
    .replace(/(\d+(?:\.\d+)?)\s*mcg$/i, "$1 microgram")
    .replace(/(\d+(?:\.\d+)?)\s*u$/i, "$1 units");
}

function formatSpokenDosageMalayalam(dosage?: string): string {
  if (!dosage) return "";
  return dosage
    .replace(/(\d+(?:\.\d+)?)\s*mg$/i, "$1 മില്ലിഗ്രാം")
    .replace(/(\d+(?:\.\d+)?)\s*mcg$/i, "$1 മൈക്രോഗ്രാം")
    .replace(/(\d+(?:\.\d+)?)\s*u$/i, "$1 യൂണിറ്റ്");
}

function formatMedicationEnglish(m: MedicationMention): string {
  const dose = m.dosage ? ` ${formatSpokenDosageEnglish(m.dosage)}` : "";
  const days = m.daysStopped ? ` for ${m.daysStopped} days` : "";
  if (m.adherenceStatus === "stopped") {
    return `${m.matchedGenericName}${dose} stopped${days}`;
  }
  if (m.adherenceStatus === "out_of_stock") {
    return `${m.matchedGenericName}${dose} out of stock${days}`;
  }
  if (m.adherenceStatus === "missed_doses") {
    return `${m.matchedGenericName}${dose} missed doses`;
  }
  return `${m.matchedGenericName}${dose} taking regularly`;
}

function formatMedicationMalayalamScript(m: MedicationMention): string {
  const mlName =
    DRUG_MALAYALAM_MAP.get(m.matchedGenericName) ?? m.matchedGenericName;
  const dose = m.dosage ? ` ${formatSpokenDosageMalayalam(m.dosage)}` : "";
  const tabletWord = m.matchedGenericName === "Insulin" ? "" : " ഗുളിക";
  const days = m.daysStopped ? `${m.daysStopped} ദിവസമായി ` : "";

  if (m.adherenceStatus === "stopped") {
    return `${mlName}${dose}${tabletWord} ${days}കഴിക്കുന്നില്ല`;
  }
  if (m.adherenceStatus === "out_of_stock") {
    return `${mlName}${dose}${tabletWord} ${days}തീർന്നുപോയി`;
  }
  if (m.adherenceStatus === "missed_doses") {
    return `${mlName}${dose}${tabletWord} ഇടയ്ക്കിടെ മുടങ്ങിയിട്ടുണ്ട്`;
  }
  return `${mlName}${dose}${tabletWord} കൃത്യമായി കഴിക്കുന്നുണ്ട്`;
}

function formatMedicationManglishFallback(m: MedicationMention): string {
  const name =
    m.matchedGenericName === "Antihypertensive (BP Tablet)"
      ? "B P"
      : m.matchedGenericName;
  const dose = m.dosage ? ` ${formatSpokenDosageEnglish(m.dosage)}` : "";
  const tabletWord = m.matchedGenericName === "Insulin" ? "" : " gulika";
  const days = m.daysStopped ? `${m.daysStopped} divasamaayi ` : "";

  if (m.adherenceStatus === "stopped") {
    return `${name}${dose}${tabletWord} ${days}kazhikkunnilla`;
  }
  if (m.adherenceStatus === "out_of_stock") {
    return `${name}${dose}${tabletWord} ${days}theernnupoyi`;
  }
  if (m.adherenceStatus === "missed_doses") {
    return `${name}${dose}${tabletWord} idakkide mudangunnundu`;
  }
  return `${name}${dose}${tabletWord} krithyamaayi kazhikkunnundu`;
}

/**
 * Generates natural bilingual (Indian-English + Malayalam Unicode + phonetic Manglish
 * fallback) clinical readback strings tailored for an Indian female nurse voice.
 */
export function generateBilingualReadback(
  visit: ParsedClinicalVisit | VisitRecord,
  patient?: HouseholdMember,
  overrides: Omit<ReadbackOptions, "member"> = {},
): BilingualReadbackOutput {
  const guardrailIssues =
    overrides.guardrailIssues ??
    ("guardrailIssues" in visit
      ? visit.guardrailIssues
      : validatePhysiologicalBounds(visit));

  const blockingIssues = guardrailIssues.filter(
    (issue) => issue.severity === "block_save",
  );

  if (blockingIssues.length > 0) {
    const mlPrompts = blockingIssues.map((i) => i.promptMalayalam).join(" ");
    const enPrompts = blockingIssues.map((i) => i.reasonEnglish).join(" ");
    const invalidFields = blockingIssues
      .map((i) => `${i.field} ${i.invalidValue}`)
      .join(", ");

    return {
      englishText: `Safety alert: ${enPrompts}`,
      malayalamScriptText: `ശ്രദ്ധിക്കുക: ${mlPrompts}`,
      malayalamPhoneticFallbackText: `Shradhikkuka: ${invalidFields} shariyalla. Dayavaayi alavu veendum parayuka.`,
      hasBlockingGuardrail: true,
    };
  }

  const triage =
    overrides.triage ??
    ("triage" in visit ? visit.triage : evaluateClinicalTriage(visit));

  const enParts: string[] = [];
  const mlParts: string[] = [];
  const manglishParts: string[] = [];

  if (patient) {
    enParts.push(`Patient ${patient.name}, House ${patient.houseNumber}.`);
    mlParts.push(`വീട് ${patient.houseNumber}, ${patient.malayalamName}.`);
    manglishParts.push(`Veedu ${patient.houseNumber}, ${patient.name}.`);
  }

  // 1. Blood Pressure
  if (visit.systolicBp && visit.diastolicBp) {
    const sys = visit.systolicBp.value;
    const dia = visit.diastolicBp.value;
    const isHigh = sys >= 140 || dia >= 90;
    const isLow = sys < 90 || dia < 60;

    const statusEn = isHigh ? ", high" : isLow ? ", low" : "";
    const statusMl = isHigh ? ", കൂടുതലാണ്" : isLow ? ", കുറവാണ്" : "";
    const statusManglish = isHigh
      ? ", kooduthalaanu"
      : isLow
        ? ", kuravaanu"
        : "";

    if (visit.systolicBp.previousStruckOutValue !== undefined) {
      const prev = visit.systolicBp.previousStruckOutValue;
      enParts.push(
        `Blood pressure corrected from ${prev} to ${sys} over ${dia}${statusEn}.`,
      );
      mlParts.push(
        `ബിപി ${prev}-ൽ നിന്ന് തിരുത്തി ${sys} ബൈ ${dia}${statusMl}.`,
      );
      manglishParts.push(
        `B P ${prev} il ninnu thiruthi ${sys} by ${dia}${statusManglish}.`,
      );
    } else {
      enParts.push(`Blood pressure ${sys} over ${dia}${statusEn}.`);
      mlParts.push(`ബിപി ${sys} ബൈ ${dia}${statusMl}.`);
      manglishParts.push(`B P ${sys} by ${dia}${statusManglish}.`);
    }
  } else if (visit.systolicBp) {
    const sys = visit.systolicBp.value;
    enParts.push(`Systolic blood pressure ${sys}.`);
    mlParts.push(`ബിപി ${sys}.`);
    manglishParts.push(`B P ${sys}.`);
  }

  // 2. Blood Sugar
  if (visit.bloodSugarMgDl) {
    const sugarVal = visit.bloodSugarMgDl.value;
    const isFbs = visit.bloodSugarType === "FBS";
    const enLabel = isFbs ? "Fasting blood sugar" : "Random blood sugar";
    const mlLabel = isFbs ? "ഫാസ്റ്റിംഗ് ഷുഗർ" : "ഷുഗർ";
    const manglishLabel = isFbs ? "Fasting sugar" : "Sugar";

    if (visit.bloodSugarMgDl.previousStruckOutValue !== undefined) {
      const prev = visit.bloodSugarMgDl.previousStruckOutValue;
      enParts.push(`${enLabel} corrected from ${prev} to ${sugarVal}.`);
      mlParts.push(`${mlLabel} ${prev}-ൽ നിന്ന് തിരുത്തി ${sugarVal}.`);
      manglishParts.push(
        `${manglishLabel} ${prev} il ninnu thiruthi ${sugarVal}.`,
      );
    } else {
      enParts.push(`${enLabel} ${sugarVal}.`);
      mlParts.push(`${mlLabel} ${sugarVal}.`);
      manglishParts.push(`${manglishLabel} ${sugarVal}.`);
    }
  }

  // 3. Pulse & SpO2
  if (visit.pulseBpm) {
    enParts.push(`Pulse ${visit.pulseBpm.value} beats per minute.`);
    mlParts.push(`പൾസ് ${visit.pulseBpm.value}.`);
    manglishParts.push(`Pulse ${visit.pulseBpm.value}.`);
  }

  if (visit.spo2Percent) {
    enParts.push(`Oxygen saturation ${visit.spo2Percent.value} percent.`);
    mlParts.push(`ഓക്സിജൻ ${visit.spo2Percent.value} ശതമാനം.`);
    manglishParts.push(`Oxygen ${visit.spo2Percent.value} shathamaanam.`);
  }

  // 4. Medications
  if (visit.medications.length > 0) {
    for (const m of visit.medications) {
      enParts.push(`${formatMedicationEnglish(m)}.`);
      mlParts.push(`${formatMedicationMalayalamScript(m)}.`);
      manglishParts.push(`${formatMedicationManglishFallback(m)}.`);
    }
  }

  // 5. Symptoms
  if (visit.symptoms.length > 0) {
    const symEn = visit.symptoms.map((s) => s.englishLabel).join(", ");
    const symMl = visit.symptoms.map((s) => s.malayalamLabel).join(", ");
    const symManglish = visit.symptoms
      .map((s) => SYMPTOM_MANGLISH_MAP.get(s.id) ?? s.englishLabel)
      .join(", ");

    enParts.push(
      `${visit.symptoms.length === 1 ? "Symptom" : "Symptoms"}: ${symEn}.`,
    );
    mlParts.push(`${symMl} ഉണ്ട്.`);
    manglishParts.push(`${symManglish} undu.`);
  }

  // 6. Triage Action Summary
  if (triage.level === "urgent_phc_referral") {
    enParts.push("Urgent P H C doctor referral recommended.");
    mlParts.push("ഉടൻ പി.എച്ച്.സി ഡോക്ടറെ കാണിക്കണം.");
    manglishParts.push("Udan P H C doctore kaanikkanam.");
  } else if (triage.level === "high_risk_followup") {
    enParts.push(
      "High-risk follow-up with P H C doctor within 48 hours recommended.",
    );
    mlParts.push("48 മണിക്കൂറിനുള്ളിൽ പി.എച്ച്.സി ഡോക്ടറെ കാണിക്കണം.");
    manglishParts.push("48 manikkoorinullil P H C doctore kaanikkanam.");
  } else if (triage.level === "refill_needed") {
    enParts.push("Medication refill from P H C pharmacy needed.");
    mlParts.push("പി.എച്ച്.സിയിൽ നിന്ന് മരുന്ന് വാങ്ങണം.");
    manglishParts.push("P H C yil ninnu marunnu vaanganam.");
  } else {
    enParts.push("Vitals stable. Continue routine care.");
    mlParts.push("നില തൃപ്തികരമാണ്. നിലവിലെ മരുന്നുകൾ തുടരുക.");
    manglishParts.push("Nila thripthikaram aanu. Marunnukal thudaruka.");
  }

  return {
    englishText: enParts.join(" "),
    malayalamScriptText: mlParts.join(" "),
    malayalamPhoneticFallbackText: manglishParts.join(" "),
    hasBlockingGuardrail: false,
  };
}

/**
 * Backward-compatible clinical readback builder returning both `malayalamText`
 * and the full 3-string bilingual structure.
 */
export function buildClinicalReadback(
  visit: ParsedClinicalVisit | VisitRecord,
  options: ReadbackOptions = {},
): ClinicalReadbackOutput {
  const generated = generateBilingualReadback(visit, options.member, {
    guardrailIssues: options.guardrailIssues,
    triage: options.triage,
  });

  return {
    ...generated,
    malayalamText: generated.malayalamScriptText,
    bilingualText: `${generated.englishText} ${generated.malayalamScriptText}`,
  };
}
