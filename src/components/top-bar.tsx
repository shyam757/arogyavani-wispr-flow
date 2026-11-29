"use client";

import { useEffect, useRef, useState } from "react";
import { WARD_7_HOUSEHOLDS, WARD_METADATA } from "@/data/ward-households";
import {
  CLINICAL_TEST_SCENARIOS,
  type ClinicalTestScenario,
  type HealthStatusSummary,
} from "@/hooks/use-voice-intake";
import {
  buildWisprDictionaryContext,
  formatWisprPersonalDictionaryText,
} from "@/lib/clinical/formulary";
import type { NetworkSimulationMode } from "@/lib/storage/visit-store";

export type ThemeMode = "light" | "dark";

interface TopBarProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  networkMode: NetworkSimulationMode;
  queuedOfflineCount: number;
  onToggleNetworkMode: () => void;
  health: HealthStatusSummary;
  onSelectScenario: (scenario: ClinicalTestScenario) => void;
  onTestWisprCloudWav: () => void;
  isWavRecording: boolean;
  isTranscribingCloud: boolean;
  wisprApiBanner: string | null;
}

export function TopBar({
  theme,
  onToggleTheme,
  networkMode,
  queuedOfflineCount,
  onToggleNetworkMode,
  health,
  onSelectScenario,
  onTestWisprCloudWav,
  isWavRecording,
  isTranscribingCloud,
  wisprApiBanner,
}: TopBarProps) {
  const [openMenu, setOpenMenu] = useState<"scenarios" | "system" | null>(null);
  const [copiedDictionary, setCopiedDictionary] = useState(false);
  const navControlsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        navControlsRef.current &&
        !navControlsRef.current.contains(event.target as Node)
      ) {
        setOpenMenu(null);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const isOffline = networkMode === "offline_rural_ward";
  const dictionaryCount = buildWisprDictionaryContext(WARD_7_HOUSEHOLDS).length;

  const handleCopyPhcDictionary = async () => {
    const text = formatWisprPersonalDictionaryText(WARD_7_HOUSEHOLDS);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const temp = document.createElement("textarea");
      temp.value = text;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand("copy");
      document.body.removeChild(temp);
    }
    setCopiedDictionary(true);
    window.setTimeout(() => setCopiedDictionary(false), 2500);
  };

  return (
    <header className="sticky top-0 z-30 h-12 border-b border-[var(--border-hairline)] bg-[var(--bg-rail)]">
      <div className="mx-auto flex h-full max-w-[1040px] items-center justify-between px-4">
        {/* Left: Wordmark + Ward Context */}
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="text-[15px] font-semibold tracking-tight text-[var(--ink-primary)]">
            ArogyaVani
          </span>
          <span
            className="h-3.5 w-px bg-[var(--border-hairline)]"
            aria-hidden="true"
          />
          <span className="truncate text-[12px] text-[var(--ink-secondary)]">
            {WARD_METADATA.wardName} · {WARD_METADATA.phcName}
          </span>
        </div>

        {/* Right: Offline Queue + Scenarios + System + Light/Dark Toggle */}
        <div ref={navControlsRef} className="relative flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleNetworkMode}
            title="Switch between Online 4G and Offline Rural Ward mode"
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium transition ${
              isOffline || queuedOfflineCount > 0
                ? "border border-[var(--caution-border)] bg-[var(--caution-bg)] text-[var(--caution-text)]"
                : "text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isOffline || queuedOfflineCount > 0
                  ? "bg-[var(--caution-accent)]"
                  : "bg-[var(--routine-dot)]"
              }`}
            />
            <span className="clinical-num hidden sm:inline">
              {isOffline
                ? `Offline Mode (${queuedOfflineCount})`
                : `Offline Queue (${queuedOfflineCount})`}
            </span>
            <span className="clinical-num sm:hidden">
              Queue ({queuedOfflineCount})
            </span>
          </button>

          {/* Discreet Test Scenarios Dropdown */}
          <div className="relative">
            <button
              type="button"
              aria-expanded={openMenu === "scenarios"}
              onClick={() =>
                setOpenMenu((curr) =>
                  curr === "scenarios" ? null : "scenarios",
                )
              }
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-sheet)] px-2.5 py-1 text-[12px] font-medium text-[var(--ink-primary)] transition hover:border-[var(--border-active)] hover:bg-[var(--bg-hover)]"
            >
              <span>Test Scenarios</span>
              <svg
                className="h-3.5 w-3.5 text-[var(--ink-secondary)]"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              >
                <path
                  d="M4 6l4 4 4-4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            {openMenu === "scenarios" && (
              <div className="absolute right-0 z-40 mt-1.5 w-[320px] rounded-md border border-[var(--border-hairline)] bg-[var(--bg-sheet)] py-1 shadow-sm">
                <div className="border-b border-[var(--border-hairline)] px-3 py-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                    Simulated Voice Streams (No Mic Required)
                  </p>
                </div>
                {CLINICAL_TEST_SCENARIOS.map((scenario) => (
                  <button
                    key={scenario.id}
                    type="button"
                    onClick={() => {
                      onSelectScenario(scenario);
                      setOpenMenu(null);
                    }}
                    className="block w-full border-b border-[var(--border-hairline)] px-3 py-2 text-left transition last:border-b-0 hover:bg-[var(--bg-hover)]"
                  >
                    <p className="text-[12px] font-semibold text-[var(--ink-primary)]">
                      {scenario.shortLabel}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">
                      {scenario.detail}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* System / Wispr Flow Popover */}
          <div className="relative">
            <button
              type="button"
              aria-expanded={openMenu === "system"}
              onClick={() =>
                setOpenMenu((curr) => (curr === "system" ? null : "system"))
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-sheet)] px-2.5 py-1 text-[12px] font-medium text-[var(--ink-primary)] transition hover:border-[var(--border-active)] hover:bg-[var(--bg-hover)]"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--routine-dot)]" />
              <span>System</span>
            </button>

            {openMenu === "system" && (
              <div className="absolute right-0 z-40 mt-1.5 w-[330px] rounded-md border border-[var(--border-hairline)] bg-[var(--bg-sheet)] p-3.5 shadow-sm">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                  Wispr Flow Voice Integration
                </p>

                <div className="mt-2.5 space-y-2 border-b border-[var(--border-hairline)] pb-3 text-[12px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--ink-secondary)]">
                      Wispr Flow Hotkey
                    </span>
                    <span className="font-semibold text-[var(--routine-text)]">
                      Ready (Zero-Key)
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--ink-secondary)]">
                      Cloud 16kHz WAV API
                    </span>
                    <span
                      className={`font-semibold ${
                        health.wisprFlowApiKeyConfigured
                          ? "text-[var(--routine-text)]"
                          : "text-[var(--ink-muted)]"
                      }`}
                    >
                      {health.wisprFlowApiKeyConfigured
                        ? "Connected"
                        : "Key not set"}
                    </span>
                  </div>
                </div>

                <p className="mt-2.5 text-[12px] leading-relaxed text-[var(--ink-secondary)]">
                  Focus the clinical notes box and hold{" "}
                  <kbd className="rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-primary)]">
                    Ctrl+Win
                  </kbd>{" "}
                  or{" "}
                  <kbd className="rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-primary)]">
                    Fn
                  </kbd>{" "}
                  to dictate directly via Wispr Flow, or use the inline browser microphone.
                </p>

                <div className="mt-3 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={handleCopyPhcDictionary}
                    className="w-full rounded-md bg-[var(--accent-primary)] px-3 py-1.5 text-[12px] font-semibold text-[var(--accent-on-primary)] transition hover:bg-[var(--accent-primary-hover)]"
                  >
                    {copiedDictionary
                      ? `Copied ${dictionaryCount} PHC & Manglish Terms`
                      : `Copy PHC Dictionary (${dictionaryCount} terms)`}
                  </button>

                  <button
                    type="button"
                    disabled={isTranscribingCloud}
                    onClick={onTestWisprCloudWav}
                    className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] px-3 py-1.5 text-[12px] font-medium text-[var(--ink-primary)] transition hover:border-[var(--border-active)] hover:bg-[var(--bg-hover)]"
                  >
                    {isTranscribingCloud
                      ? "Sending 16kHz WAV to Wispr API..."
                      : isWavRecording
                        ? "Stop & Transcribe 16kHz WAV"
                        : "Record via 16kHz WAV Cloud API"}
                  </button>
                </div>

                {wisprApiBanner && (
                  <p className="mt-2.5 rounded-md border border-[var(--caution-border)] bg-[var(--caution-bg)] px-2.5 py-2 text-[11px] font-medium text-[var(--caution-text)]">
                    {wisprApiBanner}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Utilitarian Light / Dark Theme Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === "light"
                ? "Switch to Dark Mode"
                : "Switch to Light Mode"
            }
            title={
              theme === "light"
                ? "Switch to Dark Mode"
                : "Switch to Light Mode"
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-sheet)] px-2.5 py-1 text-[12px] font-medium text-[var(--ink-primary)] transition hover:border-[var(--border-active)] hover:bg-[var(--bg-hover)]"
          >
            {theme === "light" ? (
              <>
                <svg
                  className="h-3.5 w-3.5 text-[var(--ink-secondary)]"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  aria-hidden="true"
                >
                  <path
                    d="M13.5 9.8A5.8 5.8 0 0 1 6.2 2.5a5.8 5.8 0 1 0 7.3 7.3Z"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="hidden sm:inline">Dark</span>
              </>
            ) : (
              <>
                <svg
                  className="h-3.5 w-3.5 text-[var(--ink-secondary)]"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  aria-hidden="true"
                >
                  <circle cx="8" cy="8" r="3" />
                  <path
                    d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M12.6 3.4l-1.3 1.3M4.7 11.3l-1.3 1.3"
                    strokeLinecap="round"
                  />
                </svg>
                <span className="hidden sm:inline">Light</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
