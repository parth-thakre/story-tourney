"use client";

import { useState } from "react";
import type { FinalRanking, Review, StoryVersion } from "@/types";
import RankingBreakdown from "@/components/results/RankingBreakdown";

export interface StoryDetailsProps {
  story: StoryVersion;
  originalStory: StoryVersion | null;
  reviews: Review[];
  rankings: FinalRanking[];
  modelNames: Record<string, string>;
}

const SCORES = [
  ["promptFit", "Prompt Fit"],
  ["originality", "Originality"],
  ["coherence", "Coherence"],
  ["prose", "Prose"],
  ["emotionalImpact", "Impact"],
] as const;

/** The winner gets roomier spacing and brighter commentary than the other placements. */
function variant(featured: boolean) {
  return featured
    ? { section: "mt-6 pt-5", commentary: "var(--text-2)" }
    : { section: "mt-5 pt-4", commentary: "var(--text-3)" };
}

export default function StoryDetails({
  story,
  originalStory,
  reviews,
  rankings,
  modelNames,
  featured = false,
}: StoryDetailsProps & { featured?: boolean }) {
  const [showOriginal, setShowOriginal] = useState(false);
  const { section, commentary } = variant(featured);

  return (
    <>
      <div className="prose-content">
        <Paragraphs text={story.body} />
      </div>

      {story.changeSummary && (
        <div
          className={section}
          style={{ borderTop: "1px solid var(--border-muted)" }}
        >
          <h3
            className={`text-xs uppercase tracking-[0.12em] font-medium ${featured ? "mb-2" : "mb-1.5"}`}
            style={{ color: "var(--text-3)", fontFamily: "var(--font-sans)" }}
          >
            What Changed
          </h3>
          <p
            className="text-sm leading-relaxed"
            style={{ color: commentary, fontFamily: "var(--font-sans)" }}
          >
            {story.changeSummary}
          </p>
        </div>
      )}

      <div className={featured ? "mt-5" : "mt-4"}>
        <button
          type="button"
          onClick={() => setShowOriginal(!showOriginal)}
          className="text-sm underline underline-offset-4"
          style={{
            color: "var(--text-3)",
            fontFamily: "var(--font-sans)",
            textDecorationColor: featured ? "var(--border)" : "var(--border-muted)",
          }}
        >
          {showOriginal ? "Hide" : "Show"} original story
        </button>

        {showOriginal && originalStory && (
          <div className="original-section mt-3">
            <h3
              className="text-xs uppercase tracking-[0.12em] font-medium mb-3"
              style={{ color: "var(--text-3)", fontFamily: "var(--font-sans)" }}
            >
              Original — {originalStory.title}
            </h3>
            <div className="prose-content prose-content--dimmed">
              <Paragraphs text={originalStory.body} />
            </div>
          </div>
        )}
      </div>

      {reviews.length > 0 && <FeedbackSummary reviews={reviews} featured={featured} />}

      {rankings.length > 0 && (
        <RankingBreakdown rankings={rankings} modelNames={modelNames} />
      )}
    </>
  );
}

function Paragraphs({ text }: { text: string }) {
  return text.split("\n").filter(Boolean).map((p, i) => <p key={i}>{p}</p>);
}

function Notes({ notes, sign, color }: { notes: string[]; sign: string; color: string }) {
  return (
    <div className="flex flex-col gap-0.5 mt-1">
      {notes.map((note, i) => (
        <span key={i} className="text-xs" style={{ color, fontFamily: "var(--font-sans)" }}>
          {sign} {note}
        </span>
      ))}
    </div>
  );
}

function FeedbackSummary({ reviews, featured }: { reviews: Review[]; featured: boolean }) {
  const { section, commentary } = variant(featured);

  return (
    <div
      className={section}
      style={{ borderTop: "1px solid var(--border-muted)" }}
    >
      <h3
        className="text-xs uppercase tracking-[0.12em] font-medium mb-3"
        style={{ color: "var(--text-3)", fontFamily: "var(--font-sans)" }}
      >
        Peer Feedback
      </h3>
      <div className={`flex flex-col ${featured ? "gap-3" : "gap-2.5"}`}>
        {reviews.map((review) => (
          <div key={review.id} className="feedback-block">
            <div className="score-row">
              {SCORES.map(([key, label]) => (
                <span key={key} className="score-pill">
                  <span className="score-pill__label">{label}</span>
                  <span className="score-pill__value">{review[key]}</span>
                </span>
              ))}
            </div>
            <p
              className="text-sm italic leading-relaxed mb-2"
              style={{ color: commentary, fontFamily: "var(--font-sans)" }}
            >
              {review.overallComment}
            </p>
            <Notes notes={review.strengths} sign="+" color="var(--success)" />
            <Notes notes={review.weaknesses} sign="−" color="oklch(65% 0.13 22)" />
          </div>
        ))}
      </div>
    </div>
  );
}
