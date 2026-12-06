import type { MetadataRoute } from 'next'
import { defaultProjects, mergeWithCurrentCatalog, type Project } from '@/lib/project-catalog'
import { getAllCaseStudies } from '@/lib/case-study-runtime'
import { getInitialPortfolio } from '@/lib/portfolio-server'
import { blogPosts } from '@/lib/blog-posts'
import { getPublishedResearch } from '@/lib/research-store'
import { SITE_URL as baseUrl } from '@/lib/site'

// Rebuilt periodically so projects and case studies added in admin reach search engines.
export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const lastModified = new Date()

  const staticPages: MetadataRoute.Sitemap = [
    { url: baseUrl, lastModified, changeFrequency: 'monthly', priority: 1 },
    { url: baseUrl + '/projects', lastModified, changeFrequency: 'weekly', priority: 0.95 },
    { url: baseUrl + '/hire', lastModified, changeFrequency: 'monthly', priority: 0.95 },
    { url: baseUrl + '/hire/dossier', lastModified, changeFrequency: 'monthly', priority: 0.8 },
    { url: baseUrl + '/capabilities', lastModified, changeFrequency: 'monthly', priority: 0.9 },
    {
      url: baseUrl + '/capabilities/government',
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.88,
    },
    {
      url: baseUrl + '/capabilities/aviation',
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.88,
    },
    {
      url: baseUrl + '/capabilities/request',
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.85,
    },
    { url: baseUrl + '/case-studies', lastModified, changeFrequency: 'monthly', priority: 0.9 },
    { url: baseUrl + '/research', lastModified, changeFrequency: 'monthly', priority: 0.85 },
    { url: baseUrl + '/blog', lastModified, changeFrequency: 'weekly', priority: 0.85 },
    { url: baseUrl + '/start-project', lastModified, changeFrequency: 'monthly', priority: 0.9 },
    { url: baseUrl + '/cv', lastModified, changeFrequency: 'monthly', priority: 0.75 },
    { url: baseUrl + '/privacy', lastModified, changeFrequency: 'monthly', priority: 0.4 },
    { url: baseUrl + '/changelog', lastModified, changeFrequency: 'monthly', priority: 0.5 },
  ]

  const { projects: savedProjects } = await getInitialPortfolio()
  const projects: Project[] =
    Array.isArray(savedProjects) && savedProjects.length > 0
      ? mergeWithCurrentCatalog(savedProjects)
      : defaultProjects

  const projectPages: MetadataRoute.Sitemap = projects
    .filter((project) => project?.id)
    .map((project) => ({
      url: baseUrl + '/projects/' + project.id,
      lastModified,
      changeFrequency: 'monthly',
      priority: project.featured ? 0.85 : 0.7,
    }))

  const caseStudyPages: MetadataRoute.Sitemap = (await getAllCaseStudies()).map((study) => ({
    url: baseUrl + '/case-studies/' + study.slug,
    lastModified,
    changeFrequency: 'monthly',
    priority: 0.8,
  }))

  // Real publish dates, not the build time: a sitemap that claims every URL
  // changed today teaches crawlers to distrust the lastmod value.
  const blogPages: MetadataRoute.Sitemap = Object.entries(blogPosts).map(([slug, post]) => ({
    url: baseUrl + '/blog/' + slug,
    lastModified: post.publishedAt ? new Date(post.publishedAt) : lastModified,
    changeFrequency: 'yearly',
    priority: 0.7,
  }))

  // Published entries only; drafts never reach the sitemap.
  const researchPages: MetadataRoute.Sitemap = (await getPublishedResearch()).map((item) => ({
    url: baseUrl + '/research/' + item.slug,
    lastModified: item.updatedAt ? new Date(item.updatedAt) : lastModified,
    changeFrequency: 'yearly',
    priority: 0.75,
  }))

  return [...staticPages, ...projectPages, ...caseStudyPages, ...researchPages, ...blogPages]
}
