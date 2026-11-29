"use client";

import { useState } from "react";
import type { HouseholdMember, TriageLevel, VisitRecord } from "@/types/clinical";

interface WardQueueProps {
  households: readonly HouseholdMember[];
  visits: readonly VisitRecord[];
  selectedMemberId: string;
  onSelectMember: (memberId: string) => void;
}

function getStatusDotColor(triageLevel: TriageLevel | undefined): {
  dotClass: string;
  title: string;
} {
  if (!triageLevel) {
    return { dotClass: "bg-[var(--ink-muted)]", title: "Pending today's visit" };
  }
  if (triageLevel === "urgent_phc_referral") {
    return { dotClass: "bg-[var(--urgent-accent)]", title: "Urgent PHC referral" };
  }
  if (
    triageLevel === "high_risk_followup" ||
    triageLevel === "refill_needed"
  ) {
    return {
      dotClass: "bg-[var(--caution-accent)]",
      title: "Follow-up / refill needed",
    };
  }
  return { dotClass: "bg-[var(--routine-dot)]", title: "Routine controlled" };
}

export function WardQueue({
  households,
  visits,
  selectedMemberId,
  onSelectMember,
}: WardQueueProps) {
  const [query, setQuery] = useState("");

  const latestVisitByMember = new Map<string, VisitRecord>();
  for (const v of visits) {
    if (!latestVisitByMember.has(v.householdMemberId)) {
      latestVisitByMember.set(v.householdMemberId, v);
    }
  }

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = households.filter((m) => {
    if (!normalizedQuery) return true;
    const text = `${m.houseNumber} #${m.houseNumber} ${m.name} ${m.malayalamName} ${m.conditions.join(" ")}`.toLowerCase();
    return text.includes(normalizedQuery);
  });

  return (
    <>
      {/* Mobile Compact Patient Selector Bar */}
      <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-rail)] p-2.5 lg:hidden">
        <div className="flex items-center justify-between gap-2.5">
          <label
            htmlFor="mobile-patient-select"
            className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]"
          >
            Patient
          </label>
          <select
            id="mobile-patient-select"
            value={selectedMemberId}
            onChange={(e) => onSelectMember(e.target.value)}
            className="flex-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2.5 py-1.5 text-[13px] font-medium text-[var(--ink-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          >
            {households.map((member) => {
              const latest = latestVisitByMember.get(member.id);
              const statusText = latest
                ? latest.triage.level === "urgent_phc_referral"
                  ? " · Urgent"
                  : " · Recorded"
                : "";
              return (
                <option
                  key={member.id}
                  value={member.id}
                  className="bg-[var(--bg-rail)] text-[var(--ink-primary)]"
                >
                  #{member.houseNumber} {member.name}, {member.age}
                  {member.gender} ({member.malayalamName}){statusText}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* Desktop Left Rail (280px) */}
      <aside
        aria-label="Household Register"
        className="hidden self-start rounded-md border border-[var(--border-hairline)] bg-[var(--bg-rail)] lg:flex lg:w-[280px] lg:shrink-0 lg:flex-col"
      >
        <div className="border-b border-[var(--border-hairline)] px-3 py-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
              Household Register
            </h2>
            <span className="clinical-num text-[11px] text-[var(--ink-muted)]">
              {latestVisitByMember.size}/{households.length} seen
            </span>
          </div>

          <div className="mt-2">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by house # or name..."
              aria-label="Filter households by house number or name"
              className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2.5 py-1.5 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        </div>

        <ul className="divide-y divide-[var(--border-hairline)]">
          {filtered.length === 0 ? (
            <li className="px-3 py-4 text-[12px] text-[var(--ink-muted)]">
              No matching households.
            </li>
          ) : (
            filtered.map((member) => {
              const isSelected = member.id === selectedMemberId;
              const latestVisit = latestVisitByMember.get(member.id);
              const statusDot = getStatusDotColor(latestVisit?.triage.level);

              return (
                <li key={member.id}>
                  <button
                    type="button"
                    onClick={() => onSelectMember(member.id)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition ${
                      isSelected
                        ? "border-l-[3px] border-l-[var(--accent-primary)] bg-[var(--bg-hover)] pl-[9px]"
                        : "hover:bg-[var(--bg-hover)]/65"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2">
                        <span className="clinical-num font-mono text-[12px] font-medium text-[var(--ink-secondary)]">
                          #{member.houseNumber}
                        </span>
                        <span className="truncate text-[13px] font-semibold text-[var(--ink-primary)]">
                          {member.name}, {member.age}
                          {member.gender}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[var(--ink-secondary)]">
                        <span>{member.malayalamName}</span>
                        {member.isPalliative && (
                          <span className="text-[11px] text-[var(--ink-muted)]">
                            · Palliative
                          </span>
                        )}
                      </div>
                    </div>

                    <span
                      title={statusDot.title}
                      aria-label={statusDot.title}
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDot.dotClass}`}
                    />
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </aside>
    </>
  );
}
