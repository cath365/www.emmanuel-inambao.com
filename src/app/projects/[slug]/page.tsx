import type { Metadata } from 'next'
import { defaultProjects, mergeWithCurrentCatalog, type Project } from '@/lib/project-catalog'
import { getInitialPortfolio } from '@/lib/portfolio-server'
import { jsonLd, pageMetadata } from '@/lib/seo'
import { generateProjectSchema } from '@/lib/schema'
import ProjectDetailClient from './ProjectDetailClient'
import { getPublishedResearch } from '@/lib/research-store'

export function generateStaticParams() {
  return defaultProjects.map((project) => ({ slug: project.id }))
}

// Same source as the sitemap: built-in projects merged with those saved in admin,
// so projects created in admin get real titles, descriptions and structured data.
async function findProject(slug: string): Promise<Project | undefined> {
  const { projects: saved } = await getInitialPortfolio()
  const projects = Array.isArray(saved) && saved.length > 0 ? mergeWithCurrentCatalog(saved) : defaultProjects
  return projects.find((item) => item.id === slug)
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const project = await findProject(params.slug)

  if (!project) {
    return { title: 'Project Not Found', robots: { index: false, follow: true } }
  }

  const status = project.status ? ` Status: ${project.status}.` : ''
  return pageMetadata({
    title: project.title,
    description: `${project.purpose}${status}`,
    path: '/projects/' + project.id,
    type: 'article',
    tags: project.techStack,
  })
}

export default async function ProjectPage({ params }: { params: { slug: string } }) {
  const project = await findProject(params.slug)
  // The newest published report written about this project, if any.
  const report = (await getPublishedResearch()).find((item) => item.relatedProjectId === params.slug)
  return (
    <>
      {project && <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(generateProjectSchema(project))} />}
      <ProjectDetailClient slug={params.slug} report={report ? { slug: report.slug, title: report.title } : undefined} />
    </>
  )
}
