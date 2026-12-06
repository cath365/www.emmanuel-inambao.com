// /llms.txt — a plain-text site summary for AI assistants and crawlers.
//
// Replaces the former static public/llms.txt, whose 30+ links all pointed at
// emmanuelinambao.com, a domain that does not resolve. Links are now built from
// SITE_URL, and the project / case-study / blog lists come from live data, so
// projects added in admin appear and draft case studies never do.
import { SITE_URL } from '@/lib/site'
import { defaultProjects, mergeWithCurrentCatalog, type Project } from '@/lib/project-catalog'
import { getInitialPortfolio } from '@/lib/portfolio-server'
import { getAllCaseStudies } from '@/lib/case-study-runtime'
import { blogPosts } from '@/lib/blog-posts'
import { getPublishedResearch } from '@/lib/research-store'
import { PUBLICATION_STATUSES, RESEARCH_KINDS, isPeerReviewed } from '@/lib/research'
import { educationDates, educationEntries, educationSource } from '@/lib/education'

/** Ends text with a full stop so the following "Status:" reads as a new sentence. */
function sentence(text: string | undefined) {
  const trimmed = String(text || '').trim()
  return !trimmed || /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`
}

export const revalidate = 3600

const link = (label: string, path: string, note?: string) =>
  `- [${label}](${SITE_URL}${path})${note ? `: ${note}` : ''}`

export async function GET() {
  const { projects: saved } = await getInitialPortfolio()
  const projects: Project[] =
    Array.isArray(saved) && saved.length > 0 ? mergeWithCurrentCatalog(saved) : defaultProjects
  const studies = await getAllCaseStudies() // published only
  const research = await getPublishedResearch() // published only

  const body = `# Emmanuel Inambao — Engineering Portfolio

> Engineering intelligent systems for real-world problems. Zambian Robotics & IoT Engineer, Full-Stack Systems Developer and Technical Project Manager based in Lusaka, Zambia, building practical technology across embedded systems, robotics, artificial intelligence and software engineering.

Emmanuel Inambao works across robotics, IoT, embedded systems, software engineering and technical project delivery. At Robotix Institute, work includes engineering, R&D, technical project coordination and project-based STEM programme planning. Independent and client work covers full-stack web systems, React Native / Expo mobile apps, IoT and automation systems, and institutional capabilities for government, aviation, schools and businesses in Zambia and beyond.

Each project below states its real status (concept, prototype, R&D, deployed); prototypes and research work are not presented as commercial deployments.

## Key pages

${[
  link('Home', '/', 'Overview, key projects, experience, skills and contact.'),
  link('Projects', '/projects', 'Full project directory with problem, system logic, architecture, outcomes and status.'),
  link('Case Studies', '/case-studies', 'Technical documentation of selected engineering work.'),
  link('Research', '/research', 'Technical reports, investigations and publications, labelled by type, status and peer review.'),
  link('Blog', '/blog', 'Engineering notes on ESP32, IoT dashboards, PCB design and field prototypes.'),
  link('Hire / Work With Me', '/hire', 'Engagement options, process and professional dossier.'),
  link('Capabilities', '/capabilities', 'Institutional capabilities for government, aviation, education and business.'),
  link('Start a Project', '/start-project', 'Structured project intake for new enquiries.'),
  link('CV', '/cv', 'Curriculum vitae.'),
  link('Privacy Policy', '/privacy', 'How visitor and client data is handled.'),
].join('\n')}

## Projects

${projects
  .filter((project) => project?.id && project.title)
  .map((project) =>
    link(project.title, `/projects/${project.id}`, [sentence(project.purpose), project.status && `Status: ${project.status}.`].filter(Boolean).join(' '))
  )
  .join('\n')}

## Case studies

${studies.map((study) => link(study.title, `/case-studies/${study.slug}`, `Status: ${study.status}.`)).join('\n')}

${research.length ? `## Research and publications

${research
  .map((item) =>
    link(
      item.title,
      `/research/${item.slug}`,
      `${RESEARCH_KINDS[item.kind]}. ${PUBLICATION_STATUSES[item.status]}. ${isPeerReviewed(item) ? 'Peer-reviewed.' : 'Not peer-reviewed.'}`
    )
  )
  .join('\n')}

` : ''}## Blog

${Object.entries(blogPosts)
  .map(([slug, post]) => link(post.title, `/blog/${slug}`))
  .join('\n')}

## Services

- Robotics & IoT Systems — ESP32 / Arduino systems, sensor and actuator integration, wireless communication, remote monitoring.
- Embedded Systems & Prototyping — Embedded control logic, motor/servo control, GSM / Bluetooth / Wi-Fi integration, hardware-software troubleshooting.
- Full-Stack Software Systems — Next.js & React platforms, REST APIs, authentication, PostgreSQL / Prisma, dashboards and admin workflows.
- Mobile Application Development — React Native & Expo for Android and iOS, API integration, release and deployment support.
- Technical Project Planning & Management — Requirements, architecture, component lists, timelines, risks and testing plans.

## Education and training

${educationEntries.map(entry => `- ${entry.title} — ${[educationSource(entry), educationDates(entry)].filter(Boolean).join(' · ')}`).join('\n')}

## Contact

- Email: denuelinambao@gmail.com
- Phone / WhatsApp: +260 973 914 432
- Location: Lusaka, Zambia
- GitHub: https://github.com/cath365
- LinkedIn: https://www.linkedin.com/in/emmanuelinambaob
- YouTube: https://www.youtube.com/@InamTechOfficial
- TikTok: https://www.tiktok.com/@denuel29

## Optional

${[link('RSS Feed', '/api/rss', 'Blog updates via RSS.'), link('Sitemap', '/sitemap.xml', 'Full sitemap for crawlers.')].join('\n')}
`

  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
