const PLACES = ["1st", "2nd", "3rd", "4th"];

/** Placement label. Tournaments have at most four stories. */
export function placeLabel(rank: number) {
  return PLACES[rank - 1];
}
