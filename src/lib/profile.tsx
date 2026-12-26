'use client'

import { persistPortfolioData } from '@/lib/portfolio-persistence'
import { createContext, useContext, useState, useEffect, ReactNode } from 'react'

export interface Profile {
  name: string
  title: string
  subtitle: string
  /** Homepage headline. Optional so profiles saved before it existed still load. */
  headline?: string
  /** Homepage introduction shown under the headline. */
  intro?: string
  bio: string
  location: string
  email: string
  phone: string
  image: string
  coverImage?: string
  cv?: string
  status: string
  socialLinks: {
    github?: string
    linkedin?: string
    twitter?: string
    tiktok?: string
    youtube?: string
    website?: string
  }
}

const defaultProfile: Profile = {
  name: 'Emmanuel Inambao',
  title: 'Robotics & IoT Engineer | Full-Stack Systems Developer | Technical Project Manager',
  subtitle: 'Planning, designing, building and delivering practical technology systems',
  headline: 'Engineering Intelligent Systems for Real-World Problems.',
  intro:
    'I am Emmanuel Inambao, a Zambian Robotics and IoT Engineer and Full-Stack Systems Developer building practical technology solutions across embedded systems, robotics, artificial intelligence and software engineering.',
  bio: 'I work across robotics, IoT, embedded systems, software engineering and technical project delivery. I take projects from problem definition and requirements through architecture, planning, prototyping, development, testing, deployment and improvement. At Robotix Institute, my work includes engineering, R&D, technical project coordination and project-based STEM programme planning.',
  location: 'Lusaka, Zambia',
  email: 'denuelinambao@gmail.com',
  phone: '+260 973 914 432',
  // Empty until a photo is uploaded in /admin; components fall back to a monogram.
  image: '',
  coverImage: '',
  cv: '/cv/emmanuel-inambao-cv.pdf',
  status: 'Available for Engineering Projects',
  socialLinks: {
    github: 'https://github.com/cath365',
    linkedin: 'https://www.linkedin.com/in/emmanuelinambaob',
    twitter: '',
    tiktok: 'https://www.tiktok.com/@denuel29',
    youtube: 'https://www.youtube.com/@InamTechOfficial',
    // Was https://emmanuelinambao.com, which does not resolve. Set it in admin
    // once a custom domain is live.
    website: '',
  },
}

export interface ProfileSaveResult {
  ok: boolean
  /** The server's explanation when ok is false; safe to show to the admin. */
  error?: string
}

interface ProfileContextType {
  profile: Profile
  // Resolves with ok: false and the underlying reason when the change could not
  // be published to storage, so callers never confirm a save that did not
  // reach the live portfolio and never hide why it failed.
  updateProfile: (profile: Partial<Profile>) => Promise<ProfileSaveResult>
  isLoading: boolean
}

const ProfileContext = createContext<ProfileContextType | undefined>(undefined)

const STORAGE_KEY = 'portfolio_profile'

function normalizeProfileData(data: Partial<Profile> | null | undefined): Profile {
  // socialLinks is merged per key so links added to the defaults (e.g. TikTok, YouTube)
  // appear even when the saved profile predates them.
  const merged = {
    ...defaultProfile,
    ...(data || {}),
    socialLinks: { ...defaultProfile.socialLinks, ...(data?.socialLinks || {}) },
  }
  const legacyTitles = new Set([
    'Embedded Systems | IoT & Robotics',
    'Electronic Engineer | IoT & Robotics Developer',
    'Electronic Engineer | IoT Developer',
    'Full-Stack Systems Engineer',
  ])

  if (legacyTitles.has(String(data?.title || '').trim())) {
    merged.title = defaultProfile.title
  }
  // A blank headline/intro saved from admin falls back to the default rather
  // than leaving an empty heading on the homepage.
  if (!String(merged.headline || '').trim()) merged.headline = defaultProfile.headline
  if (!String(merged.intro || '').trim()) merged.intro = defaultProfile.intro
  if (String(data?.subtitle || '').trim() === 'Full-Stack Systems Engineer') {
    merged.subtitle = defaultProfile.subtitle
  }
  if (
    String(data?.bio || '').trim() ===
    'I build complete technology systems across embedded electronics, firmware, APIs, mobile and web applications, and cloud infrastructure. My work focuses on practical AI, IoT and robotics solutions designed for real-world conditions, including unreliable connectivity and constrained hardware.'
  ) {
    merged.bio = defaultProfile.bio
  }
  // No CV uploaded in admin: use the two-page CV PDF served from /public/cv.
  if (!String(merged.cv || '').trim()) merged.cv = defaultProfile.cv
  // The old default pointed at a file that was never committed to /public.
  if (String(data?.image || '').trim() === '/images/profile/profile.jpg') {
    merged.image = ''
  }
  // The old default LinkedIn URL was missing the trailing "b" and pointed at someone else's profile.
  if (
    /linkedin\.com\/in\/emmanuelinambao\/?$/.test(String(merged.socialLinks.linkedin || '').trim())
  ) {
    merged.socialLinks.linkedin = defaultProfile.socialLinks.linkedin
  }

  return merged
}

function profileFromData(data: unknown): Profile {
  return data && typeof data === 'object' && !('error' in data)
    ? normalizeProfileData(data as Partial<Profile>)
    : defaultProfile
}

// initialData comes from the server render (undefined when the server could not read storage).
export function ProfileProvider({
  children,
  initialData,
}: {
  children: ReactNode
  initialData?: unknown
}) {
  const [profile, setProfile] = useState<Profile>(() => profileFromData(initialData))
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    fetch('/api/portfolio-data?key=profile', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => setProfile(profileFromData(data)))
      .catch(() => {
        setProfile(defaultProfile)
      })
      .finally(() => setIsLoading(false))
  }, [])

  useEffect(() => {
    const refreshProfile = () => {
      fetch('/api/portfolio-data?key=profile', { cache: 'no-store' })
        .then((response) => response.json())
        .then((data) => {
          if (data && !data.error) {
            setProfile(normalizeProfileData(data))
          }
        })
        .catch(() => {})
    }

    const onStorage = (event: StorageEvent) => {
      if (event.key !== 'portfolio_last_published_change' || !event.newValue) return
      try {
        const change = JSON.parse(event.newValue) as { key?: string }
        if (change.key === 'profile') refreshProfile()
      } catch {}
    }

    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  // Cache to localStorage for fast subsequent loads
  useEffect(() => {
    if (!isLoading) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile))
    }
  }, [profile, isLoading])

  const updateProfile = async (updates: Partial<Profile>): Promise<ProfileSaveResult> => {
    let updated: Profile | null = null
    setProfile((prev) => {
      updated = { ...prev, ...updates }
      return updated
    })
    if (!updated) return { ok: false, error: 'The profile could not be prepared for saving.' }
    try {
      await persistPortfolioData('profile', updated)
      return { ok: true }
    } catch (error) {
      // Returning only `false` discarded the server's explanation, which is
      // the one piece of information that makes the failure actionable.
      const message = error instanceof Error ? error.message : String(error)
      console.error('Failed to save profile:', message)
      return { ok: false, error: message }
    }
  }

  return (
    <ProfileContext.Provider value={{ profile, updateProfile, isLoading }}>
      {children}
    </ProfileContext.Provider>
  )
}

export function useProfile() {
  const context = useContext(ProfileContext)
  if (context === undefined) {
    throw new Error('useProfile must be used within a ProfileProvider')
  }
  return context
}
