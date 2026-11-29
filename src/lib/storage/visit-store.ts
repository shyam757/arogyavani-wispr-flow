import {
  WARD_7_HOUSEHOLDS,
  WARD_METADATA,
} from "@/data/ward-households";
import {
  evaluateClinicalTriage,
  validatePhysiologicalBounds,
} from "@/lib/clinical/guardrails";
import { parseClinicalVisitTranscript } from "@/lib/clinical/parser";
import type {
  GuardrailIssue,
  HouseholdMember,
  ParsedClinicalVisit,
  SyncStatus,
  VisitRecord,
  VoiceInputSource,
} from "@/types/clinical";

export const VISITS_STORAGE_KEY = "arogyavani.ward7.visits.v1";
export const NETWORK_MODE_STORAGE_KEY = "arogyavani.ward7.network_mode.v1";

export type NetworkSimulationMode = "online_4g" | "offline_rural_ward";

function buildSeededVisit(params: {
  id: string;
  householdMemberId: string;
  timestamp: string;
  inputSource: VoiceInputSource;
  rawTranscript: string;
  syncStatus: SyncStatus;
}): VisitRecord {
  const parsed = parseClinicalVisitTranscript(params.rawTranscript);
  const guardrailIssues = validatePhysiologicalBounds(parsed);
  const triage = evaluateClinicalTriage(parsed);

  return {
    id: params.id,
    householdMemberId: params.householdMemberId,
    timestamp: params.timestamp,
    inputSource: params.inputSource,
    rawTranscript: params.rawTranscript,
    systolicBp: parsed.systolicBp,
    diastolicBp: parsed.diastolicBp,
    bloodSugarMgDl: parsed.bloodSugarMgDl,
    bloodSugarType: parsed.bloodSugarType,
    pulseBpm: parsed.pulseBpm,
    spo2Percent: parsed.spo2Percent,
    medications: parsed.medications,
    symptoms: parsed.symptoms,
    guardrailIssues,
    triage,
    syncStatus: params.syncStatus,
  };
}

/**
 * Two realistic morning doorstep visits pre-populated so the Ward 7 Register
 * tab immediately demonstrates both synced 4G and offline rural-ward records.
 */
export function createInitialSeededVisits(): VisitRecord[] {
  return [
    buildSeededVisit({
      id: "visit-seed-morning-115",
      householdMemberId: "ward7-h115-shantha",
      timestamp: "2026-11-29T09:15:00+05:30",
      inputSource: "wispr_flow_os",
      rawTranscript:
        "House 115 Shantha, BP 154 by 94, random sugar 228, pulse 82, SpO2 98, Amaryl 2mg theernnu poyi randu divasamaayi, Metformin 500 regular aayi kazhikkunnundu, kaalil neeru undu",
      syncStatus: "queued_offline",
    }),
    buildSeededVisit({
      id: "visit-seed-morning-129",
      householdMemberId: "ward7-h129-naseema",
      timestamp: "2026-11-29T08:40:00+05:30",
      inputSource: "wispr_flow_os",
      rawTranscript:
        "House 129 Naseema, BP 128 by 80, FBS 118, pulse 76, SpO2 99, Metformin 1000 regular aayi kazhikkunnundu, Telma 40 regular",
      syncStatus: "synced",
    }),
  ];
}

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function loadVisitRecords(): VisitRecord[] {
  if (!isBrowser()) {
    return createInitialSeededVisits();
  }

  try {
    const raw = window.localStorage.getItem(VISITS_STORAGE_KEY);
    if (!raw) {
      const seeded = createInitialSeededVisits();
      window.localStorage.setItem(VISITS_STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      const seeded = createInitialSeededVisits();
      window.localStorage.setItem(VISITS_STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    return parsed as VisitRecord[];
  } catch {
    return createInitialSeededVisits();
  }
}

export function persistVisitRecords(visits: VisitRecord[]): VisitRecord[] {
  if (isBrowser()) {
    try {
      window.localStorage.setItem(VISITS_STORAGE_KEY, JSON.stringify(visits));
    } catch {
      // Ignore quota/private-mode storage exceptions gracefully
    }
  }
  return visits;
}

export function getNetworkSimulationMode(): NetworkSimulationMode {
  if (!isBrowser()) {
    return "online_4g";
  }
  const stored = window.localStorage.getItem(NETWORK_MODE_STORAGE_KEY);
  return stored === "offline_rural_ward" ? "offline_rural_ward" : "online_4g";
}

/**
 * Transitions all `queued_offline` records to `synced` when 4G connectivity
 * returns on the ward round.
 */
export function syncQueuedOfflineVisits(
  existingVisits?: VisitRecord[],
): { syncedCount: number; visits: VisitRecord[] } {
  const current = existingVisits ?? loadVisitRecords();
  let syncedCount = 0;

  const updated = current.map((visit) => {
    if (visit.syncStatus === "queued_offline") {
      syncedCount += 1;
      return { ...visit, syncStatus: "synced" as const };
    }
    return visit;
  });

  if (syncedCount > 0) {
    persistVisitRecords(updated);
  }

  return { syncedCount, visits: updated };
}

/**
 * Switches between "Online 4G" and "Offline Rural Ward" simulation modes.
 * Switching back to `online_4g` automatically flushes `queued_offline` -> `synced`.
 */
export function setNetworkSimulationMode(
  mode: NetworkSimulationMode,
): { mode: NetworkSimulationMode; syncedCount: number; visits: VisitRecord[] } {
  if (isBrowser()) {
    try {
      window.localStorage.setItem(NETWORK_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  }

  if (mode === "online_4g") {
    const { syncedCount, visits } = syncQueuedOfflineVisits();
    return { mode, syncedCount, visits };
  }

  return {
    mode,
    syncedCount: 0,
    visits: loadVisitRecords(),
  };
}

export interface SaveVisitParams {
  householdMemberId: string;
  inputSource: VoiceInputSource;
  parsedVisit: ParsedClinicalVisit;
  networkMode?: NetworkSimulationMode;
}

export interface SaveVisitResult {
  ok: boolean;
  record?: VisitRecord;
  visits: VisitRecord[];
  blockingIssues: GuardrailIssue[];
}

/**
 * Validates physiological safety guardrails and persists a new `VisitRecord`
 * (tagged `queued_offline` when in Offline Rural Ward mode, or `synced` on Online 4G).
 */
export function saveClinicalVisitRecord(
  params: SaveVisitParams,
): SaveVisitResult {
  const guardrailIssues = validatePhysiologicalBounds(params.parsedVisit);
  const blockingIssues = guardrailIssues.filter(
    (issue) => issue.severity === "block_save",
  );

  const currentVisits = loadVisitRecords();
  if (blockingIssues.length > 0) {
    return {
      ok: false,
      visits: currentVisits,
      blockingIssues,
    };
  }

  const effectiveNetworkMode =
    params.networkMode ?? getNetworkSimulationMode();
  const syncStatus: SyncStatus =
    effectiveNetworkMode === "offline_rural_ward"
      ? "queued_offline"
      : "synced";

  const triage = evaluateClinicalTriage(params.parsedVisit);

  const record: VisitRecord = {
    id: `visit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    householdMemberId: params.householdMemberId,
    timestamp: new Date().toISOString(),
    inputSource: params.inputSource,
    rawTranscript: params.parsedVisit.rawTranscript,
    systolicBp: params.parsedVisit.systolicBp,
    diastolicBp: params.parsedVisit.diastolicBp,
    bloodSugarMgDl: params.parsedVisit.bloodSugarMgDl,
    bloodSugarType: params.parsedVisit.bloodSugarType,
    pulseBpm: params.parsedVisit.pulseBpm,
    spo2Percent: params.parsedVisit.spo2Percent,
    medications: params.parsedVisit.medications,
    symptoms: params.parsedVisit.symptoms,
    guardrailIssues,
    triage,
    syncStatus,
  };

  const nextVisits = [record, ...currentVisits];
  persistVisitRecords(nextVisits);

  return {
    ok: true,
    record,
    visits: nextVisits,
    blockingIssues: [],
  };
}

/**
 * Restores the 2 default realistic morning Ward 7 visits and resets network
 * simulator state for clean judge/demo replays.
 */
export function resetDemoData(): VisitRecord[] {
  const seeded = createInitialSeededVisits();
  if (isBrowser()) {
    try {
      window.localStorage.setItem(VISITS_STORAGE_KEY, JSON.stringify(seeded));
      window.localStorage.setItem(NETWORK_MODE_STORAGE_KEY, "online_4g");
    } catch {
      // Ignore storage errors
    }
  }
  return seeded;
}

function resolveHouseholdLookup(
  households: readonly HouseholdMember[],
): Map<string, HouseholdMember> {
  return new Map(households.map((member) => [member.id, member]));
}

/**
 * Formats a concise Kerala eHealth / Shaili NCD & Palliative Ward 7 summary
 * ready for WhatsApp / PHC JPHN / Medical Officer handoff.
 */
export function formatShailiSummaryText(
  visitsOrSingle?: VisitRecord | VisitRecord[],
  households: readonly HouseholdMember[] = WARD_7_HOUSEHOLDS,
): string {
  const visits =
    visitsOrSingle === undefined
      ? loadVisitRecords()
      : Array.isArray(visitsOrSingle)
        ? visitsOrSingle
        : [visitsOrSingle];

  const memberMap = resolveHouseholdLookup(households);
  const urgentCount = visits.filter(
    (v) => v.triage.level === "urgent_phc_referral",
  ).length;
  const highRiskCount = visits.filter(
    (v) => v.triage.level === "high_risk_followup",
  ).length;
  const queuedCount = visits.filter(
    (v) => v.syncStatus === "queued_offline",
  ).length;

  const lines: string[] = [
    `AROGYAVANI — KERALA SHAILI / EHEALTH NCD & PALLIATIVE REGISTER`,
    `${WARD_METADATA.wardName} · ${WARD_METADATA.phcName}`,
    `Visits: ${visits.length} | Urgent: ${urgentCount} | High-Risk: ${highRiskCount} | Offline Queued: ${queuedCount}`,
    `------------------------------------------------------------`,
  ];

  for (const visit of visits) {
    const member = memberMap.get(visit.householdMemberId);
    const patientTitle = member
      ? `#${member.houseNumber} ${member.name} (${member.malayalamName}, ${member.age}${member.gender}${member.isPalliative ? ", Palliative" : ""})`
      : visit.householdMemberId;

    const vitalsParts: string[] = [];
    if (visit.systolicBp && visit.diastolicBp) {
      vitalsParts.push(`BP ${visit.systolicBp.value}/${visit.diastolicBp.value} mmHg`);
    } else if (visit.systolicBp) {
      vitalsParts.push(`BP ${visit.systolicBp.value} mmHg`);
    }
    if (visit.bloodSugarMgDl) {
      vitalsParts.push(
        `${visit.bloodSugarType} ${visit.bloodSugarMgDl.value} mg/dL`,
      );
    }
    if (visit.pulseBpm) {
      vitalsParts.push(`Pulse ${visit.pulseBpm.value} bpm`);
    }
    if (visit.spo2Percent) {
      vitalsParts.push(`SpO2 ${visit.spo2Percent.value}%`);
    }

    const medsSummary =
      visit.medications.length > 0
        ? visit.medications
            .map(
              (m) =>
                `${m.matchedGenericName}${m.dosage ? ` ${m.dosage}` : ""} [${m.adherenceStatus}${m.daysStopped ? `, ${m.daysStopped}d` : ""}]`,
            )
            .join("; ")
        : "No changes noted";

    const symptomsSummary =
      visit.symptoms.length > 0
        ? visit.symptoms
            .map((s) => `${s.englishLabel} (${s.malayalamLabel})`)
            .join(", ")
        : "None";

    lines.push(
      `${patientTitle}`,
      `  Vitals:   ${vitalsParts.length > 0 ? vitalsParts.join(" · ") : "Not recorded"}`,
      `  Meds:     ${medsSummary}`,
      `  Symptoms: ${symptomsSummary}`,
      `  Triage:   [${visit.triage.level.toUpperCase()}] ${visit.triage.title}`,
      `  Action:   ${visit.triage.recommendedActionEnglish}`,
      `  Sync:     ${visit.syncStatus === "synced" ? "Synced" : "Queued Offline"}`,
      ``,
    );
  }

  return lines.join("\n").trim();
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports `VisitRecord[]` to an RFC-4180 UTF-8 CSV string (including BOM so
 * Malayalam script opens cleanly in Excel / LibreOffice at the PHC).
 */
export function exportVisitsToCsv(
  visits?: VisitRecord[],
  households: readonly HouseholdMember[] = WARD_7_HOUSEHOLDS,
): string {
  const records = visits ?? loadVisitRecords();
  const memberMap = resolveHouseholdLookup(households);

  const headers = [
    "visit_id",
    "timestamp",
    "ward_number",
    "house_number",
    "patient_name",
    "malayalam_name",
    "age",
    "gender",
    "is_palliative",
    "input_source",
    "systolic_bp_mmhg",
    "diastolic_bp_mmhg",
    "blood_sugar_mg_dl",
    "blood_sugar_type",
    "pulse_bpm",
    "spo2_percent",
    "medications",
    "symptoms",
    "triage_level",
    "triage_title",
    "recommended_action_en",
    "sync_status",
    "raw_transcript",
  ];

  const rows = records.map((visit) => {
    const member = memberMap.get(visit.householdMemberId);
    const medsFormatted = visit.medications
      .map(
        (m) =>
          `${m.matchedGenericName}${m.dosage ? ` ${m.dosage}` : ""} (${m.adherenceStatus}${m.daysStopped ? ` ${m.daysStopped}d` : ""})`,
      )
      .join("; ");
    const symptomsFormatted = visit.symptoms
      .map((s) => `${s.englishLabel} / ${s.malayalamLabel}`)
      .join("; ");

    return [
      visit.id,
      visit.timestamp,
      member?.wardNumber ?? WARD_METADATA.wardNumber,
      member?.houseNumber ?? "",
      member?.name ?? visit.householdMemberId,
      member?.malayalamName ?? "",
      member?.age ?? "",
      member?.gender ?? "",
      member?.isPalliative ?? false,
      visit.inputSource,
      visit.systolicBp?.value ?? "",
      visit.diastolicBp?.value ?? "",
      visit.bloodSugarMgDl?.value ?? "",
      visit.bloodSugarMgDl ? visit.bloodSugarType : "",
      visit.pulseBpm?.value ?? "",
      visit.spo2Percent?.value ?? "",
      medsFormatted,
      symptomsFormatted,
      visit.triage.level,
      visit.triage.title,
      visit.triage.recommendedActionEnglish,
      visit.syncStatus,
      visit.rawTranscript,
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  return `\uFEFF${[headers.join(","), ...rows].join("\n")}`;
}

/**
 * Exports `VisitRecord[]` to a structured Kerala eHealth / Shaili JSON string.
 */
export function exportVisitsToJson(
  visits?: VisitRecord[],
  households: readonly HouseholdMember[] = WARD_7_HOUSEHOLDS,
): string {
  const records = visits ?? loadVisitRecords();
  const memberMap = resolveHouseholdLookup(households);

  const payload = {
    schema: "arogyavani.kerala-ehealth.shaili.v1",
    exportedAt: new Date().toISOString(),
    ward: WARD_METADATA,
    totalVisits: records.length,
    visits: records.map((visit) => {
      const member = memberMap.get(visit.householdMemberId);
      return {
        ...visit,
        patient: member
          ? {
              houseNumber: member.houseNumber,
              name: member.name,
              malayalamName: member.malayalamName,
              age: member.age,
              gender: member.gender,
              isPalliative: member.isPalliative,
            }
          : null,
      };
    }),
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Browser helper to trigger a client-side file download for CSV or JSON exports.
 */
export function triggerBrowserDownload(
  content: string,
  filename: string,
  mimeType: string,
): void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
