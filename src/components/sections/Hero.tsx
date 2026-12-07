'use client'

import { motion } from 'framer-motion'
import { ArrowRight, BookOpen, Download, FileText, MapPin, MessageSquare } from 'lucide-react'
import Link from 'next/link'
import Image from 'next/image'
import { useState } from 'react'
import { useProfile } from '@/lib/profile'
import { useProjects } from '@/lib/projects'
import AudioIntroduction from '@/components/ui/AudioIntroduction'
import StatsCounter from '@/components/ui/StatsCounter'

export default function Hero() {
  const { profile } = useProfile()
  const { projects } = useProjects()
  // First three featured projects, in the order set in admin.
  const keyProjects = projects.filter((project) => project.featured).slice(0, 3)

  const itemVariants = {
    hidden: { opacity: 0, y: 16 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.45, ease: [0.25, 0.1, 0.25, 1] },
    },
  }

  const hasCover = Boolean(profile.coverImage)
  // Width / height of the uploaded banner, so its box matches the image and nothing is cropped.
  const [coverRatio, setCoverRatio] = useState(3.5)
  const initials = profile.name
    .split(/\s+/)
    .filter(Boolean)
    .map(word => word[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return (
    <section
      id="hero"
      className="relative bg-[#F7F5EF] pb-6 pt-20 dark:bg-dark-950 sm:pt-24"
      aria-label="Introduction"
    >
      <div className="section-container">
        <div className="mx-auto max-w-[1180px] overflow-hidden rounded-xl border border-[#D9D2C4] bg-[#FCFBF7] shadow-[0_18px_45px_rgba(16,36,62,0.08)] dark:border-dark-700/80 dark:bg-dark-900 dark:shadow-xl dark:shadow-black/10">
          {/* LinkedIn-style cover, only when one has been uploaded: an empty banner pushed the
              introduction and buttons below the first screen. */}
          {hasCover && (
          <div
            className="relative max-h-[min(260px,27vh)] w-full overflow-hidden bg-[#DCE4E9] dark:bg-dark-800"
            style={{ aspectRatio: coverRatio }}
          >
            {/* The box takes the banner's own shape, so it is never cropped. On wide screens the height
                is capped so the buttons stay on the first screen; the banner is then shown whole (contain)
                and a blurred copy fills the sides. */}
            {profile.coverImage ? (
              <>
                <Image
                  src={profile.coverImage}
                  alt=""
                  aria-hidden="true"
                  fill
                  className="scale-110 object-cover object-center opacity-60 blur-2xl"
                  sizes="(max-width: 1200px) 100vw, 1180px"
                />
                <Image
                  src={profile.coverImage}
                  alt="Emmanuel Inambao portfolio cover"
                  fill
                  onLoad={(event) => {
                    const image = event.currentTarget
                    if (image.naturalWidth && image.naturalHeight) setCoverRatio(image.naturalWidth / image.naturalHeight)
                  }}
                  className="object-contain object-center"
                  sizes="(max-width: 1200px) 100vw, 1180px"
                  priority
                />
              </>
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-[#DCE4E9] via-[#E9E6DF] to-[#F7F5EF] dark:from-slate-800 dark:via-dark-900 dark:to-dark-950">
                <div
                  className="absolute inset-0 opacity-10"
                  style={{
                    backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='0.4'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`,
                  }}
                />
              </div>
            )}
          </div>
          )}

          <div className="relative px-5 pb-6 pt-5 sm:px-7 sm:pb-7 sm:pt-6 md:px-9">
            {/* The photo sits below the banner, never on top of it, so the banner's logo and text stay visible. */}
            <div className="flex items-center gap-4 sm:gap-5">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45 }}
              className="shrink-0"
            >
              <div className="h-16 w-16 overflow-hidden rounded-full border-4 border-[#FCFBF7] bg-[#E9E6DF] shadow-lg dark:border-dark-900 dark:bg-dark-800 sm:h-20 sm:w-20 md:h-24 md:w-24">
                {profile.image ? (
                  <Image
                    src={profile.image}
                    alt={`Photo of ${profile.name}`}
                    width={160}
                    height={160}
                    sizes="(max-width: 640px) 96px, (max-width: 768px) 112px, 128px"
                    className="h-full w-full object-cover"
                    priority
                  />
                ) : (
                  <div
                    className="flex h-full w-full items-center justify-center bg-[#10243E] font-display text-xl font-semibold tracking-wide text-white dark:bg-primary-600 sm:text-2xl"
                    aria-hidden="true"
                  >
                    {initials}
                  </div>
                )}
              </div>
            </motion.div>

            {/* Identity: who he is and where. */}
            <motion.div initial="hidden" animate="visible" variants={itemVariants} className="min-w-0">
              <p translate="no" className="notranslate text-xl font-semibold text-[#10243E] dark:text-white sm:text-2xl">
                {profile.name}
              </p>
              <p className="mt-1 text-sm font-medium text-[#39495A] dark:text-dark-200 sm:text-base">
                {profile.title}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-[#667384] dark:text-dark-400">
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                  {profile.location}
                </span>
                <span className="inline-flex items-center gap-2 rounded-full border border-[#BFD5C4] bg-[#EFF7F1] px-3 py-1 text-xs font-semibold text-[#356244] dark:border-green-500/20 dark:bg-green-500/5 dark:text-green-400">
                  <span className="h-2 w-2 rounded-full bg-green-500" aria-hidden="true" />
                  {profile.status || 'Available for Engineering Projects'}
                </span>
              </div>
            </motion.div>
            </div>

            {/* Value proposition. */}
            <motion.div initial="hidden" animate="visible" variants={itemVariants} className="mt-7">
              <h1 className="max-w-4xl font-display text-[2rem] font-medium leading-[1.2] tracking-tight [text-wrap:balance] text-[#10243E] dark:text-white sm:text-4xl sm:leading-[1.2] md:text-[3.25rem] md:leading-[1.15]">
                {profile.headline}
              </h1>
              <p className="mt-4 max-w-3xl text-base leading-7 text-[#566273] dark:text-dark-300 sm:text-lg sm:leading-8">
                {profile.intro}
              </p>
            </motion.div>

            <motion.div
              initial="hidden"
              animate="visible"
              variants={itemVariants}
              className="mt-6 grid gap-3 sm:flex sm:flex-wrap sm:items-center"
            >
              <Link href="/projects" className="btn-primary group justify-center rounded-md text-sm sm:text-base">
                Explore Engineering Projects
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
              </Link>
              <Link href="/case-studies" className="btn-secondary justify-center rounded-md text-sm sm:text-base">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                View Technical Case Studies
              </Link>
              <Link href="#contact" className="btn-secondary justify-center rounded-md text-sm sm:text-base">
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                Discuss a Collaboration
              </Link>
              {profile.cv ? (
                <a
                  href={profile.cv}
                  target="_blank"
                  rel="noopener noreferrer"
                  download
                  className="btn-secondary justify-center rounded-md text-sm sm:text-base"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download CV
                </a>
              ) : (
                // No CV file uploaded yet: the /cv page renders the CV and offers "Save as PDF".
                <Link href="/cv" className="btn-secondary justify-center rounded-md text-sm sm:text-base">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  View CV
                </Link>
              )}
            </motion.div>

            {/* Key projects, labelled with their real status so prototypes and deployed systems are not blurred. */}
            {keyProjects.length > 0 && (
              <motion.div
                initial="hidden"
                animate="visible"
                variants={itemVariants}
                className="mt-8 border-t border-[#E1DBD1] pt-6 dark:border-dark-800"
              >
                <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-[#526E8A] dark:text-primary-400">
                  Key engineering work
                </h2>
                <ul className="mt-3 grid gap-3 md:grid-cols-3">
                  {keyProjects.map((project) => (
                    <li key={project.id}>
                      <Link
                        href={'/projects/' + project.id}
                        className="group block h-full rounded-md border border-[#DDD7CC] bg-white/60 p-4 transition hover:border-[#AAB6C2] dark:border-dark-800 dark:bg-dark-950/40 dark:hover:border-primary-500/40"
                      >
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7A8491] dark:text-dark-500">
                          {project.status || 'Portfolio project'}
                        </p>
                        <p className="mt-1.5 font-semibold text-[#10243E] group-hover:underline dark:text-white">
                          {project.title}
                        </p>
                        <p className="mt-1 line-clamp-2 text-sm leading-6 text-[#667384] dark:text-dark-400">
                          {project.purpose}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </motion.div>
            )}
          </div>
        </div>

        <div className="mx-auto mt-5 max-w-[1180px]">
          <AudioIntroduction />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.55, duration: 0.5 }}
          className="mx-auto mt-6 max-w-[1180px]"
        >
          <StatsCounter />
        </motion.div>
      </div>
    </section>
  )
}
