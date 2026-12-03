'use client'

import { motion } from 'framer-motion'
import Link from 'next/link'
import Image from 'next/image'
import { Calendar, Clock, ArrowRight, Tag } from 'lucide-react'

interface BlogPost {
  id: string
  slug: string
  title: string
  excerpt: string
  coverImage: string
  category: string
  author: string
  publishedAt: string
  readingTime: string
  tags: string[]
}

interface BlogListProps {
  posts: BlogPost[]
}

export default function BlogList({ posts }: BlogListProps) {
  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1,
      },
    },
  }

  const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.5 },
    },
  }

  const formatDate = (dateString: string) => {
    // A bare YYYY-MM-DD is parsed as UTC midnight, so it renders as the
    // previous day anywhere behind UTC. Pin the timezone to UTC: the stored
    // value is already the calendar date we intend to show.
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    })
  }

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="grid gap-8 md:grid-cols-2"
    >
      {posts.map((post) => (
        <motion.article
          key={post.id}
          variants={itemVariants}
          className="group overflow-hidden rounded-2xl border border-dark-800 bg-dark-900/50 transition-all duration-300 hover:border-primary-500/50 light:border-slate-200 light:bg-white"
        >
          {/* Cover image */}
          <div className="relative h-48 overflow-hidden bg-dark-800 light:bg-slate-100">
            {post.coverImage ? (
              <Image
                src={post.coverImage}
                alt={post.title}
                fill
                className="object-cover transition-transform duration-500 group-hover:scale-105"
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-gradient-to-br from-primary-500 to-accent-500">
                  <Tag className="h-8 w-8 text-white" />
                </div>
              </div>
            )}
            {/* Category badge */}
            <span className="absolute left-4 top-4 rounded-full bg-primary-500/90 px-3 py-1 text-xs font-medium text-white">
              {post.category}
            </span>
          </div>

          {/* Content */}
          <div className="p-6">
            {/* Meta */}
            <div className="mb-3 flex items-center gap-4 text-sm text-dark-400 light:text-slate-500">
              {post.publishedAt && (
                <span className="flex items-center gap-1">
                  <Calendar className="h-4 w-4" />
                  {formatDate(post.publishedAt)}
                </span>
              )}
              <span className="flex items-center gap-1">
                <Clock className="h-4 w-4" />
                {post.readingTime}
              </span>
            </div>

            {/* Title */}
            <h2 className="mb-2 line-clamp-2 text-xl font-semibold text-white transition-colors group-hover:text-primary-400 light:text-slate-900">
              <Link href={`/blog/${post.slug}`}>{post.title}</Link>
            </h2>

            {/* Excerpt */}
            <p className="mb-4 line-clamp-3 text-sm leading-relaxed text-dark-400 light:text-slate-600">
              {post.excerpt}
            </p>

            {/* Tags */}
            <div className="mb-4 flex flex-wrap gap-2">
              {post.tags.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  className="rounded bg-dark-800 px-2 py-1 text-xs text-dark-300 light:bg-slate-100 light:text-slate-600"
                >
                  {tag}
                </span>
              ))}
            </div>

            {/* Read more */}
            <Link
              href={`/blog/${post.slug}`}
              className="group/link inline-flex items-center gap-2 text-sm font-medium text-primary-400 transition-colors hover:text-primary-300"
            >
              Read Article
              <ArrowRight className="h-4 w-4 transition-transform group-hover/link:translate-x-1" />
            </Link>
          </div>
        </motion.article>
      ))}
    </motion.div>
  )
}
