import Hero from '@/components/sections/Hero'
import About from '@/components/sections/About'
import Skills from '@/components/sections/Skills'
import Projects from '@/components/sections/Projects'
import Experience from '@/components/sections/Experience'
import Services from '@/components/sections/Services'
import Certifications from '@/components/sections/Certifications'
import Testimonials from '@/components/sections/Testimonials'
import Education from '@/components/sections/Education'
import Gallery from '@/components/sections/Gallery'
import Contact from '@/components/sections/Contact'
import Newsletter from '@/components/sections/Newsletter'
import DownloadableResources from '@/components/sections/DownloadableResources'
import GitHubContributions from '@/components/sections/GitHubContributions'
import ClientLogos from '@/components/sections/ClientLogos'
import HowIWork from '@/components/sections/HowIWork'
import FAQ from '@/components/sections/FAQ'
import OpenSource from '@/components/sections/OpenSource'
import ResearchHighlights from '@/components/sections/ResearchHighlights'
import HireMe from '@/components/sections/HireMe'
import SectionViewTracker from '@/components/ui/SectionViewTracker'
import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  title: 'Emmanuel Inambao | Robotics & IoT Engineer · Full-Stack Systems Developer',
  absoluteTitle: true,
  description:
    'Zambian Robotics & IoT Engineer and Full-Stack Systems Developer engineering intelligent systems for real-world problems: embedded systems, robotics, AI and software.',
  path: '/',
  type: 'profile',
})

export default function Home() {
  return (
    <>
      <SectionViewTracker />
      {/* Order follows how a reviewer evaluates an engineer:
          evidence → who → track record → capability → credentials → proof → engagement. */}
      <Hero />
      <Projects />
      <ResearchHighlights />
      <HireMe />
      <About />
      <Experience />
      <Skills />
      <ClientLogos />
      <HowIWork />
      <Certifications />
      <Education />
      <OpenSource />
      <GitHubContributions />
      <Testimonials />
      <Services />
      <Gallery />
      <DownloadableResources />
      <FAQ />
      <Newsletter />
      <Contact />
    </>
  )
}
