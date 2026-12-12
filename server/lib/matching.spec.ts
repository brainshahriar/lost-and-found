import { describe, expect, it } from "vitest";
import {
  MATCH_THRESHOLD,
  computeMatchScore,
  jaccardSimilarity,
  tokenize,
} from "./matching";

describe("tokenize", () => {
  it("lowercases, strips punctuation and drops short filler words", () => {
    expect(tokenize("A Black, leather WALLET!")).toEqual(
      new Set(["black", "leather", "wallet"]),
    );
  });

  it("returns an empty set for text with no usable words", () => {
    expect(tokenize("a of my !!")).toEqual(new Set());
  });
});

describe("jaccardSimilarity", () => {
  it("is 1 for identical sets", () => {
    expect(
      jaccardSimilarity(tokenize("blue backpack"), tokenize("blue backpack")),
    ).toBe(1);
  });

  it("is 0 when there is no overlap", () => {
    expect(
      jaccardSimilarity(tokenize("blue backpack"), tokenize("red umbrella")),
    ).toBe(0);
  });

  it("is 0 when either side is empty", () => {
    expect(jaccardSimilarity(new Set(), tokenize("blue backpack"))).toBe(0);
  });
});

describe("computeMatchScore", () => {
  const lostWallet = {
    title: "Black leather wallet with student ID",
    description:
      "Black leather wallet containing my NSU student ID card and a debit card.",
    category: "wallet",
    location: "Library 3rd floor",
    date: "2026-08-10",
  };

  it("scores an obvious lost/found pair well above the threshold", () => {
    const { score, reasons } = computeMatchScore(lostWallet, {
      title: "Black wallet found near the library",
      description:
        "Found a black leather wallet with a student ID card inside on a table.",
      category: "wallet",
      location: "Library 3rd floor",
      date: "2026-08-11",
    });

    expect(score).toBeGreaterThan(MATCH_THRESHOLD);
    expect(reasons).toContain("Same category");
    expect(reasons).toContain("Exact location match: Library 3rd floor");
    expect(reasons).toContain("Found within 1 day of being lost");
  });

  it("keeps an unrelated item below the threshold", () => {
    const { score } = computeMatchScore(lostWallet, {
      title: "Set of keys with a red keychain",
      description: "Three keys attached to a red plastic keychain.",
      category: "keys",
      location: "Parking lot B",
      date: "2026-06-02",
    });

    expect(score).toBeLessThan(MATCH_THRESHOLD);
  });

  it("awards the full 30 points for a category match alone", () => {
    const { score } = computeMatchScore(
      {
        title: "aaa",
        description: "bbb",
        category: "keys",
        location: "ccc",
        date: "2020-01-01",
      },
      {
        title: "ddd",
        description: "eee",
        category: "keys",
        location: "fff",
        date: "2024-01-01",
      },
    );

    expect(score).toBe(30);
  });

  it("never exceeds 100", () => {
    const { score } = computeMatchScore(lostWallet, lostWallet);
    expect(score).toBeLessThanOrEqual(100);
  });

  it("scales the date bonus down as the gap widens", () => {
    const base = {
      title: "unrelated title",
      description: "unrelated description",
      category: "books",
      location: "somewhere else",
    };
    const lost = { ...base, category: "keys", date: "2026-08-01" };

    const sameDay = computeMatchScore(lost, {
      ...base,
      category: "keys",
      date: "2026-08-01",
    });
    const twoWeeks = computeMatchScore(lost, {
      ...base,
      category: "keys",
      date: "2026-08-14",
    });
    const twoMonths = computeMatchScore(lost, {
      ...base,
      category: "keys",
      date: "2026-10-01",
    });

    expect(sameDay.score).toBeGreaterThan(twoWeeks.score);
    expect(twoWeeks.score).toBeGreaterThan(twoMonths.score);
  });

  it("ignores an unparseable date instead of throwing", () => {
    expect(() =>
      computeMatchScore(lostWallet, { ...lostWallet, date: "not-a-date" }),
    ).not.toThrow();
  });
});
