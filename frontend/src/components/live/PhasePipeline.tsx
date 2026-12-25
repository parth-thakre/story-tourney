"use client";

import type { DisplayPhase, TournamentStatus, TournamentView } from "@/types";
import PhaseCard, { type PhaseCardStatus } from "@/components/live/PhaseCard";

const PHASES: { key: DisplayPhase; label: string; activeStatus: TournamentStatus }[] = [
  { key: "generation", label: "Generate", activeStatus: "generating" },
  { key: "review", label: "Blind Review", activeStatus: "reviewing" },
  { key: "revision", label: "Revise", activeStatus: "revising" },
  { key: "ranking", label: "Final Rank", activeStatus: "ranking" },
  { key: "reveal", label: "Reveal", activeStatus: "completed" },
];

interface PhasePipelineProps {
  data: TournamentView;
  status: TournamentStatus;
  onRetry: () => void;
  retrying: boolean;
}

/** Index of the running phase, or of the first incomplete one after a failure. -1 before the run starts. */
function currentPhaseIndex({ progress }: TournamentView, status: TournamentStatus) {
  if (status !== "failed") return PHASES.findIndex((phase) => phase.activeStatus === status);
  if (progress.generation.complete < progress.generation.total) return 0;
  if (progress.review.complete < progress.review.total) return 1;
  if (progress.revision.complete < progress.revision.total) return 2;
  return 3;
}

export default function PhasePipeline({ data, status, onRetry, retrying }: PhasePipelineProps) {
  const currentIndex = currentPhaseIndex(data, status);
  const total = data.models.length;

  return (
    <div className="w-full max-w-3xl flex flex-col gap-2">
      {PHASES.map(({ key, label }, index) => {
        let phaseStatus: PhaseCardStatus = "pending";
        if (index < currentIndex) phaseStatus = "completed";
        else if (index === currentIndex) phaseStatus = status === "failed" ? "failed" : "active";

        const { complete, failed } =
          key === "reveal" ? { complete: data.results.length > 0 ? total : 0, failed: 0 } : data.progress[key];

        return (
          <PhaseCard
            key={key}
            number={index + 1}
            label={label}
            phaseKey={key}
            status={phaseStatus}
            progress={{ complete, total, failed }}
            data={data}
            onRetry={onRetry}
            retrying={retrying}
          />
        );
      })}
    </div>
  );
}
