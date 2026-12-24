import { ModelKey, PHASES, PhaseName, StoryVersion, Tournament, TournamentResult, TournamentStatus } from "./types";
import { repository } from "./repository";
import { archiveTournamentSnapshot, ensureTournamentArchive } from "./archive";
import { createModelAdapter } from "./adapters";
import {
  GENERATION_PROMPT,
  FINAL_RANKING_PROMPT,
  REVIEW_PROMPT,
  REVISION_PROMPT,
  renderTemplate,
} from "./prompts";
import {
  generationOutputSchema,
  parseRankingOutput,
  parseReviewOutput,
  revisionOutputSchema,
} from "./validation";
import { nowIso, shuffleWithSeed, truncate, wordCount } from "./utils";

const PHASE_STATUS: Record<PhaseName, TournamentStatus> = {
  generation: "generating",
  review: "reviewing",
  revision: "revising",
  ranking: "ranking",
};

const PHASE_RUNNERS: Record<PhaseName, (tournament: Tournament, modelKey: ModelKey) => Promise<void>> = {
  generation: generateStory,
  review: reviewStories,
  revision: reviseStory,
  ranking: rankStories,
};

const runLocks = new Map<string, Promise<void>>();

function pendingModels(tournamentId: string, phase: PhaseName, modelKeys: ModelKey[]) {
  const completed = new Set(repository.getCompletedModelKeysForPhase(tournamentId, phase));
  return modelKeys.filter((key) => !completed.has(key));
}

function buildAnonymizedPacket(stories: StoryVersion[], seed: string) {
  return shuffleWithSeed(stories, seed).map((story, index) => {
    const label = `Story ${index + 1}`;
    return {
      label,
      storyVersionId: story.id,
      text: `${label}:\nTitle: ${story.title}\nWord count: ${story.wordCount}\n${story.body}`,
    };
  });
}

function buildRevisionPrompt(tournament: Tournament, original: StoryVersion) {
  const reviews = repository.getReviewsForStoryVersion(tournament.id, original.id);
  const reviewsText = reviews
    .map((review, index) =>
      [
        `Review ${index + 1} from ${review.anonymizedLabel}:`,
        `Scores: prompt_fit=${review.promptFit}, originality=${review.originality}, coherence=${review.coherence}, prose=${review.prose}, emotional_impact=${review.emotionalImpact}`,
        `Strengths: ${review.strengths.join(" | ")}`,
        `Weaknesses: ${review.weaknesses.join(" | ")}`,
        `Suggestion: ${review.revisionSuggestion}`,
        `Comment: ${review.overallComment}`,
      ].join("\n"),
    )
    .join("\n\n");

  return renderTemplate(REVISION_PROMPT, {
    minWords: String(tournament.minWords),
    maxWords: String(tournament.maxWords),
    originalStory: `Title: ${original.title}\n\n${original.body}`,
    reviewsForThisStory: reviewsText,
  });
}

async function recordModelCall<T>(input: {
  tournamentId: string;
  phase: PhaseName;
  modelKey: ModelKey;
  context: Record<string, unknown>;
  prompt: string;
  temperature: number;
  parse: (value: unknown) => T;
}) {
  const adapter = createModelAdapter(input.modelKey);
  const request = { system: `TASK:${input.phase}`, prompt: input.prompt, temperature: input.temperature };
  const call = {
    tournamentId: input.tournamentId,
    phase: input.phase,
    modelKey: input.modelKey,
    contextJson: JSON.stringify(input.context),
    attempt: repository.getLatestCallAttempt(input.tournamentId, input.phase, input.modelKey) + 1,
  };
  // Fail on an unwritable archive before paying for a model call.
  ensureTournamentArchive(input.tournamentId);
  try {
    const response = await adapter.generateJson(request);
    const parsed = input.parse(response.parsed);
    repository.insertProviderCall({
      ...call,
      requestJson: JSON.stringify(response.requestBody),
      responseJson: JSON.stringify(response.rawResponse),
      status: "succeeded",
      error: null,
      completedAt: nowIso(),
    });
    return parsed;
  } catch (error) {
    repository.insertProviderCall({
      ...call,
      requestJson: JSON.stringify({ ...request, prompt: truncate(input.prompt, 20000) }),
      responseJson: error instanceof Error && "rawResponse" in error ? JSON.stringify(error.rawResponse) : null,
      status: "failed",
      error: error instanceof Error ? error.message : String(error),
      completedAt: nowIso(),
    });
    throw error;
  }
}

async function generateStory(tournament: Tournament, modelKey: ModelKey) {
  const result = await recordModelCall({
    tournamentId: tournament.id,
    phase: "generation",
    modelKey,
    context: { round: "original" },
    prompt: renderTemplate(GENERATION_PROMPT, {
      prompt: tournament.prompt,
      genreHintOrNone: tournament.genreHint ?? "None",
      minWords: String(tournament.minWords),
      maxWords: String(tournament.maxWords),
    }),
    temperature: 0.9,
    parse: (value) => generationOutputSchema.parse(value),
  });
  repository.insertStoryVersion({
    tournamentId: tournament.id,
    modelKey,
    round: "original",
    title: result.title,
    body: result.story,
    wordCount: result.word_count_estimate || wordCount(result.story),
    changeSummary: null,
  });
}

async function reviewStories(tournament: Tournament, modelKey: ModelKey) {
  const othersStories = repository
    .getStoryVersionsByRound(tournament.id, "original")
    .filter((story) => story.modelKey !== modelKey);
  const packet = buildAnonymizedPacket(othersStories, `${tournament.id}:${modelKey}:review`);
  const result = await recordModelCall({
    tournamentId: tournament.id,
    phase: "review",
    modelKey,
    context: { round: "peer_review", storyVersionIds: packet.map((entry) => entry.storyVersionId) },
    prompt: renderTemplate(REVIEW_PROMPT, {
      anonymizedStoriesPacket: packet.map((entry) => entry.text).join("\n\n"),
    }),
    temperature: 0.2,
    parse: (value) => parseReviewOutput(value, packet.length),
  });
  for (const review of result.reviews) {
    const source = packet.find((entry) => entry.label === review.story_label);
    if (!source) {
      throw new Error(`Unknown review label: ${review.story_label}`);
    }
    repository.insertReview({
      tournamentId: tournament.id,
      reviewerModelKey: modelKey,
      targetStoryVersionId: source.storyVersionId,
      anonymizedLabel: review.story_label,
      promptFit: review.scores.prompt_fit,
      originality: review.scores.originality,
      coherence: review.scores.coherence,
      prose: review.scores.prose,
      emotionalImpact: review.scores.emotional_impact,
      strengths: review.strengths,
      weaknesses: review.weaknesses,
      revisionSuggestion: review.revision_suggestion,
      overallComment: review.overall_comment,
    });
  }
}

async function reviseStory(tournament: Tournament, modelKey: ModelKey) {
  const original = repository.getStoryVersionByModelRound(tournament.id, modelKey, "original");
  if (!original) {
    throw new Error(`Missing original story for ${modelKey}`);
  }
  const result = await recordModelCall({
    tournamentId: tournament.id,
    phase: "revision",
    modelKey,
    context: { round: "revised", originalStoryVersionId: original.id },
    prompt: buildRevisionPrompt(tournament, original),
    temperature: 0.6,
    parse: (value) => revisionOutputSchema.parse(value),
  });
  const revised = result.should_revise
    ? {
        title: result.title,
        body: result.story,
        wordCount: result.word_count_estimate || wordCount(result.story),
        changeSummary: result.change_summary,
      }
    : {
        title: original.title,
        body: original.body,
        wordCount: original.wordCount,
        changeSummary: "No changes made. The original version already best serves the prompt.",
      };
  repository.insertStoryVersion({ tournamentId: tournament.id, modelKey, round: "revised", ...revised });
}

async function rankStories(tournament: Tournament, modelKey: ModelKey) {
  const packet = buildAnonymizedPacket(
    repository.getStoryVersionsByRound(tournament.id, "revised"),
    `${tournament.id}:${modelKey}:ranking`,
  );
  const result = await recordModelCall({
    tournamentId: tournament.id,
    phase: "ranking",
    modelKey,
    context: { round: "final_ranking", storyVersionIds: packet.map((entry) => entry.storyVersionId) },
    prompt: renderTemplate(FINAL_RANKING_PROMPT, {
      finalAnonymizedStoriesPacket: packet.map((entry) => entry.text).join("\n\n"),
    }),
    temperature: 0.2,
    parse: (value) => parseRankingOutput(value, packet.length),
  });
  for (const item of result.ranking) {
    const source = packet.find((entry) => entry.label === item.story_label);
    if (!source) {
      throw new Error(`Unknown ranking label: ${item.story_label}`);
    }
    repository.insertFinalRanking({
      tournamentId: tournament.id,
      reviewerModelKey: modelKey,
      rankedStoryVersionId: source.storyVersionId,
      rank: item.rank,
      justification: item.justification,
    });
  }
}

function averagePeerReviewTotal(tournamentId: string, storyVersionId: string) {
  const totals = repository
    .getReviewsForStoryVersion(tournamentId, storyVersionId)
    .map((review) => review.promptFit + review.originality + review.coherence + review.prose + review.emotionalImpact);
  return totals.length > 0 ? totals.reduce((sum, total) => sum + total, 0) / totals.length : 0;
}

function computeResults(tournamentId: string): TournamentResult[] {
  const rankings = repository.getFinalRankings(tournamentId);
  const stories = repository.getStoryVersionsByRound(tournamentId, "revised");

  const scored = stories.map((story) => {
    const ranks = rankings.filter((ranking) => ranking.rankedStoryVersionId === story.id).map((ranking) => ranking.rank);
    return {
      storyVersionId: story.id,
      bordaPoints: ranks.reduce((points, rank) => points + stories.length - rank, 0),
      firstPlaceVotes: ranks.filter((rank) => rank === 1).length,
      avgPeerTotal: averagePeerReviewTotal(tournamentId, story.id),
    };
  });
  type Score = (typeof scored)[number];
  const compareScores = (left: Score, right: Score) =>
    right.bordaPoints - left.bordaPoints ||
    right.firstPlaceVotes - left.firstPlaceVotes ||
    right.avgPeerTotal - left.avgPeerTotal;
  scored.sort((left, right) => compareScores(left, right) || left.storyVersionId.localeCompare(right.storyVersionId));

  return scored.map(({ storyVersionId, bordaPoints, firstPlaceVotes }, index) => ({
    tournamentId,
    storyVersionId,
    // Tied stories share the placement of the first story in the tie.
    finalRank: scored.findIndex((other) => compareScores(other, scored[index]) === 0) + 1,
    bordaPoints,
    firstPlaceVotes,
  }));
}

function archiveSnapshot(tournamentId: string, label: string) {
  archiveTournamentSnapshot(repository.buildTournamentView(tournamentId), `${label}-${Date.now()}`);
}

async function runTournamentPipeline(tournamentId: string) {
  const tournament = repository.getTournamentOrThrow(tournamentId);
  archiveSnapshot(tournamentId, "created");
  const modelKeys = repository.getTournamentModels(tournamentId).map((model) => model.modelKey);
  for (const phase of PHASES) {
    repository.setTournamentStatus(tournamentId, PHASE_STATUS[phase]);
    const pending = pendingModels(tournamentId, phase, modelKeys);
    if (pending.length === 0) {
      continue;
    }
    // Let every model finish before failing the phase, so a retry only reruns the ones that failed.
    const settled = await Promise.allSettled(pending.map((modelKey) => PHASE_RUNNERS[phase](tournament, modelKey)));
    const failure = settled.find((item) => item.status === "rejected");
    if (failure) {
      throw failure.reason;
    }
    archiveSnapshot(tournamentId, phase);
    if (pendingModels(tournamentId, phase, modelKeys).length > 0) {
      repository.setTournamentStatus(tournamentId, "failed");
      archiveSnapshot(tournamentId, "failed");
      return;
    }
  }
  repository.upsertResults(computeResults(tournamentId));
  repository.setTournamentStatus(tournamentId, "completed", nowIso());
  archiveSnapshot(tournamentId, "completed");
}

/** Starts the pipeline, or resumes it from the first incomplete phase. Concurrent calls share one run. */
export function startTournamentRun(tournamentId: string) {
  const existing = runLocks.get(tournamentId);
  if (existing) {
    return existing;
  }
  const run = runTournamentPipeline(tournamentId)
    .catch((error) => {
      repository.setTournamentStatus(tournamentId, "failed");
      throw error;
    })
    .finally(() => {
      runLocks.delete(tournamentId);
    });
  runLocks.set(tournamentId, run);
  return run;
}
