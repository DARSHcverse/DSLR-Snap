import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContentPage, JsonLd, Prose } from "@/components/ContentPage";
import { Faq } from "@/components/Faq";
import { primaryButton } from "@/components/ui";
import { POSTS, postDate } from "@/lib/blog";
import { pageMetadata } from "@/lib/seo";
import { site, siteUrl } from "@/lib/site";

export function generateStaticParams() {
  return POSTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const post = POSTS.find((p) => p.slug === slug);
  if (!post) return {};
  const metadata = pageMetadata({ title: post.title, description: post.description, path: `/blog/${post.slug}` });
  return { ...metadata, openGraph: { ...metadata.openGraph, type: "article", publishedTime: post.published, modifiedTime: post.updated } };
}

export default async function BlogPostPage({ params }: PageProps<"/blog/[slug]">) {
  const { slug } = await params;
  const post = POSTS.find((p) => p.slug === slug);
  if (!post) notFound();
  const url = `${siteUrl}/blog/${post.slug}`;
  const publisher = { "@type": "Organization", name: site.name, url: siteUrl };
  return (
    <ContentPage eyebrow="Blog" title={post.title} intro={post.intro} narrow>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          headline: post.title,
          description: post.description,
          image: `${siteUrl}/opengraph-image`,
          datePublished: post.published,
          dateModified: post.updated,
          mainEntityOfPage: url,
          author: publisher,
          publisher,
        }}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Blog", item: `${siteUrl}/blog` },
            { "@type": "ListItem", position: 2, name: post.title, item: url },
          ],
        }}
      />
      <p className="mb-8 text-sm text-muted">
        By the {site.name} team · <time dateTime={post.published}>{postDate(post.published)}</time>
        {post.updated !== post.published && <> · Updated <time dateTime={post.updated}>{postDate(post.updated)}</time></>}
      </p>
      <article>
        <Prose>{post.body}</Prose>
      </article>
      <Faq title="Common questions" items={post.faq} />
      <aside className="mt-16 rounded-card border border-line bg-surface p-6 sm:p-8">
        <h2 className="font-display text-2xl font-bold">Try {site.name} with your own camera</h2>
        <p className="mt-2 leading-relaxed text-muted">Free for 14 days on Windows, with a watermark on photos. No card needed.</p>
        <Link href="/download" className={`${primaryButton} mt-5`}>Download for Windows</Link>
      </aside>
      <p className="mt-8"><Link href="/blog" className="text-accent hover:underline">← All posts</Link></p>
    </ContentPage>
  );
}
