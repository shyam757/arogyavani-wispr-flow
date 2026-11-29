import type {
  GuardrailIssue,
  ParsedClinicalVisit,
  TriageResult,
  VisitRecord,
} from "@/types/clinical";

export const PHYSIOLOGICAL_BOUNDS = {
  systolicBp: { min: 60, max: 260, unit: "mmHg" },
  diastolicBp: { min: 40, max: 160, unit: "mmHg" },
  bloodSugarMgDl: { min: 30, max: 600, unit: "mg/dL" },
  spo2Percent: { min: 50, max: 100, unit: "%" },
  pulseBpm: { min: 30, max: 220, unit: "bpm" },
} as const;

type EvaluableVisit = Pick<
  ParsedClinicalVisit | VisitRecord,
  | "systolicBp"
  | "diastolicBp"
  | "bloodSugarMgDl"
  | "bloodSugarType"
  | "pulseBpm"
  | "spo2Percent"
  | "medications"
  | "symptoms"
>;

/**
 * Validates extracted clinical vitals against hard physiological bounds
 * to catch speech-to-text number drops (e.g., "sugar 24" instead of "240",
 * or "BP 16/90" instead of "160/90") before a visit can be saved.
 */
export function validatePhysiologicalBounds(
  parsedVisit: EvaluableVisit,
): GuardrailIssue[] {
  const issues: GuardrailIssue[] = [];

  const sys = parsedVisit.systolicBp?.value ?? null;
  const dia = parsedVisit.diastolicBp?.value ?? null;

  if (sys !== null) {
    const { min, max } = PHYSIOLOGICAL_BOUNDS.systolicBp;
    if (sys < min || sys > max) {
      issues.push({
        field: "systolicBp",
        invalidValue: sys,
        reasonEnglish: `Systolic BP ${sys} mmHg is outside physiological bounds (${min}–${max} mmHg). Speech-to-text may have dropped or added a digit (e.g., "${sys}0"). Please confirm and repeat.`,
        promptMalayalam: `സിസ്റ്റോളിക് ബിപി ${sys} എന്ന് കേട്ടു. ഇത് ശരിയായ അളവല്ല (${min}–${max} mmHg). ദയവായി ബിപി അളവ് വീണ്ടും പറയുക.`,
        severity: "block_save",
      });
    }
  }

  if (dia !== null) {
    const { min, max } = PHYSIOLOGICAL_BOUNDS.diastolicBp;
    if (dia < min || dia > max) {
      issues.push({
        field: "diastolicBp",
        invalidValue: dia,
        reasonEnglish: `Diastolic BP ${dia} mmHg is outside physiological bounds (${min}–${max} mmHg). Please verify and repeat the blood pressure reading.`,
        promptMalayalam: `ഡയസ്റ്റോളിക് ബിപി ${dia} എന്ന് കേട്ടു. ഇത് ശരിയായ അളവല്ല (${min}–${max} mmHg). ദയവായി ബിപി അളവ് വീണ്ടും പറയുക.`,
        severity: "block_save",
      });
    }
  }

  if (
    sys !== null &&
    dia !== null &&
    sys >= PHYSIOLOGICAL_BOUNDS.systolicBp.min &&
    sys <= PHYSIOLOGICAL_BOUNDS.systolicBp.max &&
    dia >= PHYSIOLOGICAL_BOUNDS.diastolicBp.min &&
    dia <= PHYSIOLOGICAL_BOUNDS.diastolicBp.max &&
    sys <= dia
  ) {
    issues.push({
      field: "bpRelation",
      invalidValue: `${sys}/${dia}`,
      reasonEnglish: `Systolic BP (${sys} mmHg) must be strictly greater than Diastolic BP (${dia} mmHg). Please re-check and repeat the BP reading.`,
      promptMalayalam: `സിസ്റ്റോളിക് ബിപി (${sys}) ഡയസ്റ്റോളിക് ബിപിയേക്കാൾ (${dia}) കൂടുതലായിരിക്കണം. ദയവായി ബിപി വീണ്ടും പറയുക.`,
      severity: "block_save",
    });
  }

  const sugar = parsedVisit.bloodSugarMgDl?.value ?? null;
  if (sugar !== null) {
    const { min, max } = PHYSIOLOGICAL_BOUNDS.bloodSugarMgDl;
    if (sugar < min || sugar > max) {
      issues.push({
        field: "bloodSugarMgDl",
        invalidValue: sugar,
        reasonEnglish: `Blood Sugar (${parsedVisit.bloodSugarType}) ${sugar} mg/dL is outside physiological bounds (${min}–${max} mg/dL). Speech-to-text likely dropped or misheard a digit (e.g., "${sugar}0"). Say "Correction: sugar ..." to fix.`,
        promptMalayalam: `ഷുഗർ ${sugar} mg/dL എന്ന് രേഖപ്പെടുത്തിയിരിക്കുന്നു. ഇത് സാധ്യമായ അളവല്ല (${min}–${max}). ദയവായി ഷുഗർ അളവ് തിരുത്തി പറയുക.`,
        severity: "block_save",
      });
    }
  }

  const spo2 = parsedVisit.spo2Percent?.value ?? null;
  if (spo2 !== null) {
    const { min, max } = PHYSIOLOGICAL_BOUNDS.spo2Percent;
    if (spo2 < min || spo2 > max) {
      issues.push({
        field: "spo2Percent",
        invalidValue: spo2,
        reasonEnglish: `SpO2 ${spo2}% is outside physiological bounds (${min}–${max}%). Please verify pulse oximeter placement and repeat.`,
        promptMalayalam: `ഓക്സിജൻ അളവ് (SpO2) ${spo2}% ശരിയായ പരിധിയിലല്ല (${min}–${max}%). ദയവായി വീണ്ടും പരിശോധിച്ച് പറയുക.`,
        severity: "block_save",
      });
    }
  }

  const pulse = parsedVisit.pulseBpm?.value ?? null;
  if (pulse !== null) {
    const { min, max } = PHYSIOLOGICAL_BOUNDS.pulseBpm;
    if (pulse < min || pulse > max) {
      issues.push({
        field: "pulseBpm",
        invalidValue: pulse,
        reasonEnglish: `Pulse ${pulse} bpm is outside physiological bounds (${min}–${max} bpm). Please verify and repeat the pulse rate.`,
        promptMalayalam: `പൾസ് ${pulse} bpm ശരിയായ പരിധിയിലല്ല (${min}–${max} bpm). ദയവായി പൾസ് അളവ് വീണ്ടും പറയുക.`,
        severity: "block_save",
      });
    }
  }

  return issues;
}

function isWithinBounds(
  value: number | null,
  bounds: { min: number; max: number },
): value is number {
  return value !== null && value >= bounds.min && value <= bounds.max;
}

/**
 * Evaluates WHO HEARTS / India NPCDCS clinical triage level from extracted
 * doorstep vitals, medication adherence, and red-flag symptoms.
 */
export function evaluateClinicalTriage(
  parsedVisit: EvaluableVisit,
): TriageResult {
  const urgentReasons: string[] = [];
  const highRiskReasons: string[] = [];
  const refillReasons: string[] = [];

  const sys = parsedVisit.systolicBp?.value ?? null;
  const dia = parsedVisit.diastolicBp?.value ?? null;
  const sugar = parsedVisit.bloodSugarMgDl?.value ?? null;
  const sugarType = parsedVisit.bloodSugarType;
  const spo2 = parsedVisit.spo2Percent?.value ?? null;
  const pulse = parsedVisit.pulseBpm?.value ?? null;

  // 1. Red-flag symptoms (Chest Pain, Shortness of Breath)
  const redFlagSymptoms = parsedVisit.symptoms.filter((s) => s.isRedFlag);
  for (const rf of redFlagSymptoms) {
    urgentReasons.push(
      `Red-flag symptom reported: ${rf.englishLabel} (${rf.malayalamLabel})`,
    );
  }

  // 2. Blood Pressure WHO / NPCDCS thresholds
  const validSys = isWithinBounds(sys, PHYSIOLOGICAL_BOUNDS.systolicBp);
  const validDia = isWithinBounds(dia, PHYSIOLOGICAL_BOUNDS.diastolicBp);

  if ((validSys && sys >= 180) || (validDia && dia >= 110)) {
    urgentReasons.push(
      `Hypertensive crisis range BP (${sys ?? "?"}/${dia ?? "?"} mmHg ≥ 180/110 mmHg)`,
    );
  } else if ((validSys && sys >= 140) || (validDia && dia >= 90)) {
    const stageLabel =
      (validSys && sys >= 160) || (validDia && dia >= 100)
        ? "Stage 2 uncontrolled hypertension"
        : "Uncontrolled hypertension";
    highRiskReasons.push(
      `${stageLabel} (${sys ?? "?"}/${dia ?? "?"} mmHg ≥ 140/90 mmHg)`,
    );
  }

  // 3. Blood Sugar WHO / NPCDCS thresholds
  if (isWithinBounds(sugar, PHYSIOLOGICAL_BOUNDS.bloodSugarMgDl)) {
    if (sugar < 70) {
      urgentReasons.push(
        `Hypoglycemia alert: ${sugarType} ${sugar} mg/dL (< 70 mg/dL)`,
      );
    } else if (
      (sugarType === "RBS" && sugar >= 300) ||
      (sugarType === "FBS" && sugar >= 250)
    ) {
      urgentReasons.push(
        `Severe hyperglycemia: ${sugarType} ${sugar} mg/dL`,
      );
    } else if (
      (sugarType === "RBS" && sugar >= 200) ||
      (sugarType === "FBS" && sugar >= 126)
    ) {
      highRiskReasons.push(
        `Elevated blood glucose: ${sugarType} ${sugar} mg/dL`,
      );
    }
  }

  // 4. SpO2 & Pulse thresholds (critical for palliative & elderly home care)
  if (isWithinBounds(spo2, PHYSIOLOGICAL_BOUNDS.spo2Percent)) {
    if (spo2 < 92) {
      urgentReasons.push(`Hypoxia alert: SpO2 ${spo2}% (< 92%)`);
    } else if (spo2 <= 94) {
      highRiskReasons.push(`Borderline oxygen saturation: SpO2 ${spo2}%`);
    }
  }

  if (isWithinBounds(pulse, PHYSIOLOGICAL_BOUNDS.pulseBpm)) {
    if (pulse >= 130 || pulse < 45) {
      urgentReasons.push(`Critical pulse rate: ${pulse} bpm`);
    } else if (pulse >= 105 || pulse < 50) {
      highRiskReasons.push(`Abnormal pulse rate: ${pulse} bpm`);
    }
  }

  // 5. Non-red-flag warning symptoms (Dizziness, Pedal Edema, Blurred Vision, Severe Fatigue):
  //    Only escalate to 48h High-Risk Follow-Up when clinically warranted:
  //    - 2+ concurrent warning symptoms together, OR
  //    - Specific end-organ fluid/vision signs (Pedal Edema, Blurred Vision), OR
  //    - Isolated Dizziness/Fatigue accompanied by borderline/abnormal vitals or medication issues.
  const nonRedFlagSymptoms = parsedVisit.symptoms.filter((s) => !s.isRedFlag);
  const hasBorderlineVitalOrMedRisk =
    highRiskReasons.length > 0 ||
    (validSys && (sys >= 135 || sys < 95)) ||
    (validDia && dia >= 88) ||
    (isWithinBounds(sugar, PHYSIOLOGICAL_BOUNDS.bloodSugarMgDl) &&
      ((sugarType === "RBS" && sugar >= 180) ||
        (sugarType === "FBS" && sugar >= 120) ||
        sugar < 80)) ||
    (isWithinBounds(spo2, PHYSIOLOGICAL_BOUNDS.spo2Percent) && spo2 <= 95) ||
    parsedVisit.medications.some((m) => m.adherenceStatus !== "regular");

  const hasOrganSign = nonRedFlagSymptoms.some(
    (s) => s.id === "pedal_edema" || s.id === "blurred_vision",
  );

  if (
    nonRedFlagSymptoms.length >= 2 ||
    hasOrganSign ||
    (nonRedFlagSymptoms.length === 1 && hasBorderlineVitalOrMedRisk)
  ) {
    for (const sym of nonRedFlagSymptoms) {
      highRiskReasons.push(
        `Warning symptom: ${sym.englishLabel} (${sym.malayalamLabel})`,
      );
    }
  }

  // 6. Medication adherence & stock issues
  for (const med of parsedVisit.medications) {
    const medLabel = `${med.matchedGenericName}${med.dosage ? ` ${med.dosage}` : ""}`;
    if (med.adherenceStatus === "out_of_stock") {
      refillReasons.push(
        `${medLabel} out of stock${med.daysStopped ? ` (${med.daysStopped} days)` : ""}`,
      );
      if (med.daysStopped !== undefined && med.daysStopped >= 3) {
        highRiskReasons.push(
          `${medLabel} interrupted for ${med.daysStopped} days due to stockout`,
        );
      }
    } else if (med.adherenceStatus === "stopped") {
      const daysText = med.daysStopped ? ` for ${med.daysStopped} days` : "";
      highRiskReasons.push(`Patient stopped taking ${medLabel}${daysText}`);
    } else if (med.adherenceStatus === "missed_doses") {
      refillReasons.push(`Irregular / missed doses of ${medLabel}`);
    }
  }

  // 7. Compounded decompensation check: Stage 2 uncontrolled hypertension (>= 160/100)
  //    combined with stopped antihypertensive/NCD therapy AND end-organ fluid/vision signs
  //    (Pedal Edema / Blurred Vision) or multiple concurrent warning symptoms requires urgent PHC review.
  const isStage2Bp = (validSys && sys >= 160) || (validDia && dia >= 100);
  const hasStoppedMedication = parsedVisit.medications.some(
    (m) => m.adherenceStatus === "stopped",
  );
  if (
    isStage2Bp &&
    hasStoppedMedication &&
    (hasOrganSign || nonRedFlagSymptoms.length >= 2)
  ) {
    urgentReasons.push(
      `Stage 2 BP (${sys ?? "?"}/${dia ?? "?"} mmHg) with stopped medication and symptomatic decompensation`,
    );
  }

  // Priority 1: Urgent PHC Referral
  if (urgentReasons.length > 0) {
    return {
      level: "urgent_phc_referral",
      title: "Urgent PHC Referral Today",
      reasons: [...urgentReasons, ...highRiskReasons, ...refillReasons],
      recommendedActionMalayalam:
        "അടിയന്തര ശ്രദ്ധ ആവശ്യമാണ്: രോഗിയെ ഉടൻ തന്നെ അടുത്തുള്ള കുടുംബാരോഗ്യ കേന്ദ്രത്തിലേക്ക് (PHC/FHC) അല്ലെങ്കിൽ ഡോക്ടറുടെ അടുത്തേക്ക് റഫർ ചെയ്യുക.",
      recommendedActionEnglish:
        "Immediate referral to Family Health Centre (PHC) Medical Officer today; arrange transport/tele-consult and alert PHC staff.",
    };
  }

  // Priority 2: High-Risk Follow-up
  if (highRiskReasons.length > 0) {
    return {
      level: "high_risk_followup",
      title: "High-Risk NCD Follow-Up (24–48h)",
      reasons: [...highRiskReasons, ...refillReasons],
      recommendedActionMalayalam:
        "ഉയർന്ന അപകടസാധ്യത: 48 മണിക്കൂറിനുള്ളിൽ PHC ഡോക്ടറുടെ പരിശോധന ഉറപ്പാക്കുക; മരുന്ന് കൃത്യമായി കഴിക്കാൻ നിർദ്ദേശിക്കുക.",
      recommendedActionEnglish:
        "Schedule PHC Medical Officer review within 24–48 hours, reinforce medication adherence, and repeat vitals check.",
    };
  }

  // Priority 3: Medication Refill / Adherence Support Needed
  if (refillReasons.length > 0) {
    return {
      level: "refill_needed",
      title: "PHC Medication Refill Needed",
      reasons: refillReasons,
      recommendedActionMalayalam:
        "മരുന്ന് റീഫിൽ ആവശ്യമാണ്: അടുത്ത PHC NCD ക്ലിനിക്കിൽ നിന്ന് മരുന്ന് വാങ്ങാൻ കുടുംബാംഗങ്ങളെ ഓർമ്മിപ്പിക്കുക.",
      recommendedActionEnglish:
        "Arrange NCD medication refill from PHC pharmacy and counsel patient on daily dose schedule.",
    };
  }

  // Priority 4: Routine Stable Visit
  return {
    level: "routine",
    title: "Stable — Continue Routine Care",
    reasons: ["Vitals within target NPCDCS control range and no red-flag symptoms"],
    recommendedActionMalayalam:
      "നില തൃപ്തികരമാണ്: നിലവിലെ മരുന്നുകളും ഭക്ഷണക്രമവും തുടരുക. അടുത്ത മാസത്തെ പതിവ് സന്ദർശനത്തിൽ വീണ്ടും പരിശോധിക്കാം.",
    recommendedActionEnglish:
      "Vitals stable. Continue prescribed PHC medications, low-salt/low-sugar diet, and routine monthly ASHA home visit.",
  };
}
