import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

function resolveTsFile(basePath) {
  for (const candidate of [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    path.join(basePath, "index.ts"),
  ]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return pathToFileURL(candidate).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const targetPath = path.join(projectRoot, "src", specifier.slice(2));
      const resolvedUrl = resolveTsFile(targetPath);
      if (resolvedUrl) {
        return nextResolve(resolvedUrl, context);
      }
    } else if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const targetPath = path.resolve(parentDir, specifier);
      const resolvedUrl = resolveTsFile(targetPath);
      if (resolvedUrl) {
        return nextResolve(resolvedUrl, context);
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith(".ts") || url.endsWith(".tsx")) {
      return nextLoad(url, { ...context, format: "module-typescript" });
    }
    return nextLoad(url, context);
  },
});

const {
  applyVoiceCorrectionPatch,
  detectWisprVoiceActionCommand,
  formatVoiceTranscriptForDisplay,
  normalizeSpokenNumbers,
  parseClinicalVisitTranscript,
} = await import("../src/lib/clinical/parser.ts");

const { evaluateClinicalTriage, validatePhysiologicalBounds } = await import(
  "../src/lib/clinical/guardrails.ts"
);

const { buildClinicalReadback, generateBilingualReadback } = await import(
  "../src/lib/clinical/readback.ts"
);

const { WARD_7_HOUSEHOLDS } = await import("../src/data/ward-households.ts");

const TOTAL_SCENARIOS = 14;
let passed = 0;

function runScenario(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS [${passed}/${TOTAL_SCENARIOS}]: ${name}`);
}

// Scenario 1: High-risk Manglish visit (vitals + phonetic drug alias + Manglish adherence + negated red flag)
runScenario("High-risk Manglish clinical visit extraction & NPCDCS triage", () => {
  const transcript =
    "House 112 Raghavan, BP 164 by 98, random sugar 242, pulse 88, SpO2 97, Thelma 40 kazhikkunnilla moonu divasamaayi, Metformin 500 regular aayi kazhikkunnundu, thala karakkam undu, nenju vedana illa";

  const parsed = parseClinicalVisitTranscript(transcript);

  assert.equal(parsed.detectedHouseQuery, "112");
  assert.equal(parsed.systolicBp?.value, 164);
  assert.equal(parsed.diastolicBp?.value, 98);
  assert.equal(parsed.bloodSugarMgDl?.value, 242);
  assert.equal(parsed.bloodSugarType, "RBS");
  assert.equal(parsed.pulseBpm?.value, 88);
  assert.equal(parsed.spo2Percent?.value, 97);

  const telmi = parsed.medications.find(
    (m) => m.matchedGenericName === "Telmisartan",
  );
  assert.ok(telmi, "Expected phonetic 'Thelma' to match Telmisartan");
  assert.equal(telmi.dosage, "40mg");
  assert.equal(telmi.adherenceStatus, "stopped");
  assert.equal(telmi.daysStopped, 3);

  const met = parsed.medications.find(
    (m) => m.matchedGenericName === "Metformin",
  );
  assert.ok(met, "Expected Metformin 500mg to be extracted");
  assert.equal(met.dosage, "500mg");
  assert.equal(met.adherenceStatus, "regular");

  assert.equal(parsed.symptoms.length, 1);
  assert.equal(parsed.symptoms[0].id, "dizziness");

  const guardrails = validatePhysiologicalBounds(parsed);
  assert.equal(guardrails.length, 0);

  const triage = evaluateClinicalTriage(parsed);
  assert.equal(triage.level, "high_risk_followup");

  // Red-flag escalation to urgent_phc_referral
  const redFlagVisit = parseClinicalVisitTranscript(
    "BP 184 over 112, nenju vedana and shwasam muttal",
  );
  assert.equal(evaluateClinicalTriage(redFlagVisit).level, "urgent_phc_referral");
});

// Scenario 2: Mid-sentence spoken self-corrections ("alla", "venda", "no sorry", "actually")
runScenario("Mid-sentence self-corrections preserving previousStruckOutValue and value", () => {
  const transcript =
    "BP 150 alla 164 by 98, fasting sugar 150 venda 112, pulse 96 alla 82";

  const parsed = parseClinicalVisitTranscript(transcript);

  assert.equal(parsed.systolicBp?.previousStruckOutValue, 150);
  assert.equal(parsed.systolicBp?.value, 164);
  assert.equal(parsed.diastolicBp?.value, 98);

  assert.equal(parsed.bloodSugarType, "FBS");
  assert.equal(parsed.bloodSugarMgDl?.previousStruckOutValue, 150);
  assert.equal(parsed.bloodSugarMgDl?.value, 112);

  assert.equal(parsed.pulseBpm?.previousStruckOutValue, 96);
  assert.equal(parsed.pulseBpm?.value, 82);

  const noSorrySugar = parseClinicalVisitTranscript("sugar 240 no sorry 142");
  assert.equal(noSorrySugar.bloodSugarMgDl?.previousStruckOutValue, 240);
  assert.equal(noSorrySugar.bloodSugarMgDl?.value, 142);

  const readback = buildClinicalReadback(parsed, {
    member: WARD_7_HOUSEHOLDS[0],
  });
  assert.equal(readback.hasBlockingGuardrail, false);
  assert.match(readback.englishText, /corrected from 150 to 164 over 98/i);
  assert.match(readback.malayalamText, /150-ൽ നിന്ന് തിരുത്തി 164 ബൈ 98/);
});

// Scenario 3: Impossible vital ("sugar 24" & "BP 16/90") physiological guardrail block
runScenario("Physiological safety guardrails blocking ASR dropped-digit vitals", () => {
  const impossibleVisit = parseClinicalVisitTranscript(
    "BP 138/86, random sugar 24, Amlong 5mg regular, kaalil neeru",
  );

  assert.equal(impossibleVisit.bloodSugarMgDl?.value, 24);
  const issues = validatePhysiologicalBounds(impossibleVisit);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].field, "bloodSugarMgDl");
  assert.equal(issues[0].invalidValue, 24);
  assert.equal(issues[0].severity, "block_save");

  const blockedReadback = buildClinicalReadback(impossibleVisit, {
    guardrailIssues: issues,
  });
  assert.equal(blockedReadback.hasBlockingGuardrail, true);

  const droppedBpIssues = validatePhysiologicalBounds(
    parseClinicalVisitTranscript("BP 16/90"),
  );
  assert.ok(
    droppedBpIssues.some(
      (i) => i.field === "systolicBp" && i.severity === "block_save",
    ),
  );

  const invertedBpIssues = validatePhysiologicalBounds(
    parseClinicalVisitTranscript("BP 85/95"),
  );
  assert.ok(
    invertedBpIssues.some(
      (i) => i.field === "bpRelation" && i.severity === "block_save",
    ),
  );
});

// Scenario 4: Voice patch ("Correction sugar 142") updating only corrected field
runScenario("Targeted voice correction patch preserving untouched vitals, meds & symptoms", () => {
  const initialVisit = parseClinicalVisitTranscript(
    "BP 138/86, random sugar 24, Amlong 5mg regular, kaalil neeru",
  );

  const patchedVisit = applyVoiceCorrectionPatch(
    initialVisit,
    "Correction: sugar 142",
  );

  assert.equal(patchedVisit.bloodSugarMgDl?.value, 142);
  assert.equal(patchedVisit.bloodSugarMgDl?.previousStruckOutValue, 24);
  assert.equal(patchedVisit.systolicBp?.value, 138);
  assert.equal(patchedVisit.diastolicBp?.value, 86);
  assert.equal(patchedVisit.medications.length, 1);
  assert.equal(patchedVisit.medications[0].matchedGenericName, "Amlodipine");
  assert.equal(patchedVisit.symptoms[0].id, "pedal_edema");
  assert.equal(validatePhysiologicalBounds(patchedVisit).length, 0);
});

// Scenario 5: Malayalam Unicode script input
runScenario("Malayalam Unicode script clinical parsing & triage", () => {
  const mlTranscript =
    "വീട് 121 മറിയാമ്മ, ബിപി 150 അല്ല 164 98, ഷുഗർ 242, പൾസ് 84, ഓക്സിജൻ 91, ടെൽമ 40 കഴിക്കുന്നില്ല മൂന്ന് ദിവസമായി, ശ്വാസംമുട്ടൽ തലകറക്കമുണ്ട്";

  const parsed = parseClinicalVisitTranscript(mlTranscript);

  assert.equal(parsed.detectedHouseQuery, "121");
  assert.equal(parsed.systolicBp?.previousStruckOutValue, 150);
  assert.equal(parsed.systolicBp?.value, 164);
  assert.equal(parsed.diastolicBp?.value, 98);
  assert.equal(parsed.bloodSugarMgDl?.value, 242);
  assert.equal(parsed.pulseBpm?.value, 84);
  assert.equal(parsed.spo2Percent?.value, 91);
  assert.equal(parsed.medications[0].matchedGenericName, "Telmisartan");
  assert.equal(parsed.medications[0].daysStopped, 3);
  assert.equal(evaluateClinicalTriage(parsed).level, "urgent_phc_referral");
});

// Scenario 6: Wispr Flow hands-free voice command detection
runScenario("Wispr Flow hands-free voice workflow command detection", () => {
  assert.deepEqual(detectWisprVoiceActionCommand("confirm and save"), {
    action: "SAVE_VISIT",
  });
  assert.deepEqual(detectWisprVoiceActionCommand("സേവ് ചെയ്യുക"), {
    action: "SAVE_VISIT",
  });
  assert.deepEqual(detectWisprVoiceActionCommand("read back"), {
    action: "READ_BACK",
  });
  assert.deepEqual(detectWisprVoiceActionCommand("next house"), {
    action: "NEXT_HOUSE",
  });
  assert.deepEqual(detectWisprVoiceActionCommand("house 112"), {
    action: "SELECT_HOUSE",
    query: "112",
  });
  assert.deepEqual(detectWisprVoiceActionCommand("വീട് 112 രാഘവൻ"), {
    action: "SELECT_HOUSE",
    query: "112 രാഘവൻ",
  });
  assert.equal(
    detectWisprVoiceActionCommand("change sugar to 142")?.action,
    "PATCH_VISIT",
  );
  assert.equal(
    detectWisprVoiceActionCommand(
      "House 112 Raghavan, BP 164 by 98, random sugar 242",
    ),
    null,
  );
});

// Scenario 7 (REGRESSION): Appending "sugar 142" & medication adherence override after existing text
runScenario('Appended last-mention-wins: "sugar 142" & "actually taking Telma regularly"', () => {
  const appendedSugar = parseClinicalVisitTranscript(
    "BP 164/98, random sugar 242. sugar 142",
  );
  assert.equal(appendedSugar.systolicBp?.value, 164);
  assert.equal(appendedSugar.diastolicBp?.value, 98);
  assert.equal(appendedSugar.bloodSugarMgDl?.value, 142);
  assert.equal(appendedSugar.bloodSugarMgDl?.previousStruckOutValue, 242);
  assert.equal(appendedSugar.bloodSugarType, "RBS");

  const appendedMedOverride = parseClinicalVisitTranscript(
    "Raghavan BP 164/98, random sugar 242, Telma 40 stopped. sugar is 142, actually taking Telma regularly",
  );
  assert.equal(appendedMedOverride.bloodSugarMgDl?.value, 142);
  assert.equal(appendedMedOverride.bloodSugarMgDl?.previousStruckOutValue, 242);
  const telma = appendedMedOverride.medications.find(
    (m) => m.matchedGenericName === "Telmisartan",
  );
  assert.ok(telma);
  assert.equal(telma.dosage, "40mg");
  assert.equal(telma.adherenceStatus, "regular");
  assert.equal(telma.daysStopped, undefined);
});

// Scenario 8 (REGRESSION): Appending "change BP to 128 over 82" after "BP 164/98" + separator normalization
runScenario('Appended BP override ("change BP to 128 over 82") & all BP separators', () => {
  const appendedBp = parseClinicalVisitTranscript(
    "BP 164/98, random sugar 180. change BP to 128 over 82",
  );
  assert.equal(appendedBp.systolicBp?.value, 128);
  assert.equal(appendedBp.systolicBp?.previousStruckOutValue, 164);
  assert.equal(appendedBp.diastolicBp?.value, 82);
  assert.equal(appendedBp.diastolicBp?.previousStruckOutValue, 98);
  assert.equal(appendedBp.bloodSugarMgDl?.value, 180);

  for (const sepVariant of [
    "164 over 98",
    "164 slash 98",
    "164 / 98",
    "bp 164 98",
    "ബിപി 164 98",
  ]) {
    const p = parseClinicalVisitTranscript(sepVariant);
    assert.equal(p.systolicBp?.value, 164, `Failed sys on "${sepVariant}"`);
    assert.equal(p.diastolicBp?.value, 98, `Failed dia on "${sepVariant}"`);
  }
});

// Scenario 9 (REGRESSION): Spoken English & Manglish word numbers + flexible word order
runScenario('Spoken word numbers ("one sixty four by ninety eight, sugar two forty two") & reverse word order', () => {
  const spoken = parseClinicalVisitTranscript(
    "BP one sixty four by ninety eight, sugar two forty two",
  );
  assert.equal(spoken.systolicBp?.value, 164);
  assert.equal(spoken.diastolicBp?.value, 98);
  assert.equal(spoken.bloodSugarMgDl?.value, 242);

  assert.match(normalizeSpokenNumbers("one hundred forty two"), /\b142\b/);
  assert.match(normalizeSpokenNumbers("two forty"), /\b240\b/);
  assert.match(normalizeSpokenNumbers("moonu divasamaayi"), /\b3 days\b/);
  assert.match(normalizeSpokenNumbers("randu"), /\b2\b/);
  assert.match(normalizeSpokenNumbers("anju"), /\b5\b/);

  // Flexible Manglish word order (number before keyword, adherence cue before drug)
  const reverseOrder = parseClinicalVisitTranscript(
    "242 aanu sugar, kazhikkunnilla Telma 40",
  );
  assert.equal(reverseOrder.bloodSugarMgDl?.value, 242);
  assert.equal(reverseOrder.medications[0]?.matchedGenericName, "Telmisartan");
  assert.equal(reverseOrder.medications[0]?.adherenceStatus, "stopped");

  const mgBeforeKeyword = parseClinicalVisitTranscript("186 mg sugar");
  assert.equal(mgBeforeKeyword.bloodSugarMgDl?.value, 186);
});

// Scenario 10 (REGRESSION): Chronological symptom negation / removal
runScenario('Chronological negation ("thala karakkam undu ... sorry no dizziness") removes symptom', () => {
  const negatedDizziness = parseClinicalVisitTranscript(
    "BP 138/84, thala karakkam undu ... sorry no dizziness",
  );
  assert.equal(
    negatedDizziness.symptoms.some((s) => s.id === "dizziness"),
    false,
    "Expected 'no dizziness' to remove earlier Dizziness match",
  );

  const selectiveNegation = parseClinicalVisitTranscript(
    "thala karakkam undu, kaalil neeru undu. sorry thala karakkam illa",
  );
  assert.deepEqual(
    selectiveNegation.symptoms.map((s) => s.id),
    ["pedal_edema"],
  );
});

// Scenario 11 (REAL WISPR FLOW MALAYALAM DICTATION REGRESSION):
// Exact mixed Malayalam-English Wispr Flow paste with compound Malayalam number words,
// "അല്ല," self-correction, SpO₂ Unicode subscript, Malayalam drug spellings, and fused symptoms.
runScenario("Real Wispr Flow Malayalam compound numbers, SpO₂ subscript & 'അല്ല' display cleanup", () => {
  const realWisprPaste = `സുകുമാരൻ, വാർഡ് നമ്പർ രണ്ട്. Blood pressure: നൂറ്റി മുപ്പത്തഞ്ച്. Blood glucose: തൊണ്ണൂറ്റി ഒമ്പത്. Pulse rate: നൂറ്റി ഇരുപത് അല്ല, തൊണ്ണൂറ്. SpO₂ saturation: തൊണ്ണൂറ്റി നാല്.

അംലോഡിപൈൻ 10 mg കഴിക്കുന്നത് നിർത്തി. ലൊസാർട്ടൻ 50 mg സ്റ്റോക്ക് തീർന്നു. നെഞ്ചുവേദനയുണ്ട്. പിന്നെ ശ്വാസമുട്ടലും.`;

  const displayFormatted = formatVoiceTranscriptForDisplay(realWisprPaste);

  // Malayalam number words must convert to clean digits AND "120 അല്ല, 90" must collapse to "90"
  assert.match(displayFormatted, /വാർഡ് നമ്പർ 2\./);
  assert.match(displayFormatted, /Blood pressure:\s*135\./);
  assert.match(displayFormatted, /Blood glucose:\s*99\./);
  assert.match(displayFormatted, /Pulse rate:\s*90\./);
  assert.doesNotMatch(displayFormatted, /120/);
  assert.doesNotMatch(displayFormatted, /അല്ല/);
  assert.match(displayFormatted, /SpO2 saturation:\s*94\./);

  const parsed = parseClinicalVisitTranscript(realWisprPaste);
  assert.equal(parsed.detectedHouseQuery, "124");
  assert.equal(parsed.systolicBp?.value, 135);
  assert.equal(parsed.bloodSugarMgDl?.value, 99);
  assert.equal(parsed.pulseBpm?.value, 90);
  assert.equal(parsed.spo2Percent?.value, 94);

  const amlo = parsed.medications.find(
    (m) => m.matchedGenericName === "Amlodipine",
  );
  assert.ok(amlo, "Expected അംലോഡിപൈൻ to match Amlodipine");
  assert.equal(amlo.dosage, "10mg");
  assert.equal(amlo.adherenceStatus, "stopped");

  const losar = parsed.medications.find(
    (m) => m.matchedGenericName === "Losartan",
  );
  assert.ok(losar, "Expected ലൊസാർട്ടൻ to match Losartan");
  assert.equal(losar.dosage, "50mg");
  assert.equal(losar.adherenceStatus, "out_of_stock");

  const symIds = parsed.symptoms.map((s) => s.id).sort();
  assert.deepEqual(symIds, ["chest_pain", "shortness_of_breath"]);
  assert.equal(evaluateClinicalTriage(parsed).level, "urgent_phc_referral");
});

// Scenario 12 (SCREENSHOT 2 REGRESSION):
// SpO2 സാച്ചുറേഷൻ, ഫൈവ് ഹൺഡ്രഡ് (transliterated English number), കാലിൽ നീരും ഉണ്ട് + standalone edema,
// multi-drug/Malayalam out-of-stock, and non-alarmist triage for isolated mild dizziness.
runScenario("SpO2 സാച്ചുറേഷൻ, transliterated numbers, കാലിൽ നീരും/edema, out-of-stock & calibrated triage", () => {
  const clip = `രാഘവൻ ചേട്ടൻ, വയസ്സ് 60, വാർഡ് നമ്പർ 4, ഹൗസ് നമ്പർ 113. ബ്ലഡ് പ്രഷർ 124/80, ബ്ലഡ് ഗ്ലൂക്കോസ് ഷുഗർ വൺ ഫോർട്ടി, പൾസ് റേറ്റ് 87, SpO2 സാച്ചുറേഷൻ 90 ശതമാനം. പിന്നെ, മെറ്റ്‌ഫോർമിൻ ഫൈവ് ഹൺഡ്രഡ്, അമലോഡിപിൻ 5 ഔട്ട് ഓഫ് സ്റ്റോക്ക് ആണ്. ടെൽമിസാർട്ടൻ 40 റെഗുലറായി കഴിക്കുന്നുണ്ട്. ചെറിയ തലകറക്കമുണ്ട്. പിന്നെ, കാലിൽ നീരും ഉണ്ട്.`;

  const display = formatVoiceTranscriptForDisplay(clip);
  assert.match(display, /140/);
  assert.match(display, /500/);

  const parsed = parseClinicalVisitTranscript(clip);
  assert.equal(parsed.detectedHouseQuery, "112"); // Matched Raghavan despite non-Ward-7 "113"
  assert.equal(parsed.systolicBp?.value, 124);
  assert.equal(parsed.diastolicBp?.value, 80);
  assert.equal(parsed.bloodSugarMgDl?.value, 140);
  assert.equal(parsed.pulseBpm?.value, 87);
  assert.equal(parsed.spo2Percent?.value, 90);

  const met = parsed.medications.find((m) => m.matchedGenericName === "Metformin");
  const amlo = parsed.medications.find((m) => m.matchedGenericName === "Amlodipine");
  const telma = parsed.medications.find((m) => m.matchedGenericName === "Telmisartan");

  assert.equal(met?.dosage, "500mg");
  assert.equal(met?.adherenceStatus, "out_of_stock");
  assert.equal(amlo?.dosage, "5mg");
  assert.equal(amlo?.adherenceStatus, "out_of_stock");
  assert.equal(telma?.dosage, "40mg");
  assert.equal(telma?.adherenceStatus, "regular");

  const symIds = parsed.symptoms.map((s) => s.id).sort();
  assert.deepEqual(symIds, ["dizziness", "pedal_edema"]);

  // Standalone English "edema" must also match pedal_edema
  const engEdema = parseClinicalVisitTranscript("BP 126/80, mild edema present");
  assert.equal(engEdema.symptoms[0]?.id, "pedal_edema");

  // Isolated mild dizziness with normal vitals & regular meds must stay "routine" (not 48h high-risk!)
  const mildDizzyStable = parseClinicalVisitTranscript(
    "BP 122/78, sugar 118, pulse 76, SpO2 98, Telma 40 regular, ചെറിയ തലകറക്കമുണ്ട്",
  );
  assert.equal(evaluateClinicalTriage(mildDizzyStable).level, "routine");
});

// Scenario 13 (COLLOQUIAL KERALA MANGLISH & WISPR HOMOPHONE NORMALIZATION):
runScenario("Colloquial Manglish ASR homophones ('baby 150 allah 164 by 98', 'shugar', 'tell ma', 'bp gulika')", () => {
  const homophoneClip =
    "Raghavan baby 150 allah 164 by 98 random shugar 242 tell ma 40 munu divasam kalikunilla tala karakam kalil niru undu";

  const parsed = parseClinicalVisitTranscript(
    homophoneClip,
    WARD_7_HOUSEHOLDS[0],
  );

  assert.equal(parsed.detectedHouseQuery, "112");
  assert.equal(parsed.systolicBp?.previousStruckOutValue, 150);
  assert.equal(parsed.systolicBp?.value, 164);
  assert.equal(parsed.diastolicBp?.value, 98);
  assert.equal(parsed.bloodSugarMgDl?.value, 242);
  assert.equal(parsed.bloodSugarType, "RBS");

  const telmi = parsed.medications.find(
    (m) => m.matchedGenericName === "Telmisartan",
  );
  assert.ok(telmi, "Expected 'tell ma 40' to match Telmisartan 40mg");
  assert.equal(telmi.dosage, "40mg");
  assert.equal(telmi.adherenceStatus, "stopped");
  assert.equal(telmi.daysStopped, 3);

  const symIds = parsed.symptoms.map((s) => s.id).sort();
  assert.deepEqual(symIds, ["dizziness", "pedal_edema"]);
  assert.equal(evaluateClinicalTriage(parsed).level, "urgent_phc_referral");

  // Guarded numeric "illa" self-correction vs symptom "illa" / "kuravundu" negation
  const guardedIlla = parseClinicalVisitTranscript(
    "bee pee 150 illa 128/82, r b s 156, puls 78, spo 2 98, neeru illa, nenju vedana kuravundu, kal tarippu undu",
  );
  assert.equal(guardedIlla.systolicBp?.previousStruckOutValue, 150);
  assert.equal(guardedIlla.systolicBp?.value, 128);
  assert.equal(guardedIlla.diastolicBp?.value, 82);
  assert.equal(guardedIlla.bloodSugarMgDl?.value, 156);
  assert.equal(guardedIlla.pulseBpm?.value, 78);
  assert.equal(guardedIlla.spo2Percent?.value, 98);
  assert.deepEqual(
    guardedIlla.symptoms.map((s) => s.id),
    ["numbness_tingling"],
  );

  // Patient-profile "bp gulika" + "sugar gulika" + "oru azhcha" (7 days)
  const genericColloquial = parseClinicalVisitTranscript(
    "BP gulika oru azhcha nirtti, shugar gulika thirnu",
    WARD_7_HOUSEHOLDS[0], // Raghavan: Telmisartan 40mg
  );
  const bpMed = genericColloquial.medications.find(
    (m) => m.matchedGenericName === "Telmisartan",
  );
  const sugarMed = genericColloquial.medications.find(
    (m) => m.matchedGenericName === "Metformin",
  );
  assert.equal(bpMed?.dosage, "40mg");
  assert.equal(bpMed?.adherenceStatus, "stopped");
  assert.equal(bpMed?.daysStopped, 7);
  assert.equal(sugarMed?.adherenceStatus, "out_of_stock");
});

// Scenario 14 (BILINGUAL INDIAN FEMALE VOICE READBACK 3-STRING GENERATOR):
runScenario("Bilingual readback generator (English + Malayalam Unicode + Manglish fallback)", () => {
  const visit = parseClinicalVisitTranscript(
    "Raghavan baby 164 by 98 random shugar 242 tell ma 40 munu divasam kalikunilla tala karakam kalil niru undu",
    WARD_7_HOUSEHOLDS[0],
  );
  const rb = generateBilingualReadback(visit, WARD_7_HOUSEHOLDS[0]);

  assert.equal(rb.hasBlockingGuardrail, false);
  assert.match(rb.englishText, /Patient Raghavan, House 112/i);
  assert.match(rb.englishText, /Blood pressure 164 over 98, high/i);
  assert.match(rb.englishText, /Random blood sugar 242/i);
  assert.match(rb.englishText, /Telmisartan 40 milligram stopped for 3 days/i);
  assert.match(rb.englishText, /Urgent P H C doctor referral recommended/i);

  assert.match(rb.malayalamScriptText, /വീട് 112, രാഘവൻ/);
  assert.match(rb.malayalamScriptText, /ബിപി 164 ബൈ 98, കൂടുതലാണ്/);
  assert.match(rb.malayalamScriptText, /ഷുഗർ 242/);
  assert.match(rb.malayalamScriptText, /ടെൽമിസാർട്ടൻ/);
  assert.match(rb.malayalamScriptText, /ഉടൻ പി\.എച്ച്\.സി ഡോക്ടറെ കാണിക്കണം/);

  assert.match(rb.malayalamPhoneticFallbackText, /Veedu 112, Raghavan/);
  assert.match(rb.malayalamPhoneticFallbackText, /B P 164 by 98, kooduthalaanu/);
  assert.match(rb.malayalamPhoneticFallbackText, /Udan P H C doctore kaanikkanam/);
});

console.log(`\nAll ${passed}/${TOTAL_SCENARIOS} clinical engine test scenarios passed!`);
