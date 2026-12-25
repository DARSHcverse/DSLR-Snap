import { describe, expect, it } from "vitest";
import { POSTS, postDate } from "./blog";

describe("blog posts", () => {
  it("have unique, URL-safe slugs", () => {
    const slugs = POSTS.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it.each(POSTS)("$slug has a snippet that fits in search results and valid dates", (post) => {
    expect(post.title.length).toBeLessThanOrEqual(60);
    expect(post.description.length).toBeGreaterThanOrEqual(110);
    expect(post.description.length).toBeLessThanOrEqual(160);
    for (const date of [post.published, post.updated]) expect(new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10)).toBe(date);
    expect(post.updated >= post.published).toBe(true);
  });

  it("shows dates the same way in every time zone", () => {
    expect(postDate("2026-12-25")).toBe("25 December 2026");
  });
});
