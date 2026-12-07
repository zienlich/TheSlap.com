import { describe, expect, it } from "vitest";
import { parseFollowerCountInput } from "../client/src/lib/follower-count";

describe("parseFollowerCountInput", () => {
  it.each([
    ["12K", 12_000],
    ["12k", 12_000],
    ["1,5M", 1_500_000],
    ["1.5m", 1_500_000],
    ["2M", 2_000_000],
    ["12.345", 12_345],
    ["0", 0],
  ])("parses %s into %i", (input, expected) => {
    expect(parseFollowerCountInput(input)).toBe(expected);
  });

  it.each(["", "12X", "1.5", "2148M", "999999999999M", "-5K"])("rejects invalid or out-of-range value %s", input => {
    expect(parseFollowerCountInput(input)).toBeNull();
  });
});
