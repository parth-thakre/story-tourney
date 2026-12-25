"use client";

import { getTournamentExportUrl } from "@/lib/api";
import { placeLabel } from "@/lib/format";
import { type TournamentView } from "@/types";
import WinnerCard from "@/components/results/WinnerCard";
import StoryCard from "@/components/results/StoryCard";

interface ResultsViewProps {
  data: TournamentView;
  onNewPrompt: () => void;
  onRunAgain: () => void;
}

export default function ResultsView({ data, onNewPrompt, onRunAgain }: ResultsViewProps) {
  const { tournament, storyVersions, reviews, finalRankings, results } = data;
  const modelNames = Object.fromEntries(
    data.models.map((model) => [model.modelKey, model.displayName])
  );
  const originalStories = storyVersions.filter((s) => s.round === "original");
  const revisedStories = storyVersions.filter((s) => s.round === "revised");

  // Results arrive ordered by rank; tied stories share a group.
  const ranks = [...new Set(results.map((result) => result.finalRank))];

  function handleExport(format: "md" | "txt") {
    const a = document.createElement("a");
    a.href = getTournamentExportUrl(tournament.id, format);
    a.download = `tournament-${tournament.id}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  return (
    <main
      className="min-h-screen flex flex-col items-center px-4 sm:px-6 pt-10 pb-20"
    >
      <header className="w-full max-w-3xl mb-10">
        <p
          className="text-xs uppercase tracking-[0.14em] font-medium mb-3"
          style={{ color: "var(--accent)", fontFamily: "var(--font-sans)" }}
        >
          Tournament Complete
        </p>
        <h1
          className="font-serif text-3xl sm:text-4xl font-bold leading-snug"
          style={{ color: "var(--text-1)" }}
        >
          {tournament.prompt}
        </h1>
        {tournament.genreHint && (
          <p
            className="text-sm mt-2"
            style={{ color: "var(--text-3)", fontFamily: "var(--font-sans)" }}
          >
            {tournament.genreHint}
          </p>
        )}
      </header>

      <div className="w-full max-w-3xl flex flex-col gap-8">
        {ranks.map((rank) => {
          const group = results.filter((result) => result.finalRank === rank);
          return (
            <div key={rank} className="flex flex-col gap-6">
              {group.length > 1 && (
                <div className="tie-banner">
                  <p
                    className="text-xs uppercase tracking-[0.18em]"
                    style={{ color: "var(--accent)", fontFamily: "var(--font-sans)" }}
                  >
                    Tie for {placeLabel(rank)} Place
                  </p>
                </div>
              )}
              {group.map((result) => {
                const story = revisedStories.find((s) => s.id === result.storyVersionId);
                if (!story) return null;
                const originalStory = originalStories.find((s) => s.modelKey === story.modelKey) ?? null;
                const Card = rank === 1 ? WinnerCard : StoryCard;
                return (
                  <Card
                    key={story.id}
                    result={result}
                    story={story}
                    originalStory={originalStory}
                    reviews={reviews.filter((r) => r.targetStoryVersionId === originalStory?.id)}
                    rankings={finalRankings.filter((r) => r.rankedStoryVersionId === story.id)}
                    modelName={modelNames[story.modelKey] ?? story.modelKey}
                    modelNames={modelNames}
                  />
                );
              })}
            </div>
          );
        })}
      </div>

      <div className="w-full max-w-3xl mt-14 pt-8" style={{ borderTop: "1px solid var(--border-muted)" }}>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button onClick={onRunAgain} className="btn-primary">
            Run Again
          </button>
          <button onClick={onNewPrompt} className="btn-secondary">
            Try New Prompt
          </button>
          <div className="flex gap-2">
            <button onClick={() => handleExport("md")} className="btn-ghost">
              Export Markdown
            </button>
            <button onClick={() => handleExport("txt")} className="btn-ghost">
              Export Text
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
