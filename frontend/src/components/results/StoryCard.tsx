import type { TournamentResult } from "@/types";
import { placeLabel } from "@/lib/format";
import StoryDetails, { type StoryDetailsProps } from "@/components/results/StoryDetails";

export interface StoryCardProps extends StoryDetailsProps {
  result: TournamentResult;
  modelName: string;
}

const PLACE_BADGE_CLASS: Record<number, string> = {
  2: "placement-badge--silver",
  3: "placement-badge--bronze",
};

export default function StoryCard({ result, modelName, ...details }: StoryCardProps) {
  return (
    <div className="story-card">
      <div className="flex items-center gap-3 mb-5 flex-wrap">
        <span className={`placement-badge ${PLACE_BADGE_CLASS[result.finalRank] ?? ""}`}>
          {placeLabel(result.finalRank)} Place
        </span>
        <span
          className="font-serif text-lg font-semibold"
          style={{ color: "var(--text-1)" }}
        >
          {modelName}
        </span>
        <span
          className="text-sm"
          style={{ color: "var(--text-3)", fontFamily: "var(--font-sans)" }}
        >
          {result.bordaPoints} pts &middot; {result.firstPlaceVotes} first-place
          {result.firstPlaceVotes === 1 ? " vote" : " votes"}
        </span>
      </div>

      <h2
        className="font-serif text-xl font-bold mb-4 leading-tight"
        style={{ color: "var(--text-1)" }}
      >
        {details.story.title}
      </h2>

      <StoryDetails {...details} />
    </div>
  );
}
