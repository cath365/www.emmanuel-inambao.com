import { readPortfolioSection } from '@/lib/portfolio-sections'
import { mergeWithCurrentCatalog } from '@/lib/project-catalog'
import { mergeExperienceData } from '@/lib/experience-data'
import { educationEntries } from '@/lib/education'
import { buildCvData, renderCvPdf } from '@/lib/cv-pdf'
import { SITE_URL } from '@/lib/site'

// The "Download CV" file, built on request from the live portfolio data so new
// projects, skills and jobs saved in admin appear without uploading a new PDF.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function section(key: string) {
  try {
    return await readPortfolioSection(key)
  } catch {
    return null
  }
}

export async function GET() {
  const [profile, experiences, projects, skills, certifications] = await Promise.all(
    ['profile', 'experiences', 'projects', 'skills', 'certifications'].map(section)
  )

  const pdf = renderCvPdf(
    buildCvData({
      profile: profile as Record<string, unknown> | null,
      experiences: mergeExperienceData(experiences),
      projects: mergeWithCurrentCatalog(projects),
      skills,
      certifications,
      education: educationEntries,
      siteUrl: SITE_URL,
    })
  )

  return new Response(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'inline; filename="Emmanuel-Inambao-CV.pdf"',
      // Edge-cached for 5 minutes, so an admin change shows up within that time.
      'Cache-Control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600',
    },
  })
}
