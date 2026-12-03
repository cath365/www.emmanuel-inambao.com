import Link from 'next/link'
import { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ArrowLeft, Calendar, Clock, Tag } from 'lucide-react'

import { blogPosts } from '@/lib/blog-posts'
import { SITE_URL } from '@/lib/site'

type Params = Promise<{ slug: string }>

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params
  const post = blogPosts[slug]

  if (!post) {
    return { title: 'Blog Post Not Found' }
  }

  return {
    // The root layout already appends "| Emmanuel Inambao"; adding it here too
    // produced duplicated titles.
    title: post.title,
    description: post.content[0],
    alternates: { canonical: `/blog/${slug}` },
    openGraph: {
      type: 'article',
      title: post.title,
      description: post.content[0],
      publishedTime: post.publishedAt,
      authors: ['Emmanuel Inambao'],
      tags: post.tags,
    },
  }
}

export function generateStaticParams() {
  return Object.keys(blogPosts).map((slug) => ({ slug }))
}

export default async function BlogPostPage({ params }: { params: Params }) {
  const { slug } = await params
  const post = blogPosts[slug]

  if (!post) {
    notFound()
  }

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.excerpt,
    datePublished: post.publishedAt,
    dateModified: post.publishedAt,
    articleSection: post.category,
    keywords: post.tags.join(', '),
    author: { '@type': 'Person', name: 'Emmanuel Inambao', url: SITE_URL },
    publisher: { '@type': 'Person', name: 'Emmanuel Inambao', url: SITE_URL },
    mainEntityOfPage: { '@type': 'WebPage', '@id': `${SITE_URL}/blog/${slug}` },
    url: `${SITE_URL}/blog/${slug}`,
  }

  return (
    <main className="min-h-screen bg-dark-950 pb-16 pt-24 light:bg-slate-50">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema) }}
      />
      <article className="section-container max-w-3xl">
        {/* Back link */}
        <Link
          href="/blog"
          className="mb-8 inline-flex items-center gap-2 text-primary-400 transition-colors hover:text-primary-300"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Blog
        </Link>

        {/* Article header */}
        <header className="mb-10">
          <span className="mb-4 inline-block rounded-full border border-primary-500/20 bg-primary-500/10 px-3 py-1 text-xs font-medium text-primary-400">
            {post.category}
          </span>
          <h1 className="mb-4 text-3xl font-bold text-white light:text-slate-900 md:text-4xl">
            {post.title}
          </h1>
          <div className="flex flex-wrap items-center gap-4 text-sm text-dark-400 light:text-slate-500">
            {post.publishedAt && (
              <span className="flex items-center gap-1.5">
                <Calendar className="h-4 w-4" />
                {new Date(post.publishedAt).toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                  timeZone: 'UTC',
                })}
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <Clock className="h-4 w-4" />
              {post.readingTime}
            </span>
          </div>
        </header>

        {/* Article content */}
        <div className="prose prose-invert light:prose-slate max-w-none">
          {post.content.map((paragraph, i) => (
            <p key={i} className="mb-6 leading-relaxed text-dark-300 light:text-slate-600">
              {paragraph}
            </p>
          ))}
        </div>

        {/* Tags */}
        <div className="mt-10 border-t border-dark-800 pt-6 light:border-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            <Tag className="h-4 w-4 text-dark-500" />
            {post.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-dark-800 px-3 py-1 text-xs text-dark-300 light:bg-slate-100 light:text-slate-600"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>

        {/* Author footer */}
        <div className="mt-8 rounded-xl border border-dark-800 bg-dark-900/50 p-6 light:border-slate-200 light:bg-white">
          <p className="mb-1 text-sm text-dark-400 light:text-slate-500">Written by</p>
          <p className="font-semibold text-white light:text-slate-900">Emmanuel Inambao</p>
          <p className="text-sm text-dark-400 light:text-slate-500">
            Robotics &amp; IoT Engineer, Full-Stack Systems Developer and Technical Project Manager
            based in Lusaka, Zambia.
          </p>
        </div>
      </article>
    </main>
  )
}
