"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { useVoiceIntake } from "@/hooks/use-voice-intake";
import { SYMPTOM_LEXICON } from "@/lib/clinical/formulary";
import {
  evaluateClinicalTriage,
  PHYSIOLOGICAL_BOUNDS,
  validatePhysiologicalBounds,
} from "@/lib/clinical/guardrails";
import { generateBilingualReadback } from "@/lib/clinical/readback";
import {
  getReadbackServerSnapshot,
  getReadbackSpeakingSnapshot,
  playClinicalReadbackAudio,
  stopClinicalReadbackAudio,
  subscribeReadbackSpeaking,
  type ReadbackLanguageMode,
} from "@/lib/clinical/tts-player";
import type { NetworkSimulationMode } from "@/lib/storage/visit-store";
import type {
  AdherenceStatus,
  BloodSugarType,
  GuardrailIssue,
  HouseholdMember,
  MedicationMention,
  ParsedClinicalVisit,
  TriageLevel,
  VisitRecord,
  VoiceInputSource,
} from "@/types/clinical";

type VoiceIntakeController = ReturnType<typeof useVoiceIntake>;

interface DoorstepIntakeProps {
  selectedMember: HouseholdMember;
  intake: VoiceIntakeController;
  networkMode: NetworkSimulationMode;
  lastSavedVisit: VisitRecord | null;
  onSaveVisit: (params: {
    householdMemberId: string;
    inputSource: VoiceInputSource;
    parsedVisit: ParsedClinicalVisit;
  }) => { ok: boolean; record?: VisitRecord };
  onNextPatient: () => void;
}

type EditingCell = "bp" | "sugar" | "pulse" | "spo2" | null;

function hasAnyClinicalData(visit: ParsedClinicalVisit): boolean {
  return Boolean(
    visit.systolicBp ||
      visit.diastolicBp ||
      visit.bloodSugarMgDl ||
      visit.pulseBpm ||
      visit.spo2Percent ||
      visit.medications.length > 0 ||
      visit.symptoms.length > 0,
  );
}

function formatGuardrailInlineMessage(issue: GuardrailIssue): string {
  if (issue.field === "bloodSugarMgDl") {
    const { min, max } = PHYSIOLOGICAL_BOUNDS.bloodSugarMgDl;
    return `Invalid reading: Blood glucose ${issue.invalidValue} mg/dL is outside ${min}–${max} range. Speak "sugar 240" or click ${issue.invalidValue} to edit.`;
  }
  if (issue.field === "systolicBp") {
    const { min, max } = PHYSIOLOGICAL_BOUNDS.systolicBp;
    return `Invalid reading: Systolic BP ${issue.invalidValue} mmHg is outside ${min}–${max} range. Speak corrected BP or click ${issue.invalidValue} to edit.`;
  }
  if (issue.field === "diastolicBp") {
    const { min, max } = PHYSIOLOGICAL_BOUNDS.diastolicBp;
    return `Invalid reading: Diastolic BP ${issue.invalidValue} mmHg is outside ${min}–${max} range. Speak corrected BP or click ${issue.invalidValue} to edit.`;
  }
  if (issue.field === "bpRelation") {
    return `Invalid reading: BP ${issue.invalidValue} mmHg has systolic <= diastolic. Speak corrected BP or click to edit.`;
  }
  if (issue.field === "spo2Percent") {
    const { min, max } = PHYSIOLOGICAL_BOUNDS.spo2Percent;
    return `Invalid reading: SpO2 ${issue.invalidValue}% is outside ${min}–${max}% range. Speak corrected SpO2 or click ${issue.invalidValue} to edit.`;
  }
  if (issue.field === "pulseBpm") {
    const { min, max } = PHYSIOLOGICAL_BOUNDS.pulseBpm;
    return `Invalid reading: Pulse ${issue.invalidValue} bpm is outside ${min}–${max} range. Speak corrected pulse or click ${issue.invalidValue} to edit.`;
  }
  return issue.reasonEnglish;
}

function getTriageHeading(level: TriageLevel): {
  label: string;
  stripClass: string;
  textClass: string;
  dotClass: string;
} {
  if (level === "urgent_phc_referral") {
    return {
      label: "URGENT PHC REFERRAL",
      stripClass: "border-t border-[var(--urgent-border)] bg-[var(--urgent-bg)]",
      textClass: "text-[var(--urgent-text)]",
      dotClass: "bg-[var(--urgent-accent)]",
    };
  }
  if (level === "high_risk_followup") {
    return {
      label: "HIGH-RISK FOLLOW-UP (48H)",
      stripClass:
        "border-t border-[var(--caution-border)] bg-[var(--caution-bg)]",
      textClass: "text-[var(--caution-text)]",
      dotClass: "bg-[var(--caution-accent)]",
    };
  }
  if (level === "refill_needed") {
    return {
      label: "PHC MEDICATION REFILL",
      stripClass:
        "border-t border-[var(--caution-border)] bg-[var(--caution-bg)]",
      textClass: "text-[var(--caution-text)]",
      dotClass: "bg-[var(--caution-accent)]",
    };
  }
  return {
    label: "ROUTINE CARE",
    stripClass: "border-t border-[var(--routine-border)] bg-[var(--routine-bg)]",
    textClass: "text-[var(--routine-text)]",
    dotClass: "bg-[var(--routine-dot)]",
  };
}

function matchDosageOrRx(
  mention: MedicationMention | undefined,
  rxDosage: string,
): string {
  return mention?.dosage ?? rxDosage;
}

export function DoorstepIntake({
  selectedMember,
  intake,
  networkMode,
  lastSavedVisit,
  onSaveVisit,
  onNextPatient,
}: DoorstepIntakeProps) {
  const dictationRef = useRef<HTMLTextAreaElement | null>(null);

  const [editingCell, setEditingCell] = useState<EditingCell>(null);
  const [bpSysDraft, setBpSysDraft] = useState("");
  const [bpDiaDraft, setBpDiaDraft] = useState("");
  const [sugarDraft, setSugarDraft] = useState("");
  const [sugarTypeDraft, setSugarTypeDraft] = useState<BloodSugarType>("RBS");
  const [pulseDraft, setPulseDraft] = useState("");
  const [spo2Draft, setSpo2Draft] = useState("");
  const [readbackMode, setReadbackMode] =
    useState<ReadbackLanguageMode>("en-ml");

  const isSpeakingReadback = useSyncExternalStore(
    subscribeReadbackSpeaking,
    getReadbackSpeakingSnapshot,
    getReadbackServerSnapshot,
  );

  useEffect(() => {
    dictationRef.current?.focus();
  }, [selectedMember.id]);

  useEffect(() => {
    const el = dictationRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(58, el.scrollHeight)}px`;
  }, [intake.committedTranscript]);

  const { parsedVisit } = intake;
  const guardrailIssues = validatePhysiologicalBounds(parsedVisit);
  const blockingIssues = guardrailIssues.filter(
    (issue) => issue.severity === "block_save",
  );
  const triage = evaluateClinicalTriage(parsedVisit);
  const clinicalPopulated = hasAnyClinicalData(parsedVisit);
  const readbackPayload = generateBilingualReadback(
    parsedVisit,
    selectedMember,
    {
      guardrailIssues,
      triage,
    },
  );

  const uniqueColloquialPairs = Array.from(
    new Map(
      (parsedVisit.colloquialReplacements ?? []).map((item) => [
        `${item.spoken.toLowerCase()}->${item.canonical}`,
        item,
      ]),
    ).values(),
  );

  const matchedByGeneric = new Map<string, MedicationMention>();
  for (const m of parsedVisit.medications) {
    matchedByGeneric.set(m.matchedGenericName, m);
  }

  const unifiedMedRows: Array<{
    genericName: string;
    dosage: string;
    subLabel: string;
    brandExamples: string[];
    activeMention?: MedicationMention;
  }> = selectedMember.prescribedMeds.map((rx) => ({
    genericName: rx.genericName,
    dosage: matchDosageOrRx(matchedByGeneric.get(rx.genericName), rx.dosage),
    subLabel: `${rx.brandName} · ${rx.schedule}`,
    brandExamples: [rx.brandName],
    activeMention: matchedByGeneric.get(rx.genericName),
  }));

  for (const spokenMed of parsedVisit.medications) {
    if (
      !unifiedMedRows.some((r) => r.genericName === spokenMed.matchedGenericName)
    ) {
      unifiedMedRows.push({
        genericName: spokenMed.matchedGenericName,
        dosage: spokenMed.dosage ?? "",
        subLabel:
          spokenMed.spokenName.toLowerCase() !==
          spokenMed.matchedGenericName.toLowerCase()
            ? `Spoken as "${spokenMed.spokenName}"`
            : "Added from voice note",
        brandExamples: spokenMed.brandExamples,
        activeMention: spokenMed,
      });
    }
  }

  const openBpEditor = () => {
    setBpSysDraft(
      String(
        parsedVisit.systolicBp?.value ?? selectedMember.baselineBp.systolic,
      ),
    );
    setBpDiaDraft(
      String(
        parsedVisit.diastolicBp?.value ?? selectedMember.baselineBp.diastolic,
      ),
    );
    setEditingCell("bp");
  };

  const commitBpEditor = () => {
    const s = Number.parseInt(bpSysDraft, 10);
    const d = Number.parseInt(bpDiaDraft, 10);
    if (!Number.isNaN(s) && !Number.isNaN(d)) {
      intake.setManualBloodPressure(s, d);
    }
    setEditingCell(null);
  };

  const openSugarEditor = () => {
    setSugarDraft(
      String(
        parsedVisit.bloodSugarMgDl?.value ??
          selectedMember.baselineSugar.valueMgDl,
      ),
    );
    setSugarTypeDraft(parsedVisit.bloodSugarType);
    setEditingCell("sugar");
  };

  const commitSugarEditor = () => {
    const val = Number.parseInt(sugarDraft, 10);
    if (!Number.isNaN(val)) {
      intake.setManualBloodSugar(val, sugarTypeDraft);
    }
    setEditingCell(null);
  };

  const openPulseEditor = () => {
    setPulseDraft(String(parsedVisit.pulseBpm?.value ?? 78));
    setEditingCell("pulse");
  };

  const commitPulseEditor = () => {
    const val = Number.parseInt(pulseDraft, 10);
    if (!Number.isNaN(val)) {
      intake.setManualPulse(val);
    }
    setEditingCell(null);
  };

  const openSpo2Editor = () => {
    setSpo2Draft(String(parsedVisit.spo2Percent?.value ?? 98));
    setEditingCell("spo2");
  };

  const commitSpo2Editor = () => {
    const val = Number.parseInt(spo2Draft, 10);
    if (!Number.isNaN(val)) {
      intake.setManualSpo2(val);
    }
    setEditingCell(null);
  };

  const bpHasGuardrailError = blockingIssues.some(
    (i) =>
      i.field === "systolicBp" ||
      i.field === "diastolicBp" ||
      i.field === "bpRelation",
  );
  const sugarHasGuardrailError = blockingIssues.some(
    (i) => i.field === "bloodSugarMgDl",
  );
  const pulseHasGuardrailError = blockingIssues.some(
    (i) => i.field === "pulseBpm",
  );
  const spo2HasGuardrailError = blockingIssues.some(
    (i) => i.field === "spo2Percent",
  );

  const triageMeta = getTriageHeading(triage.level);
  const conciseTriageReason = triage.reasons[0] ?? triage.title;

  return (
    <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-sheet)]">
      {/* 1. Patient OP Header Row */}
      <div className="border-b border-[var(--border-hairline)] px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="clinical-num font-mono text-[12px] font-medium text-[var(--ink-secondary)]">
              #{selectedMember.houseNumber}
            </span>
            <h1 className="text-[16px] font-semibold text-[var(--ink-primary)]">
              {selectedMember.name}
            </h1>
            <span className="text-[13px] text-[var(--ink-secondary)]">
              {selectedMember.malayalamName} · {selectedMember.age}
              {selectedMember.gender}
            </span>
            {selectedMember.isPalliative && (
              <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                Palliative Home-Care
              </span>
            )}
          </div>

          <span className="clinical-num text-[12px] text-[var(--ink-secondary)]">
            Last: {selectedMember.baselineBp.systolic}/
            {selectedMember.baselineBp.diastolic} ·{" "}
            {selectedMember.baselineSugar.type}{" "}
            {selectedMember.baselineSugar.valueMgDl}
          </span>
        </div>

        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--ink-secondary)]">
          <span>{selectedMember.conditions.join(" · ")}</span>
          <span>
            Rx:{" "}
            {selectedMember.prescribedMeds
              .map((m) => `${m.genericName} ${m.dosage}`)
              .join(", ")}
          </span>
        </div>
      </div>

      {/* 2. Unified Voice & Wispr Flow Input Box */}
      <div className="border-b border-[var(--border-hairline)] px-4 py-3.5">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <label
              htmlFor="unified-clinical-voice-notes"
              className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]"
            >
              Voice / Wispr Flow Notes (Malayalam + English)
            </label>
            {intake.activeStreamingId && (
              <span className="text-[11px] font-medium text-[var(--routine-text)]">
                · Streaming sample...
              </span>
            )}
            {intake.commandToast && (
              <span className="text-[11px] font-medium text-[var(--routine-text)]">
                · {intake.commandToast}
              </span>
            )}
          </div>

          {(intake.committedTranscript || intake.interimSpeech) && (
            <button
              type="button"
              onClick={() => {
                intake.clearIntake();
                dictationRef.current?.focus();
              }}
              className="text-[12px] font-medium text-[var(--ink-secondary)] underline hover:text-[var(--ink-primary)]"
            >
              Clear
            </button>
          )}
        </div>

        <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] transition-colors focus-within:border-[var(--accent-primary)]">
          <textarea
            id="unified-clinical-voice-notes"
            ref={dictationRef}
            rows={2}
            value={intake.committedTranscript}
            onPaste={intake.handleTextareaPaste}
            onChange={intake.handleTextareaChange}
            onBlur={intake.handleTextareaBlur}
            onKeyDown={intake.handleTextareaKeyDown}
            placeholder='Hold Wispr Flow hotkey or tap Record Mic — e.g. "BP 164 by 98, random sugar 242, Telma 40 stopped 3 days"'
            className="block w-full resize-none rounded-t-md border-0 bg-transparent px-3 py-2.5 text-[14px] leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
          />

          {(intake.isWebSpeechListening || intake.interimSpeech) && (
            <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1.5 text-[12px] text-[var(--ink-secondary)]">
              <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-[var(--urgent-accent)] align-middle" />
              {intake.interimSpeech
                ? intake.interimSpeech
                : `Listening (${intake.speechLang.toUpperCase()}) — speak vitals, drugs, or corrections...`}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-b-md border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1.5">
            <span className="text-[11px] text-[var(--ink-muted)]">
              {intake.wisprBurstDetected
                ? "Wispr Flow paste captured · Append text or speak to update any value"
                : "Hold Wispr hotkey to dictate at cursor, or record via mic"}
            </span>

            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label="Speech recognition language"
                className="inline-flex rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] text-[11px] font-semibold"
              >
                <button
                  type="button"
                  onClick={() => intake.changeSpeechLanguage("en-IN")}
                  className={`px-2 py-1 transition ${
                    intake.speechLang === "en-IN"
                      ? "bg-[var(--chip-active-bg)] text-[var(--chip-active-text)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  EN-IN
                </button>
                <button
                  type="button"
                  onClick={() => intake.changeSpeechLanguage("ml-IN")}
                  className={`border-l border-[var(--border-hairline)] px-2 py-1 transition ${
                    intake.speechLang === "ml-IN"
                      ? "bg-[var(--chip-active-bg)] text-[var(--chip-active-text)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  ML
                </button>
              </div>

              <button
                type="button"
                onClick={intake.toggleBrowserMic}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-[12px] font-semibold text-[var(--accent-on-primary)] transition ${
                  intake.isWebSpeechListening
                    ? "bg-[var(--urgent-accent)] hover:opacity-90"
                    : "bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)]"
                }`}
              >
                {intake.isWebSpeechListening ? (
                  <>
                    <svg
                      className="h-3 w-3"
                      viewBox="0 0 12 12"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <rect x="2" y="2" width="8" height="8" rx="1" />
                    </svg>
                    <span>Stop Mic</span>
                  </>
                ) : (
                  <>
                    <svg
                      className="h-3.5 w-3.5"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      aria-hidden="true"
                    >
                      <rect x="5.5" y="1.5" width="5" height="8" rx="2.5" />
                      <path
                        d="M3 7.5a5 5 0 0 0 10 0M8 12.5v2"
                        strokeLinecap="round"
                      />
                    </svg>
                    <span>Record Mic</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {uniqueColloquialPairs.length > 0 && (
          <p className="mt-1.5 text-[11px] text-[var(--ink-secondary)]">
            <span className="font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
              Phonetic match:
            </span>{" "}
            {uniqueColloquialPairs.map((pair, idx) => (
              <span key={`${pair.spoken}-${pair.canonical}`}>
                {idx > 0 ? " · " : ""}
                <span className="font-mono text-[var(--ink-muted)]">
                  &ldquo;{pair.spoken}&rdquo;
                </span>{" "}
                →{" "}
                <span className="font-medium text-[var(--ink-primary)]">
                  {pair.canonical}
                </span>
              </span>
            ))}
          </p>
        )}

        {intake.webSpeechStatus && (
          <p className="mt-2 text-[12px] text-[var(--caution-text)]">
            {intake.webSpeechStatus}
          </p>
        )}
      </div>

      {/* 3. Structured Clinical Chart — 2x2 Vitals Grid */}
      <div className="grid grid-cols-1 border-b border-[var(--border-hairline)] sm:grid-cols-2">
        {/* Cell 1: Blood Pressure */}
        <div
          className={`border-b border-[var(--border-hairline)] p-4 sm:border-r ${
            bpHasGuardrailError ? "bg-[var(--urgent-bg)]" : "bg-[var(--bg-well)]"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
              Blood Pressure
            </span>
            <span className="text-[11px] text-[var(--ink-muted)]">mmHg</span>
          </div>

          {editingCell === "bp" ? (
            <div className="mt-2 flex items-center gap-1.5">
              <input
                type="number"
                aria-label="Systolic BP"
                autoFocus
                value={bpSysDraft}
                onChange={(e) => setBpSysDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitBpEditor();
                  if (e.key === "Escape") setEditingCell(null);
                }}
                placeholder="Sys"
                className="clinical-num w-20 rounded border border-[var(--border-hairline)] bg-[var(--bg-sheet)] px-2 py-1 text-[20px] font-semibold text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <span className="text-[20px] text-[var(--ink-muted)]">/</span>
              <input
                type="number"
                aria-label="Diastolic BP"
                value={bpDiaDraft}
                onChange={(e) => setBpDiaDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitBpEditor();
                  if (e.key === "Escape") setEditingCell(null);
                }}
                placeholder="Dia"
                className="clinical-num w-20 rounded border border-[var(--border-hairline)] bg-[var(--bg-sheet)] px-2 py-1 text-[20px] font-semibold text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={commitBpEditor}
                className="ml-1 rounded bg-[var(--accent-primary)] px-2.5 py-1.5 text-[12px] font-semibold text-[var(--accent-on-primary)] hover:bg-[var(--accent-primary-hover)]"
              >
                Set
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={openBpEditor}
              title="Click to edit blood pressure"
              className="group mt-2 flex w-full items-baseline gap-2 text-left"
            >
              {parsedVisit.systolicBp ? (
                <span
                  className={`clinical-num text-[30px] leading-none font-semibold tracking-tight group-hover:underline ${
                    bpHasGuardrailError ||
                    parsedVisit.systolicBp.value >= 180 ||
                    (parsedVisit.diastolicBp?.value ?? 0) >= 110
                      ? "text-[var(--urgent-text)]"
                      : parsedVisit.systolicBp.value >= 140 ||
                          (parsedVisit.diastolicBp?.value ?? 0) >= 90
                        ? "text-[var(--caution-text)]"
                        : "text-[var(--ink-primary)]"
                  }`}
                >
                  {parsedVisit.systolicBp.value}
                  {parsedVisit.diastolicBp ? (
                    ` / ${parsedVisit.diastolicBp.value}`
                  ) : (
                    <span className="text-[var(--ink-muted)]"> / —</span>
                  )}
                </span>
              ) : (
                <span className="clinical-num text-[30px] leading-none font-semibold text-[var(--ink-muted)]/45 group-hover:text-[var(--ink-secondary)]">
                  — / —
                </span>
              )}
            </button>
          )}
        </div>

        {/* Cell 2: Blood Glucose */}
        <div
          className={`border-b border-[var(--border-hairline)] p-4 ${
            sugarHasGuardrailError
              ? "bg-[var(--urgent-bg)]"
              : "bg-[var(--bg-well)]"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
              Blood Glucose
            </span>
            <div className="inline-flex items-center gap-1 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  if (parsedVisit.bloodSugarMgDl) {
                    intake.setManualBloodSugar(
                      parsedVisit.bloodSugarMgDl.value,
                      "RBS",
                    );
                  } else {
                    setSugarTypeDraft("RBS");
                  }
                }}
                className={`rounded px-1.5 py-0.5 font-semibold transition ${
                  parsedVisit.bloodSugarType === "RBS"
                    ? "border border-[var(--border-active)] bg-[var(--bg-hover)] text-[var(--ink-primary)]"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]"
                }`}
              >
                RBS
              </button>
              <button
                type="button"
                onClick={() => {
                  if (parsedVisit.bloodSugarMgDl) {
                    intake.setManualBloodSugar(
                      parsedVisit.bloodSugarMgDl.value,
                      "FBS",
                    );
                  } else {
                    setSugarTypeDraft("FBS");
                  }
                }}
                className={`rounded px-1.5 py-0.5 font-semibold transition ${
                  parsedVisit.bloodSugarType === "FBS"
                    ? "border border-[var(--border-active)] bg-[var(--bg-hover)] text-[var(--ink-primary)]"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]"
                }`}
              >
                FBS
              </button>
            </div>
          </div>

          {editingCell === "sugar" ? (
            <div className="mt-2 flex items-center gap-1.5">
              <input
                type="number"
                aria-label="Blood Glucose mg/dL"
                autoFocus
                value={sugarDraft}
                onChange={(e) => setSugarDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitSugarEditor();
                  if (e.key === "Escape") setEditingCell(null);
                }}
                placeholder="mg/dL"
                className="clinical-num w-24 rounded border border-[var(--border-hairline)] bg-[var(--bg-sheet)] px-2 py-1 text-[20px] font-semibold text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <select
                aria-label="Glucose test type"
                value={sugarTypeDraft}
                onChange={(e) =>
                  setSugarTypeDraft(e.target.value as BloodSugarType)
                }
                className="rounded border border-[var(--border-hairline)] bg-[var(--bg-sheet)] px-2 py-1.5 text-[12px] font-medium text-[var(--ink-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              >
                <option
                  value="RBS"
                  className="bg-[var(--bg-sheet)] text-[var(--ink-primary)]"
                >
                  RBS
                </option>
                <option
                  value="FBS"
                  className="bg-[var(--bg-sheet)] text-[var(--ink-primary)]"
                >
                  FBS
                </option>
              </select>
              <button
                type="button"
                onClick={commitSugarEditor}
                className="rounded bg-[var(--accent-primary)] px-2.5 py-1.5 text-[12px] font-semibold text-[var(--accent-on-primary)] hover:bg-[var(--accent-primary-hover)]"
              >
                Set
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={openSugarEditor}
              title="Click to edit blood glucose"
              className="group mt-2 flex w-full items-baseline gap-2 text-left"
            >
              {parsedVisit.bloodSugarMgDl ? (
                <>
                  <span
                    className={`clinical-num text-[30px] leading-none font-semibold tracking-tight group-hover:underline ${
                      sugarHasGuardrailError ||
                      parsedVisit.bloodSugarMgDl.value < 70 ||
                      parsedVisit.bloodSugarMgDl.value >= 300
                        ? "text-[var(--urgent-text)]"
                        : (parsedVisit.bloodSugarType === "RBS" &&
                              parsedVisit.bloodSugarMgDl.value >= 200) ||
                            (parsedVisit.bloodSugarType === "FBS" &&
                              parsedVisit.bloodSugarMgDl.value >= 126)
                          ? "text-[var(--caution-text)]"
                          : "text-[var(--ink-primary)]"
                    }`}
                  >
                    {parsedVisit.bloodSugarMgDl.value}
                  </span>
                  <span className="text-[12px] text-[var(--ink-secondary)]">
                    mg/dL ({parsedVisit.bloodSugarType})
                  </span>
                </>
              ) : (
                <span className="clinical-num text-[30px] leading-none font-semibold text-[var(--ink-muted)]/45 group-hover:text-[var(--ink-secondary)]">
                  —
                </span>
              )}
            </button>
          )}
        </div>

        {/* Cell 3: Pulse Rate */}
        <div
          className={`border-b border-[var(--border-hairline)] p-4 sm:border-b-0 sm:border-r ${
            pulseHasGuardrailError
              ? "bg-[var(--urgent-bg)]"
              : "bg-[var(--bg-well)]"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
              Pulse Rate
            </span>
            <span className="text-[11px] text-[var(--ink-muted)]">bpm</span>
          </div>

          {editingCell === "pulse" ? (
            <div className="mt-2 flex items-center gap-1.5">
              <input
                type="number"
                aria-label="Pulse rate bpm"
                autoFocus
                value={pulseDraft}
                onChange={(e) => setPulseDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitPulseEditor();
                  if (e.key === "Escape") setEditingCell(null);
                }}
                placeholder="bpm"
                className="clinical-num w-24 rounded border border-[var(--border-hairline)] bg-[var(--bg-sheet)] px-2 py-1 text-[20px] font-semibold text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={commitPulseEditor}
                className="rounded bg-[var(--accent-primary)] px-2.5 py-1.5 text-[12px] font-semibold text-[var(--accent-on-primary)] hover:bg-[var(--accent-primary-hover)]"
              >
                Set
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={openPulseEditor}
              title="Click to edit pulse rate"
              className="group mt-2 flex w-full items-baseline gap-2 text-left"
            >
              {parsedVisit.pulseBpm ? (
                <>
                  <span
                    className={`clinical-num text-[28px] leading-none font-semibold tracking-tight group-hover:underline ${
                      pulseHasGuardrailError
                        ? "text-[var(--urgent-text)]"
                        : "text-[var(--ink-primary)]"
                    }`}
                  >
                    {parsedVisit.pulseBpm.value}
                  </span>
                  <span className="text-[12px] text-[var(--ink-secondary)]">
                    bpm
                  </span>
                </>
              ) : (
                <span className="clinical-num text-[28px] leading-none font-semibold text-[var(--ink-muted)]/45 group-hover:text-[var(--ink-secondary)]">
                  —
                </span>
              )}
            </button>
          )}
        </div>

        {/* Cell 4: SpO2 Saturation */}
        <div
          className={`p-4 ${
            spo2HasGuardrailError ? "bg-[var(--urgent-bg)]" : "bg-[var(--bg-well)]"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
              SpO2 Saturation
            </span>
            <span className="text-[11px] text-[var(--ink-muted)]">%</span>
          </div>

          {editingCell === "spo2" ? (
            <div className="mt-2 flex items-center gap-1.5">
              <input
                type="number"
                aria-label="SpO2 percent"
                autoFocus
                value={spo2Draft}
                onChange={(e) => setSpo2Draft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitSpo2Editor();
                  if (e.key === "Escape") setEditingCell(null);
                }}
                placeholder="%"
                className="clinical-num w-24 rounded border border-[var(--border-hairline)] bg-[var(--bg-sheet)] px-2 py-1 text-[20px] font-semibold text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={commitSpo2Editor}
                className="rounded bg-[var(--accent-primary)] px-2.5 py-1.5 text-[12px] font-semibold text-[var(--accent-on-primary)] hover:bg-[var(--accent-primary-hover)]"
              >
                Set
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={openSpo2Editor}
              title="Click to edit SpO2 saturation"
              className="group mt-2 flex w-full items-baseline gap-2 text-left"
            >
              {parsedVisit.spo2Percent ? (
                <span
                  className={`clinical-num text-[28px] leading-none font-semibold tracking-tight group-hover:underline ${
                    spo2HasGuardrailError || parsedVisit.spo2Percent.value < 92
                      ? "text-[var(--urgent-text)]"
                      : parsedVisit.spo2Percent.value <= 94
                        ? "text-[var(--caution-text)]"
                        : "text-[var(--ink-primary)]"
                  }`}
                >
                  {parsedVisit.spo2Percent.value}%
                </span>
              ) : (
                <span className="clinical-num text-[28px] leading-none font-semibold text-[var(--ink-muted)]/45 group-hover:text-[var(--ink-secondary)]">
                  —
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* 4. Medications & Adherence Table Row */}
      <div className="border-b border-[var(--border-hairline)] px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
          Medications &amp; Adherence
        </p>

        <div className="mt-2 divide-y divide-[var(--border-hairline)]">
          {unifiedMedRows.map((row) => {
            const currentStatus = row.activeMention?.adherenceStatus ?? null;
            const daysStopped = row.activeMention?.daysStopped;

            return (
              <div
                key={row.genericName}
                className="flex flex-col gap-2 py-2 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <span className="text-[13px] font-medium text-[var(--ink-primary)]">
                    {row.genericName}
                    {row.dosage ? ` ${row.dosage}` : ""}
                  </span>
                  <span className="ml-2 text-[12px] text-[var(--ink-secondary)]">
                    {row.subLabel}
                  </span>
                </div>

                <div
                  role="group"
                  aria-label={`${row.genericName} adherence status`}
                  className="inline-flex self-start overflow-hidden rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] text-[12px]"
                >
                  {(
                    [
                      { value: "regular", label: "Regular" },
                      { value: "missed_doses", label: "Missed" },
                      {
                        value: "stopped",
                        label:
                          currentStatus === "stopped" && daysStopped
                            ? `Stopped — ${daysStopped}d`
                            : "Stopped",
                      },
                      { value: "out_of_stock", label: "No Stock" },
                    ] as Array<{ value: AdherenceStatus; label: string }>
                  ).map((seg, idx) => {
                    const isSelected = currentStatus === seg.value;
                    let segStyles =
                      "bg-[var(--bg-well)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]";

                    if (isSelected) {
                      if (seg.value === "regular") {
                        segStyles =
                          "bg-[var(--routine-bg)] font-semibold text-[var(--routine-text)]";
                      } else if (seg.value === "stopped") {
                        segStyles =
                          "bg-[var(--urgent-bg)] font-semibold text-[var(--urgent-text)]";
                      } else {
                        segStyles =
                          "bg-[var(--caution-bg)] font-semibold text-[var(--caution-text)]";
                      }
                    }

                    return (
                      <button
                        key={seg.value}
                        type="button"
                        onClick={() =>
                          intake.setManualMedicationAdherence(
                            row.genericName,
                            seg.value,
                            row.dosage || undefined,
                            row.brandExamples,
                          )
                        }
                        className={`px-2.5 py-1 transition ${
                          idx > 0 ? "border-l border-[var(--border-hairline)]" : ""
                        } ${segStyles}`}
                      >
                        {seg.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 5. Symptoms Row */}
      <div className="px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
          Symptoms
        </p>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {SYMPTOM_LEXICON.map((sym) => {
            const isActive = parsedVisit.symptoms.some((s) => s.id === sym.id);
            let tagClass =
              "border-[var(--border-hairline)] bg-[var(--bg-well)] text-[var(--ink-secondary)] hover:border-[var(--border-active)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]";

            if (isActive) {
              tagClass = sym.isRedFlag
                ? "border-[var(--urgent-border)] bg-[var(--urgent-bg)] font-semibold text-[var(--urgent-text)]"
                : "border-[var(--chip-active-border)] bg-[var(--chip-active-bg)] font-semibold text-[var(--chip-active-text)]";
            }

            return (
              <button
                key={sym.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => intake.toggleManualSymptom(sym.id)}
                className={`rounded border px-2.5 py-1 text-[12px] transition ${tagClass}`}
              >
                {sym.englishLabel} · {sym.malayalamLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* 6. Inline Safety Guardrail / Triage Footer Strip */}
      {blockingIssues.length > 0 ? (
        <div
          role="alert"
          className="rounded-b-md border-t border-[var(--urgent-border)] bg-[var(--urgent-bg)] px-4 py-3"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              {blockingIssues.map((issue) => (
                <div key={`${issue.field}-${issue.invalidValue}`}>
                  <p className="text-[13px] font-semibold text-[var(--urgent-text)]">
                    {formatGuardrailInlineMessage(issue)}
                  </p>
                  <p className="text-[12px] text-[var(--urgent-text)]/85">
                    {issue.promptMalayalam}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Readback voice language"
                className="inline-flex overflow-hidden rounded border border-[var(--urgent-border)] bg-[var(--bg-sheet)] text-[11px] font-semibold"
              >
                {(
                  [
                    { value: "en-ml", label: "EN + ML" },
                    { value: "ml", label: "ML" },
                    { value: "en", label: "EN" },
                  ] as Array<{ value: ReadbackLanguageMode; label: string }>
                ).map((opt, idx) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setReadbackMode(opt.value)}
                    className={`px-2 py-1 transition ${
                      idx > 0 ? "border-l border-[var(--urgent-border)]" : ""
                    } ${
                      readbackMode === opt.value
                        ? "bg-[var(--chip-active-bg)] text-[var(--chip-active-text)]"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  if (isSpeakingReadback) {
                    stopClinicalReadbackAudio();
                  } else {
                    void playClinicalReadbackAudio(
                      readbackPayload,
                      readbackMode,
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--urgent-border)] bg-[var(--bg-sheet)] px-3 py-1.5 text-[12px] font-medium text-[var(--urgent-text)] transition hover:bg-[var(--bg-hover)]"
              >
                {isSpeakingReadback ? (
                  <>
                    <svg
                      className="h-3 w-3"
                      viewBox="0 0 12 12"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <rect x="2" y="2" width="8" height="8" rx="1" />
                    </svg>
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <svg
                      className="h-3.5 w-3.5"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      aria-hidden="true"
                    >
                      <path
                        d="M2.5 6v4h2.8L9 13V3L5.3 6H2.5zM11.5 5.2a4 4 0 0 1 0 5.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span>Read Alert</span>
                  </>
                )}
              </button>
              <button
                type="button"
                disabled
                className="cursor-not-allowed rounded-md bg-[var(--accent-primary)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--accent-on-primary)] opacity-35"
              >
                Save Visit Record
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          className={`rounded-b-md px-4 py-3 ${
            clinicalPopulated
              ? triageMeta.stripClass
              : "border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
          }`}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              {clinicalPopulated ? (
                <>
                  <p
                    className={`flex items-center gap-2 text-[12px] font-semibold tracking-[0.02em] ${triageMeta.textClass}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${triageMeta.dotClass}`}
                    />
                    <span>
                      {triageMeta.label} — {conciseTriageReason}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)]">
                    {triage.recommendedActionEnglish}
                  </p>
                </>
              ) : (
                <p className="text-[12px] text-[var(--ink-muted)]">
                  Dictate or enter vitals, medications, or symptoms to compute
                  NPCDCS triage assessment.
                </p>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Readback voice language"
                className="inline-flex overflow-hidden rounded border border-[var(--border-hairline)] bg-[var(--bg-sheet)] text-[11px] font-semibold"
              >
                {(
                  [
                    { value: "en-ml", label: "EN + ML" },
                    { value: "ml", label: "ML" },
                    { value: "en", label: "EN" },
                  ] as Array<{ value: ReadbackLanguageMode; label: string }>
                ).map((opt, idx) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setReadbackMode(opt.value)}
                    className={`px-2 py-1 transition ${
                      idx > 0 ? "border-l border-[var(--border-hairline)]" : ""
                    } ${
                      readbackMode === opt.value
                        ? "bg-[var(--chip-active-bg)] text-[var(--chip-active-text)]"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={!clinicalPopulated && !isSpeakingReadback}
                onClick={() => {
                  if (isSpeakingReadback) {
                    stopClinicalReadbackAudio();
                  } else {
                    void playClinicalReadbackAudio(
                      readbackPayload,
                      readbackMode,
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-sheet)] px-3 py-1.5 text-[12px] font-medium text-[var(--ink-primary)] transition hover:border-[var(--border-active)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isSpeakingReadback ? (
                  <>
                    <svg
                      className="h-3 w-3 text-[var(--urgent-accent)]"
                      viewBox="0 0 12 12"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <rect x="2" y="2" width="8" height="8" rx="1" />
                    </svg>
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <svg
                      className="h-3.5 w-3.5"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      aria-hidden="true"
                    >
                      <path
                        d="M2.5 6v4h2.8L9 13V3L5.3 6H2.5zM11.5 5.2a4 4 0 0 1 0 5.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span>Read Back</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={!clinicalPopulated}
                onClick={() =>
                  onSaveVisit({
                    householdMemberId: selectedMember.id,
                    inputSource: intake.inputSource,
                    parsedVisit,
                  })
                }
                className="rounded-md bg-[var(--accent-primary)] px-4 py-1.5 text-[12px] font-semibold text-[var(--accent-on-primary)] transition hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-35"
              >
                {networkMode === "offline_rural_ward"
                  ? "Queue Visit Offline"
                  : "Save Visit Record"}
              </button>
            </div>
          </div>

          {lastSavedVisit &&
            lastSavedVisit.householdMemberId === selectedMember.id && (
              <div className="mt-2.5 flex items-center justify-between border-t border-[var(--border-hairline)] pt-2 text-[12px]">
                <span className="font-medium text-[var(--routine-text)]">
                  Record saved (
                  {lastSavedVisit.syncStatus === "synced"
                    ? "Synced"
                    : "Queued offline"}
                  ).
                </span>
                <button
                  type="button"
                  onClick={onNextPatient}
                  className="font-semibold text-[var(--ink-primary)] underline hover:text-[var(--routine-text)]"
                >
                  Next patient →
                </button>
              </div>
            )}
        </div>
      )}
    </div>
  );
}
