"use client";

import { useState } from "react";
import { generateBilingualReadback } from "@/lib/clinical/readback";
import { playClinicalReadbackAudio } from "@/lib/clinical/tts-player";
import {
  exportVisitsToCsv,
  exportVisitsToJson,
  formatShailiSummaryText,
  triggerBrowserDownload,
} from "@/lib/storage/visit-store";
import type { HouseholdMember, TriageLevel, VisitRecord } from "@/types/clinical";

interface VisitsDashboardProps {
  visits: VisitRecord[];
  households: readonly HouseholdMember[];
  onSyncOfflineQueue: () => void;
  onResetDemoData: () => void;
  onSelectMember: (memberId: string) => void;
}

function formatShortTime(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) {
    return "—";
  }
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function getTriageTag(level: TriageLevel): { label: string; className: string } {
  if (level === "urgent_phc_referral") {
    return {
      label: "Urgent",
      className:
        "border-[var(--urgent-border)] bg-[var(--urgent-bg)] text-[var(--urgent-text)]",
    };
  }
  if (level === "high_risk_followup") {
    return {
      label: "High-Risk",
      className:
        "border-[var(--caution-border)] bg-[var(--caution-bg)] text-[var(--caution-text)]",
    };
  }
  if (level === "refill_needed") {
    return {
      label: "Refill",
      className:
        "border-[var(--caution-border)] bg-[var(--caution-bg)] text-[var(--caution-text)]",
    };
  }
  return {
    label: "Routine",
    className:
      "border-[var(--routine-border)] bg-[var(--routine-bg)] text-[var(--routine-text)]",
  };
}

export function VisitsDashboard({
  visits,
  households,
  onSyncOfflineQueue,
  onResetDemoData,
  onSelectMember,
}: VisitsDashboardProps) {
  const [expanded, setExpanded] = useState(false);
  const [showShailiPreview, setShowShailiPreview] = useState(false);
  const [copiedShaili, setCopiedShaili] = useState(false);

  const memberMap = new Map(households.map((m) => [m.id, m]));
  const queuedCount = visits.filter(
    (v) => v.syncStatus === "queued_offline",
  ).length;
  const urgentCount = visits.filter(
    (v) => v.triage.level === "urgent_phc_referral",
  ).length;

  const shailiText = formatShailiSummaryText(visits, households);

  const handleCopyShaili = async () => {
    try {
      await navigator.clipboard.writeText(shailiText);
    } catch {
      const temp = document.createElement("textarea");
      temp.value = shailiText;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand("copy");
      document.body.removeChild(temp);
    }
    setCopiedShaili(true);
    window.setTimeout(() => setCopiedShaili(false), 2500);
  };

  return (
    <section
      aria-label="Saved Today Log"
      className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-sheet)]"
    >
      {/* Compact Collapsible Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex items-center gap-2 text-left"
        >
          <svg
            className={`h-3.5 w-3.5 text-[var(--ink-secondary)] transition-transform ${
              expanded ? "rotate-90" : ""
            }`}
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          >
            <path
              d="M6 4l4 4-4 4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="clinical-num text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
            Saved Today Log ({visits.length})
          </span>
          {urgentCount > 0 && (
            <span className="clinical-num text-[11px] font-medium text-[var(--urgent-text)]">
              · {urgentCount} urgent
            </span>
          )}
          {queuedCount > 0 && (
            <span className="clinical-num text-[11px] font-medium text-[var(--caution-text)]">
              · {queuedCount} offline
            </span>
          )}
        </button>

        {/* Clean Action Links */}
        <div className="flex flex-wrap items-center gap-3 text-[12px]">
          {queuedCount > 0 && (
            <button
              type="button"
              onClick={onSyncOfflineQueue}
              className="font-semibold text-[var(--routine-text)] underline hover:text-[var(--ink-primary)]"
            >
              Sync Offline ({queuedCount})
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyShaili}
            className="font-medium text-[var(--ink-secondary)] underline hover:text-[var(--ink-primary)]"
          >
            {copiedShaili ? "Copied Shaili Text" : "Copy Shaili Text"}
          </button>
          <button
            type="button"
            onClick={() =>
              triggerBrowserDownload(
                exportVisitsToCsv(visits, households),
                "arogyavani-ward7-register.csv",
                "text/csv;charset=utf-8;",
              )
            }
            className="font-medium text-[var(--ink-secondary)] underline hover:text-[var(--ink-primary)]"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={() =>
              triggerBrowserDownload(
                exportVisitsToJson(visits, households),
                "arogyavani-ward7-ehealth.json",
                "application/json;charset=utf-8;",
              )
            }
            className="font-medium text-[var(--ink-secondary)] underline hover:text-[var(--ink-primary)]"
          >
            Export JSON
          </button>
          <button
            type="button"
            onClick={onResetDemoData}
            className="font-medium text-[var(--ink-muted)] underline hover:text-[var(--urgent-text)]"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Expanded Compact Clinical Table */}
      {expanded && (
        <div className="border-t border-[var(--border-hairline)]">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                  <th className="px-3 py-2">Time</th>
                  <th className="px-3 py-2">Patient</th>
                  <th className="px-3 py-2">BP</th>
                  <th className="px-3 py-2">Glucose</th>
                  <th className="px-3 py-2">SpO2 / Pulse</th>
                  <th className="px-3 py-2">Triage</th>
                  <th className="px-3 py-2">Sync</th>
                  <th className="px-3 py-2 text-right">Audio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {visits.map((visit) => {
                  const member = memberMap.get(visit.householdMemberId);
                  const triageTag = getTriageTag(visit.triage.level);

                  return (
                    <tr key={visit.id} className="hover:bg-[var(--bg-hover)]">
                      <td className="clinical-num whitespace-nowrap px-3 py-2 text-[var(--ink-secondary)]">
                        {formatShortTime(visit.timestamp)}
                      </td>
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (member) onSelectMember(member.id);
                          }}
                          className="font-medium text-[var(--ink-primary)] hover:underline"
                        >
                          {member
                            ? `#${member.houseNumber} ${member.name}`
                            : visit.householdMemberId}
                        </button>
                      </td>
                      <td className="clinical-num whitespace-nowrap px-3 py-2 font-medium text-[var(--ink-primary)]">
                        {visit.systolicBp && visit.diastolicBp
                          ? `${visit.systolicBp.value}/${visit.diastolicBp.value}`
                          : visit.systolicBp
                            ? `${visit.systolicBp.value}`
                            : "—"}
                      </td>
                      <td className="clinical-num whitespace-nowrap px-3 py-2 font-medium text-[var(--ink-primary)]">
                        {visit.bloodSugarMgDl
                          ? `${visit.bloodSugarMgDl.value} (${visit.bloodSugarType})`
                          : "—"}
                      </td>
                      <td className="clinical-num whitespace-nowrap px-3 py-2 text-[var(--ink-secondary)]">
                        {visit.spo2Percent ? `${visit.spo2Percent.value}%` : "—"}{" "}
                        / {visit.pulseBpm ? `${visit.pulseBpm.value}` : "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span
                          className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-semibold ${triageTag.className}`}
                        >
                          {triageTag.label}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-[var(--ink-secondary)]">
                        {visit.syncStatus === "synced" ? "Synced" : "Offline"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            const rb = generateBilingualReadback(visit, member);
                            void playClinicalReadbackAudio(rb, "en-ml");
                          }}
                          className="text-[var(--ink-secondary)] underline hover:text-[var(--ink-primary)]"
                        >
                          Play
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="rounded-b-md border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-2">
            <button
              type="button"
              onClick={() => setShowShailiPreview((curr) => !curr)}
              className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              {showShailiPreview
                ? "Hide Shaili Text Preview"
                : "View Shaili Text Preview"}
            </button>

            {showShailiPreview && (
              <pre className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] p-3 font-mono text-[11px] leading-relaxed text-[var(--ink-primary)]">
                {shailiText}
              </pre>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
