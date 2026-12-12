/**
 * Smart matching algorithm for the Lost & Found portal.
 *
 * A lost item is scored against a found item on five weighted criteria that add
 * up to a maximum of 100 points. Pure functions only — no database access — so
 * the scoring rules can be unit tested in isolation (see matching.spec.ts).
 */

/** Minimum score (out of 100) for two items to be recorded as a match. */
export const MATCH_THRESHOLD = 25;

/** Weight each criterion contributes to the final score. */
export const MATCH_WEIGHTS = {
  category: 30,
  title: 25,
  description: 20,
  location: 15,
  date: 10,
} as const;

/** The only item fields the algorithm needs to see. */
export interface MatchableItem {
  title: string;
  description: string;
  category: string;
  location: string;
  date: string;
}

export interface MatchScore {
  score: number;
  reasons: string[];
}

/**
 * Split text into a set of comparable words. Words of 2 characters or fewer are
 * dropped so filler ("a", "of", "my") cannot inflate a similarity score.
 */
export function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((word) => word.length > 2),
  );
}

/** Jaccard index: |A ∩ B| / |A ∪ B|, in the range 0-1. */
export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;

  let intersection = 0;
  for (const word of a) {
    if (b.has(word)) intersection++;
  }

  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/** Whole days between two YYYY-MM-DD dates, or null if either is unparseable. */
function daysBetween(a: string, b: string): number | null {
  const aTime = new Date(a).getTime();
  const bTime = new Date(b).getTime();
  if (Number.isNaN(aTime) || Number.isNaN(bTime)) return null;
  return Math.abs(bTime - aTime) / (1000 * 60 * 60 * 24);
}

/**
 * Score a lost item against a found item and explain the result.
 *
 * The reasons array is shown verbatim in the UI, so each criterion only adds a
 * reason when it actually contributed points.
 */
export function computeMatchScore(
  lost: MatchableItem,
  found: MatchableItem,
): MatchScore {
  let score = 0;
  const reasons: string[] = [];

  // 1. Category — exact match only (30 points)
  if (lost.category === found.category) {
    score += MATCH_WEIGHTS.category;
    reasons.push(`Same category`);
  }

  // 2. Title similarity (up to 25 points)
  const titleSim = jaccardSimilarity(
    tokenize(lost.title),
    tokenize(found.title),
  );
  const titleScore = Math.round(titleSim * MATCH_WEIGHTS.title);
  if (titleScore > 5) {
    score += titleScore;
    reasons.push(`Title similarity: ${Math.round(titleSim * 100)}%`);
  }

  // 3. Description similarity (up to 20 points)
  const descSim = jaccardSimilarity(
    tokenize(lost.description),
    tokenize(found.description),
  );
  const descScore = Math.round(descSim * MATCH_WEIGHTS.description);
  if (descScore > 3) {
    score += descScore;
    reasons.push(`Description similarity: ${Math.round(descSim * 100)}%`);
  }

  // 4. Location — exact match, else partial word overlap (up to 15 points)
  const lostLocation = lost.location.toLowerCase().trim();
  const foundLocation = found.location.toLowerCase().trim();
  if (lostLocation && lostLocation === foundLocation) {
    score += MATCH_WEIGHTS.location;
    reasons.push(`Exact location match: ${lost.location}`);
  } else {
    const locationSim = jaccardSimilarity(
      tokenize(lost.location),
      tokenize(found.location),
    );
    const locationScore = Math.round(locationSim * MATCH_WEIGHTS.location);
    if (locationScore > 3) {
      score += locationScore;
      reasons.push(`Nearby location: ${found.location}`);
    }
  }

  // 5. Date proximity — the sooner it was found, the stronger the signal (up to 10)
  const days = daysBetween(lost.date, found.date);
  if (days !== null) {
    if (days <= 1) {
      score += 10;
      reasons.push("Found within 1 day of being lost");
    } else if (days <= 3) {
      score += 7;
      reasons.push("Found within 3 days of being lost");
    } else if (days <= 7) {
      score += 4;
      reasons.push("Found within 1 week of being lost");
    } else if (days <= 14) {
      score += 2;
      reasons.push("Found within 2 weeks of being lost");
    }
  }

  return { score: Math.min(score, 100), reasons };
}
