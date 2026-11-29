export type Gender = "M" | "F" | "Other";

export type BloodSugarType = "RBS" | "FBS";

export type AdherenceStatus =
  | "regular"
  | "missed_doses"
  | "stopped"
  | "out_of_stock";

export type GuardrailSeverity = "block_save" | "warning";

export type TriageLevel =
  | "routine"
  | "refill_needed"
  | "high_risk_followup"
  | "urgent_phc_referral";

export type VoiceInputSource =
  | "wispr_flow_os"
  | "wispr_flow_api"
  | "web_speech"
  | "demo_stream";

export type SyncStatus = "queued_offline" | "synced";

export type ClinicalCondition =
  | "Hypertension"
  | "Type 2 Diabetes"
  | "Dyslipidemia"
  | "Coronary Artery Disease"
  | "Post-Stroke Hemiparesis"
  | "Chronic Kidney Disease";

export interface BaselineBp {
  systolic: number;
  diastolic: number;
}

export interface BaselineSugar {
  valueMgDl: number;
  type: BloodSugarType;
}

export interface PrescribedMedication {
  genericName: string;
  brandName: string;
  dosage: string;
  schedule: string;
}

export interface HouseholdMember {
  id: string;
  wardNumber: number;
  houseNumber: string;
  name: string;
  malayalamName: string;
  age: number;
  gender: Gender;
  conditions: ClinicalCondition[];
  baselineBp: BaselineBp;
  baselineSugar: BaselineSugar;
  prescribedMeds: PrescribedMedication[];
  isPalliative: boolean;
  lastVisitDate: string;
}

export interface ExtractedVitalField<T> {
  value: T;
  rawMatchedText: string;
  previousStruckOutValue?: T;
  unit: string;
  confidence: number;
}

export interface MedicationMention {
  spokenName: string;
  matchedGenericName: string;
  brandExamples: string[];
  dosage?: string;
  adherenceStatus: AdherenceStatus;
  daysStopped?: number;
  confidence: number;
}

export interface SymptomMatch {
  id: string;
  englishLabel: string;
  malayalamLabel: string;
  matchedPhrase: string;
  isRedFlag: boolean;
}

export interface GuardrailIssue {
  field: string;
  invalidValue: number | string;
  reasonEnglish: string;
  promptMalayalam: string;
  severity: GuardrailSeverity;
}

export interface TriageResult {
  level: TriageLevel;
  title: string;
  reasons: string[];
  recommendedActionMalayalam: string;
  recommendedActionEnglish: string;
}

export interface VisitRecord {
  id: string;
  householdMemberId: string;
  timestamp: string;
  inputSource: VoiceInputSource;
  rawTranscript: string;
  systolicBp: ExtractedVitalField<number> | null;
  diastolicBp: ExtractedVitalField<number> | null;
  bloodSugarMgDl: ExtractedVitalField<number> | null;
  bloodSugarType: BloodSugarType;
  pulseBpm: ExtractedVitalField<number> | null;
  spo2Percent: ExtractedVitalField<number> | null;
  medications: MedicationMention[];
  symptoms: SymptomMatch[];
  guardrailIssues: GuardrailIssue[];
  triage: TriageResult;
  syncStatus: SyncStatus;
}

export interface VitalMentionCounts {
  systolicBp: number;
  diastolicBp: number;
  bloodSugarMgDl: number;
  pulseBpm: number;
  spo2Percent: number;
  medications: Record<string, number>;
  symptoms: Record<string, number>;
}

export interface ParsedClinicalVisit {
  rawTranscript: string;
  normalizedTranscript?: string;
  colloquialReplacements?: Array<{ spoken: string; canonical: string }>;
  detectedHouseQuery?: string;
  systolicBp: ExtractedVitalField<number> | null;
  diastolicBp: ExtractedVitalField<number> | null;
  bloodSugarMgDl: ExtractedVitalField<number> | null;
  bloodSugarType: BloodSugarType;
  pulseBpm: ExtractedVitalField<number> | null;
  spo2Percent: ExtractedVitalField<number> | null;
  medications: MedicationMention[];
  symptoms: SymptomMatch[];
  mentionCounts?: VitalMentionCounts;
}

export type WisprVoiceActionCommand =
  | { action: "SAVE_VISIT" }
  | { action: "READ_BACK" }
  | { action: "NEXT_HOUSE" }
  | { action: "SELECT_HOUSE"; query: string }
  | { action: "PATCH_VISIT"; patchText: string };
