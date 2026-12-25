import type { Metadata } from "next";
import Link from "next/link";
import { ContentPage } from "@/components/ContentPage";
import { POSTS, postDate } from "@/lib/blog";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Photo Booth Blog for Operators",
  description:
    "Plain advice for photo booth operators: what software costs, how to choose a camera and printer, and how to fix the problems that come up at events.",
  path: "/blog",
});

export default function BlogPage() {
  return (
    <ContentPage eyebrow="Blog" title="Advice for photo booth operators" intro="What things cost, what to buy and how to fix what goes wrong at events." narrow>
      <ul className="space-y-4">
        {POSTS.map((p) => (
          <li key={p.slug} className="relative rounded-card border border-line bg-surface p-6 hover:border-accent/50">
            <p className="text-sm text-muted">
              <time dateTime={p.published}>{postDate(p.published)}</time>
            </p>
            <h2 className="mt-1.5 font-display text-xl font-bold">
              <Link href={`/blog/${p.slug}`} className="after:absolute after:inset-0 hover:text-accent">{p.title}</Link>
            </h2>
            <p className="mt-2 leading-relaxed text-muted">{p.description}</p>
          </li>
        ))}
      </ul>
    </ContentPage>
  );
}
