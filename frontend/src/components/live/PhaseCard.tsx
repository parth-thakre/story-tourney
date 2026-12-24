"use client";

import { useState } from "react";
import type { DisplayPhase, PhaseName, ProviderCall, StoryVersion, TournamentView } from "@/types";
import DevDrawer from "@/components/live/DevDrawer";

export type PhaseCardStatus = "pending" | "active" | "completed" | "failed";

interface PhaseCardProps {
  number: number;
  label: string;
  phaseKey: DisplayPhase;
  status: PhaseCardStatus;
  progress: { complete: number; total: number; failed: number };
  data: TournamentView;
  onRetry: () => void;
  retrying: boolean;
}

const ACTIVE_CIRCLE: Record<DisplayPhase, { color: string; background: string }> = {
  generation: { color: "var(--phase-teal)", background: "oklch(67% 0.14 189 / 0.1)" },
  review: { color: "var(--phase-orange)", background: "oklch(70% 0.15 43 / 0.1)" },
  revision: { color: "var(--phase-blue)", background: "oklch(66% 0.15 260 / 0.1)" },
  ranking: { color: "var(--text-2)", background: "var(--surface-raised)" },
  reveal: { color: "var(--phase-amber)", background: "oklch(75% 0.15 80 / 0.1)" },
};

function circleStyle(status: PhaseCardStatus, phase: DisplayPhase): React.CSSProperties {
  switch (status) {
    case "completed":
      return {
        background: "oklch(70% 0.145 148 / 0.12)",
        border: "2px solid oklch(50% 0.10 148 / 0.7)",
        color: "var(--success)",
      };
    case "active":
      return { ...ACTIVE_CIRCLE[phase], border: `2px solid ${ACTIVE_CIRCLE[phase].color}` };
    case "failed":
      return {
        background: "oklch(55% 0.175 22 / 0.1)",
        border: "2px solid oklch(50% 0.14 22 / 0.6)",
        color: "var(--error)",
      };
    case "pending":
      return {
        background: "var(--bg)",
        border: "2px solid var(--border-muted)",
        color: "var(--text-3)",
      };
  }
}

export default function PhaseCard({
  number,
  label,
  phaseKey,
  status,
  progress,
  data,
  onRetry,
  retrying,
}: PhaseCardProps) {
  const [expanded, setExpanded] = useState(status !== "pending");

  return (
    <div
      className={`phase-card ${status === "pending" ? "" : `phase-card--${status}`}`}
    >
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between gap-4 py-4 px-5"
        style={{ background: "none" }}
      >
        <div className="flex items-center gap-3.5">
          <span
            className="flex items-center justify-center w-8 h-8 rounded-full text-sm font-bold shrink-0"
            style={{
              fontFamily: "var(--font-sans)",
              ...circleStyle(status, phaseKey),
            }}
          >
            {status === "completed" ? "✓" : status === "failed" ? "!" : number}
          </span>

          <span
            className="font-serif text-base font-semibold"
            style={{
              color: status === "pending" ? "var(--text-3)" : "var(--text-1)",
            }}
          >
            {label}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {progress.failed > 0 && (
            <span
              className="text-xs"
              style={{ color: "var(--error)", fontFamily: "var(--font-sans)" }}
            >
              {progress.failed} failed
            </span>
          )}
          <span
            className="text-sm tabular-nums"
            style={{
              fontFamily: "var(--font-sans)",
              color:
                status === "pending"
                  ? "var(--text-3)"
                  : status === "failed"
                  ? "var(--error)"
                  : "var(--text-2)",
            }}
          >
            {progress.complete}/{progress.total}
          </span>
          {status === "active" && <span className="pulse-dot" />}
          <span
            className="text-xs"
            style={{
              fontFamily: "var(--font-sans)",
              color: expanded ? "var(--text-2)" : "var(--text-3)",
            }}
          >
            {expanded ? "▲" : "▼"}
          </span>
        </div>
      </button>

      {expanded && phaseKey !== "reveal" && (
        <div className="px-5 pb-4" style={{ borderTop: "1px solid var(--border-muted)" }}>
          <PhaseContent
            phaseKey={phaseKey}
            data={data}
            onRetry={onRetry}
            retrying={retrying}
          />
        </div>
      )}

      {expanded && phaseKey === "reveal" && (
        <div className="px-5 pb-4" style={{ borderTop: "1px solid var(--border-muted)" }}>
          {data.results.length > 0 ? (
            <p
              className="text-sm pt-3"
              style={{ color: "var(--phase-amber)", fontFamily: "var(--font-sans)" }}
            >
              Results ready — scroll down.
            </p>
          ) : (
            <p
              className="text-sm pt-3"
              style={{ color: "var(--text-3)", fontFamily: "var(--font-sans)" }}
            >
              Waiting for results…
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const ROW_LABELS: Record<PhaseName, string> = {
  generation: "Story",
  review: "Reviewer",
  revision: "Revision",
  ranking: "Judge",
};

/** What a model produced in a phase, or undefined if it has not finished. */
function completedDetail(phase: PhaseName, data: TournamentView, modelKey: string) {
  const storySummary = (round: StoryVersion["round"]) => {
    const story = data.storyVersions.find((s) => s.modelKey === modelKey && s.round === round);
    return story && `${story.title} · ${story.wordCount} words`;
  };
  switch (phase) {
    case "generation":
      return storySummary("original");
    case "review": {
      const count = data.reviews.filter((r) => r.reviewerModelKey === modelKey).length;
      return count > 0 ? `Reviewed ${count} stories` : undefined;
    }
    case "revision":
      return storySummary("revised");
    case "ranking":
      return data.finalRankings.some((r) => r.reviewerModelKey === modelKey) ? "Ranked all stories" : undefined;
  }
}

function PhaseContent({
  phaseKey,
  data,
  onRetry,
  retrying,
}: {
  phaseKey: PhaseName;
  data: TournamentView;
  onRetry: () => void;
  retrying: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5 pt-3">
      {data.models.map(({ modelKey, displayName }, i) => {
        const calls = data.providerCalls
          .filter((c) => c.phase === phaseKey && c.modelKey === modelKey)
          .sort((a, b) => a.attempt - b.attempt);
        const call = calls.at(-1);
        const result = completedDetail(phaseKey, data, modelKey);
        const done = result !== undefined;
        const failed = !done && call?.status === "failed";
        return (
          <ModelCallRow
            key={modelKey}
            label={`${ROW_LABELS[phaseKey]} ${i + 1} · ${displayName}`}
            done={done}
            failed={failed}
            detail={failed ? (call.error ?? "Error") : result}
            call={call}
            attempts={calls.length}
            onRetry={onRetry}
            retrying={retrying}
          />
        );
      })}
    </div>
  );
}

function ModelCallRow({
  label,
  done,
  failed,
  detail,
  call,
  attempts,
  onRetry,
  retrying,
}: {
  label: string;
  done: boolean;
  failed: boolean;
  detail?: string;
  call?: ProviderCall;
  attempts: number;
  onRetry: () => void;
  retrying: boolean;
}) {
  const [showLog, setShowLog] = useState(false);

  return (
    <div className="flex flex-col gap-1">
      <div
        className="flex items-center justify-between py-2 px-3 rounded"
        style={{
          background: failed ? "oklch(55% 0.175 22 / 0.04)" : "var(--bg)",
          border: `1px solid ${failed ? "oklch(50% 0.14 22 / 0.2)" : "var(--border-muted)"}`,
        }}
      >
        <div className="flex items-center gap-2.5">
          {done && (
            <span className="text-xs shrink-0" style={{ color: "var(--success)" }}>
              ✓
            </span>
          )}
          {failed && (
            <span className="text-xs shrink-0" style={{ color: "var(--error)" }}>
              ✗
            </span>
          )}
          {!done && !failed && (
            <span
              className="text-xs shrink-0"
              style={{ color: "var(--text-3)", fontFamily: "var(--font-sans)" }}
            >
              ○
            </span>
          )}
          <span
            className="text-sm"
            style={{ color: "var(--text-2)", fontFamily: "var(--font-sans)" }}
          >
            {label}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {detail && (
            <span
              className="text-xs"
              style={{
                color: failed ? "var(--error)" : "var(--text-3)",
                fontFamily: "var(--font-sans)",
              }}
            >
              {detail}
            </span>
          )}
          {attempts > 1 && (
            <span
              className="text-[11px]"
              style={{ color: "var(--accent-dim)", fontFamily: "var(--font-sans)" }}
            >
              Attempt {attempts}
            </span>
          )}
          {failed && (
            <button
              onClick={onRetry}
              disabled={retrying}
              className="text-xs underline"
              style={{ color: "var(--error)", fontFamily: "var(--font-sans)" }}
            >
              {retrying ? "Retrying…" : "Retry"}
            </button>
          )}
          {call && (
            <button
              onClick={() => setShowLog(!showLog)}
              className="text-xs"
              style={{
                color: showLog ? "var(--text-2)" : "var(--text-3)",
                fontFamily: "var(--font-sans)",
              }}
            >
              {showLog ? "Hide" : "Dev"}
            </button>
          )}
        </div>
      </div>
      {showLog && call && <DevDrawer call={call} />}
    </div>
  );
}
