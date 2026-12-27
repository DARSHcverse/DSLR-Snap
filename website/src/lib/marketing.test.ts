import { describe, expect, it } from "vitest";
import { FEATURES, SOLUTIONS } from "./marketing";

describe("feature links", () => {
  it("point to solution pages that exist", () => {
    const slugs = SOLUTIONS.map((s) => s.slug);
    for (const f of FEATURES) if (f.more) expect(slugs).toContain(f.more.slug);
  });
});
