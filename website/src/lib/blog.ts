import type { ReactNode } from "react";
import { dslrPhotoBoothCameraSettings } from "../content/blog/dslr-photo-booth-camera-settings";
import { photoBoothSoftwareCost } from "../content/blog/photo-booth-software-cost";

export type Post = {
  slug: string;
  title: string;
  /** The search snippet and the card text on /blog. */
  description: string;
  /** ISO dates (YYYY-MM-DD). `updated` changes only when the content does: it's the sitemap's lastmod. */
  published: string;
  updated: string;
  intro: string;
  body: ReactNode;
  faq: { q: string; a: string }[];
};

/** Every post, newest first. Add one by writing it in src/content/blog and listing it here. */
export const POSTS: Post[] = [dslrPhotoBoothCameraSettings, photoBoothSoftwareCost].sort((a, b) => b.published.localeCompare(a.published));

export const postDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
