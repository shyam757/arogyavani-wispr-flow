"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { WisprTranscribeResponse } from "@/app/api/wispr-transcribe/route";
import {
  getBrowserSpeechRecognitionCtor,
  type BrowserSpeechRecognitionInstance,
} from "@/components/speech-recognition-types";
import { SYMPTOM_LEXICON } from "@/lib/clinical/formulary";
import {
  detectWisprVoiceActionCommand,
  formatVoiceTranscriptForDisplay,
  parseClinicalVisitTranscript,
} from "@/lib/clinical/parser";
import {
  startWisprWavRecorder,
  type WisprWavRecorderController,
} from "@/lib/wispr/wav-encoder";
import type {
  AdherenceStatus,
  BloodSugarType,
  ExtractedVitalField,
  HouseholdMember,
  MedicationMention,
  ParsedClinicalVisit,
  SymptomMatch,
  VoiceInputSource,
} from "@/types/clinical";

export interface HealthStatusSummary {
  loaded: boolean;
  wisprFlowApiKeyConfigured: boolean;
  wisprStatusMessage: string;
  optionalGeminiConfigured: boolean;
}

export interface ClinicalTestScenario {
  id: string;
  shortLabel: string;
  detail: string;
  memberId: string;
  transcript: string;
}

export const CLINICAL_TEST_SCENARIOS: ClinicalTestScenario[] = [
  {
    id: "urgent-manglish",
    shortLabel: "1. Stage 2 BP + Stopped Telmisartan (Manglish)",
    detail: "House #112 Raghavan · 184/112 mmHg, RBS 248, Chest Pain",
    memberId: "ward7-h112-raghavan",
    transcript:
      "House 112 Raghavan, BP 184 by 112, random sugar 248, pulse 94, SpO2 96, Thelma 40 kazhikkunnilla moonu divasamaayi, nenju vedana and thala karakkam undu",
  },
  {
    id: "alla-self-correction",
    shortLabel: '2. Spoken Self-Correction ("BP 150 alla 128/82")',
    detail: "House #129 Naseema · Mid-sentence correction resolution",
    memberId: "ward7-h129-naseema",
    transcript:
      "House 129 Naseema, BP 150 alla 128 by 82, fasting sugar 148 venda 110, pulse 76, SpO2 99, Telma 40 regular aayi kazhikkunnundu",
  },
  {
    id: "guardrail-trap",
    shortLabel: '3. Safety Guardrail Trap ("random sugar 24")',
    detail: "House #124 Sukumaran · Blocks save on out-of-range reading",
    memberId: "ward7-h124-sukumaran",
    transcript:
      "House 124 Sukumaran, BP 138 by 86, random sugar 24, pulse 78, SpO2 98, Losar 50 regular, kaalil neeru",
  },
  {
    id: "malayalam-palliative",
    shortLabel: "4. Palliative Visit (Malayalam Script)",
    detail: "House #121 Mariamma · SpO2 93%, Insulin 12U, Dyspnea",
    memberId: "ward7-h121-mariamma",
    transcript:
      "വീട് 121 മറിയാമ്മ, ബിപി 148 88, ഷുഗർ 192, പൾസ് 86, ഓക്സിജൻ 93, അംലോങ് 5 കഴിക്കുന്നുണ്ട്, ഇൻസുലിൻ 12 യൂണിറ്റ് കഴിക്കുന്നുണ്ട്, ശ്വാസംമുട്ടൽ ക്ഷീണം ഉണ്ട്",
  },
  {
    id: "colloquial-homophones",
    shortLabel: '5. Colloquial Homophones ("baby 150 allah 164/98")',
    detail: "House #112 Raghavan · ASR phonetic & fuzzy Manglish recovery",
    memberId: "ward7-h112-raghavan",
    transcript:
      "Raghavan baby 150 allah 164 by 98 random shugar 242 tell ma 40 munu divasam kalikunilla tala karakam kalil niru undu",
  },
];

export interface NumericFieldOverride {
  value: number;
  baselineMentionCount: number;
  previousValue: number | null;
}

export interface SugarFieldOverride extends NumericFieldOverride {
  sugarType?: BloodSugarType;
}

export interface MedicationAdherenceOverride {
  genericName: string;
  dosage?: string;
  brandExamples: string[];
  adherenceStatus: AdherenceStatus;
  baselineMentionCount: number;
}

export interface SymptomToggleOverride {
  selected: boolean;
  baselineMentionCount: number;
}

export interface ManualClinicalOverrides {
  systolicBp?: NumericFieldOverride;
  diastolicBp?: NumericFieldOverride;
  bloodSugarMgDl?: SugarFieldOverride;
  pulseBpm?: NumericFieldOverride;
  spo2Percent?: NumericFieldOverride;
  medicationAdherence: Record<string, MedicationAdherenceOverride>;
  symptoms: Record<string, SymptomToggleOverride>;
}

const EMPTY_MANUAL_OVERRIDES: ManualClinicalOverrides = {
  medicationAdherence: {},
  symptoms: {},
};

export function appendSpeechSegment(existing: string, incoming: string): string {
  const cleanIncoming = incoming.trim();
  if (!cleanIncoming) {
    return existing;
  }
  const cleanExisting = existing.trim();
  if (!cleanExisting) {
    return cleanIncoming;
  }
  if (/[.!?\n]$/.test(cleanExisting)) {
    return `${cleanExisting} ${cleanIncoming}`;
  }
  return `${cleanExisting}. ${cleanIncoming}`;
}

function applyNumericOverride(
  parsedField: ExtractedVitalField<number> | null,
  currentMentions: number,
  override: NumericFieldOverride | undefined,
  unit: string,
): { field: ExtractedVitalField<number> | null; isManualActive: boolean } {
  if (!override) {
    return { field: parsedField, isManualActive: false };
  }

  if (currentMentions > override.baselineMentionCount && parsedField) {
    return {
      field: {
        ...parsedField,
        ...(parsedField.value !== override.value
          ? { previousStruckOutValue: override.value }
          : {}),
      },
      isManualActive: false,
    };
  }

  const prevVal =
    override.previousValue !== null && override.previousValue !== override.value
      ? override.previousValue
      : parsedField && parsedField.value !== override.value
        ? parsedField.value
        : parsedField?.previousStruckOutValue;

  return {
    field: {
      value: override.value,
      rawMatchedText: "Manual entry",
      ...(prevVal !== undefined ? { previousStruckOutValue: prevVal } : {}),
      unit,
      confidence: 1,
    },
    isManualActive: true,
  };
}

function mergeParsedVisitWithOverrides(
  transcriptParsed: ParsedClinicalVisit,
  overrides: ManualClinicalOverrides,
): {
  visit: ParsedClinicalVisit;
  activeManualFields: {
    systolicBp: boolean;
    diastolicBp: boolean;
    bloodSugarMgDl: boolean;
    pulseBpm: boolean;
    spo2Percent: boolean;
    medications: Record<string, boolean>;
  };
} {
  const counts = transcriptParsed.mentionCounts ?? {
    systolicBp: 0,
    diastolicBp: 0,
    bloodSugarMgDl: 0,
    pulseBpm: 0,
    spo2Percent: 0,
    medications: {},
    symptoms: {},
  };

  const sysMerged = applyNumericOverride(
    transcriptParsed.systolicBp,
    counts.systolicBp,
    overrides.systolicBp,
    "mmHg",
  );

  const diaMerged = applyNumericOverride(
    transcriptParsed.diastolicBp,
    counts.diastolicBp,
    overrides.diastolicBp,
    "mmHg",
  );

  const sugarMerged = applyNumericOverride(
    transcriptParsed.bloodSugarMgDl,
    counts.bloodSugarMgDl,
    overrides.bloodSugarMgDl,
    "mg/dL",
  );

  const pulseMerged = applyNumericOverride(
    transcriptParsed.pulseBpm,
    counts.pulseBpm,
    overrides.pulseBpm,
    "bpm",
  );

  const spo2Merged = applyNumericOverride(
    transcriptParsed.spo2Percent,
    counts.spo2Percent,
    overrides.spo2Percent,
    "%",
  );

  const bloodSugarType: BloodSugarType =
    sugarMerged.isManualActive && overrides.bloodSugarMgDl?.sugarType
      ? overrides.bloodSugarMgDl.sugarType
      : transcriptParsed.bloodSugarType;

  // Merge Medications
  const activeMedManual: Record<string, boolean> = {};
  const medMap = new Map<string, MedicationMention>();

  for (const med of transcriptParsed.medications) {
    medMap.set(med.matchedGenericName, med);
  }

  for (const [genericName, medOverride] of Object.entries(
    overrides.medicationAdherence,
  )) {
    const currentMedMentions = counts.medications[genericName] ?? 0;
    const existing = medMap.get(genericName);

    if (currentMedMentions > medOverride.baselineMentionCount && existing) {
      activeMedManual[genericName] = false;
      continue;
    }

    activeMedManual[genericName] = true;
    medMap.set(genericName, {
      spokenName: existing?.spokenName ?? genericName,
      matchedGenericName: genericName,
      brandExamples: existing?.brandExamples ?? medOverride.brandExamples,
      ...(existing?.dosage ?? medOverride.dosage
        ? { dosage: existing?.dosage ?? medOverride.dosage }
        : {}),
      adherenceStatus: medOverride.adherenceStatus,
      ...(medOverride.adherenceStatus === "regular"
        ? {}
        : existing?.daysStopped !== undefined
          ? { daysStopped: existing.daysStopped }
          : {}),
      confidence: 1,
    });
  }

  // Merge Symptoms (supporting manual click-to-toggle unless superseded by newer speech)
  const symptomMap = new Map<string, SymptomMatch>();
  for (const sym of transcriptParsed.symptoms) {
    symptomMap.set(sym.id, sym);
  }

  for (const [symptomId, symOverride] of Object.entries(overrides.symptoms)) {
    const currentSymMentions = counts.symptoms[symptomId] ?? 0;
    if (currentSymMentions > symOverride.baselineMentionCount) {
      continue;
    }
    if (!symOverride.selected) {
      symptomMap.delete(symptomId);
    } else if (!symptomMap.has(symptomId)) {
      const lexEntry = SYMPTOM_LEXICON.find((s) => s.id === symptomId);
      if (lexEntry) {
        symptomMap.set(symptomId, {
          id: lexEntry.id,
          englishLabel: lexEntry.englishLabel,
          malayalamLabel: lexEntry.malayalamLabel,
          matchedPhrase: "Manual selection",
          isRedFlag: lexEntry.isRedFlag,
        });
      }
    }
  }

  return {
    visit: {
      ...transcriptParsed,
      systolicBp: sysMerged.field,
      diastolicBp: diaMerged.field,
      bloodSugarMgDl: sugarMerged.field,
      bloodSugarType,
      pulseBpm: pulseMerged.field,
      spo2Percent: spo2Merged.field,
      medications: Array.from(medMap.values()),
      symptoms: Array.from(symptomMap.values()),
    },
    activeManualFields: {
      systolicBp: sysMerged.isManualActive,
      diastolicBp: diaMerged.isManualActive,
      bloodSugarMgDl: sugarMerged.isManualActive,
      pulseBpm: pulseMerged.isManualActive,
      spo2Percent: spo2Merged.isManualActive,
      medications: activeMedManual,
    },
  };
}

export interface UseVoiceIntakeParams {
  households: readonly HouseholdMember[];
  selectedMember: HouseholdMember;
  health: HealthStatusSummary;
  onSelectMember: (memberId: string) => void;
  onSelectNextHouse: () => void;
  onVoiceSaveRequested: (
    visit: ParsedClinicalVisit,
    source: VoiceInputSource,
  ) => void;
  onVoiceReadbackRequested: (visit: ParsedClinicalVisit) => void;
}

export function useVoiceIntake({
  households,
  selectedMember,
  health,
  onSelectMember,
  onSelectNextHouse,
  onVoiceSaveRequested,
  onVoiceReadbackRequested,
}: UseVoiceIntakeParams) {
  const [committedTranscript, setCommittedTranscript] = useState("");
  const [interimSpeech, setInterimSpeech] = useState("");
  const [inputSource, setInputSource] =
    useState<VoiceInputSource>("wispr_flow_os");
  const [wisprBurstDetected, setWisprBurstDetected] = useState(false);

  const [manualOverrides, setManualOverrides] =
    useState<ManualClinicalOverrides>(EMPTY_MANUAL_OVERRIDES);

  const [speechLang, setSpeechLang] = useState<"en-IN" | "ml-IN">("en-IN");
  const [isWebSpeechListening, setIsWebSpeechListening] = useState(false);
  const [webSpeechStatus, setWebSpeechStatus] = useState<string | null>(null);

  const [isWavRecording, setIsWavRecording] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [isTranscribingCloud, setIsTranscribingCloud] = useState(false);
  const [wisprApiBanner, setWisprApiBanner] = useState<string | null>(null);

  const [activeStreamingId, setActiveStreamingId] = useState<string | null>(
    null,
  );
  const [commandToast, setCommandToast] = useState<string | null>(null);

  const committedRef = useRef("");
  const interimRef = useRef("");
  const shouldKeepListeningRef = useRef(false);
  const speechRecRef = useRef<BrowserSpeechRecognitionInstance | null>(null);
  const wavRecorderRef = useRef<WisprWavRecorderController | null>(null);
  const streamTimerRef = useRef<number | null>(null);
  const lastInputTimestampRef = useRef(0);
  const pasteFlagRef = useRef(false);

  useEffect(() => {
    committedRef.current = committedTranscript;
  }, [committedTranscript]);

  useEffect(() => {
    interimRef.current = interimSpeech;
  }, [interimSpeech]);

  useEffect(() => {
    return () => {
      shouldKeepListeningRef.current = false;
      if (streamTimerRef.current !== null) {
        window.clearInterval(streamTimerRef.current);
      }
      speechRecRef.current?.abort();
      wavRecorderRef.current?.cancel();
    };
  }, []);

  const effectiveTranscript = useMemo(
    () => appendSpeechSegment(committedTranscript, interimSpeech),
    [committedTranscript, interimSpeech],
  );

  const transcriptParsedVisit = useMemo(
    () => parseClinicalVisitTranscript(effectiveTranscript, selectedMember),
    [effectiveTranscript, selectedMember],
  );

  const { visit: parsedVisit, activeManualFields } = useMemo(
    () => mergeParsedVisitWithOverrides(transcriptParsedVisit, manualOverrides),
    [transcriptParsedVisit, manualOverrides],
  );

  const showTransientToast = (msg: string) => {
    setCommandToast(msg);
    window.setTimeout(() => {
      setCommandToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const stopActiveStream = () => {
    if (streamTimerRef.current !== null) {
      window.clearInterval(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    setActiveStreamingId(null);
  };

  const matchMemberBySpokenQuery = (
    query: string,
  ): HouseholdMember | undefined => {
    const q = query.toLowerCase().trim();
    const digitsMatch = q.match(/\d{2,4}/);
    if (digitsMatch) {
      const byHouse = households.find((m) => m.houseNumber === digitsMatch[0]);
      if (byHouse) return byHouse;
    }
    return households.find(
      (m) =>
        q.includes(m.name.toLowerCase()) ||
        m.name.toLowerCase().includes(q) ||
        q.includes(m.malayalamName),
    );
  };

  const handleCompletedUtteranceCommand = (
    utterance: string,
    source: VoiceInputSource,
  ): boolean => {
    const cmd = detectWisprVoiceActionCommand(utterance);
    if (!cmd || cmd.action === "PATCH_VISIT") {
      return false;
    }

    setInputSource(source);

    if (cmd.action === "SAVE_VISIT") {
      showTransientToast("Voice command executed: Save visit record");
      const latestParsed = mergeParsedVisitWithOverrides(
        parseClinicalVisitTranscript(committedRef.current, selectedMember),
        manualOverrides,
      ).visit;
      onVoiceSaveRequested(latestParsed, source);
      return true;
    }

    if (cmd.action === "READ_BACK") {
      showTransientToast("Voice command executed: Read back clinical summary");
      const latestParsed = mergeParsedVisitWithOverrides(
        parseClinicalVisitTranscript(committedRef.current, selectedMember),
        manualOverrides,
      ).visit;
      onVoiceReadbackRequested(latestParsed);
      return true;
    }

    if (cmd.action === "NEXT_HOUSE") {
      showTransientToast("Voice command executed: Next household");
      setCommittedTranscript("");
      committedRef.current = "";
      setInterimSpeech("");
      interimRef.current = "";
      setManualOverrides(EMPTY_MANUAL_OVERRIDES);
      onSelectNextHouse();
      return true;
    }

    if (cmd.action === "SELECT_HOUSE") {
      const target = matchMemberBySpokenQuery(cmd.query);
      if (target) {
        onSelectMember(target.id);
        showTransientToast(
          `Selected #${target.houseNumber} ${target.name}`,
        );
      } else {
        showTransientToast(`No Ward 7 household matching "${cmd.query}"`);
      }
      return true;
    }

    return false;
  };

  const commitAppendedPhrase = (phrase: string, source: VoiceInputSource) => {
    const clean = phrase.trim();
    if (!clean) return;

    if (handleCompletedUtteranceCommand(clean, source)) {
      return;
    }

    const formattedPhrase = formatVoiceTranscriptForDisplay(clean);
    const updated = formatVoiceTranscriptForDisplay(
      appendSpeechSegment(committedRef.current, formattedPhrase),
    );
    committedRef.current = updated;
    setCommittedTranscript(updated);
    setInputSource(source);

    const checkHouse = parseClinicalVisitTranscript(updated);
    if (checkHouse.detectedHouseQuery) {
      const matched = matchMemberBySpokenQuery(checkHouse.detectedHouseQuery);
      if (matched && matched.id !== selectedMember.id) {
        onSelectMember(matched.id);
      }
    }
  };

  const handleTextareaChange = (
    event: React.ChangeEvent<HTMLTextAreaElement>,
  ) => {
    stopActiveStream();
    const rawValue = event.target.value;
    const prevValue = committedTranscript;
    const now = event.timeStamp;
    const deltaChars = rawValue.length - prevValue.length;
    const elapsedMs = now - lastInputTimestampRef.current;
    lastInputTimestampRef.current = now;

    const wasPasteOrBurst =
      pasteFlagRef.current ||
      (deltaChars >= 8 &&
        (elapsedMs > 180 || prevValue.length === 0 || elapsedMs < 120));
    pasteFlagRef.current = false;

    if (wasPasteOrBurst) {
      setWisprBurstDetected(true);
      setInputSource("wispr_flow_os");

      const insertedSegment =
        deltaChars > 0 && rawValue.startsWith(prevValue)
          ? rawValue.slice(prevValue.length).trim()
          : rawValue.trim();

      if (
        insertedSegment &&
        handleCompletedUtteranceCommand(insertedSegment, "wispr_flow_os")
      ) {
        return;
      }

      // Wispr Flow finished pasting a voice clip: convert Malayalam/spoken numbers
      // to digits and strip discarded pre-"alla" values cleanly in the box!
      const cleanedDisplay = formatVoiceTranscriptForDisplay(rawValue);
      committedRef.current = cleanedDisplay;
      setCommittedTranscript(cleanedDisplay);

      const parsedForHouseBurst = parseClinicalVisitTranscript(cleanedDisplay);
      if (parsedForHouseBurst.detectedHouseQuery) {
        const matched = matchMemberBySpokenQuery(
          parsedForHouseBurst.detectedHouseQuery,
        );
        if (matched && matched.id !== selectedMember.id) {
          onSelectMember(matched.id);
        }
      }
      return;
    }

    setInputSource("wispr_flow_os");
    committedRef.current = rawValue;
    setCommittedTranscript(rawValue);

    const parsedForHouse = parseClinicalVisitTranscript(rawValue);
    if (parsedForHouse.detectedHouseQuery) {
      const matched = matchMemberBySpokenQuery(
        parsedForHouse.detectedHouseQuery,
      );
      if (matched && matched.id !== selectedMember.id) {
        onSelectMember(matched.id);
      }
    }
  };

  const handleTextareaBlur = () => {
    if (!committedRef.current) return;
    const cleaned = formatVoiceTranscriptForDisplay(committedRef.current);
    if (cleaned !== committedRef.current) {
      committedRef.current = cleaned;
      setCommittedTranscript(cleaned);
    }
  };

  const handleTextareaPaste = () => {
    pasteFlagRef.current = true;
  };

  const handleTextareaKeyDown = (
    event: React.KeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (event.key === "Enter" && !event.shiftKey) {
      const lastLine =
        committedTranscript.split(/\n/).pop()?.trim() ??
        committedTranscript.trim();
      const cmd = detectWisprVoiceActionCommand(lastLine);
      if (cmd && cmd.action !== "PATCH_VISIT") {
        event.preventDefault();
        handleCompletedUtteranceCommand(lastLine, "wispr_flow_os");
      }
    }
  };

  const stopBrowserMic = () => {
    shouldKeepListeningRef.current = false;
    setIsWebSpeechListening(false);
    speechRecRef.current?.stop();

    if (interimRef.current.trim()) {
      const pending = interimRef.current.trim();
      interimRef.current = "";
      setInterimSpeech("");
      commitAppendedPhrase(pending, "web_speech");
    }
  };

  const startBrowserMicInstance = (lang: "en-IN" | "ml-IN") => {
    const SpeechCtor = getBrowserSpeechRecognitionCtor();
    if (!SpeechCtor) {
      shouldKeepListeningRef.current = false;
      setIsWebSpeechListening(false);
      setWebSpeechStatus(
        "Browser SpeechRecognition is unavailable in this browser. Hold your Wispr Flow hotkey to dictate directly into the notes box.",
      );
      return;
    }

    const recognition = new SpeechCtor();
    recognition.lang = lang;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let newlyFinalized = "";
      let liveInterim = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcriptPiece = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          newlyFinalized += ` ${transcriptPiece}`;
        } else {
          liveInterim += transcriptPiece;
        }
      }

      if (newlyFinalized.trim()) {
        interimRef.current = "";
        setInterimSpeech("");
        commitAppendedPhrase(newlyFinalized.trim(), "web_speech");
      }

      const formattedInterim = formatVoiceTranscriptForDisplay(
        liveInterim.trim(),
      );
      interimRef.current = formattedInterim;
      setInterimSpeech(formattedInterim);
    };

    recognition.onerror = (err) => {
      if (
        err.error === "not-allowed" ||
        err.error === "service-not-allowed" ||
        err.error === "audio-capture"
      ) {
        shouldKeepListeningRef.current = false;
        setIsWebSpeechListening(false);
        setWebSpeechStatus(
          `Microphone error (${err.error}). Allow microphone permission or dictate via Wispr Flow hotkey.`,
        );
      }
    };

    recognition.onend = () => {
      if (interimRef.current.trim()) {
        const leftover = interimRef.current.trim();
        interimRef.current = "";
        setInterimSpeech("");
        commitAppendedPhrase(leftover, "web_speech");
      }

      if (shouldKeepListeningRef.current) {
        try {
          recognition.start();
          return;
        } catch {
          window.setTimeout(() => {
            if (shouldKeepListeningRef.current) {
              startBrowserMicInstance(lang);
            }
          }, 150);
          return;
        }
      }

      setIsWebSpeechListening(false);
    };

    speechRecRef.current = recognition;
    try {
      recognition.start();
    } catch {
      shouldKeepListeningRef.current = false;
      setIsWebSpeechListening(false);
    }
  };

  const toggleBrowserMic = () => {
    stopActiveStream();
    if (isWebSpeechListening) {
      stopBrowserMic();
      return;
    }

    setWebSpeechStatus(null);
    setWisprApiBanner(null);
    setInputSource("web_speech");
    shouldKeepListeningRef.current = true;
    setIsWebSpeechListening(true);
    startBrowserMicInstance(speechLang);
  };

  const changeSpeechLanguage = (nextLang: "en-IN" | "ml-IN") => {
    setSpeechLang(nextLang);
    if (isWebSpeechListening) {
      shouldKeepListeningRef.current = false;
      speechRecRef.current?.stop();
      window.setTimeout(() => {
        shouldKeepListeningRef.current = true;
        setIsWebSpeechListening(true);
        startBrowserMicInstance(nextLang);
      }, 150);
    }
  };

  const toggleWisprCloudApi = async () => {
    stopActiveStream();
    setWebSpeechStatus(null);

    if (!health.wisprFlowApiKeyConfigured && !isWavRecording) {
      setWisprApiBanner(
        "WISPR_FLOW_API_KEY not set — Wispr Flow Desktop/Mobile Hotkey & Browser Mic are active.",
      );
      try {
        await fetch("/api/wispr-transcribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioBase64: "",
            currentPatientName: selectedMember.name,
            textboxContents: committedRef.current,
          }),
        });
      } catch {
        // Non-blocking fallback
      }
      return;
    }

    if (isWavRecording && wavRecorderRef.current) {
      setIsWavRecording(false);
      setAudioLevel(0);
      setIsTranscribingCloud(true);
      try {
        const wavResult = await wavRecorderRef.current.stop();
        wavRecorderRef.current = null;

        const response = await fetch("/api/wispr-transcribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioBase64: wavResult.wavBase64,
            currentPatientName: selectedMember.name,
            textboxContents: committedRef.current,
          }),
        });

        const payload = (await response.json()) as WisprTranscribeResponse;
        if (!payload.ok) {
          setWisprApiBanner(
            payload.errorCode === "KEY_NOT_SET"
              ? "WISPR_FLOW_API_KEY not set — Wispr Flow Desktop/Mobile Hotkey & Browser Mic are active."
              : payload.message,
          );
          return;
        }

        setWisprApiBanner(null);
        commitAppendedPhrase(payload.transcript, "wispr_flow_api");
      } catch (err) {
        setWisprApiBanner(
          err instanceof Error
            ? err.message
            : "Failed to capture 16kHz WAV audio.",
        );
      } finally {
        setIsTranscribingCloud(false);
      }
      return;
    }

    try {
      setWisprApiBanner(null);
      const controller = await startWisprWavRecorder({
        onAudioLevel: (rms) => setAudioLevel(rms),
      });
      wavRecorderRef.current = controller;
      setIsWavRecording(true);
    } catch (err) {
      setWisprApiBanner(
        err instanceof Error
          ? err.message
          : "Microphone access denied.",
      );
    }
  };

  const streamFreshScenario = (scenario: ClinicalTestScenario) => {
    stopActiveStream();
    if (isWebSpeechListening) {
      stopBrowserMic();
    }
    setWisprApiBanner(null);
    setWebSpeechStatus(null);
    setWisprBurstDetected(false);
    setManualOverrides(EMPTY_MANUAL_OVERRIDES);

    onSelectMember(scenario.memberId);
    setInputSource("demo_stream");
    setActiveStreamingId(scenario.id);
    setCommittedTranscript("");
    committedRef.current = "";
    setInterimSpeech("");
    interimRef.current = "";

    const words = scenario.transcript.split(/\s+/);
    let idx = 0;

    streamTimerRef.current = window.setInterval(() => {
      idx += 1;
      const partial = formatVoiceTranscriptForDisplay(
        words.slice(0, idx).join(" "),
      );
      committedRef.current = partial;
      setCommittedTranscript(partial);

      if (idx >= words.length) {
        stopActiveStream();
      }
    }, 60);
  };

  const streamAppendedVoicePhrase = (phrase: string) => {
    stopActiveStream();
    const startingBase = committedRef.current;
    const words = phrase.trim().split(/\s+/);
    let idx = 0;
    setActiveStreamingId("voice-patch");

    streamTimerRef.current = window.setInterval(() => {
      idx += 1;
      const partialPhrase = words.slice(0, idx).join(" ");
      const nextText = appendSpeechSegment(startingBase, partialPhrase);
      committedRef.current = nextText;
      setCommittedTranscript(nextText);

      if (idx >= words.length) {
        stopActiveStream();
        showTransientToast(`Applied correction: "${phrase}"`);
      }
    }, 70);
  };

  const clearIntake = () => {
    stopActiveStream();
    if (isWebSpeechListening) {
      stopBrowserMic();
    }
    committedRef.current = "";
    setCommittedTranscript("");
    interimRef.current = "";
    setInterimSpeech("");
    setManualOverrides(EMPTY_MANUAL_OVERRIDES);
    setWisprBurstDetected(false);
    setCommandToast(null);
  };

  const counts = transcriptParsedVisit.mentionCounts ?? {
    systolicBp: 0,
    diastolicBp: 0,
    bloodSugarMgDl: 0,
    pulseBpm: 0,
    spo2Percent: 0,
    medications: {},
    symptoms: {},
  };

  const setManualBloodPressure = (sys: number, dia: number) => {
    setManualOverrides((prev) => ({
      ...prev,
      systolicBp: {
        value: sys,
        baselineMentionCount: counts.systolicBp,
        previousValue: parsedVisit.systolicBp?.value ?? null,
      },
      diastolicBp: {
        value: dia,
        baselineMentionCount: counts.diastolicBp,
        previousValue: parsedVisit.diastolicBp?.value ?? null,
      },
    }));
  };

  const setManualBloodSugar = (value: number, sugarType: BloodSugarType) => {
    setManualOverrides((prev) => ({
      ...prev,
      bloodSugarMgDl: {
        value,
        sugarType,
        baselineMentionCount: counts.bloodSugarMgDl,
        previousValue: parsedVisit.bloodSugarMgDl?.value ?? null,
      },
    }));
  };

  const setManualPulse = (value: number) => {
    setManualOverrides((prev) => ({
      ...prev,
      pulseBpm: {
        value,
        baselineMentionCount: counts.pulseBpm,
        previousValue: parsedVisit.pulseBpm?.value ?? null,
      },
    }));
  };

  const setManualSpo2 = (value: number) => {
    setManualOverrides((prev) => ({
      ...prev,
      spo2Percent: {
        value,
        baselineMentionCount: counts.spo2Percent,
        previousValue: parsedVisit.spo2Percent?.value ?? null,
      },
    }));
  };

  const setManualMedicationAdherence = (
    genericName: string,
    adherenceStatus: AdherenceStatus,
    dosage?: string,
    brandExamples: string[] = [],
  ) => {
    setManualOverrides((prev) => ({
      ...prev,
      medicationAdherence: {
        ...prev.medicationAdherence,
        [genericName]: {
          genericName,
          dosage,
          brandExamples,
          adherenceStatus,
          baselineMentionCount: counts.medications[genericName] ?? 0,
        },
      },
    }));
  };

  const toggleManualSymptom = (symptomId: string) => {
    const currentlyActive = parsedVisit.symptoms.some(
      (s) => s.id === symptomId,
    );
    setManualOverrides((prev) => ({
      ...prev,
      symptoms: {
        ...prev.symptoms,
        [symptomId]: {
          selected: !currentlyActive,
          baselineMentionCount: counts.symptoms[symptomId] ?? 0,
        },
      },
    }));
  };

  return {
    committedTranscript,
    interimSpeech,
    parsedVisit,
    activeManualFields,
    inputSource,
    setInputSource,
    wisprBurstDetected,
    speechLang,
    changeSpeechLanguage,
    isWebSpeechListening,
    webSpeechStatus,
    toggleBrowserMic,
    isWavRecording,
    audioLevel,
    isTranscribingCloud,
    wisprApiBanner,
    setWisprApiBanner,
    toggleWisprCloudApi,
    activeStreamingId,
    commandToast,
    handleTextareaChange,
    handleTextareaBlur,
    handleTextareaPaste,
    handleTextareaKeyDown,
    streamFreshScenario,
    streamAppendedVoicePhrase,
    clearIntake,
    setManualBloodPressure,
    setManualBloodSugar,
    setManualPulse,
    setManualSpo2,
    setManualMedicationAdherence,
    toggleManualSymptom,
  };
}
