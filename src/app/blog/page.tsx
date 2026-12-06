import { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'
import BlogList from './BlogList'
import { blogPosts as blogPostsSource } from '@/lib/blog-posts'

export const metadata: Metadata = pageMetadata({
  title: 'Engineering Blog',
  description:
    'Technical articles and engineering notes on embedded systems, IoT, robotics and software by Emmanuel Inambao.',
  path: '/blog',
})

// Titles, excerpts, dates and reading times come from the single source in
// src/lib/blog-posts.ts so the list view can never drift from the post pages.
// Leave coverImage empty unless the file exists in /public; BlogList shows a
// fallback for posts without one.
const blogPosts = Object.entries(blogPostsSource)
  .map(([slug, post], index) => ({
    id: String(index + 1),
    slug,
    title: post.title,
    excerpt: post.excerpt,
    coverImage: '',
    category: post.category,
    author: 'Emmanuel Inambao',
    publishedAt: post.publishedAt,
    readingTime: post.readingTime,
    tags: post.tags,
  }))
  .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))

export default function BlogPage() {
  return (
    <main className="min-h-screen bg-dark-950 pb-16 pt-24 light:bg-slate-50">
      <div className="section-container">
        {/* Header */}
        <div className="mb-12 text-center">
          <span className="text-sm font-medium uppercase tracking-wider text-primary-500">
            Blog
          </span>
          <h1 className="mt-2 text-4xl font-bold text-white light:text-slate-900 md:text-5xl">
            Technical <span className="gradient-text">Articles</span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-dark-400 light:text-slate-600">
            Sharing knowledge on embedded systems, IoT, robotics, and full-stack development.
          </p>
        </div>

        {/* Blog list */}
        <BlogList posts={blogPosts} />
      </div>
    </main>
  )
}
