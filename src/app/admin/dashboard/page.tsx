'use client'

import IntegrationStatus from '@/components/admin/IntegrationStatus'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Plus,
  Edit2,
  Trash2,
  LogOut,
  Save,
  X,
  Cpu,
  FolderOpen,
  ExternalLink,
  Github,
  Image as ImageIcon,
  User,
  Upload,
  Camera,
  Check,
  AlertCircle,
  Briefcase,
  Quote,
  Award,
  Settings,
  Video,
  FileText,
  GalleryHorizontal,
  Globe,
  Smartphone,
  Play,
  Bell,
  Mail,
  MessageCircle,
  Clock,
  Calendar,
  BarChart2,
  ShieldCheck,
  Monitor,
  RefreshCw,
  Sparkles,
  Microscope,
  GraduationCap,
} from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { useProjects, Project } from '@/lib/projects'
import { useProfile, Profile } from '@/lib/profile'
import Link from 'next/link'
import { normalizeWhatsAppNumber } from '@/lib/whatsapp'
import { uploadAdminFile } from '@/lib/admin-upload'
import ProjectMediaEditor from '@/components/admin/ProjectMediaEditor'
import { autoDraftCaseStudy } from '@/lib/case-study-publishing'
import { requestCvSummary } from '@/lib/cv-summary-client'
import Image from 'next/image'
import ExperienceEditor from '@/components/admin/ExperienceEditor'
import TestimonialEditor from '@/components/admin/TestimonialEditor'
import CertificationEditor from '@/components/admin/CertificationEditor'
import ServiceEditor from '@/components/admin/ServiceEditor'
import MediaUploader from '@/components/admin/MediaUploader'
import ResourcesEditor from '@/components/admin/ResourcesEditor'
import GalleryEditor from '@/components/admin/GalleryEditor'
import SkillsEditor from '@/components/admin/SkillsEditor'
import CaseStudyManager from '@/components/admin/CaseStudyManager'
import ResearchManager from '@/components/admin/ResearchManager'
import MarketPricingManager from '@/components/admin/MarketPricingManager'
import InstitutionalProgramsEditor from '@/components/admin/InstitutionalProgramsEditor'
import SecurityPanel from '@/components/admin/SecurityPanel'

type TabType =
  | 'projects'
  | 'caseStudies'
  | 'research'
  | 'marketPricing'
  | 'profile'
  | 'experience'
  | 'institutionalPrograms'
  | 'testimonials'
  | 'certifications'
  | 'services'
  | 'skills'
  | 'media'
  | 'resources'
  | 'gallery'
  | 'leads'
  | 'bookings'
  | 'analytics'
  | 'security'

export default function AdminDashboard() {
  const router = useRouter()
  const { user, logout, isAuthenticated, isLoading: authLoading } = useAuth()
  const { projects, addProject, updateProject, deleteProject } = useProjects()
  const { profile, updateProfile } = useProfile()

  const [activeTab, setActiveTab] = useState<TabType>('projects')
  const [editingProject, setEditingProject] = useState<Project | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  const [notification, setNotification] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)
  const [newLeadsCount, setNewLeadsCount] = useState(0)
  const [pendingBookingsCount, setPendingBookingsCount] = useState(0)
  const [todayVisitsCount, setTodayVisitsCount] = useState(0)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [quoteAlertsEnabled, setQuoteAlertsEnabled] = useState(false)
  const knownNewQuoteIdsRef = useRef<Set<string>>(new Set())
  const liveBadgesInitializedRef = useRef(false)
  // New client messages (contact form, hire, start-project, chatbot) stay on
  // screen until dismissed. Seen ids persist so a message alerts only once,
  // including messages that arrived while the admin was logged out.
  const [messageAlerts, setMessageAlerts] = useState<IncomingMessage[]>([])
  const knownMessageIdsRef = useRef<Set<string>>(new Set())

  const dismissMessageAlerts = (openLeads: boolean) => {
    markMessagesSeen(messageAlerts.map((lead) => lead.id))
    setMessageAlerts([])
    if (openLeads) setActiveTab('leads')
  }
  const audioContextRef = useRef<AudioContext | null>(null)

  const formatBadge = (value: number) => (value > 99 ? '99+' : String(value))

  const playQuoteAlertTone = () => {
    try {
      const context = audioContextRef.current
      if (!context) return

      const now = context.currentTime
      const gain = context.createGain()
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.exponentialRampToValueAtTime(0.16, now + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48)
      gain.connect(context.destination)

      const first = context.createOscillator()
      first.type = 'sine'
      first.frequency.setValueAtTime(740, now)
      first.connect(gain)
      first.start(now)
      first.stop(now + 0.18)

      const second = context.createOscillator()
      second.type = 'sine'
      second.frequency.setValueAtTime(988, now + 0.2)
      second.connect(gain)
      second.start(now + 0.2)
      second.stop(now + 0.48)
    } catch {
      // Email and badges remain available if browser audio is unavailable.
    }
  }

  const enableQuoteAlerts = async () => {
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new AudioContext()
      }
      if (audioContextRef.current.state === 'suspended') {
        await audioContextRef.current.resume()
      }

      if ('Notification' in window && Notification.permission === 'default') {
        await Notification.requestPermission()
      }

      setQuoteAlertsEnabled(true)
      localStorage.setItem('admin-quote-alerts', 'enabled')
      setNotification({ type: 'success', message: 'Sound and browser alerts enabled for new messages and quotations.' })
      playQuoteAlertTone()
    } catch {
      setQuoteAlertsEnabled(true)
      localStorage.setItem('admin-quote-alerts', 'enabled')
      setNotification({
        type: 'success',
        message: 'Quotation badge alerts enabled. Email remains active.',
      })
    }
  }

  useEffect(() => {
    if (localStorage.getItem('admin-quote-alerts') === 'enabled') {
      setQuoteAlertsEnabled(true)
    }
  }, [])

  const loadLiveBadges = async () => {
    try {
      const [leadsRes, bookingsRes, analyticsRes] = await Promise.all([
        fetch('/api/service-inquiry', { credentials: 'include' }),
        fetch('/api/booking', { credentials: 'include' }),
        fetch('/api/analytics?days=1', { credentials: 'include' }),
      ])

      if (leadsRes.ok) {
        const leadData = await leadsRes.json()
        const leads = Array.isArray(leadData.leads) ? leadData.leads : []
        const newLeads = leads.filter((l: { status: string }) => l.status === 'new')
        const newQuotes = newLeads.filter((l: { service?: string }) =>
          /quotation/i.test(String(l.service || ''))
        )

        setNewLeadsCount(newLeads.length)

        const incomingQuotes = newQuotes.filter(
          (lead: { id: string }) => !knownNewQuoteIdsRef.current.has(lead.id)
        )

        if (liveBadgesInitializedRef.current && incomingQuotes.length > 0) {
          const newest = incomingQuotes[0] as { id: string; name?: string }

          setNotification({
            type: 'success',
            message: `New quotation from ${newest.name || 'a client'} is awaiting review.`,
          })

          if (quoteAlertsEnabled) {
            playQuoteAlertTone()

            if ('Notification' in window && Notification.permission === 'granted') {
              const browserNotice = new Notification('New quotation awaiting review', {
                body: `${newest.name || 'A client'} submitted a project quotation.`,
                tag: newest.id,
              })
              browserNotice.onclick = () => {
                window.focus()
                setActiveTab('leads')
                browserNotice.close()
              }
            }
          }
        }

        knownNewQuoteIdsRef.current = new Set(newQuotes.map((lead: { id: string }) => lead.id))

        const seen = readSeenMessageIds()
        const unseenMessages = (newLeads as IncomingMessage[]).filter(
          (lead) => !/quotation/i.test(String(lead.service || '')) && !seen.has(lead.id)
        )
        if (unseenMessages.length > 0) {
          setMessageAlerts(unseenMessages)
          // Sound and system notification only for messages arriving while the
          // dashboard is open; the pop-up alone covers messages from earlier.
          const fresh = liveBadgesInitializedRef.current
            ? unseenMessages.filter((lead) => !knownMessageIdsRef.current.has(lead.id))
            : []
          if (fresh.length > 0 && quoteAlertsEnabled) {
            playQuoteAlertTone()
            if ('Notification' in window && Notification.permission === 'granted') {
              const browserNotice = new Notification(`New message from ${fresh[0].name || 'a client'}`, {
                body: messagePreview(fresh[0]),
                tag: fresh[0].id,
              })
              browserNotice.onclick = () => {
                window.focus()
                setActiveTab('leads')
                browserNotice.close()
              }
            }
          }
        }
        knownMessageIdsRef.current = new Set(unseenMessages.map((lead) => lead.id))
        liveBadgesInitializedRef.current = true
      }

      if (bookingsRes.ok) {
        const bookingData = await bookingsRes.json()
        const bookings = Array.isArray(bookingData.bookings) ? bookingData.bookings : []
        setPendingBookingsCount(
          bookings.filter((b: { status: string }) => b.status === 'pending').length
        )
      }

      if (analyticsRes.ok) {
        const analyticsData = await analyticsRes.json()
        const visits = Array.isArray(analyticsData.visits) ? analyticsData.visits : []
        const today = new Date().toISOString().split('T')[0]
        setTodayVisitsCount(
          visits.filter((v: { timestamp: string }) => String(v.timestamp).startsWith(today)).length
        )
      }
    } catch {
      // Keep existing badge counts on transient network errors.
    }
  }

  useEffect(() => {
    let resetTimer: ReturnType<typeof setTimeout> | undefined

    const handleSaveState = (event: Event) => {
      const detail = (
        event as CustomEvent<{ key: string; state: 'saving' | 'saved' | 'error'; message?: string }>
      ).detail
      if (!detail) return

      if (resetTimer) clearTimeout(resetTimer)
      setSaveState(detail.state)

      if (detail.state === 'saved') {
        setNotification({ type: 'success', message: 'Changes published to the live portfolio.' })
        resetTimer = setTimeout(() => setSaveState('idle'), 2500)
      }

      if (detail.state === 'error') {
        setNotification({
          type: 'error',
          message: detail.message || `Could not publish ${detail.key}. Please try again.`,
        })
      }
    }

    window.addEventListener('portfolio-save-state', handleSaveState)
    return () => {
      if (resetTimer) clearTimeout(resetTimer)
      window.removeEventListener('portfolio-save-state', handleSaveState)
    }
  }, [])

  // Redirect if not authenticated
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push('/admin/login')
    }
  }, [authLoading, isAuthenticated, router])

  // Auto-hide notifications
  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 3000)
      return () => clearTimeout(timer)
    }
  }, [notification])

  // Live tab badges: refresh every 20s and when tab regains focus.
  useEffect(() => {
    if (!isAuthenticated) return

    loadLiveBadges()
    const intervalId = setInterval(loadLiveBadges, 20000)

    const onFocus = () => loadLiveBadges()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') loadLiveBadges()
    }

    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      clearInterval(intervalId)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [isAuthenticated, quoteAlertsEnabled])

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-dark-950">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary-500 border-t-transparent" />
      </div>
    )
  }

  if (!isAuthenticated) {
    return null
  }

  const handleLogout = () => {
    logout()
    router.push('/admin/login')
  }

  // A project marked "Show on my CV" with no CV description gets one written by the AI,
  // so the CV PDF never shows an empty entry. It can be edited later in the project form.
  const fillCvSummary = (project: Project) => {
    if (!project.cvInclude || project.cvSummary?.trim()) return
    requestCvSummary(project)
      .then(({ summary }) => {
        updateProject(project.id, { cvSummary: summary })
        setNotification({ type: 'success', message: `CV description for "${project.title}" written. It is now on your CV; edit it in the project if needed.` })
      })
      .catch(() => {
        // The CV falls back to the project's purpose line, so nothing is missing.
      })
  }

  const handleSaveProject = (project: Project) => {
    if (isCreating) {
      const created = addProject(project)
      fillCvSummary(created)
      setNotification({
        type: 'success',
        message: 'Project created. Drafting its case study in the background…',
      })
      autoDraftCaseStudy(created)
        .then(({ source }) =>
          setNotification({
            type: 'success',
            message:
              source === 'groq'
                ? `Draft case study for "${created.title}" written by AI. Review and publish it in Case Studies — it is not public yet.`
                : `Draft case study for "${created.title}" built from your project details (AI was unavailable). Review and publish it in Case Studies — it is not public yet.`,
          })
        )
        .catch((error) =>
          setNotification({
            type: 'error',
            message: `Project saved, but its draft case study could not be saved: ${error instanceof Error ? error.message : 'unknown error'}. Generate it from Case Studies.`,
          })
        )
    } else {
      updateProject(project.id, project)
      setNotification({ type: 'success', message: 'Project updated successfully!' })
      fillCvSummary(project)
    }
    setEditingProject(null)
    setIsCreating(false)
  }

  const handleDeleteProject = (id: string) => {
    deleteProject(id)
    setDeleteConfirm(null)
    setNotification({ type: 'success', message: 'Project deleted successfully!' })
  }

  const handleCreateNew = () => {
    const newProject: Project = {
      id: Date.now().toString(),
      title: '',
      purpose: '',
      image: '/images/projects/default.jpg',
      techStack: [],
      problemSolved: '',
      systemLogic: '',
      outcome: '',
      featured: false,
      cvInclude: true,
      githubUrl: '',
      liveUrl: '',
      appStoreUrl: '',
      playStoreUrl: '',
      websiteUrl: '',
      docsUrl: '',
      videoUrl: '',
    }
    setEditingProject(newProject)
    setIsCreating(true)
  }

  return (
    <div className="min-h-screen bg-dark-950">
      {/* Notification Toast */}
      <AnimatePresence>
        {notification && (
          <motion.div
            initial={{ opacity: 0, y: -50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -50 }}
            className={`fixed right-4 top-4 z-50 flex items-center gap-2 rounded-lg px-4 py-3 shadow-lg ${
              notification.type === 'success' ? 'bg-green-600' : 'bg-red-600'
            } text-white`}
          >
            {notification.type === 'success' ? (
              <Check className="h-5 w-5" />
            ) : (
              <AlertCircle className="h-5 w-5" />
            )}
            {notification.message}
          </motion.div>
        )}
      </AnimatePresence>

      {/* New client message pop-up: stays until dismissed */}
      <AnimatePresence>
        {messageAlerts.length > 0 && (
          <motion.div
            role="alertdialog"
            aria-labelledby="message-alert-title"
            initial={{ opacity: 0, y: 40, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40, scale: 0.97 }}
            className="fixed bottom-4 right-4 z-[60] w-[calc(100vw-2rem)] max-w-sm overflow-hidden rounded-2xl border border-primary-500/40 bg-dark-900 shadow-2xl shadow-primary-900/40"
          >
            <div className="flex items-center justify-between gap-3 border-b border-dark-700 bg-primary-600/15 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary-400 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-primary-400" />
                </span>
                <h2 id="message-alert-title" className="text-sm font-semibold text-white">
                  {messageAlerts.length === 1
                    ? 'New message from a client'
                    : `${messageAlerts.length} new messages from clients`}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => dismissMessageAlerts(false)}
                className="rounded-md p-1 text-dark-400 transition-colors hover:bg-dark-800 hover:text-white"
                aria-label="Dismiss new message alert"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="max-h-72 divide-y divide-dark-800 overflow-y-auto">
              {messageAlerts.slice(0, 3).map((lead) => (
                <li key={lead.id} className="px-4 py-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-white">{lead.name || 'Unnamed client'}</p>
                    <span className="shrink-0 text-xs text-dark-400">{receivedAgo(lead.submittedAt)}</span>
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-primary-300">{messageSource(lead.service)}</p>
                  {messagePreview(lead) && (
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-dark-300">{messagePreview(lead)}</p>
                  )}
                  <p className="mt-1 truncate text-xs text-dark-500">
                    {[lead.email, lead.phone].filter(Boolean).join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
            {messageAlerts.length > 3 && (
              <p className="border-t border-dark-800 px-4 py-2 text-xs text-dark-400">
                and {messageAlerts.length - 3} more in Leads
              </p>
            )}
            <div className="flex gap-2 border-t border-dark-700 p-3">
              <button
                type="button"
                onClick={() => dismissMessageAlerts(true)}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-500"
              >
                <Mail className="h-4 w-4" /> View in Leads
              </button>
              <button
                type="button"
                onClick={() => dismissMessageAlerts(false)}
                className="rounded-lg border border-dark-700 px-3 py-2 text-sm text-dark-300 transition-colors hover:border-dark-500 hover:text-white"
              >
                Later
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <header className="border-b border-dark-700 bg-dark-900">
        <div className="mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center justify-between">
            <Link href="/" className="flex items-center gap-2 text-lg font-bold text-white">
              <Cpu className="h-6 w-6 text-primary-500" />
              Admin Dashboard
            </Link>

            <div className="flex items-center gap-3 sm:gap-4">
              <div
                className={`hidden items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium sm:flex ${
                  saveState === 'saving'
                    ? 'border-blue-500/40 bg-blue-500/10 text-blue-300'
                    : saveState === 'saved'
                      ? 'border-green-500/40 bg-green-500/10 text-green-300'
                      : saveState === 'error'
                        ? 'border-red-500/40 bg-red-500/10 text-red-300'
                        : 'border-dark-700 bg-dark-800/50 text-dark-400'
                }`}
                title="Portfolio publishing status"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    saveState === 'saving'
                      ? 'animate-pulse bg-blue-400'
                      : saveState === 'saved'
                        ? 'bg-green-400'
                        : saveState === 'error'
                          ? 'bg-red-400'
                          : 'bg-dark-500'
                  }`}
                />
                {saveState === 'saving'
                  ? 'Publishing...'
                  : saveState === 'saved'
                    ? 'Published'
                    : saveState === 'error'
                      ? 'Save failed'
                      : 'All changes synced'}
              </div>
              <button
                type="button"
                onClick={enableQuoteAlerts}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  quoteAlertsEnabled
                    ? 'border-green-500/30 bg-green-500/10 text-green-300'
                    : 'border-dark-700 bg-dark-800/50 text-dark-300 hover:border-primary-500/50 hover:text-white'
                }`}
                title="Enable sound and browser alerts for new client messages and quotations"
              >
                <Bell className="h-4 w-4" />
                <span className="hidden lg:inline">
                  {quoteAlertsEnabled ? 'Alerts on' : 'Enable sound alerts'}
                </span>
              </button>
              <span className="hidden text-sm text-dark-400 xl:block">Welcome, {user?.email}</span>
              <button
                onClick={handleLogout}
                className="flex items-center gap-2 text-dark-400 transition-colors hover:text-white"
              >
                <LogOut className="h-5 w-5" />
                <span className="hidden sm:block">Logout</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <div className="border-b border-dark-700 bg-dark-900/50">
        <div className="mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
          <div className="flex gap-1 overflow-x-auto pb-px lg:grid lg:grid-cols-5 lg:gap-2 lg:overflow-visible lg:py-3 xl:grid-cols-7 2xl:grid-cols-9">
            <button
              onClick={() => setActiveTab('projects')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'projects'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <FolderOpen className="h-5 w-5" />
              Projects
            </button>
            <button
              onClick={() => setActiveTab('caseStudies')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'caseStudies'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <Sparkles className="h-5 w-5" />
              AI Case Studies
            </button>
            <button
              onClick={() => setActiveTab('research')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'research'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <Microscope className="h-5 w-5" />
              Research
            </button>
            <button
              onClick={() => setActiveTab('marketPricing')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'marketPricing'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <BarChart2 className="h-5 w-5" />
              Zambia Pricing
            </button>
            <button
              onClick={() => setActiveTab('profile')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'profile'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <User className="h-5 w-5" />
              Profile
            </button>
            <button
              onClick={() => setActiveTab('experience')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'experience'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <Briefcase className="h-5 w-5" />
              Experience
            </button>
            <button
              onClick={() => setActiveTab('institutionalPrograms')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'institutionalPrograms'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <GraduationCap className="h-5 w-5" />
              Programs
            </button>
            <button
              onClick={() => setActiveTab('testimonials')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'testimonials'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <Quote className="h-5 w-5" />
              Testimonials
            </button>
            <button
              onClick={() => setActiveTab('certifications')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'certifications'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <Award className="h-5 w-5" />
              Certifications
            </button>
            <button
              onClick={() => setActiveTab('services')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'services'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <Settings className="h-5 w-5" />
              Services
            </button>
            <button
              onClick={() => setActiveTab('media')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'media'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <Video className="h-5 w-5" />
              Media
            </button>
            <button
              onClick={() => setActiveTab('skills')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'skills'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <Cpu className="h-5 w-5" />
              Skills
            </button>
            <button
              onClick={() => setActiveTab('resources')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'resources'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <FileText className="h-5 w-5" />
              Resources
            </button>
            <button
              onClick={() => setActiveTab('gallery')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'gallery'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <GalleryHorizontal className="h-5 w-5" />
              Gallery
            </button>
            <button
              onClick={() => setActiveTab('leads')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'leads'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <Bell className="h-5 w-5" />
              Leads
              {newLeadsCount > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-xs text-white">
                  {formatBadge(newLeadsCount)}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('bookings')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'bookings'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <Calendar className="h-5 w-5" />
              Bookings
              {pendingBookingsCount > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-yellow-500 px-1.5 text-xs text-dark-950">
                  {formatBadge(pendingBookingsCount)}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('analytics')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'analytics'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <BarChart2 className="h-5 w-5" />
              Analytics
              {todayVisitsCount > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-500 px-1.5 text-xs text-white">
                  {formatBadge(todayVisitsCount)}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('security')}
              className={`-mb-px flex min-h-11 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors lg:-mb-0 lg:rounded-lg lg:border ${
                activeTab === 'security'
                  ? 'border-primary-500 text-primary-400 lg:bg-primary-500/10'
                  : 'border-transparent text-dark-400 hover:text-white lg:border-dark-700 lg:bg-dark-900/40 lg:hover:border-dark-600 lg:hover:bg-dark-800/60'
              }`}
            >
              <ShieldCheck className="h-5 w-5" />
              Security
            </button>
          </div>
        </div>
      </div>

      {/* Main content */}
      <main className="mx-auto w-full min-w-0 max-w-[1600px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <IntegrationStatus />
        <AnimatePresence mode="wait">
          {activeTab === 'projects' ? (
            <motion.div
              key="projects"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
            >
              {/* Projects Tab */}
              <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
                    <FolderOpen className="h-6 w-6 text-primary-500" />
                    Manage Projects
                  </h1>
                  <p className="mt-1 text-dark-400">Add, edit, or remove portfolio projects</p>
                </div>

                <button onClick={handleCreateNew} className="btn-primary flex items-center gap-2">
                  <Plus className="h-5 w-5" />
                  Add Project
                </button>
              </div>

              {/* Projects grid */}
              <div className="grid gap-6">
                <AnimatePresence>
                  {projects.map((project) => (
                    <motion.div
                      key={project.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="rounded-xl border border-dark-700 bg-dark-800/50 p-6"
                    >
                      <div className="flex flex-col gap-6 lg:flex-row">
                        {/* Project image */}
                        <div className="relative h-32 flex-shrink-0 overflow-hidden rounded-lg bg-dark-700 lg:w-48">
                          {project.image && project.image !== '/images/projects/default.jpg' ? (
                            <Image
                              src={project.image}
                              alt={project.title}
                              fill
                              className="object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-dark-500">
                              <ImageIcon className="h-8 w-8" />
                            </div>
                          )}
                        </div>

                        {/* Project info */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0 flex-1">
                              <h3 className="truncate text-lg font-semibold text-white">
                                {project.title || 'Untitled Project'}
                              </h3>
                              {project.featured && (
                                <span className="mt-1 inline-block rounded bg-accent-500/20 px-2 py-1 text-xs text-accent-400">
                                  Featured
                                </span>
                              )}
                            </div>

                            {/* Actions */}
                            <div className="flex flex-shrink-0 items-center gap-2">
                              <button
                                onClick={() => {
                                  setEditingProject(project)
                                  setIsCreating(false)
                                }}
                                className="rounded-lg p-2 text-dark-400 transition-colors hover:bg-dark-700 hover:text-primary-400"
                                title="Edit"
                              >
                                <Edit2 className="h-5 w-5" />
                              </button>
                              <button
                                onClick={() => setDeleteConfirm(project.id)}
                                className="rounded-lg p-2 text-dark-400 transition-colors hover:bg-dark-700 hover:text-red-400"
                                title="Delete"
                              >
                                <Trash2 className="h-5 w-5" />
                              </button>
                            </div>
                          </div>

                          <p className="mt-3 line-clamp-2 text-sm text-dark-400">
                            {project.purpose || 'No description'}
                          </p>

                          {/* Technologies */}
                          <div className="mt-3 flex flex-wrap gap-2">
                            {project.techStack.slice(0, 5).map((tech: string, index: number) => (
                              <span
                                key={index}
                                className="rounded bg-dark-700 px-2 py-1 text-xs text-dark-300"
                              >
                                {tech}
                              </span>
                            ))}
                            {project.techStack.length > 5 && (
                              <span className="px-2 py-1 text-xs text-dark-400">
                                +{project.techStack.length - 5} more
                              </span>
                            )}
                          </div>

                          {/* Links */}
                          <div className="mt-4 flex flex-wrap items-center gap-3">
                            {project.githubUrl && (
                              <a
                                href={project.githubUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1 text-sm text-dark-400 transition-colors hover:text-primary-400"
                              >
                                <Github className="h-4 w-4" />
                                GitHub
                              </a>
                            )}
                            {project.liveUrl && (
                              <a
                                href={project.liveUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1 text-sm text-dark-400 transition-colors hover:text-primary-400"
                              >
                                <ExternalLink className="h-4 w-4" />
                                Demo
                              </a>
                            )}
                            {project.websiteUrl && (
                              <a
                                href={project.websiteUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1 text-sm text-dark-400 transition-colors hover:text-green-400"
                              >
                                <Globe className="h-4 w-4" />
                                Website
                              </a>
                            )}
                            {project.appStoreUrl && (
                              <a
                                href={project.appStoreUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1 text-sm text-dark-400 transition-colors hover:text-blue-400"
                              >
                                <Smartphone className="h-4 w-4" />
                                App Store
                              </a>
                            )}
                            {project.playStoreUrl && (
                              <a
                                href={project.playStoreUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1 text-sm text-dark-400 transition-colors hover:text-green-400"
                              >
                                <Smartphone className="h-4 w-4" />
                                Play Store
                              </a>
                            )}
                            {project.docsUrl && (
                              <a
                                href={project.docsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1 text-sm text-dark-400 transition-colors hover:text-yellow-400"
                              >
                                <FileText className="h-4 w-4" />
                                Docs
                              </a>
                            )}
                            {project.videoUrl && (
                              <a
                                href={project.videoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1 text-sm text-dark-400 transition-colors hover:text-red-400"
                              >
                                <Play className="h-4 w-4" />
                                Video
                              </a>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Delete confirmation */}
                      {deleteConfirm === project.id && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="mt-4 border-t border-dark-700 pt-4"
                        >
                          <div className="flex items-center justify-between">
                            <p className="text-sm text-red-400">
                              Are you sure you want to delete this project?
                            </p>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => setDeleteConfirm(null)}
                                className="px-3 py-1 text-dark-300 transition-colors hover:text-white"
                              >
                                Cancel
                              </button>
                              <button
                                onClick={() => handleDeleteProject(project.id)}
                                className="rounded bg-red-600 px-3 py-1 text-white transition-colors hover:bg-red-700"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </motion.div>
                  ))}
                </AnimatePresence>

                {projects.length === 0 && (
                  <div className="py-16 text-center">
                    <FolderOpen className="mx-auto mb-4 h-16 w-16 text-dark-600" />
                    <h3 className="text-lg font-medium text-dark-300">No projects yet</h3>
                    <p className="mt-1 text-dark-500">
                      Click &quot;Add Project&quot; to create your first project
                    </p>
                  </div>
                )}
              </div>
            </motion.div>
          ) : activeTab === 'caseStudies' ? (
            <motion.div
              key="caseStudies"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <CaseStudyManager />
            </motion.div>
          ) : activeTab === 'research' ? (
            <motion.div
              key="research"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <ResearchManager />
            </motion.div>
          ) : activeTab === 'marketPricing' ? (
            <motion.div
              key="marketPricing"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <MarketPricingManager />
            </motion.div>
          ) : activeTab === 'profile' ? (
            <motion.div
              key="profile"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              {/* Profile Tab */}
              <ProfileEditor
                profile={profile}
                onSave={async (updates) => {
                  // The save reports its own outcome through the shared
                  // portfolio-save-state event, which shows the server's real
                  // message. This handler used to overwrite that message with a
                  // generic "check storage in Vercel" notice, hiding the one
                  // detail that explained the failure.
                  const result = await updateProfile(updates)
                  if (!result.ok && result.error) {
                    setNotification({ type: 'error', message: result.error })
                  }
                }}
              />
            </motion.div>
          ) : activeTab === 'experience' ? (
            <motion.div
              key="experience"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <ExperienceEditor onNotify={(type, message) => setNotification({ type, message })} />
            </motion.div>
          ) : activeTab === 'institutionalPrograms' ? (
            <motion.div
              key="institutionalPrograms"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <InstitutionalProgramsEditor
                onNotify={(type, message) => setNotification({ type, message })}
              />
            </motion.div>
          ) : activeTab === 'testimonials' ? (
            <motion.div
              key="testimonials"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <TestimonialEditor onNotify={(type, message) => setNotification({ type, message })} />
            </motion.div>
          ) : activeTab === 'certifications' ? (
            <motion.div
              key="certifications"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <CertificationEditor
                onNotify={(type, message) => setNotification({ type, message })}
              />
            </motion.div>
          ) : activeTab === 'services' ? (
            <motion.div
              key="services"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <ServiceEditor onNotify={(type, message) => setNotification({ type, message })} />
            </motion.div>
          ) : activeTab === 'media' ? (
            <motion.div
              key="media"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <MediaUploader onNotify={(type, message) => setNotification({ type, message })} />
            </motion.div>
          ) : activeTab === 'skills' ? (
            <motion.div
              key="skills"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <SkillsEditor onNotify={(type, message) => setNotification({ type, message })} />
            </motion.div>
          ) : activeTab === 'resources' ? (
            <motion.div
              key="resources"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <ResourcesEditor />
            </motion.div>
          ) : activeTab === 'gallery' ? (
            <motion.div
              key="gallery"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <GalleryEditor />
            </motion.div>
          ) : activeTab === 'leads' ? (
            <motion.div
              key="leads"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <ServiceLeadsPanel />
            </motion.div>
          ) : activeTab === 'bookings' ? (
            <motion.div
              key="bookings"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <BookingsPanel />
            </motion.div>
          ) : activeTab === 'analytics' ? (
            <motion.div
              key="analytics"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <AnalyticsPanel />
            </motion.div>
          ) : activeTab === 'security' ? (
            <motion.div
              key="security"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <SecurityPanel />
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* Quick links */}
        <div className="mt-8 border-t border-dark-700 pt-8">
          <Link href="/" className="text-primary-400 transition-colors hover:text-primary-300">
            ← View Portfolio
          </Link>
        </div>
      </main>

      {/* Edit/Create Project Modal */}
      <AnimatePresence>
        {editingProject && (
          <ProjectModal
            project={editingProject}
            isNew={isCreating}
            onSave={handleSaveProject}
            onClose={() => {
              setEditingProject(null)
              setIsCreating(false)
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

// Profile Editor Component
interface ProfileEditorProps {
  profile: Profile
  onSave: (updates: Partial<Profile>) => void | Promise<void>
}

const COVER_WIDTH = 1400
const COVER_HEIGHT = 400

async function normalizeCoverBanner(file: File): Promise<{ file: File; previewUrl: string }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select an image file.')
  }

  const sourceUrl = URL.createObjectURL(file)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new window.Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('The selected banner image could not be opened.'))
      img.src = sourceUrl
    })

    const sourceRatio = image.naturalWidth / image.naturalHeight
    const targetRatio = COVER_WIDTH / COVER_HEIGHT

    let sourceWidth = image.naturalWidth
    let sourceHeight = image.naturalHeight
    let sourceX = 0
    let sourceY = 0

    if (sourceRatio > targetRatio) {
      sourceWidth = image.naturalHeight * targetRatio
      sourceX = (image.naturalWidth - sourceWidth) / 2
    } else if (sourceRatio < targetRatio) {
      sourceHeight = image.naturalWidth / targetRatio
      sourceY = (image.naturalHeight - sourceHeight) / 2
    }

    const canvas = document.createElement('canvas')
    canvas.width = COVER_WIDTH
    canvas.height = COVER_HEIGHT
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Banner crop is not supported in this browser.')

    context.drawImage(
      image,
      sourceX,
      sourceY,
      sourceWidth,
      sourceHeight,
      0,
      0,
      COVER_WIDTH,
      COVER_HEIGHT
    )

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) =>
          result ? resolve(result) : reject(new Error('Could not prepare the banner image.')),
        'image/webp',
        0.92
      )
    })

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'portfolio-cover'
    const normalized = new File([blob], `${baseName}-1400x400.webp`, { type: 'image/webp' })
    return { file: normalized, previewUrl: URL.createObjectURL(blob) }
  } finally {
    URL.revokeObjectURL(sourceUrl)
  }
}

function ProfileEditor({ profile, onSave }: ProfileEditorProps) {
  const [formData, setFormData] = useState<Profile>(profile)

  // Upload handlers run after an await, so `formData` in their closure is the
  // snapshot from the render that started the upload. Keep a ref with the
  // newest draft so a photo upload cannot revert other unsaved edits.
  const formDataRef = useRef<Profile>(formData)
  useEffect(() => {
    formDataRef.current = formData
  }, [formData])
  const [storage, setStorage] = useState<{
    images: string
    videoAudioDocuments: string
    advice: string
    portfolioPublishing?: string
    storageProblems?: string[]
  } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadingCover, setUploadingCover] = useState(false)
  const [coverPreviewUrl, setCoverPreviewUrl] = useState('')
  const [uploadingCV, setUploadingCV] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const coverInputRef = useRef<HTMLInputElement>(null)
  const cvInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setFormData(profile)
  }, [profile])

  useEffect(() => {
    fetch('/api/upload/status', { cache: 'no-store', credentials: 'include' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => setStorage(data))
      .catch(() => setStorage(null))
  }, [])

  useEffect(() => {
    return () => {
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl)
    }
  }, [coverPreviewUrl])

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploading(true)

    try {
      const data = await uploadAdminFile(file, 'profile')
      if (data.success) {
        // Use the updater form: `formData` here is the snapshot from this
        // render, so spreading it would revert every field edited since.
        const updated = { ...formDataRef.current, image: data.url }
        setFormData(updated)
        onSave(updated)
      } else {
        alert(data.error || 'Upload failed')
      }
    } catch (err) {
      console.error('Image upload error:', err)
      alert('Upload failed. Check console for details.')
    } finally {
      setUploading(false)
    }
  }

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0]
    if (!selectedFile) return

    setUploadingCover(true)
    try {
      const normalized = await normalizeCoverBanner(selectedFile)
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl)
      setCoverPreviewUrl(normalized.previewUrl)

      const data = await uploadAdminFile(normalized.file, 'cover')
      if (data.success) {
        const updated = { ...formDataRef.current, coverImage: data.url }
        setFormData(updated)
        onSave(updated)
        URL.revokeObjectURL(normalized.previewUrl)
        setCoverPreviewUrl('')
      } else {
        throw new Error(data.error || 'Cover upload failed')
      }
    } catch (err) {
      console.error('Cover upload error:', err)
      alert(err instanceof Error ? err.message : 'Cover upload failed.')
    } finally {
      setUploadingCover(false)
      e.target.value = ''
    }
  }

  const handleCVUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadingCV(true)

    try {
      const data = await uploadAdminFile(file, 'cv')
      if (data.success) {
        const updated = { ...formDataRef.current, cv: data.url }
        setFormData(updated)
        onSave(updated)
      } else {
        alert(data.error || 'CV upload failed')
      }
    } catch (err) {
      console.error('CV upload error:', err)
      alert('CV upload failed. Check console for details.')
    } finally {
      setUploadingCV(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave(formData)
  }

  return (
    <div>
      <div className="mb-8">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
          <User className="h-6 w-6 text-primary-500" />
          Edit Profile
        </h1>
        <p className="mt-1 text-dark-400">Update your personal information and profile picture</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Profile Image Section */}
        {storage && storage.storageProblems && storage.storageProblems.length > 0 && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
            <p className="text-sm font-medium text-amber-300">Storage problem detected</p>
            <p className="mt-1 text-sm text-dark-300">{storage.advice}</p>
            <ul className="mt-2 space-y-1">
              {storage.storageProblems.map((problem) => (
                <li key={problem} className="text-xs leading-relaxed text-dark-400">
                  • {problem}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-dark-500">
              Uploading may still succeed, but the change will not appear on the live site until
              this is fixed.
            </p>
          </div>
        )}

        <div className="rounded-xl border border-dark-700 bg-dark-800/50 p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">Profile Picture</h2>
          <div className="flex flex-col items-center gap-6 sm:flex-row">
            <div className="relative">
              <div className="h-32 w-32 overflow-hidden rounded-full border-4 border-dark-600 bg-dark-700">
                {formData.image ? (
                  <Image
                    src={formData.image}
                    alt="Profile"
                    width={128}
                    height={128}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-dark-500">
                    <User className="h-12 w-12" />
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="absolute bottom-0 right-0 rounded-full bg-primary-600 p-2 text-white shadow-lg transition-colors hover:bg-primary-700"
              >
                {uploading ? (
                  <div className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                ) : (
                  <Camera className="h-5 w-5" />
                )}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
              />
            </div>
            <div className="text-center sm:text-left">
              <p className="text-dark-300">Click the camera icon to upload a new photo</p>
              <p className="mt-1 text-sm text-dark-500">
                Recommended: Square image, at least 256x256px
              </p>
              <p className="text-sm text-dark-500">
                JPG, PNG, WebP, GIF or AVIF. Large photos are resized automatically.
              </p>
            </div>
          </div>
        </div>

        {/* Cover Image Section */}
        <div className="rounded-xl border border-dark-700 bg-dark-800/50 p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">Cover Banner</h2>
          <div className="relative mb-4 aspect-[7/2] w-full overflow-hidden rounded-xl border border-dark-600 bg-dark-700">
            {coverPreviewUrl || formData.coverImage ? (
              <Image
                src={coverPreviewUrl || formData.coverImage || ''}
                alt="Cover banner preview"
                fill
                unoptimized={Boolean(coverPreviewUrl)}
                className="object-cover object-center"
                sizes="(max-width: 1024px) 100vw, 900px"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary-700 via-primary-900 to-dark-950">
                <p className="text-sm text-dark-400">No cover image — a gradient will be shown</p>
              </div>
            )}
            {uploadingCover && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/35 backdrop-blur-[1px]">
                <div className="rounded-lg bg-dark-950/85 px-4 py-2 text-sm font-medium text-white">
                  Cropping to 1400 × 400 and uploading…
                </div>
              </div>
            )}
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => coverInputRef.current?.click()}
              disabled={uploadingCover}
              className="flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-700"
            >
              {uploadingCover ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              Upload Cover
            </button>
            {formData.coverImage && (
              <button
                type="button"
                onClick={() => setFormData({ ...formData, coverImage: '' })}
                className="rounded-lg bg-dark-700 px-4 py-2 text-sm text-dark-300 transition-colors hover:bg-dark-600"
              >
                Remove
              </button>
            )}
            <input
              ref={coverInputRef}
              type="file"
              accept="image/*"
              onChange={handleCoverUpload}
              className="hidden"
            />
          </div>
          <div className="mt-3 rounded-lg border border-dark-700 bg-dark-900/60 p-3">
            <p className="text-sm font-medium text-dark-200">
              LinkedIn-style banner output: 1400 × 400 px
            </p>
            <p className="mt-1 text-xs leading-5 text-dark-500">
              Any landscape image you choose is automatically center-cropped to the exact 7:2 hero
              ratio before upload. The preview above uses the same ratio as the public portfolio, so
              what you see here is what visitors will see. Keep important text and logos away from
              the extreme edges.
            </p>
          </div>
        </div>

        {/* Basic Info */}
        <div className="rounded-xl border border-dark-700 bg-dark-800/50 p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">Basic Information</h2>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-300">Full Name</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="Your full name"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-300">Title</label>
              <input
                type="text"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="Robotics & IoT Engineer | Full-Stack Systems Developer | Technical Project Manager"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-300">Subtitle</label>
              <input
                type="text"
                value={formData.subtitle}
                onChange={(e) => setFormData({ ...formData, subtitle: e.target.value })}
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="Planning, designing, building and delivering practical technology systems"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-300">Status</label>
              <input
                type="text"
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="Available for Engineering Projects"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-2 block text-sm font-medium text-dark-300">
                Homepage headline
              </label>
              <input
                type="text"
                value={formData.headline || ''}
                onChange={(e) => setFormData({ ...formData, headline: e.target.value })}
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="Engineering Intelligent Systems for Real-World Problems."
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-2 block text-sm font-medium text-dark-300">
                Homepage introduction
              </label>
              <textarea
                value={formData.intro || ''}
                onChange={(e) => setFormData({ ...formData, intro: e.target.value })}
                rows={3}
                className="w-full resize-none rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="One or two sentences shown under the headline. Leave blank to use the default."
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-2 block text-sm font-medium text-dark-300">
                Bio (used by the AI assistant and profile summaries)
              </label>
              <textarea
                value={formData.bio}
                onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
                rows={4}
                className="w-full resize-none rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="Tell people about yourself..."
              />
            </div>
          </div>
        </div>

        {/* CV Upload Section */}
        <div className="rounded-xl border border-dark-700 bg-dark-800/50 p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">CV / Resume</h2>
          <div className="flex flex-col items-start gap-6 sm:flex-row">
            <div className="flex-1">
              <p className="mb-4 text-dark-300">
                Upload your CV or resume to make it available for download on your portfolio.
              </p>

              {formData.cv && (
                <div className="mb-4 rounded-lg border border-dark-600 bg-dark-900 p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-600/20">
                        <Upload className="h-5 w-5 text-primary-500" />
                      </div>
                      <div>
                        <p className="font-medium text-white">CV Uploaded</p>
                        <a
                          href={formData.cv}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm text-primary-400 hover:underline"
                        >
                          View CV →
                        </a>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, cv: '' })}
                      className="text-sm text-red-400 hover:text-red-300"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => cvInputRef.current?.click()}
                disabled={uploadingCV}
                className="flex items-center gap-2 rounded-lg bg-dark-700 px-4 py-2 text-white transition-colors hover:bg-dark-600"
              >
                {uploadingCV ? (
                  <>
                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    Uploading...
                  </>
                ) : (
                  <>
                    <Upload className="h-5 w-5" />
                    {formData.cv ? 'Replace CV' : 'Upload CV'}
                  </>
                )}
              </button>
              <input
                ref={cvInputRef}
                type="file"
                accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={handleCVUpload}
                className="hidden"
              />
              <p className="mt-2 text-sm text-dark-500">
                Accepted formats: PDF, DOC, DOCX (max 10MB)
              </p>
            </div>
          </div>
        </div>

        {/* Contact Info */}
        <div className="rounded-xl border border-dark-700 bg-dark-800/50 p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">Contact Information</h2>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-300">Email</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="your@email.com"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-300">Phone</label>
              <input
                type="tel"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="+260 XXX XXX XXX"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-2 block text-sm font-medium text-dark-300">Location</label>
              <input
                type="text"
                value={formData.location}
                onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="City, Country"
              />
            </div>
          </div>
        </div>

        {/* Social Links */}
        <div className="rounded-xl border border-dark-700 bg-dark-800/50 p-6">
          <h2 className="mb-4 text-lg font-semibold text-white">Social Links</h2>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-300">GitHub</label>
              <input
                type="url"
                value={formData.socialLinks.github || ''}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    socialLinks: { ...formData.socialLinks, github: e.target.value },
                  })
                }
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="https://github.com/username"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-300">LinkedIn</label>
              <input
                type="url"
                value={formData.socialLinks.linkedin || ''}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    socialLinks: { ...formData.socialLinks, linkedin: e.target.value },
                  })
                }
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="https://linkedin.com/in/username"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-300">Twitter/X</label>
              <input
                type="url"
                value={formData.socialLinks.twitter || ''}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    socialLinks: { ...formData.socialLinks, twitter: e.target.value },
                  })
                }
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="https://twitter.com/username"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-300">TikTok</label>
              <input
                type="url"
                value={formData.socialLinks.tiktok || ''}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    socialLinks: { ...formData.socialLinks, tiktok: e.target.value },
                  })
                }
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="https://www.tiktok.com/@username"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-300">YouTube</label>
              <input
                type="url"
                value={formData.socialLinks.youtube || ''}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    socialLinks: { ...formData.socialLinks, youtube: e.target.value },
                  })
                }
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="https://www.youtube.com/@channel"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-300">Website</label>
              <input
                type="url"
                value={formData.socialLinks.website || ''}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    socialLinks: { ...formData.socialLinks, website: e.target.value },
                  })
                }
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="https://yourwebsite.com"
              />
            </div>
          </div>
        </div>

        {/* Save Button */}
        <div className="flex justify-end">
          <button type="submit" className="btn-primary flex items-center gap-2">
            <Save className="h-5 w-5" />
            Save Profile
          </button>
        </div>
      </form>
    </div>
  )
}

// Project Edit/Create Modal Component
interface ProjectModalProps {
  project: Project
  isNew: boolean
  onSave: (project: Project) => void
  onClose: () => void
}

function ProjectModal({ project, isNew, onSave, onClose }: ProjectModalProps) {
  const [formData, setFormData] = useState<Project>(project)
  const [cvWriting, setCvWriting] = useState(false)
  const [cvError, setCvError] = useState('')
  const [techInput, setTechInput] = useState('')

  const writeCvSummary = async () => {
    setCvWriting(true)
    setCvError('')
    try {
      const { summary, source } = await requestCvSummary(formData)
      setFormData(current => ({ ...current, cvSummary: summary }))
      if (source === 'local') setCvError('The AI was unavailable, so this was built from your purpose and outcome. Edit it if needed.')
    } catch (error) {
      setCvError(error instanceof Error ? error.message : 'Could not write the CV description.')
    } finally {
      setCvWriting(false)
    }
  }
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploading(true)

    try {
      const data = await uploadAdminFile(file, 'project', formData.id)
      if (data.success) {
        setFormData({ ...formData, image: data.url })
      } else {
        alert(data.error || 'Upload failed')
      }
    } catch (err) {
      console.error('Project image upload error:', err)
      alert('Upload failed. Check console for details.')
    } finally {
      setUploading(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave(formData)
  }

  const addTechnology = () => {
    if (techInput.trim() && !formData.techStack.includes(techInput.trim())) {
      setFormData({
        ...formData,
        techStack: [...formData.techStack, techInput.trim()],
      })
      setTechInput('')
    }
  }

  const removeTechnology = (tech: string) => {
    setFormData({
      ...formData,
      techStack: formData.techStack.filter((t: string) => t !== tech),
    })
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="max-h-[calc(100vh-2rem)] w-full max-w-4xl overflow-y-auto overscroll-contain rounded-2xl border border-dark-700 bg-dark-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal header */}
        <div className="flex items-center justify-between border-b border-dark-700 p-6">
          <h2 className="text-xl font-semibold text-white">
            {isNew ? 'Add New Project' : 'Edit Project'}
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-dark-400 transition-colors hover:bg-dark-700 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal form */}
        <form onSubmit={handleSubmit} className="space-y-6 p-6">
          {/* Project Image */}
          <div>
            <label className="mb-2 block text-sm font-medium text-dark-300">Project Image</label>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="relative h-24 w-32 flex-shrink-0 overflow-hidden rounded-lg bg-dark-700">
                {formData.image && formData.image !== '/images/projects/default.jpg' ? (
                  <Image src={formData.image} alt="Project" fill className="object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-dark-500">
                    <ImageIcon className="h-8 w-8" />
                  </div>
                )}
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="flex items-center gap-2 rounded-lg bg-dark-700 px-4 py-2 text-white transition-colors hover:bg-dark-600"
                >
                  {uploading ? (
                    <>
                      <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                      Uploading...
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4" />
                      Upload Image
                    </>
                  )}
                </button>
                <p className="mt-1 text-xs text-dark-500">JPG, PNG, WebP (max 5MB)</p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
              />
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="mb-2 block text-sm font-medium text-dark-300">Project Title *</label>
            <input
              type="text"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              required
              className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
              placeholder="Enter project title"
            />
          </div>

          {/* Purpose */}
          <div>
            <label className="mb-2 block text-sm font-medium text-dark-300">Purpose *</label>
            <input
              type="text"
              value={formData.purpose}
              onChange={(e) => setFormData({ ...formData, purpose: e.target.value })}
              required
              className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
              placeholder="Brief purpose of the project"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-300">
                Professional Role
              </label>
              <input
                type="text"
                value={formData.role || ''}
                onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="e.g. Robotics & IoT Engineer"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-300">Project Type</label>
              <input
                type="text"
                value={formData.projectType || ''}
                onChange={(e) => setFormData({ ...formData, projectType: e.target.value })}
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="R&D / Client Project / Prototype / Production"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-300">
                Organisation / Context
              </label>
              <input
                type="text"
                value={formData.organization || ''}
                onChange={(e) => setFormData({ ...formData, organization: e.target.value })}
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="Robotix Institute / Client project / Personal R&D"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-300">Status</label>
              <input
                type="text"
                value={formData.status || ''}
                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="Production / Development / Prototype / Concept"
              />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-dark-300">My Contribution</label>
            <input
              type="text"
              value={formData.contribution || ''}
              onChange={(e) => setFormData({ ...formData, contribution: e.target.value })}
              className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
              placeholder="Built by me / Contributed to / Team project / Planned by me"
            />
            <p className="mt-2 text-xs text-dark-500">
              Use precise wording. Do not use “Led” unless leadership is confirmed.
            </p>
          </div>

          {/* Problem Solved */}
          <div>
            <label className="mb-2 block text-sm font-medium text-dark-300">Problem Solved *</label>
            <textarea
              value={formData.problemSolved}
              onChange={(e) => setFormData({ ...formData, problemSolved: e.target.value })}
              required
              rows={3}
              className="w-full resize-none rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
              placeholder="Describe the problem this project solves"
            />
          </div>

          {/* System Logic */}
          <div>
            <label className="mb-2 block text-sm font-medium text-dark-300">System Logic *</label>
            <textarea
              value={formData.systemLogic}
              onChange={(e) => setFormData({ ...formData, systemLogic: e.target.value })}
              required
              rows={3}
              className="w-full resize-none rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
              placeholder="Explain how the system works"
            />
          </div>

          {/* Outcome */}
          <div>
            <label className="mb-2 block text-sm font-medium text-dark-300">Outcome *</label>
            <textarea
              value={formData.outcome}
              onChange={(e) => setFormData({ ...formData, outcome: e.target.value })}
              required
              rows={2}
              className="w-full resize-none rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
              placeholder="Results and achievements"
            />
          </div>

          {/* Featured */}
          <div className="flex items-center">
            <label className="flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={formData.featured}
                onChange={(e) => setFormData({ ...formData, featured: e.target.checked })}
                className="h-5 w-5 rounded border-dark-600 bg-dark-900 text-primary-500 focus:ring-primary-500 focus:ring-offset-dark-800"
              />
              <span className="text-dark-300">Featured Project</span>
            </label>
          </div>

          {/* CV */}
          <div className="rounded-lg border border-dark-700 bg-dark-900/60 p-4">
            <label className="flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={Boolean(formData.cvInclude)}
                onChange={(e) => setFormData({ ...formData, cvInclude: e.target.checked })}
                className="h-5 w-5 rounded border-dark-600 bg-dark-900 text-primary-500 focus:ring-primary-500 focus:ring-offset-dark-800"
              />
              <span className="text-dark-300">Show on my CV (the Download CV PDF and the /cv page)</span>
            </label>
            {formData.cvInclude && (
              <div className="mt-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-sm font-medium text-dark-300">CV description</label>
                  <button
                    type="button"
                    onClick={writeCvSummary}
                    disabled={cvWriting || !formData.title.trim()}
                    className="rounded-lg border border-primary-500/40 px-3 py-1.5 text-xs font-semibold text-primary-300 transition-colors hover:bg-primary-500/10 disabled:opacity-50"
                  >
                    {cvWriting ? 'Writing…' : formData.cvSummary?.trim() ? 'Rewrite with AI' : 'Write with AI'}
                  </button>
                </div>
                <textarea
                  value={formData.cvSummary || ''}
                  onChange={(e) => setFormData({ ...formData, cvSummary: e.target.value })}
                  rows={3}
                  maxLength={600}
                  className="w-full resize-none rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                  placeholder="One or two sentences for recruiters. Leave empty and the AI writes it when you save."
                />
                {cvError && <p className="mt-2 text-xs text-amber-300">{cvError}</p>}
                <p className="mt-2 text-xs text-dark-500">
                  The AI uses only what this form says. Check that it is accurate before relying on it.
                </p>
              </div>
            )}
          </div>

          {/* Technologies */}
          <div>
            <label className="mb-2 block text-sm font-medium text-dark-300">Tech Stack</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={techInput}
                onChange={(e) => setTechInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addTechnology())}
                className="flex-1 rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="Add technology (press Enter)"
              />
              <button
                type="button"
                onClick={addTechnology}
                className="rounded-lg bg-primary-600 px-4 py-3 text-white transition-colors hover:bg-primary-700"
              >
                <Plus className="h-5 w-5" />
              </button>
            </div>
            {formData.techStack.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {formData.techStack.map((tech: string, index: number) => (
                  <span
                    key={index}
                    className="inline-flex items-center gap-1 rounded-lg bg-dark-700 px-3 py-1 text-sm text-dark-300"
                  >
                    {tech}
                    <button
                      type="button"
                      onClick={() => removeTechnology(tech)}
                      className="text-dark-500 transition-colors hover:text-red-400"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Links Section */}
          <div className="space-y-4">
            <h4 className="flex items-center gap-2 text-sm font-medium text-dark-300">
              <ExternalLink className="h-4 w-4" />
              Project Links
            </h4>

            {/* Row 1: GitHub & Live Demo */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-dark-400">
                  <Github className="mr-1 inline h-4 w-4" /> GitHub URL
                </label>
                <input
                  type="url"
                  value={formData.githubUrl || ''}
                  onChange={(e) => setFormData({ ...formData, githubUrl: e.target.value })}
                  className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                  placeholder="https://github.com/..."
                />
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-dark-400">
                  <ExternalLink className="mr-1 inline h-4 w-4" /> Live Demo URL
                </label>
                <input
                  type="url"
                  value={formData.liveUrl || ''}
                  onChange={(e) => setFormData({ ...formData, liveUrl: e.target.value })}
                  className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                  placeholder="https://demo.example.com"
                />
              </div>
            </div>

            {/* Row 2: Website & Documentation */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-dark-400">
                  <Globe className="mr-1 inline h-4 w-4" /> Website URL
                </label>
                <input
                  type="url"
                  value={formData.websiteUrl || ''}
                  onChange={(e) => setFormData({ ...formData, websiteUrl: e.target.value })}
                  className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                  placeholder="https://www.example.com"
                />
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-dark-400">
                  <FileText className="mr-1 inline h-4 w-4" /> Documentation URL
                </label>
                <input
                  type="url"
                  value={formData.docsUrl || ''}
                  onChange={(e) => setFormData({ ...formData, docsUrl: e.target.value })}
                  className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                  placeholder="https://docs.example.com"
                />
              </div>
            </div>

            {/* Row 3: App Store & Play Store */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-dark-400">
                  <Smartphone className="mr-1 inline h-4 w-4" /> App Store URL
                </label>
                <input
                  type="url"
                  value={formData.appStoreUrl || ''}
                  onChange={(e) => setFormData({ ...formData, appStoreUrl: e.target.value })}
                  className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                  placeholder="https://apps.apple.com/..."
                />
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-dark-400">
                  <Smartphone className="mr-1 inline h-4 w-4" /> Play Store URL
                </label>
                <input
                  type="url"
                  value={formData.playStoreUrl || ''}
                  onChange={(e) => setFormData({ ...formData, playStoreUrl: e.target.value })}
                  className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                  placeholder="https://play.google.com/store/apps/..."
                />
              </div>
            </div>

            {/* Photos and videos shown as project evidence */}
            <ProjectMediaEditor
              projectId={formData.id}
              projectTitle={formData.title || 'Project'}
              media={formData.media || []}
              coverImage={formData.image}
              onChange={(media, image) => setFormData(current => ({ ...current, media, image }))}
            />

            {/* Row 4: Video */}
            <div>
              <label className="mb-2 block text-sm font-medium text-dark-400">
                <Play className="mr-1 inline h-4 w-4" /> External video link (YouTube, Vimeo, etc.; optional if you uploaded the video above)
              </label>
              <input
                type="url"
                value={formData.videoUrl || ''}
                onChange={(e) => setFormData({ ...formData, videoUrl: e.target.value })}
                className="w-full rounded-lg border border-dark-700 bg-dark-900 px-4 py-3 text-white placeholder-dark-500 transition-colors focus:border-primary-500 focus:outline-none"
                placeholder="https://youtube.com/watch?v=..."
              />
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-4 border-t border-dark-700 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2 text-dark-300 transition-colors hover:text-white"
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary flex items-center gap-2">
              <Save className="h-5 w-5" />
              {isNew ? 'Create Project' : 'Save Changes'}
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  )
}

// Service Leads Panel Component
interface IncomingMessage {
  id: string
  name?: string
  email?: string
  phone?: string
  service?: string
  details?: string
  submittedAt?: string
}

const SEEN_MESSAGES_KEY = 'admin-seen-message-ids'

function readSeenMessageIds(): Set<string> {
  try {
    const stored = JSON.parse(localStorage.getItem(SEEN_MESSAGES_KEY) || '[]')
    return new Set(Array.isArray(stored) ? stored.map(String) : [])
  } catch {
    return new Set()
  }
}

function markMessagesSeen(ids: string[]) {
  const seen = readSeenMessageIds()
  ids.forEach((id) => seen.add(id))
  // Keep the newest few hundred ids so storage stays small.
  localStorage.setItem(SEEN_MESSAGES_KEY, JSON.stringify(Array.from(seen).slice(-500)))
}

function messagePreview(lead: IncomingMessage) {
  const text = String(lead.details || '').replace(/^Organisation:.*$/m, '').replace(/\s+/g, ' ').trim()
  return text.length > 140 ? `${text.slice(0, 140)}…` : text
}

function messageSource(service?: string) {
  const value = String(service || '')
  return value.startsWith('Contact Form: ') ? value.slice('Contact Form: '.length) : value || 'Inquiry'
}

function receivedAgo(iso?: string) {
  const ms = Date.now() - Date.parse(String(iso || ''))
  if (!Number.isFinite(ms) || ms < 0) return ''
  const minutes = Math.round(ms / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return `${Math.round(hours / 24)} d ago`
}

interface ServiceLead {
  id: string
  name: string
  email?: string
  phone?: string
  service: string
  details: string
  submittedAt: string
  status: 'new' | 'contacted' | 'approved' | 'closed'
}

function leadWhatsAppHref(phone?: string, name?: string) {
  const digits = normalizeWhatsAppNumber(phone)
  if (!digits) return null

  return `https://wa.me/${digits}?text=${encodeURIComponent(
    `Hello ${name || 'there'}, this is Emmanuel Inambao. I am following up on your project inquiry.`
  )}`
}

function ServiceLeadsPanel() {
  const [leads, setLeads] = useState<ServiceLead[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const loadLeads = (silent = false) => {
    if (!silent) setLoading(true)
    fetch('/api/service-inquiry')
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Unable to load inquiries.')
        setLeads(data.leads || [])
        setLoadError('')
      })
      .catch((error) => setLoadError(error.message || 'Unable to load inquiries.'))
      .finally(() => {
        if (!silent) setLoading(false)
      })
  }

  useEffect(() => {
    loadLeads()

    // Keep panel live without requiring manual refresh.
    const intervalId = setInterval(() => loadLeads(true), 10000)
    const onFocus = () => loadLeads(true)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') loadLeads(true)
    }

    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      clearInterval(intervalId)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  const updateLeadStatus = async (id: string, status: ServiceLead['status']) => {
    await fetch('/api/service-inquiry', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    })
    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, status } : l)))
  }

  const deleteLead = async (id: string) => {
    await fetch('/api/service-inquiry', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    })
    setLeads((prev) => prev.filter((l) => l.id !== id))
  }

  const newLeads = leads.filter((l) => l.status === 'new')
  const contactedLeads = leads.filter((l) => l.status === 'contacted')
  const approvedLeads = leads.filter((l) => l.status === 'approved')
  const closedLeads = leads.filter((l) => l.status === 'closed')

  if (loading) {
    return (
      <div className="py-16 text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-primary-500 border-t-transparent" />
      </div>
    )
  }

  if (loadError)
    return (
      <div role="alert" className="rounded-xl border border-amber-700 p-5 text-amber-300">
        <p>{loadError}</p>
        <button onClick={() => loadLeads()} className="btn-secondary mt-3">
          Retry
        </button>
      </div>
    )

  if (leads.length === 0) {
    return (
      <div className="py-16 text-center">
        <Bell className="mx-auto mb-4 h-16 w-16 text-dark-600" />
        <h3 className="mb-2 text-xl font-semibold text-white">No Service Inquiries Yet</h3>
        <p className="mb-4 text-dark-400">
          When visitors ask about your services through the AI chatbot, their inquiries will appear
          here.
        </p>
        <button
          onClick={() => loadLeads()}
          className="rounded-lg bg-primary-600 px-4 py-2 text-sm text-white transition-colors hover:bg-primary-700"
        >
          Refresh
        </button>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h2 className="text-2xl font-bold text-white">Service Inquiries</h2>
        <div className="flex items-center gap-3">
          <button
            onClick={() => loadLeads()}
            className="rounded-lg bg-dark-700 px-3 py-1.5 text-sm text-dark-300 transition-colors hover:text-white"
          >
            Refresh
          </button>
          {newLeads.length > 0 && (
            <span className="rounded-full bg-red-500 px-3 py-1 text-sm font-bold text-white">
              {newLeads.length} New
            </span>
          )}
        </div>
      </div>

      {/* New Leads */}
      {newLeads.length > 0 && (
        <div className="mb-8">
          <h3 className="mb-4 flex items-center gap-2 text-lg font-semibold text-yellow-400">
            <Bell className="h-5 w-5" /> New Inquiries
          </h3>
          <div className="space-y-4">
            {newLeads.map((lead) => (
              <div
                key={lead.id}
                className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 p-6"
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="flex-1">
                    <div className="mb-2 flex items-center gap-3">
                      <h4 className="text-lg font-semibold text-white">{lead.name}</h4>
                      <span className="rounded-full bg-yellow-500 px-2 py-0.5 text-xs font-bold text-dark-900">
                        NEW
                      </span>
                    </div>
                    <div className="mb-3 flex flex-wrap gap-4 text-sm text-dark-300">
                      {lead.email && (
                        <a
                          href={`mailto:${lead.email}`}
                          className="flex items-center gap-1 transition-colors hover:text-primary-300"
                        >
                          <Mail className="h-4 w-4" /> {lead.email}
                        </a>
                      )}
                      {lead.phone && leadWhatsAppHref(lead.phone, lead.name) && (
                        <a
                          href={leadWhatsAppHref(lead.phone, lead.name) || '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 text-green-400 transition-colors hover:text-green-300"
                        >
                          <MessageCircle className="h-4 w-4" /> {lead.phone}
                        </a>
                      )}
                      <span className="flex items-center gap-1">
                        <Settings className="h-4 w-4" /> {lead.service}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="h-4 w-4" />{' '}
                        {new Date(lead.submittedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-dark-300">{lead.details}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {lead.email && (
                      <a
                        href={`mailto:${lead.email}?subject=Re: ${lead.service} Inquiry&body=Hi ${lead.name},%0D%0A%0D%0AThank you for your interest in my ${lead.service} services.%0D%0A%0D%0ABest regards,%0D%0AEmmanuel Inambao`}
                        className="flex items-center gap-1 rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-500"
                      >
                        <Mail className="h-4 w-4" /> Email
                      </a>
                    )}
                    {lead.phone && leadWhatsAppHref(lead.phone, lead.name) && (
                      <a
                        href={leadWhatsAppHref(lead.phone, lead.name) || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-green-500"
                      >
                        <MessageCircle className="h-4 w-4" /> WhatsApp
                      </a>
                    )}
                    {/quotation/i.test(lead.service) ? (
                      <button
                        onClick={() => updateLeadStatus(lead.id, 'approved')}
                        className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-500"
                      >
                        <Check className="h-4 w-4" /> Approve Quote
                      </button>
                    ) : (
                      <button
                        onClick={() => updateLeadStatus(lead.id, 'contacted')}
                        className="flex items-center gap-1 rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-green-500"
                      >
                        <Check className="h-4 w-4" /> Contacted
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Contacted Leads */}
      {contactedLeads.length > 0 && (
        <div className="mb-8">
          <h3 className="mb-4 text-lg font-semibold text-green-400">
            Contacted ({contactedLeads.length})
          </h3>
          <div className="space-y-3">
            {contactedLeads.map((lead) => (
              <div key={lead.id} className="rounded-xl border border-dark-700 bg-dark-800/50 p-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <p className="font-medium text-white">
                      {lead.name} — <span className="text-dark-400">{lead.service}</span>
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-dark-400">
                      {lead.email && (
                        <a
                          href={`mailto:${lead.email}`}
                          className="transition-colors hover:text-primary-300"
                        >
                          {lead.email}
                        </a>
                      )}
                      {lead.phone && leadWhatsAppHref(lead.phone, lead.name) && (
                        <a
                          href={leadWhatsAppHref(lead.phone, lead.name) || '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-green-400 transition-colors hover:text-green-300"
                        >
                          <MessageCircle className="h-3.5 w-3.5" /> {lead.phone}
                        </a>
                      )}
                      <span>· {new Date(lead.submittedAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => updateLeadStatus(lead.id, 'closed')}
                      className="rounded-lg bg-dark-700 px-3 py-1.5 text-sm text-dark-300 transition-colors hover:bg-dark-600"
                    >
                      Close
                    </button>
                    <button
                      onClick={() => deleteLead(lead.id)}
                      className="rounded-lg bg-red-600/20 px-3 py-1.5 text-sm text-red-400 transition-colors hover:bg-red-600/30"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Approved Quotations */}
      {approvedLeads.length > 0 && (
        <div className="mb-8">
          <h3 className="mb-4 text-lg font-semibold text-emerald-400">
            Approved Quotations ({approvedLeads.length})
          </h3>
          <div className="space-y-3">
            {approvedLeads.map((lead) => (
              <div
                key={lead.id}
                className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4"
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <p className="font-medium text-white">
                      {lead.name} — <span className="text-emerald-300">{lead.service}</span>
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-dark-400">
                      {lead.email && (
                        <a
                          href={`mailto:${lead.email}`}
                          className="transition-colors hover:text-primary-300"
                        >
                          {lead.email}
                        </a>
                      )}
                      {lead.phone && leadWhatsAppHref(lead.phone, lead.name) && (
                        <a
                          href={leadWhatsAppHref(lead.phone, lead.name) || '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-green-400 transition-colors hover:text-green-300"
                        >
                          <MessageCircle className="h-3.5 w-3.5" /> {lead.phone}
                        </a>
                      )}
                      <span>· {new Date(lead.submittedAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => updateLeadStatus(lead.id, 'closed')}
                      className="rounded-lg bg-dark-700 px-3 py-1.5 text-sm text-dark-300 transition-colors hover:bg-dark-600"
                    >
                      Archive
                    </button>
                    <button
                      onClick={() => deleteLead(lead.id)}
                      className="rounded-lg bg-red-600/20 px-3 py-1.5 text-sm text-red-400 transition-colors hover:bg-red-600/30"
                      aria-label={`Delete ${lead.name} quotation`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Closed Leads */}
      {closedLeads.length > 0 && (
        <div>
          <h3 className="mb-4 text-lg font-semibold text-dark-500">
            Closed ({closedLeads.length})
          </h3>
          <div className="space-y-2">
            {closedLeads.map((lead) => (
              <div
                key={lead.id}
                className="rounded-lg border border-dark-800 bg-dark-800/30 p-3 opacity-60"
              >
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <div className="flex flex-wrap items-center gap-2 text-sm text-dark-400">
                    <span>
                      {lead.name} — {lead.service} ·{' '}
                      {new Date(lead.submittedAt).toLocaleDateString()}
                    </span>
                    {lead.phone && leadWhatsAppHref(lead.phone, lead.name) && (
                      <a
                        href={leadWhatsAppHref(lead.phone, lead.name) || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-green-400 transition-colors hover:text-green-300"
                      >
                        <MessageCircle className="h-3.5 w-3.5" /> {lead.phone}
                      </a>
                    )}
                  </div>
                  <button
                    onClick={() => deleteLead(lead.id)}
                    className="text-dark-600 transition-colors hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// Bookings Panel Component
interface Booking {
  id: string
  name: string
  email: string
  phone?: string
  date: string
  time: string
  timezone: string
  duration: number
  topic: string
  submittedAt: string
  status: 'pending' | 'confirmed' | 'cancelled'
  source: 'chatbot' | 'scheduler'
}

function BookingsPanel() {
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)

  const loadBookings = (silent = false) => {
    if (!silent) setLoading(true)
    fetch('/api/booking')
      .then((r) => r.json())
      .then((data) => setBookings(data.bookings || []))
      .catch(() => setBookings([]))
      .finally(() => {
        if (!silent) setLoading(false)
      })
  }

  useEffect(() => {
    loadBookings()

    // Keep panel live without requiring manual refresh.
    const intervalId = setInterval(() => loadBookings(true), 10000)
    const onFocus = () => loadBookings(true)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') loadBookings(true)
    }

    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      clearInterval(intervalId)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  const updateStatus = async (id: string, status: Booking['status']) => {
    await fetch('/api/booking', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    })
    setBookings((prev) => prev.map((b) => (b.id === id ? { ...b, status } : b)))
  }

  const deleteBooking = async (id: string) => {
    await fetch('/api/booking', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    })
    setBookings((prev) => prev.filter((b) => b.id !== id))
  }

  const pending = bookings.filter((b) => b.status === 'pending')
  const confirmed = bookings.filter((b) => b.status === 'confirmed')
  const cancelled = bookings.filter((b) => b.status === 'cancelled')

  if (loading) {
    return (
      <div className="py-16 text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-primary-500 border-t-transparent" />
      </div>
    )
  }

  if (bookings.length === 0) {
    return (
      <div className="py-16 text-center">
        <Calendar className="mx-auto mb-4 h-16 w-16 text-dark-600" />
        <h3 className="mb-2 text-xl font-semibold text-white">No Bookings Yet</h3>
        <p className="mb-4 text-dark-400">
          When visitors book a meeting via the AI chatbot or booking form, they will appear here.
        </p>
        <button
          onClick={() => loadBookings()}
          className="rounded-lg bg-primary-600 px-4 py-2 text-sm text-white transition-colors hover:bg-primary-700"
        >
          Refresh
        </button>
      </div>
    )
  }

  const BookingCard = ({ booking }: { booking: Booking }) => (
    <div
      className={`rounded-xl border bg-dark-900/50 p-4 sm:p-5 ${
        booking.status === 'pending'
          ? 'border-yellow-500/40'
          : booking.status === 'confirmed'
            ? 'border-green-500/40'
            : 'border-dark-700'
      }`}
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <p className="font-semibold text-white">{booking.name}</p>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                booking.status === 'pending'
                  ? 'bg-yellow-500/20 text-yellow-400'
                  : booking.status === 'confirmed'
                    ? 'bg-green-500/20 text-green-400'
                    : 'bg-dark-700 text-dark-400'
              }`}
            >
              {booking.status.toUpperCase()}
            </span>
            <span className="rounded-full bg-dark-800 px-2 py-0.5 text-xs text-dark-400">
              via {booking.source}
            </span>
          </div>
          <div className="space-y-1 text-sm text-dark-300">
            <p className="flex items-center gap-2">
              <Mail className="h-3.5 w-3.5 flex-shrink-0 text-dark-500" />
              {booking.email}
            </p>
            {booking.phone && (
              <p className="flex items-center gap-2">
                <Bell className="h-3.5 w-3.5 flex-shrink-0 text-dark-500" />
                {booking.phone}
              </p>
            )}
            <p className="flex items-center gap-2">
              <Calendar className="h-3.5 w-3.5 flex-shrink-0 text-dark-500" />
              {booking.date} at {booking.time} · {booking.duration} min · {booking.timezone}
            </p>
            {booking.topic && (
              <p className="flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 flex-shrink-0 text-dark-500" />
                {booking.topic}
              </p>
            )}
            <p className="text-xs text-dark-500">
              Received: {new Date(booking.submittedAt).toLocaleString()}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`mailto:${booking.email}?subject=Your booking on ${booking.date} at ${booking.time}&body=Hi ${booking.name},%0A%0AThank you for booking a meeting!`}
            className="flex items-center gap-1 rounded-lg bg-primary-600/20 px-3 py-1.5 text-sm text-primary-400 transition-colors hover:bg-primary-600/30"
          >
            <Mail className="h-3.5 w-3.5" /> Reply
          </a>
          {booking.status === 'pending' && (
            <button
              onClick={() => updateStatus(booking.id, 'confirmed')}
              className="rounded-lg bg-green-600/20 px-3 py-1.5 text-sm text-green-400 transition-colors hover:bg-green-600/30"
            >
              Confirm
            </button>
          )}
          {booking.status !== 'cancelled' && (
            <button
              onClick={() => updateStatus(booking.id, 'cancelled')}
              className="rounded-lg bg-dark-700 px-3 py-1.5 text-sm text-dark-400 transition-colors hover:bg-dark-600"
            >
              Cancel
            </button>
          )}
          <button
            onClick={() => deleteBooking(booking.id)}
            className="rounded-lg bg-red-600/20 px-3 py-1.5 text-sm text-red-400 transition-colors hover:bg-red-600/30"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-white">Meeting Bookings</h2>
        <span className="text-sm text-dark-400">
          {bookings.length} total · {pending.length} pending
        </span>
      </div>

      {pending.length > 0 && (
        <div>
          <h3 className="mb-4 text-lg font-semibold text-yellow-400">Pending ({pending.length})</h3>
          <div className="space-y-3">
            {pending.map((b) => (
              <BookingCard key={b.id} booking={b} />
            ))}
          </div>
        </div>
      )}

      {confirmed.length > 0 && (
        <div>
          <h3 className="mb-4 text-lg font-semibold text-green-400">
            Confirmed ({confirmed.length})
          </h3>
          <div className="space-y-3">
            {confirmed.map((b) => (
              <BookingCard key={b.id} booking={b} />
            ))}
          </div>
        </div>
      )}

      {cancelled.length > 0 && (
        <div>
          <h3 className="mb-4 text-lg font-semibold text-dark-500">
            Cancelled ({cancelled.length})
          </h3>
          <div className="space-y-2">
            {cancelled.map((b) => (
              <div
                key={b.id}
                className="rounded-lg border border-dark-800 bg-dark-800/30 p-3 opacity-60"
              >
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <p className="text-sm text-dark-400">
                    {b.name} — {b.date} at {b.time} · {new Date(b.submittedAt).toLocaleDateString()}
                  </p>
                  <button
                    onClick={() => deleteBooking(b.id)}
                    className="text-dark-600 transition-colors hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Analytics Panel ────────────────────────────────────────────────────────

interface Visit {
  id: string
  timestamp: string
  page: string
  referrer: string
  country: string
  city: string
  device: 'mobile' | 'desktop' | 'tablet'
  browser: string
  sessionId: string
}

function AnalyticsPanel() {
  const { projects } = useProjects()
  const [visits, setVisits] = useState<Visit[]>([])
  const [loading, setLoading] = useState(true)
  const [days, setDays] = useState(7)

  const load = (d: number) => {
    setLoading(true)
    fetch(`/api/analytics?days=${d}`)
      .then((r) => r.json())
      .then((data) => setVisits(data.visits || []))
      .catch(() => setVisits([]))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load(days)
  }, [days])

  const uniqueSessions = new Set(visits.map((v) => v.sessionId)).size
  const today = new Date().toISOString().split('T')[0]
  const todayVisits = visits.filter((v) => v.timestamp.startsWith(today)).length

  const dailyMap: Record<string, number> = {}
  for (let i = 0; i < days; i++) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    dailyMap[d.toISOString().split('T')[0]] = 0
  }
  visits.forEach((v) => {
    const day = v.timestamp.split('T')[0]
    if (day in dailyMap) dailyMap[day] = (dailyMap[day] || 0) + 1
  })
  const dailyData = Object.entries(dailyMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ date, count }))
  const maxDaily = Math.max(...dailyData.map((d) => d.count), 1)

  function topN(field: keyof Visit, n = 5) {
    const counts: Record<string, number> = {}
    visits.forEach((v) => {
      const val = v[field] as string
      counts[val] = (counts[val] || 0) + 1
    })
    return Object.entries(counts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, n)
  }

  const topPages = topN('page')

  // Project pages (/projects/<id>) ranked by opens, with distinct visitors and the leading country.
  const projectTitles = new Map(projects.map((p) => [p.id, p.title]))
  const projectStats = new Map<string, { opens: number; people: Set<string>; countries: Record<string, number> }>()
  visits.forEach((v) => {
    const match = /^\/projects\/([^/?#]+)/.exec(v.page || '')
    if (!match) return
    const stat = projectStats.get(match[1]) ?? { opens: 0, people: new Set<string>(), countries: {} }
    stat.opens += 1
    stat.people.add(v.sessionId)
    stat.countries[v.country] = (stat.countries[v.country] || 0) + 1
    projectStats.set(match[1], stat)
  })
  const topProjects = Array.from(projectStats.entries())
    .map(([id, stat]) => ({
      id,
      title: projectTitles.get(id) || id,
      opens: stat.opens,
      people: stat.people.size,
      topCountry:
        Object.entries(stat.countries).sort(([, a], [, b]) => (b as number) - (a as number))[0]?.[0] ||
        'Unknown',
    }))
    .sort((a, b) => b.opens - a.opens || b.people - a.people)
  const maxProjectOpens = topProjects[0]?.opens || 1
  const topCountries = topN('country')
  const topReferrers = topN('referrer')
  const deviceCounts = topN('device')
  const deviceIcons: Record<string, string> = { desktop: '🖥️', mobile: '📱', tablet: '📟' }
  const countryFlags: Record<string, string> = {
    ZM: '🇿🇲',
    US: '🇺🇸',
    GB: '🇬🇧',
    ZA: '🇿🇦',
    NG: '🇳🇬',
    IN: '🇮🇳',
    DE: '🇩🇪',
    FR: '🇫🇷',
    KE: '🇰🇪',
    CA: '🇨🇦',
    AU: '🇦🇺',
    Unknown: '🌍',
  }

  if (loading)
    return (
      <div className="py-20 text-center">
        <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-2 border-primary-500 border-t-transparent" />
        <p className="text-dark-400">Loading analytics...</p>
      </div>
    )

  return (
    <div>
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-white">Visitor Analytics</h2>
          <p className="mt-1 text-sm text-dark-400">Who is visiting your portfolio</p>
        </div>
        <div className="flex items-center gap-2">
          {[7, 14, 30].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${days === d ? 'bg-primary-600 text-white' : 'bg-dark-800 text-dark-300 hover:text-white'}`}
            >
              {d}d
            </button>
          ))}
          <button
            onClick={() => load(days)}
            className="ml-2 rounded-lg bg-dark-800 p-1.5 text-dark-300 transition-colors hover:text-white"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: 'Total Visits', value: visits.length, sub: `Last ${days} days`, icon: '👁️' },
          { label: 'Today', value: todayVisits, sub: 'Visits today', icon: '📅' },
          { label: 'Unique Visitors', value: uniqueSessions, sub: 'By session', icon: '👤' },
          {
            label: 'Countries',
            value: new Set(visits.map((v) => v.country)).size,
            sub: 'Reached',
            icon: '🌍',
          },
        ].map((card) => (
          <div key={card.label} className="rounded-xl border border-dark-700 bg-dark-900/60 p-4">
            <div className="mb-1 text-2xl">{card.icon}</div>
            <div className="text-2xl font-bold text-white">{card.value}</div>
            <div className="text-sm font-medium text-dark-200">{card.label}</div>
            <div className="text-xs text-dark-500">{card.sub}</div>
          </div>
        ))}
      </div>

      <div className="mb-8 rounded-xl border border-dark-700 bg-dark-900/60 p-6">
        <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-white">
          <BarChart2 className="h-5 w-5 text-primary-400" /> Visits Per Day
        </h3>
        {/* Each bar sits in a box with a real height (absolute positioning), so its percentage
            height resolves. Before, the bars' parent had no height and every bar was 0px tall. */}
        <div className="flex h-44 gap-1">
          {dailyData.map(({ date, count }) => {
            const pct = (count / maxDaily) * 100
            return (
              <div
                key={date}
                className="flex min-w-0 flex-1 flex-col items-center gap-1"
                title={`${date}: ${count} visit${count === 1 ? '' : 's'}`}
              >
                <div className="relative w-full flex-1">
                  {count > 0 && (
                    <div
                      className="absolute inset-x-0 text-center text-[10px] font-medium text-dark-300"
                      style={{ bottom: `calc(${pct}% + 2px)` }}
                    >
                      {count}
                    </div>
                  )}
                  <div
                    className={`absolute inset-x-0 bottom-0 rounded-t transition-colors ${count > 0 ? 'bg-primary-600/80 hover:bg-primary-500' : 'bg-dark-700'}`}
                    style={{ height: count > 0 ? `${Math.max(pct, 3)}%` : '2px' }}
                  />
                </div>
                <div className="text-dark-500" style={{ fontSize: '9px' }}>
                  {date.slice(5)}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="mb-8 rounded-xl border border-dark-700 bg-dark-900/60 p-5">
        <h3 className="mb-1 flex items-center gap-2 text-base font-semibold text-white">
          <BarChart2 className="h-4 w-4 text-amber-400" /> Most Opened Projects
        </h3>
        <p className="mb-4 text-xs text-dark-500">
          Project pages opened in the last {days} days. Visitors = different browser sessions.
        </p>
        {topProjects.length === 0 ? (
          <p className="text-sm text-dark-500">No project pages opened in this period yet</p>
        ) : (
          <div className="space-y-3">
            {topProjects.map((project, index) => (
              <div key={project.id} className="flex items-center gap-3">
                <span className="w-5 shrink-0 text-right text-xs font-semibold text-dark-500">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <a
                      href={'/projects/' + project.id}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="truncate text-sm text-dark-200 hover:text-white hover:underline"
                    >
                      {project.title}
                    </a>
                    <span className="shrink-0 text-xs text-dark-500">
                      {project.people} visitor{project.people === 1 ? '' : 's'} ·{' '}
                      {countryFlags[project.topCountry] || '🌍'} {project.topCountry}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-dark-700">
                    <div
                      className="h-full rounded-full bg-amber-500"
                      style={{ width: `${(project.opens / maxProjectOpens) * 100}%` }}
                    />
                  </div>
                </div>
                <span className="w-8 shrink-0 text-right text-sm font-medium text-white">
                  {project.opens}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mb-8 grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-dark-700 bg-dark-900/60 p-5">
          <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-white">
            <FileText className="h-4 w-4 text-blue-400" /> Top Pages
          </h3>
          <div className="space-y-3">
            {topPages.length === 0 && <p className="text-sm text-dark-500">No data yet</p>}
            {topPages.map(([key, count]) => (
              <div key={key} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-dark-200">{key || '/'}</div>
                  <div className="mt-1 h-1.5 rounded-full bg-dark-700">
                    <div
                      className="h-full rounded-full bg-blue-500"
                      style={{ width: `${visits.length ? (count / visits.length) * 100 : 0}%` }}
                    />
                  </div>
                </div>
                <span className="shrink-0 text-sm font-medium text-white">{count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-dark-700 bg-dark-900/60 p-5">
          <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-white">
            <Globe className="h-4 w-4 text-green-400" /> Top Countries
          </h3>
          <div className="space-y-3">
            {topCountries.length === 0 && <p className="text-sm text-dark-500">No data yet</p>}
            {topCountries.map(([key, count]) => (
              <div key={key} className="flex items-center gap-3">
                <span className="shrink-0 text-base">{countryFlags[key] || '🌍'}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-dark-200">{key}</div>
                  <div className="mt-1 h-1.5 rounded-full bg-dark-700">
                    <div
                      className="h-full rounded-full bg-green-500"
                      style={{ width: `${visits.length ? (count / visits.length) * 100 : 0}%` }}
                    />
                  </div>
                </div>
                <span className="shrink-0 text-sm font-medium text-white">{count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-dark-700 bg-dark-900/60 p-5">
          <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-white">
            <ExternalLink className="h-4 w-4 text-yellow-400" /> Traffic Sources
          </h3>
          <div className="space-y-3">
            {topReferrers.length === 0 && <p className="text-sm text-dark-500">No data yet</p>}
            {topReferrers.map(([key, count]) => (
              <div key={key} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-dark-200">{key}</div>
                  <div className="mt-1 h-1.5 rounded-full bg-dark-700">
                    <div
                      className="h-full rounded-full bg-yellow-500"
                      style={{ width: `${visits.length ? (count / visits.length) * 100 : 0}%` }}
                    />
                  </div>
                </div>
                <span className="shrink-0 text-sm font-medium text-white">{count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-dark-700 bg-dark-900/60 p-5">
          <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-white">
            <Monitor className="h-4 w-4 text-purple-400" /> Devices
          </h3>
          <div className="space-y-3">
            {deviceCounts.length === 0 && <p className="text-sm text-dark-500">No data yet</p>}
            {deviceCounts.map(([key, count]) => (
              <div key={key} className="flex items-center gap-3">
                <span className="shrink-0 text-base">{deviceIcons[key] || '💻'}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm capitalize text-dark-200">{key}</div>
                  <div className="mt-1 h-1.5 rounded-full bg-dark-700">
                    <div
                      className="h-full rounded-full bg-purple-500"
                      style={{ width: `${visits.length ? (count / visits.length) * 100 : 0}%` }}
                    />
                  </div>
                </div>
                <span className="shrink-0 text-sm font-medium text-white">{count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-dark-700 bg-dark-900/60 p-5">
        <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-white">
          <Clock className="h-4 w-4 text-primary-400" /> Recent Visitors
          <span className="ml-auto text-xs text-dark-500">Latest 30</span>
        </h3>
        {visits.length === 0 ? (
          <p className="py-6 text-center text-sm text-dark-500">
            No visits recorded yet. They will appear here as visitors arrive.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-dark-700 text-xs text-dark-500">
                  <th className="py-2 pr-4 text-left font-medium">Time</th>
                  <th className="py-2 pr-4 text-left font-medium">Page</th>
                  <th className="py-2 pr-4 text-left font-medium">Country</th>
                  <th className="py-2 pr-4 text-left font-medium">Device</th>
                  <th className="py-2 text-left font-medium">Source</th>
                </tr>
              </thead>
              <tbody>
                {visits.slice(0, 30).map((v) => (
                  <tr
                    key={v.id}
                    className="border-b border-dark-800/50 transition-colors hover:bg-dark-800/30"
                  >
                    <td className="whitespace-nowrap py-2 pr-4 text-xs text-dark-400">
                      {new Date(v.timestamp).toLocaleString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="max-w-xs truncate py-2 pr-4 text-xs text-dark-200">
                      {v.page || '/'}
                    </td>
                    <td className="py-2 pr-4 text-xs text-dark-200">
                      <span className="mr-1">{countryFlags[v.country] || '🌍'}</span>
                      {v.country}
                    </td>
                    <td className="py-2 pr-4 text-xs text-dark-300">
                      {deviceIcons[v.device] || '💻'} <span className="capitalize">{v.device}</span>
                    </td>
                    <td className="py-2 text-xs text-dark-400">{v.referrer}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
