import fs from "node:fs";
import path from "node:path";
import { ProviderCall, TournamentView } from "./types";

const TOURNEYS_DIR = path.resolve(__dirname, "..", "tourneys");

function tournamentDir(tournamentId: string) {
  return path.join(TOURNEYS_DIR, tournamentId);
}

export function archiveProviderCall(call: ProviderCall) {
  const callBase = `${call.phase}-${call.modelKey}-attempt-${call.attempt}`;
  const callDir = path.join(tournamentDir(call.tournamentId), "calls", callBase);
  fs.mkdirSync(callDir, { recursive: true });

  fs.writeFileSync(
    path.join(callDir, "meta.json"),
    JSON.stringify(
      {
        id: call.id,
        tournamentId: call.tournamentId,
        phase: call.phase,
        modelKey: call.modelKey,
        status: call.status,
        attempt: call.attempt,
        error: call.error,
        createdAt: call.createdAt,
        completedAt: call.completedAt,
      },
      null,
      2,
    ),
  );

  fs.writeFileSync(path.join(callDir, "request.json"), call.requestJson);
  fs.writeFileSync(path.join(callDir, "context.json"), call.contextJson);
  fs.writeFileSync(
    path.join(callDir, "response.json"),
    JSON.stringify(call.responseJson && JSON.parse(call.responseJson), null, 2),
  );
}

export function archiveTournamentSnapshot(view: TournamentView, label: string) {
  const snapshotsDir = path.join(tournamentDir(view.tournament.id), "snapshots");
  fs.mkdirSync(snapshotsDir, { recursive: true });
  fs.writeFileSync(path.join(snapshotsDir, `${label}.json`), JSON.stringify(view, null, 2));
}
