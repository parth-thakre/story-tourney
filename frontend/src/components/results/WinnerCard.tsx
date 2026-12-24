"use client";

import { useState } from "react";
import type { StoryCardProps } from "@/components/results/StoryCard";
import StoryDetails from "@/components/results/StoryDetails";

export default function WinnerCard({ result, modelName, ...details }: StoryCardProps) {
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="winner-card">
      <div className="flex items-center gap-3 mb-5">
        <span className="placement-badge placement-badge--gold">1st Place</span>
        <span
          className="text-sm"
          style={{ color: "var(--text-3)", fontFamily: "var(--font-sans)" }}
        >
          {result.bordaPoints} pts &middot; {result.firstPlaceVotes} first-place
          {result.firstPlaceVotes === 1 ? " vote" : " votes"}
        </span>
      </div>

      <div
        className="flex items-center mb-6"
        style={{ minHeight: "3rem" }}
      >
        {revealed ? (
          <div className="reveal-author">
            <span className="reveal-author__name">Written by {modelName}</span>
          </div>
        ) : (
          <button className="btn-reveal" onClick={() => setRevealed(true)}>
            Reveal the Author
          </button>
        )}
      </div>

      <h2
        className="font-serif text-2xl sm:text-3xl font-bold mb-5 leading-tight"
        style={{ color: "var(--text-1)" }}
      >
        {details.story.title}
      </h2>

      <StoryDetails {...details} featured />
    </div>
  );
}
