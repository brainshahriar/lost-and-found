import { describe, expect, it } from "vitest";
import { timestamptzToIso } from "./postgres";

describe("timestamptzToIso", () => {
  it("turns PostgreSQL's text form into an ISO-8601 UTC string", () => {
    expect(timestamptzToIso("2026-12-12 07:47:30.981+00")).toBe("2026-12-12T07:47:30.981Z");
    expect(timestamptzToIso("2026-12-12 13:47:30.981234+06")).toBe("2026-12-12T07:47:30.981Z");
    expect(timestamptzToIso("2026-12-12 07:47:30+05:30")).toBe("2026-12-12T02:17:30.000Z");
    expect(timestamptzToIso("2026-12-12 07:47:30.5-03")).toBe("2026-12-12T10:47:30.500Z");
  });

  it("passes special values through unchanged", () => {
    expect(timestamptzToIso("infinity")).toBe("infinity");
  });
});
