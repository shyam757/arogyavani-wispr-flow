"use client";

import { useEffect, useState } from "react";
import type { HealthApiResponse } from "@/app/api/health/route";
import { DoorstepIntake } from "@/components/doorstep-intake";
import { TopBar, type ThemeMode } from "@/components/top-bar";
import { VisitsDashboard } from "@/components/visits-dashboard";
import { WardQueue } from "@/components/ward-queue";
import { WARD_7_HOUSEHOLDS } from "@/data/ward-households";
import {
  useVoiceIntake,
  type HealthStatusSummary,
} from "@/hooks/use-voice-intake";
import { generateBilingualReadback } from "@/lib/clinical/readback";
import {
  playClinicalReadbackAudio,
  stopClinicalReadbackAudio,
} from "@/lib/clinical/tts-player";
import {
  createInitialSeededVisits,
  getNetworkSimulationMode,
  loadVisitRecords,
  resetDemoData,
  saveClinicalVisitRecord,
  setNetworkSimulationMode,
  syncQueuedOfflineVisits,
  type NetworkSimulationMode,
} from "@/lib/storage/visit-store";
import type {
  ParsedClinicalVisit,
  VisitRecord,
  VoiceInputSource,
} from "@/types/clinical";

const THEME_STORAGE_KEY = "arogyavani.theme.v1";

const INITIAL_HEALTH_STATE: HealthStatusSummary = {
  loaded: false,
  wisprFlowApiKeyConfigured: false,
  wisprStatusMessage:
    "WISPR_FLOW_API_KEY not set — Wispr Flow Desktop/Mobile App Dictation & Browser Voice Active",
  optionalGeminiConfigured: false,
};

export default function HomePage() {
  // Default theme is Light Mode
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [selectedMemberId, setSelectedMemberId] = useState<string>(
    WARD_7_HOUSEHOLDS[0].id,
  );
  const [visits, setVisits] = useState<VisitRecord[]>(() =>
    createInitialSeededVisits(),
  );
  const [networkMode, setNetworkMode] =
    useState<NetworkSimulationMode>("online_4g");
  const [health, setHealth] =
    useState<HealthStatusSummary>(INITIAL_HEALTH_STATE);
  const [lastSavedVisit, setLastSavedVisit] = useState<VisitRecord | null>(
    null,
  );
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      const storedVisits = loadVisitRecords();
      const storedMode = getNetworkSimulationMode();
      let storedTheme: ThemeMode = "light";
      try {
        if (window.localStorage.getItem(THEME_STORAGE_KEY) === "dark") {
          storedTheme = "dark";
        }
      } catch {
        storedTheme = "light";
      }
      document.documentElement.classList.toggle(
        "dark",
        storedTheme === "dark",
      );

      if (!cancelled) {
        setTheme(storedTheme);
        setVisits(storedVisits);
        setNetworkMode(storedMode);
      }

      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as HealthApiResponse;
          if (!cancelled) {
            setHealth({
              loaded: true,
              wisprFlowApiKeyConfigured: data.wisprFlowApiKeyConfigured,
              wisprStatusMessage: data.wisprStatusMessage,
              optionalGeminiConfigured: data.optionalGeminiConfigured,
            });
          }
        }
      } catch {
        if (!cancelled) {
          setHealth((prev) => ({ ...prev, loaded: true }));
        }
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggleTheme = () => {
    const nextTheme: ThemeMode = theme === "light" ? "dark" : "light";
    setTheme(nextTheme);
    document.documentElement.classList.toggle("dark", nextTheme === "dark");
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Ignore private-mode storage exceptions
    }
  };

  const selectedMember =
    WARD_7_HOUSEHOLDS.find((m) => m.id === selectedMemberId) ??
    WARD_7_HOUSEHOLDS[0];

  const queuedOfflineCount = visits.filter(
    (v) => v.syncStatus === "queued_offline",
  ).length;

  const showStatusNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const handleSaveVisit = (params: {
    householdMemberId: string;
    inputSource: VoiceInputSource;
    parsedVisit: ParsedClinicalVisit;
  }) => {
    const saved = saveClinicalVisitRecord({
      ...params,
      networkMode,
    });
    if (saved.ok && saved.record) {
      setVisits(saved.visits);
      setLastSavedVisit(saved.record);
    }
    return { ok: saved.ok, record: saved.record };
  };

  const handleSelectNextHouse = () => {
    const idx = WARD_7_HOUSEHOLDS.findIndex((m) => m.id === selectedMember.id);
    const nextIdx = (idx + 1) % WARD_7_HOUSEHOLDS.length;
    setSelectedMemberId(WARD_7_HOUSEHOLDS[nextIdx].id);
    setLastSavedVisit(null);
  };

  const intake = useVoiceIntake({
    households: WARD_7_HOUSEHOLDS,
    selectedMember,
    health,
    onSelectMember: (id) => {
      setSelectedMemberId(id);
      setLastSavedVisit(null);
    },
    onSelectNextHouse: handleSelectNextHouse,
    onVoiceSaveRequested: (visit, source) => {
      handleSaveVisit({
        householdMemberId: selectedMember.id,
        inputSource: source,
        parsedVisit: visit,
      });
    },
    onVoiceReadbackRequested: (visit) => {
      const rb = generateBilingualReadback(visit, selectedMember);
      void playClinicalReadbackAudio(rb, "en-ml");
    },
  });

  const handleSwitchMemberFromRail = (memberId: string) => {
    if (memberId === selectedMember.id) return;
    stopClinicalReadbackAudio();
    intake.clearIntake();
    setLastSavedVisit(null);
    setSelectedMemberId(memberId);
  };

  const handleToggleNetworkMode = () => {
    const nextMode: NetworkSimulationMode =
      networkMode === "online_4g" ? "offline_rural_ward" : "online_4g";
    const result = setNetworkSimulationMode(nextMode);
    setNetworkMode(result.mode);
    setVisits(result.visits);

    if (result.mode === "online_4g" && result.syncedCount > 0) {
      showStatusNotice(
        `4G restored: synced ${result.syncedCount} queued visit(s) to eHealth.`,
      );
    } else if (result.mode === "offline_rural_ward") {
      showStatusNotice(
        "Offline mode active: new records queue locally on device.",
      );
    }
  };

  const handleSyncOfflineQueue = () => {
    const result = syncQueuedOfflineVisits(visits);
    setNetworkMode("online_4g");
    setNetworkSimulationMode("online_4g");
    setVisits(result.visits);
    if (result.syncedCount > 0) {
      showStatusNotice(`Synced ${result.syncedCount} offline visit(s).`);
    }
  };

  const handleResetDemoData = () => {
    const fresh = resetDemoData();
    setVisits(fresh);
    setNetworkMode("online_4g");
    setLastSavedVisit(null);
    intake.clearIntake();
    showStatusNotice("Demo register reset to initial morning visits.");
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <TopBar
        theme={theme}
        onToggleTheme={handleToggleTheme}
        networkMode={networkMode}
        queuedOfflineCount={queuedOfflineCount}
        onToggleNetworkMode={handleToggleNetworkMode}
        health={health}
        onSelectScenario={(scenario) => {
          setLastSavedVisit(null);
          intake.streamFreshScenario(scenario);
        }}
        onTestWisprCloudWav={() => {
          void intake.toggleWisprCloudApi();
        }}
        isWavRecording={intake.isWavRecording}
        isTranscribingCloud={intake.isTranscribingCloud}
        wisprApiBanner={intake.wisprApiBanner}
      />

      <main className="mx-auto max-w-[1040px] px-4 py-5">
        {statusNotice && (
          <div
            role="status"
            className="mb-3 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-sheet)] px-3.5 py-2 text-[12px] font-medium text-[var(--ink-primary)]"
          >
            {statusNotice}
          </div>
        )}

        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <WardQueue
            households={WARD_7_HOUSEHOLDS}
            visits={visits}
            selectedMemberId={selectedMember.id}
            onSelectMember={handleSwitchMemberFromRail}
          />

          <div className="w-full max-w-[680px] flex-1 space-y-4">
            <DoorstepIntake
              selectedMember={selectedMember}
              intake={intake}
              networkMode={networkMode}
              lastSavedVisit={lastSavedVisit}
              onSaveVisit={handleSaveVisit}
              onNextPatient={() => {
                intake.clearIntake();
                handleSelectNextHouse();
              }}
            />

            <VisitsDashboard
              visits={visits}
              households={WARD_7_HOUSEHOLDS}
              onSyncOfflineQueue={handleSyncOfflineQueue}
              onResetDemoData={handleResetDemoData}
              onSelectMember={handleSwitchMemberFromRail}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
