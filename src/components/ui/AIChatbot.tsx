'use client'

import { submitPortfolioForm } from '@/lib/submit-form'

import { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { canRecordVoice, encodeWav, startVoiceRecorder, transcribeSpeech, type VoiceRecorder } from '@/lib/voice-recorder'
import { AGENT_IDLE_MS, STOP_COMMAND, isAndroid, isEchoOf, isIOS, isPhone, joinTranscripts, recognitionLanguage, startMicLevel, voiceActivity, voiceWords } from '@/lib/voice-activity'

// The 3D skill globe that moves with the voice. Loaded only when voice is used.
const VoiceGlobe = dynamic(() => import('@/components/ui/SkillGlobe'), { ssr: false })
import { useProfile } from '@/lib/profile'
import { holidayFor, spokenHolidayGreeting, welcomeText } from '@/lib/holidays'
import { useServices } from '@/lib/services'
import { useProjects } from '@/lib/projects'
import { useSkills } from '@/lib/skills'
import { answerPortfolioQuestion } from '@/lib/local-portfolio-assistant'

interface Message {
  role: 'user' | 'assistant'
  content: string
  options?: string[]
}

// --- Voice: speech-to-text (Web Speech API) and spoken replies (speechSynthesis).
// Both are built into the browser and free. Speech recognition is available in
// Chrome, Edge and Safari (not Firefox); the mic button is hidden where it is not.
interface SpeechRecognitionResultLike { isFinal: boolean; 0: { transcript: string } }
interface SpeechRecognitionEventLike { resultIndex: number; results: ArrayLike<SpeechRecognitionResultLike> }
interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  onaudiostart?: (() => void) | null
  onspeechstart?: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike

function speechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor }
  return w.SpeechRecognition || w.webkitSpeechRecognition || null
}

// A calm, warm man's English voice, the most natural the browser offers first.
const MALE_NAMES = 'andrew|brian|guy|christopher|eric|roger|steffan|ryan|thomas|william|liam|davis|tony|jason|daniel|alex|aaron|arthur|fred|rishi|gordon|oliver|george|mark|david|james'
const PREFERRED_VOICES = [
  new RegExp(`(${MALE_NAMES}).*(natural|neural|online)`, 'i'),
  new RegExp(`(natural|neural|online).*(${MALE_NAMES})`, 'i'),
  /google uk english male/i,
  /\bmale\b/i,
  /en-(us|gb)-x-(iol|iom|rjs|gbd|gbb)/i, // Android's built-in male voices
  new RegExp(`\\b(${MALE_NAMES})\\b`, 'i'),
  /natural/i, /neural/i, /google us english/i,
]

function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices().filter(voice => /^en(-|_|$)/i.test(voice.lang))
  for (const pattern of PREFERRED_VOICES) {
    const match = voices.find(voice => pattern.test(voice.name))
    if (match) return match
  }
  return voices.find(voice => voice.default) || voices[0] || null
}

/** Text to read aloud: link labels instead of URLs, no emoji or list symbols. */
function speakableText(content: string) {
  return content
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF]|[\uFE0F\u200D]/g, '') // emoji
    .replace(/^\s*(?:[•*-]|\d+\.)\s+/gm, '')
    .replace(/\s*\n+\s*/g, '. ')
    .replace(/\.(\s*\.)+/g, '.')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** Splits into short pieces: Chrome stops reading long utterances after about 15 seconds. */
function speechChunks(text: string) {
  const sentences = text.match(/[^.!?]+[.!?]*/g) || [text]
  const chunks: string[] = []
  let current = ''
  for (const sentence of sentences) {
    if ((current + sentence).length > 180 && current) {
      chunks.push(current.trim())
      current = ''
    }
    current += sentence
  }
  if (current.trim()) chunks.push(current.trim())
  return chunks
}

/** The man's voice takes at most 200 characters a request: long sentences are cut at a comma or space. */
function voicePieces(chunks: string[], max = 190) {
  const pieces: string[] = []
  for (let rest of chunks) {
    while (rest.length > max) {
      const head = rest.slice(0, max)
      const comma = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; ')) + 1
      const space = head.lastIndexOf(' ')
      const at = comma > max / 3 ? comma : space > max / 3 ? space : max
      pieces.push(rest.slice(0, at).trim())
      rest = rest.slice(at).trim()
    }
    if (rest) pieces.push(rest)
  }
  // The first sentence goes alone: a short piece comes back sooner, so the voice starts
  // quickly while the rest is fetched.
  const first = pieces[0]?.match(/^.+?[.!?](?=\s)/)?.[0]
  if (first && first.length >= 12 && first.length < pieces[0].length) {
    pieces.splice(0, 1, first.trim(), pieces[0].slice(first.length).trim())
  }
  return pieces
}

// A tenth of a second of silence, played during a tap so iPhones allow the voice to play later.
function silentWav() {
  return URL.createObjectURL(new Blob([encodeWav(new Float32Array(1600), 16000)], { type: 'audio/wav' }))
}


// The AI's words on the voice globe, like karaoke: the word being said now lights up,
// words already said take on colour, and the words still to come wait in soft white.
const SPOKEN_COLORS = ['text-sky-300', 'text-violet-300', 'text-fuchsia-300', 'text-emerald-300', 'text-amber-200']
function SpokenWords({ text, charIndex }: { text: string; charIndex: number }) {
  const words: { word: string; start: number }[] = []
  const pattern = /\S+/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text))) words.push({ word: match[0], start: match.index })
  let current = 0
  for (let i = 0; i < words.length; i++) if (words[i].start <= charIndex) current = i
  return (
    <p className="mx-auto mb-2 max-w-[95%] text-[15px] font-semibold leading-relaxed">
      {words.map((w, i) => [
        <span
          key={'w' + i}
          className={
            i === current
              ? 'rounded-md bg-gradient-to-r from-violet-500/70 to-fuchsia-500/70 px-1 text-white shadow-[0_0_14px_rgba(192,132,252,0.9)]'
              : i < current
                ? SPOKEN_COLORS[i % SPOKEN_COLORS.length]
                : 'text-white/40'
          }
        >
          {w.word}
        </span>,
        ' ',
      ])}
    </p>
  )
}

const WELCOME_MESSAGE: Message = {
  role: 'assistant',
  content: "Hi! 👋 I'm Emmanuel's AI client assistant. I can explain what Emmanuel builds, discuss your project idea, show relevant work, answer technical questions, and prepare a professional project quotation using fixed pricing rules.\n\nWhat would you like to do?",
  options: ['Get AI quotation', 'What can Emmanuel build?', 'See projects', '📩 Send inquiry'],
}

// The conversation is kept in sessionStorage so a visitor who follows a link and
// comes back (or reloads) continues the same chat. It lives only in this browser
// tab and is gone when the tab is closed.
const CHAT_STORAGE_KEY = 'portfolio-chat-v1'
// Set once a visitor has opened the chat: from then on they are greeted as someone coming back.
const VISITED_KEY = 'portfolio-chat-visited'
// Set the first time a visitor uses the mic: Troy's holiday greeting is for that first time only.
const VOICE_GREETED_KEY = 'portfolio-voice-greeted'

function visitorTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch {
    return ''
  }
}

// The visitor's own local date, as YYYY-MM-DD.
function localDay(date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
const MAX_STORED_MESSAGES = 60

function isMessage(value: unknown): value is Message {
  if (!value || typeof value !== 'object') return false
  const m = value as Record<string, unknown>
  return (
    (m.role === 'user' || m.role === 'assistant') &&
    typeof m.content === 'string' &&
    (m.options === undefined || (Array.isArray(m.options) && m.options.every(o => typeof o === 'string')))
  )
}

// Renders the assistant's [label](url) references as links. Only site-relative paths and
// https URLs become links; everything else stays plain text (no HTML is injected).
// Site links navigate inside the app (no page reload), so the chat stays mounted.
function MessageText({ content, onInternalLink }: { content: string; onInternalLink?: (href: string) => void }) {
  const parts: React.ReactNode[] = []
  const pattern = /\[([^\]\n]{1,120})\]\(((?:\/|https:\/\/)[^\s)]{0,300})\)/g
  let last = 0
  let match: RegExpExecArray | null
  while ((match = pattern.exec(content)) !== null) {
    if (match.index > last) parts.push(content.slice(last, match.index))
    const [, label, href] = match
    const external = href.startsWith('https://')
    parts.push(
      <a
        key={match.index}
        href={href}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        onClick={event => {
          // Let ctrl/cmd/shift/middle-click open a new tab as usual.
          if (external || !onInternalLink || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          onInternalLink(href)
        }}
        className="underline text-blue-600 dark:text-blue-300 hover:text-blue-800"
      >
        {label}
      </a>
    )
    last = match.index + match[0].length
  }
  if (last < content.length) parts.push(content.slice(last))
  return <p className="text-sm whitespace-pre-wrap">{parts}</p>
}

interface BookingState {
  active: boolean
  step: 'name' | 'email' | 'phone' | 'date' | 'time' | 'topic' | 'notification' | 'confirm' | null
  data: {
    name: string
    email: string
    phone: string
    date: string
    time: string
    topic: string
    notificationMethod: 'email' | 'whatsapp' | 'both' | null
  }
}

interface LeadState {
  active: boolean
  step: 'name' | 'email' | 'service' | 'details' | 'confirm' | null
  data: {
    name: string
    email: string
    service: string
    details: string
  }
}

export interface ServiceLead {
  id: string
  name: string
  email: string
  service: string
  details: string
  submittedAt: string
  status: 'new' | 'contacted' | 'closed'
}

// Get available dates (next 14 business days)
function getAvailableDates(): string[] {
  const dates: string[] = []
  const today = new Date()
  
  for (let i = 1; i <= 21 && dates.length < 7; i++) {
    const date = new Date(today)
    date.setDate(today.getDate() + i)
    const day = date.getDay()
    if (day !== 0 && day !== 6) {
      const formatted = date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
      dates.push(formatted)
    }
  }
  return dates
}

// Get available times
function getAvailableTimes(): string[] {
  return ['09:00', '10:00', '11:00', '14:00', '15:00', '16:00']
}

export default function AIChatbot({ floatingVisible = true }: { floatingVisible?: boolean }) {
  const { profile } = useProfile()
  const { services } = useServices()
  const { projects } = useProjects()
  const { skillCategories } = useSkills()

  const dynamicSkills = Array.from(
    new Set(skillCategories.flatMap(cat => cat.skills.map(s => s.name)).filter(Boolean))
  )
  const dynamicServices = services.map(s => s.title).filter(Boolean)
  const dynamicProjects = projects.map(p => p.title).filter(Boolean)
  const skillLines = (dynamicSkills.length ? dynamicSkills : ['IoT Development', 'Embedded Systems', 'Full-Stack Development'])
    .slice(0, 18)
    .map(s => `• ${s}`)
    .join('\n')
  const serviceLines = (dynamicServices.length ? dynamicServices : ['IoT Development', 'Robotics Solutions', 'Full-Stack Development'])
    .map(s => `• ${s}`)
    .join('\n')
  const projectLines = (dynamicProjects.length ? dynamicProjects : ['Smart Irrigation System', 'ESP32 Cutter Robot', 'Automated Bottle Sorting'])
    .slice(0, 6)
    .map((p, i) => `${i + 1}. ${p}`)
    .join('\n')

  const router = useRouter()
  const [isOpen, setIsOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>([WELCOME_MESSAGE])
  const [input, setInput] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null)
  const [booking, setBooking] = useState<BookingState>({
    active: false,
    step: null,
    data: { name: '', email: '', phone: '', date: '', time: '', topic: '', notificationMethod: null }
  })
  const [lead, setLead] = useState<LeadState>({
    active: false,
    step: null,
    data: { name: '', email: '', service: '', details: '' }
  })
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const restoredRef = useRef(false)

  const [voiceReplies, setVoiceReplies] = useState(false)
  const [listening, setListening] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [micError, setMicError] = useState('')
  const [canListen, setCanListen] = useState(false)
  const [canSpeak, setCanSpeak] = useState(false)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  // Messages already handled by the voice: older ones are never read aloud.
  const spokenCountRef = useRef(1)
  const handleSendRef = useRef<(text?: string, opts?: { interrupt?: boolean }) => void>(() => {})
  const listeningRef = useRef(false)
  const micStopRef = useRef<(() => void) | null>(null)
  // Voice conversation state, kept in refs because the recogniser's callbacks outlive renders.
  const speakingRef = useRef(false)
  const speechIdRef = useRef(0)
  const spokenTextRef = useRef('')
  const speechEndedAtRef = useRef(0)
  const lastHeardRef = useRef(0)
  const sessionIdRef = useRef(0)
  const quickEndsRef = useRef(0)
  const unheardRef = useRef(0)
  // Recorded voice (Android and browsers without speech recognition).
  const recorderRef = useRef<VoiceRecorder | null>(null)
  const idleTimerRef = useRef<number | null>(null)
  const [voiceNote, setVoiceNote] = useState('')
  // Watches for the browser's recognition hearing sound but returning no words.
  const lastResultAtRef = useRef(0)
  const loudMsRef = useRef(0)
  const watchdogRef = useRef<number | null>(null)
  // Voice log for troubleshooting, in the browser console only: open the site with
  // ?voicedebug=1 (and ?voicedebug=0 to turn it off).
  const voiceDebugRef = useRef(false)
  const logVoice = (line: string) => {
    if (voiceDebugRef.current) console.info('[voice]', line)
  }
  // The conversation shown on the voice globe: what the visitor said, and the part of the
  // answer the AI is reading out now.
  const [voiceYou, setVoiceYou] = useState('')
  const [voiceAi, setVoiceAi] = useState('')
  // Where the AI is in the piece it is reading out, for the highlighted word.
  const [voiceCharIdx, setVoiceCharIdx] = useState(0)
  const wordTimerRef = useRef<number | null>(null)
  const boundarySeenRef = useRef(false)
  useEffect(() => {
    try {
      if (/[?&]voicedebug=1/.test(window.location.search)) sessionStorage.setItem('voice-debug', '1')
      if (/[?&]voicedebug=0/.test(window.location.search)) sessionStorage.removeItem('voice-debug')
      if (sessionStorage.getItem('voice-debug') === '1') {
        voiceDebugRef.current = true
        console.info('[voice]', 'phone: ' + isPhone() + ', voice input: ' + Boolean(speechRecognitionCtor()) + ', lang: ' + navigator.language)
      }
    } catch {
      // storage blocked: no voice log
    }
  }, [])
  // The man's voice (Groq) plays through one audio element; if it fails, the browser's own
  // voice reads the answers for the rest of the visit.
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const speechAbortRef = useRef<AbortController | null>(null)
  const manVoiceRef = useRef(true)
  const audioPlaying = () => Boolean(audioRef.current && !audioRef.current.paused && !audioRef.current.ended)
  const synthBusy = () => typeof window !== 'undefined' && 'speechSynthesis' in window && (window.speechSynthesis.speaking || window.speechSynthesis.pending)
  // The speaking flag can stay set if a browser never reports the end of speech.
  const aiIsSpeaking = () => speakingRef.current && (audioPlaying() || synthBusy())
  // Each send gets a number; an answer that arrives after a newer question is dropped.
  const sendGenRef = useRef(0)
  const isTypingRef = useRef(false)
  isTypingRef.current = isTyping
  const [showVoiceGlobe, setShowVoiceGlobe] = useState(false)

  // Restore the conversation saved earlier in this tab; a fresh chat gets a welcome that
  // suits the visitor: a warm introduction (with a holiday wish on a holiday) the first time,
  // a short "welcome back" afterwards.
  useEffect(() => {
    let restoredChat = false
    try {
      const raw = sessionStorage.getItem(CHAT_STORAGE_KEY)
      if (raw) {
        const saved = JSON.parse(raw)
        if (Array.isArray(saved?.messages) && saved.messages.length && saved.messages.every(isMessage)) {
          restoredChat = true
          setMessages(saved.messages)
          spokenCountRef.current = saved.messages.length
          if (typeof saved.voiceReplies === 'boolean') setVoiceReplies(saved.voiceReplies)
          if (typeof saved.isOpen === 'boolean') setIsOpen(saved.isOpen)
          if (typeof saved.activeProjectId === 'string' || saved.activeProjectId === null) setActiveProjectId(saved.activeProjectId)
          if (saved.booking && typeof saved.booking.active === 'boolean' && saved.booking.data) setBooking(saved.booking)
          if (saved.lead && typeof saved.lead.active === 'boolean' && saved.lead.data) setLead(saved.lead)
        }
      }
    } catch {
      // Unreadable or blocked storage: start a fresh chat.
    }
    if (!restoredChat) {
      let isNewVisitor = true
      try {
        isNewVisitor = !localStorage.getItem(VISITED_KEY)
      } catch {
        // storage blocked: treat as new
      }
      setMessages([{ ...WELCOME_MESSAGE, content: welcomeText(isNewVisitor, holidayFor(new Date(), visitorTimeZone())) }])
    }
    restoredRef.current = true
  }, [])

  // Opening the chat once makes the visitor a returning one for later visits.
  useEffect(() => {
    if (!isOpen) return
    try {
      localStorage.setItem(VISITED_KEY, '1')
    } catch {
      // storage blocked
    }
  }, [isOpen])

  // Save after every change, once the restore above has run.
  useEffect(() => {
    if (!restoredRef.current) return
    try {
      sessionStorage.setItem(
        CHAT_STORAGE_KEY,
        JSON.stringify({ messages: messages.slice(-MAX_STORED_MESSAGES), isOpen, activeProjectId, booking, lead, voiceReplies })
      )
    } catch {
      // Storage full or disabled: the chat still works for this page.
    }
  }, [messages, isOpen, activeProjectId, booking, lead, voiceReplies])

  // --- Voice
  useEffect(() => {
    setCanListen(Boolean(speechRecognitionCtor()) || canRecordVoice())
    setCanSpeak(typeof window !== 'undefined' && ('speechSynthesis' in window || typeof Audio !== 'undefined'))
    // Voices load asynchronously in Chrome; asking once starts the load.
    if ('speechSynthesis' in window) window.speechSynthesis.getVoices()
    return () => {
      listeningRef.current = false
      // Bumping the counter is the point: the running session's callbacks must stop.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      sessionIdRef.current++
      recognitionRef.current?.abort()
      micStopRef.current?.()
      // eslint-disable-next-line react-hooks/exhaustive-deps
      recorderRef.current?.stop()
      if (idleTimerRef.current) window.clearInterval(idleTimerRef.current)
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
      // eslint-disable-next-line react-hooks/exhaustive-deps
      speechAbortRef.current?.abort()
      // eslint-disable-next-line react-hooks/exhaustive-deps
      audioRef.current?.pause()
      voiceActivity.mode = 'idle'
    }
  }, [])

  const stopSpeaking = () => {
    speechIdRef.current++
    stopFollowingWords()
    if (speakingRef.current) speechEndedAtRef.current = Date.now()
    speakingRef.current = false
    silenceAll()
    setSpeaking(false)
  }

  // Stops any sound now playing, from either voice.
  const silenceAll = () => {
    speechAbortRef.current?.abort()
    speechAbortRef.current = null
    if (audioRef.current && !audioRef.current.paused) audioRef.current.pause()
    if (synthBusy()) window.speechSynthesis.cancel()
  }

  const stopFollowingWords = () => {
    if (wordTimerRef.current) window.clearInterval(wordTimerRef.current)
    wordTimerRef.current = null
  }

  // Moves the highlight at a normal speaking pace until the browser reports real word
  // positions, and pulses the globe on each new word.
  // With the man's voice, progress() gives how far through the audio it is (0 to 1).
  const followWords = (chunk: string, id: number, progress?: () => number | null) => {
    stopFollowingWords()
    boundarySeenRef.current = false
    const startedAt = Date.now()
    const charsPerSecond = 13.5 // about the pace of the calm voice at rate 0.95
    let lastWordStart = -1
    wordTimerRef.current = window.setInterval(() => {
      if (speechIdRef.current !== id || boundarySeenRef.current) {
        stopFollowingWords()
        return
      }
      const played = progress?.()
      const at = Math.min(
        chunk.length - 1,
        typeof played === 'number' && Number.isFinite(played)
          ? Math.floor(played * chunk.length)
          : Math.floor(((Date.now() - startedAt) / 1000) * charsPerSecond)
      )
      const wordStart = chunk.lastIndexOf(' ', at) + 1
      if (wordStart !== lastWordStart) {
        lastWordStart = wordStart
        voiceActivity.kick = Math.min(0.9, voiceActivity.kick + 0.45)
        setVoiceCharIdx(wordStart)
      }
    }, 90)
  }

  // A piece of the answer starts being heard: the globe shows it.
  const pieceStarted = (chunk: string, index: number, id: number) => {
    if (speechIdRef.current !== id) return
    setVoiceAi(chunk)
    setVoiceCharIdx(0)
    if (index === 0) {
      setSpeaking(true)
      voiceActivity.kick = 0.6
    }
  }

  const speechDone = (id: number) => {
    stopFollowingWords()
    // A cancelled older answer must not end the state of the one now playing.
    if (speechIdRef.current !== id) return
    speakingRef.current = false
    speechEndedAtRef.current = Date.now()
    lastHeardRef.current = Date.now() // quiet time is counted from the end of the answer
    setSpeaking(false)
  }

  const speak = (content: string) => {
    const chunks = speechChunks(speakableText(content))
    if (!chunks.length) return
    silenceAll()
    const id = ++speechIdRef.current
    spokenTextRef.current = chunks.join(' ')
    speakingRef.current = true
    if (manVoiceRef.current && typeof Audio !== 'undefined') void speakWithManVoice(voicePieces(chunks), id)
    else speakWithBrowser(chunks, id, 0)
  }

  // Plays one piece through the audio element. Resolves true when it played to the end.
  const playPiece = (audio: HTMLAudioElement, url: string, chunk: string, index: number, id: number) =>
    new Promise<boolean>(resolve => {
      let finished = false
      const check = window.setInterval(() => {
        if (speechIdRef.current !== id) finish(false) // interrupted
      }, 150)
      const finish = (ok: boolean) => {
        if (finished) return
        finished = true
        window.clearInterval(check)
        audio.onended = null
        audio.onerror = null
        resolve(ok)
      }
      audio.onended = () => finish(true)
      audio.onerror = () => finish(false)
      audio.src = url
      audio
        .play()
        .then(() => {
          if (speechIdRef.current !== id) return
          pieceStarted(chunk, index, id)
          followWords(chunk, id, () => (audio.duration ? audio.currentTime / audio.duration : null))
        })
        .catch(() => finish(false))
    })

  // The calm man's voice from Groq, the same on every device. The next piece is fetched
  // while the current one plays, so there is no gap between sentences.
  const speakWithManVoice = async (pieces: string[], id: number) => {
    const controller = new AbortController()
    speechAbortRef.current = controller
    const audio = audioRef.current || (audioRef.current = new Audio())
    const fetchPiece = (text: string) =>
      fetch('/api/ai/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: controller.signal,
      }).then(response => {
        if (!response.ok) throw new Error('speak ' + response.status)
        return response.blob()
      })
    let next: Promise<Blob> | null = fetchPiece(pieces[0])
    for (let i = 0; i < pieces.length; i++) {
      let blob: Blob
      try {
        blob = await (next as Promise<Blob>)
      } catch (error) {
        if (speechIdRef.current !== id) return
        logVoice('man voice failed: ' + (error instanceof Error ? error.message : String(error)))
        // Not set up on the server: the browser's voice for the rest of the visit. A busy moment
        // (Groq's per-minute limit) only affects this answer; the next one tries Troy again.
        if (error instanceof Error && error.message === 'speak 503') manVoiceRef.current = false
        speakWithBrowser(pieces.slice(i), id, i)
        return
      }
      if (speechIdRef.current !== id) return
      next = i + 1 < pieces.length ? fetchPiece(pieces[i + 1]) : null
      next?.catch(() => {}) // handled when it is awaited above
      const url = URL.createObjectURL(blob)
      const played = await playPiece(audio, url, pieces[i], i, id)
      URL.revokeObjectURL(url)
      if (speechIdRef.current !== id) return
      if (!played) {
        // The browser would not play the audio (for example before any tap): use its own voice.
        logVoice('man voice could not play; using the browser voice')
        speakWithBrowser(pieces.slice(i), id, i)
        return
      }
    }
    speechDone(id)
  }

  const speakWithBrowser = (chunks: string[], id: number, firstIndex: number) => {
    if (!('speechSynthesis' in window)) {
      speechDone(id)
      return
    }
    const synth = window.speechSynthesis
    synth.cancel()
    const voice = pickVoice()
    chunks.forEach((chunk, offset) => {
      const index = firstIndex + offset
      const utterance = new SpeechSynthesisUtterance(chunk)
      if (voice) {
        utterance.voice = voice
        utterance.lang = voice.lang
      }
      utterance.rate = 0.95 // a little slower than normal: calm and clear
      utterance.pitch = 1
      utterance.onstart = () => {
        if (speechIdRef.current !== id) return
        pieceStarted(chunk, index, id)
        followWords(chunk, id)
      }
      // Each spoken word makes the globe pulse and moves the highlight. Browsers that report
      // no word events (Chrome on Android) get the estimate from followWords instead.
      utterance.onboundary = event => {
        voiceActivity.kick = Math.min(0.9, voiceActivity.kick + 0.55)
        if (speechIdRef.current !== id || typeof event?.charIndex !== 'number') return
        if (event.name && event.name !== 'word') return
        boundarySeenRef.current = true
        stopFollowingWords()
        setVoiceCharIdx(event.charIndex)
      }
      utterance.onend = stopFollowingWords
      if (offset === chunks.length - 1) {
        utterance.onend = () => speechDone(id)
        utterance.onerror = () => speechDone(id)
      }
      synth.speak(utterance)
    })
  }

  // Read each new assistant reply aloud while voice replies are on.
  useEffect(() => {
    // "New chat" resets the count itself; the restore on page load raises it, so old
    // replies are never read again.
    if (messages.length <= spokenCountRef.current) return
    const fresh = messages.slice(spokenCountRef.current)
    spokenCountRef.current = messages.length
    const reply = [...fresh].reverse().find(message => message.role === 'assistant')
    if (voiceReplies && reply) speak(reply.content)
    // speak only depends on browser APIs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, voiceReplies])

  // Mobile Safari only lets speech start from a tap; a silent utterance during the tap unlocks it.
  const unlockSpeech = () => {
    // On Android a sound starting with the mic can make it stop listening at once.
    if (isIOS() && 'speechSynthesis' in window) {
      const silent = new SpeechSynthesisUtterance(' ')
      silent.volume = 0
      window.speechSynthesis.speak(silent)
    }
    // Safari only lets an audio element play later if it first played during a tap.
    if (!isAndroid() && typeof Audio !== 'undefined' && !audioRef.current) {
      const audio = new Audio()
      audioRef.current = audio
      const url = silentWav()
      audio.src = url
      audio
        .play()
        .catch(() => {})
        .finally(() => URL.revokeObjectURL(url))
    }
  }

  const toggleVoiceReplies = () => {
    if (voiceReplies) {
      stopSpeaking()
      setVoiceReplies(false)
    } else {
      unlockSpeech()
      setVoiceReplies(true)
    }
  }

  // One listening session: the browser ends it after each sentence (or a few seconds of
  // silence) and voice chat starts the next, so the AI keeps listening between answers.
  // While the AI talks (and just after), the mic can pick up its voice from the speakers.
  const heardFromVisitor = (text: string) =>
    !((aiIsSpeaking() || Date.now() - speechEndedAtRef.current < 1500) && isEchoOf(text, spokenTextRef.current))

  // A finished sentence from the visitor: "stop" only silences the AI; anything else is a
  // question, and a new question replaces one the AI is still working on.
  const handleHeard = (raw: string) => {
    const text = raw.trim()
    if (!text) return false
    if (!heardFromVisitor(text)) {
      logVoice('ignored as echo: ' + JSON.stringify(text))
      return false
    }
    logVoice((STOP_COMMAND.test(text) ? 'stop command: ' : 'sent: ') + JSON.stringify(text))
    stopSpeaking()
    setVoiceYou(text)
    setVoiceAi('')
    setInput('')
    lastHeardRef.current = Date.now()
    if (!STOP_COMMAND.test(text)) handleSendRef.current(text, { interrupt: true })
    return true
  }

  // Recorded voice: each sentence is cut out by loudness and turned into text on the server.
  const startRecordedVoice = async () => {
    const session = ++sessionIdRef.current
    logVoice('recorded voice mode')
    try {
      const recorder = await startVoiceRecorder({
        onLevel: level => {
          if (level > voiceActivity.level) voiceActivity.level = level
        },
        onSpeechStart: () => {
          if (session !== sessionIdRef.current) return
          logVoice('speech detected')
          lastHeardRef.current = Date.now()
          setInput('')
          setVoiceNote('Hearing you…')
        },
        // Music or a crowd with no pause: nothing is sent, and the visitor gets a tip.
        onNoise: () => {
          if (session !== sessionIdRef.current) return
          logVoice('steady background noise ignored')
          setVoiceNote("It's noisy around you. Hold the phone close and speak a little louder, or type.")
        },
        onSentence: async (wav, durationMs) => {
          if (session !== sessionIdRef.current) return
          logVoice('sending ' + (durationMs / 1000).toFixed(1) + ' s of speech')
          setVoiceNote('Understanding…')
          const text = await transcribeSpeech(wav)
          if (session !== sessionIdRef.current) return
          setVoiceNote('')
          lastHeardRef.current = Date.now()
          if (text === null) {
            logVoice('speech to text failed')
            setMicError("Sorry, I couldn't make that out. Please say it again, or type your message.")
            return
          }
          logVoice('heard: ' + JSON.stringify(text))
          // A one-word scrap heard over the AI's voice is most likely its own voice or noise.
          if (text && aiIsSpeaking() && voiceWords(text).length < 2 && !STOP_COMMAND.test(text)) {
            logVoice('ignored: too short while the AI talks')
            return
          }
          if (text) {
            setMicError('')
            handleHeard(text)
          }
        },
      })
      if (session !== sessionIdRef.current) {
        recorder.stop()
        return
      }
      recorderRef.current = recorder
      recorder.setAiSpeaking(speakingRef.current)
      logVoice('mic on')
      // Voice chat ends itself after a minute of quiet.
      idleTimerRef.current = window.setInterval(() => {
        if (!aiIsSpeaking() && !isTypingRef.current && Date.now() - lastHeardRef.current > AGENT_IDLE_MS) {
          endVoiceChat('Voice chat ended after a minute of quiet. Tap the mic to talk again.')
        }
      }, 5000)
    } catch (error) {
      if (session !== sessionIdRef.current) return
      const name = error instanceof Error ? error.name : ''
      logVoice('mic failed: ' + (name || String(error)))
      endVoiceChat(name === 'NotAllowedError' || name === 'SecurityError'
        ? 'Microphone access is blocked. Allow it in your browser settings, or type your message.'
        : 'Voice input could not start. Please type your message.')
    }
  }

  // When the browser's own recognition fails (Chrome on Android often cannot reach its
  // speech service), voice chat carries on with recorded voice instead of stopping.
  const switchToRecordedVoice = (reason: string) => {
    if (!listeningRef.current || !canRecordVoice()) return false
    logVoice('switching to recorded voice (' + reason + ')')
    sessionIdRef.current++
    recognitionRef.current?.abort()
    recognitionRef.current = null
    micStopRef.current?.()
    micStopRef.current = null
    if (watchdogRef.current) window.clearInterval(watchdogRef.current)
    watchdogRef.current = null
    setInput('')
    setVoiceNote('Sorry, please say that again.')
    void startRecordedVoice()
    return true
  }

  const startRecognition = (first = false): boolean => {
    const Recognition = speechRecognitionCtor()
    if (!Recognition) return false
    const recognition = new Recognition()
    recognition.lang = recognitionLanguage()
    recognition.interimResults = true
    // On computers one session stays open and each finished sentence is sent, so no words are
    // lost while a new session starts. Phones handle that badly: there each sentence gets its
    // own session.
    const continuous = !isPhone()
    recognition.continuous = continuous
    const session = ++sessionIdRef.current
    const startedAt = Date.now()
    let heard = ''
    let consumed = 0 // results already handled (continuous sessions)
    let spoke = false
    const fromVisitor = heardFromVisitor
    const finish = handleHeard

    recognition.onresult = event => {
      if (session !== sessionIdRef.current) return
      const parts: string[] = []
      let allFinal = true
      lastResultAtRef.current = Date.now()
      for (let i = consumed; i < event.results.length; i++) {
        parts.push(event.results[i][0].transcript)
        if (!event.results[i].isFinal) allFinal = false
      }
      const text = joinTranscripts(parts)
      heard = text
      logVoice((allFinal ? 'heard: ' : 'hearing: ') + JSON.stringify(text))
      if (continuous && allFinal && text.trim()) {
        consumed = event.results.length
        heard = ''
        if (finish(text)) spoke = true
        return
      }
      if (!fromVisitor(text)) return
      // One stray word is not enough to cut the AI off; a phrase or "stop" is.
      if (aiIsSpeaking() && voiceWords(text).length < 2 && !STOP_COMMAND.test(text.trim())) return
      lastHeardRef.current = Date.now()
      unheardRef.current = 0
      setMicError('')
      voiceActivity.level = Math.min(1, voiceActivity.level + 0.5) // the globe reacts to each word heard
      if (speakingRef.current) stopSpeaking() // the visitor started talking: the AI goes quiet
      setInput(text) // the words appear in the box while the visitor speaks
    }

    recognition.onaudiostart = () => logVoice('mic on')
    recognition.onspeechstart = () => logVoice('speech detected')
    recognition.onerror = event => {
      logVoice('error: ' + event.error)
      if (session !== sessionIdRef.current) return
      if (event.error === 'aborted') return
      if (event.error === 'no-speech') {
        // Voice chat just listens again, but after about 20 seconds of hearing nothing, say so.
        unheardRef.current++
        if (unheardRef.current === 3) setMicError("I can't hear you yet. Check that your microphone is on and not used by another app, then speak again, or type your message.")
        return
      }
      if (event.error === 'language-not-supported') {
        endVoiceChat('Voice input is not available for your language in this browser. Please type your message.')
        return
      }
      if (event.error !== 'not-allowed' && switchToRecordedVoice(event.error)) return
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        endVoiceChat(first
          ? 'Microphone access is blocked. Allow it in your browser settings, or type your message.'
          : 'Voice chat paused. Tap the mic to keep talking.')
      } else if (event.error === 'network') {
        endVoiceChat('Voice input needs an internet connection. Tap the mic to try again, or type your message.')
      } else {
        endVoiceChat('Voice input stopped. Tap the mic to try again, or type your message.')
      }
    }

    recognition.onend = () => {
      logVoice('session ended')
      if (session !== sessionIdRef.current) return
      recognitionRef.current = null
      const visitorSpoke = finish(heard) || spoke
      if (!listeningRef.current) return
      quickEndsRef.current = Date.now() - startedAt < 400 ? quickEndsRef.current + 1 : 0
      if (quickEndsRef.current >= 5) {
        endVoiceChat('Voice input stopped. Tap the mic to try again, or type your message.')
        return
      }
      if (!visitorSpoke && !aiIsSpeaking() && !isTypingRef.current && Date.now() - lastHeardRef.current > AGENT_IDLE_MS) {
        endVoiceChat('Voice chat ended after a minute of quiet. Tap the mic to talk again.')
        return
      }
      window.setTimeout(() => {
        if (listeningRef.current && !recognitionRef.current && !startRecognition()) {
          endVoiceChat('Voice input stopped. Tap the mic to try again, or type your message.')
        }
      }, 150)
    }

    recognitionRef.current = recognition
    try {
      recognition.start()
      logVoice('listening (' + recognition.lang + (continuous ? ', continuous' : '') + ')')
      return true
    } catch (error) {
      logVoice('start failed: ' + (error instanceof Error ? error.message : String(error)))
      recognitionRef.current = null
      return false
    }
  }

  // Tapping the mic starts a voice conversation: the AI listens, answers aloud, and keeps
  // listening. Talking while it answers interrupts it.
  // The first time a visitor ever taps the mic, on a holiday Troy greets them aloud. Later
  // voice chats, and first ones on ordinary days, start quietly.
  const greetFirstVoiceVisit = () => {
    try {
      if (localStorage.getItem(VOICE_GREETED_KEY)) return
      localStorage.setItem(VOICE_GREETED_KEY, '1')
    } catch {
      return // storage blocked: no way to greet only once
    }
    const line = spokenHolidayGreeting(holidayFor(new Date(), visitorTimeZone()))
    if (!line) return
    // A moment after the mic opens, unless the visitor has already started talking.
    window.setTimeout(() => {
      if (listeningRef.current && !speakingRef.current && !isTypingRef.current) speak(line)
    }, 600)
  }

  const startVoiceChat = () => {
    // Android's built-in recognition relies on the phone's Google app and often hears nothing,
    // so Android (and browsers without recognition) use recorded voice instead.
    const recorded = (isAndroid() || !speechRecognitionCtor()) && canRecordVoice()
    if (!recorded && !speechRecognitionCtor()) return
    stopSpeaking()
    unlockSpeech()
    setMicError('')
    setVoiceReplies(true) // someone who speaks gets spoken answers
    listeningRef.current = true
    lastHeardRef.current = Date.now()
    quickEndsRef.current = 0
    setListening(true)
    greetFirstVoiceVisit()
    if (recorded) {
      void startRecordedVoice()
      return
    }
    if (!startRecognition(true)) {
      endVoiceChat('Voice input could not start. Please type your message.')
      return
    }
    // Measure the visitor's loudness so the globe follows their voice. Phones often give the
    // microphone to one user only, and speech recognition must get it, so there the globe
    // follows the words heard instead.
    unheardRef.current = 0
    if (isPhone()) return
    void startMicLevel().then(stop => {
      if (listeningRef.current) micStopRef.current = stop
      else stop()
    })
    // If the visitor has been talking for 3 seconds and the browser has returned no words,
    // its recognition is not working here: switch to recorded voice.
    lastResultAtRef.current = Date.now()
    loudMsRef.current = 0
    watchdogRef.current = window.setInterval(() => {
      if (!listeningRef.current || recorderRef.current || !micStopRef.current) return
      if (aiIsSpeaking() || Date.now() - lastResultAtRef.current < 2000) {
        loudMsRef.current = 0
        return
      }
      if (voiceActivity.level > 0.3) loudMsRef.current += 500
      if (loudMsRef.current >= 3000) switchToRecordedVoice('no words from the browser')
    }, 500)
  }

  function endVoiceChat(message = '') {
    listeningRef.current = false
    sessionIdRef.current++ // callbacks of the running session are ignored from now on
    recognitionRef.current?.abort()
    recognitionRef.current = null
    micStopRef.current?.()
    micStopRef.current = null
    recorderRef.current?.stop()
    recorderRef.current = null
    if (idleTimerRef.current) window.clearInterval(idleTimerRef.current)
    idleTimerRef.current = null
    if (watchdogRef.current) window.clearInterval(watchdogRef.current)
    watchdogRef.current = null
    setVoiceNote('')
    setVoiceYou('')
    setVoiceAi('')
    setListening(false)
    setInput('')
    if (message) setMicError(message)
  }

  useEffect(() => {
    if (!isOpen) {
      endVoiceChat()
      stopSpeaking()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  // Load the 3D globe code in the background once the chat is open on a voice-capable
  // browser, so it appears as soon as someone taps the mic.
  useEffect(() => {
    if (isOpen && (canListen || canSpeak)) void import('@/components/ui/SkillGlobe')
  }, [isOpen, canListen, canSpeak])

  // The recorder needs to know when the AI is talking, so its voice is not taken for the visitor's.
  useEffect(() => {
    recorderRef.current?.setAiSpeaking(speaking)
  }, [speaking])

  // What the voice globe shows: the AI speaking, the visitor talking, the AI thinking,
  // or voice chat waiting for the visitor.
  useEffect(() => {
    voiceActivity.mode = speaking
      ? 'speaking'
      : listening && input.trim()
        ? 'listening'
        : isTyping && (voiceReplies || listening)
          ? 'thinking'
          : listening
            ? 'listening'
            : 'idle'
  }, [speaking, listening, input, isTyping, voiceReplies])

  // The voice globe shows during a voice conversation and lingers briefly between turns,
  // so it does not flicker away while the AI moves from thinking to speaking.
  const voiceActive = listening || speaking || (voiceReplies && isTyping)
  useEffect(() => {
    if (voiceActive) {
      setShowVoiceGlobe(true)
      return
    }
    const timer = window.setTimeout(() => setShowVoiceGlobe(false), 1800)
    return () => window.clearTimeout(timer)
  }, [voiceActive])

  // Site links open inside the app so the chat keeps running. On small screens the
  // panel closes so the page is visible; reopening the bubble shows the same chat.
  const openInternalLink = (href: string) => {
    router.push(href)
    if (window.innerWidth < 640) setIsOpen(false)
  }

  const startNewChat = () => {
    stopSpeaking()
    sendGenRef.current++ // an answer still on its way belongs to the old chat
    setIsTyping(false)
    spokenCountRef.current = 1
    setMessages([WELCOME_MESSAGE])
    setActiveProjectId(null)
    resetBookingFlow()
    resetLeadFlow()
    setInput('')
    try {
      sessionStorage.removeItem(CHAT_STORAGE_KEY)
    } catch {
      // ignore
    }
  }

  const trackEvent = (page: string, referrer: string) => {
    let sessionId = sessionStorage.getItem('_vsid')
    if (!sessionId) {
      sessionId = `s-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
      sessionStorage.setItem('_vsid', sessionId)
    }

    fetch('/api/analytics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        page,
        referrer,
        sessionId,
        screenWidth: window.innerWidth,
      }),
    }).catch(() => {})
  }

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  // Handle booking flow
  const processBookingStep = (userInput: string): { response: string; options?: string[]; nextStep: BookingState['step'] } => {
    const input = userInput.toLowerCase().trim()
    
    switch (booking.step) {
      case 'name':
        setBooking(prev => ({ ...prev, data: { ...prev.data, name: userInput } }))
        return {
          response: `Nice to meet you, ${userInput}! 📧\n\nWhat's your email address?`,
          nextStep: 'email'
        }
      
      case 'email':
        if (!userInput.includes('@')) {
          return { response: "That doesn't look like a valid email. Please enter your email address:", nextStep: 'email' }
        }
        setBooking(prev => ({ ...prev, data: { ...prev.data, email: userInput } }))
        return {
          response: `Great! 📱\n\nWhat's your phone number? (Include country code, e.g., +260973XXXXXX)\n\nOr type "skip" if you prefer not to share.`,
          nextStep: 'phone'
        }
      
      case 'phone':
        const phone = input === 'skip' ? '' : userInput
        setBooking(prev => ({ ...prev, data: { ...prev.data, phone } }))
        return {
          response: `📅 When would you like to meet?\n\nSelect a date:`,
          options: getAvailableDates(),
          nextStep: 'date'
        }
      
      case 'date':
        setBooking(prev => ({ ...prev, data: { ...prev.data, date: userInput } }))
        return {
          response: `⏰ What time works best for you?\n\nAll times are in Central Africa Time (CAT):`,
          options: getAvailableTimes(),
          nextStep: 'time'
        }
      
      case 'time':
        setBooking(prev => ({ ...prev, data: { ...prev.data, time: userInput } }))
        return {
          response: `📝 What would you like to discuss in the meeting?\n\n(e.g., IoT project, consulting, collaboration)`,
          nextStep: 'topic'
        }
      
      case 'topic':
        setBooking(prev => ({ ...prev, data: { ...prev.data, topic: userInput } }))
        const hasPhone = booking.data.phone && booking.data.phone !== ''
        if (hasPhone) {
          return {
            response: `📬 How would you like to receive the meeting confirmation?`,
            options: ['Email only', 'WhatsApp only', 'Both Email & WhatsApp'],
            nextStep: 'notification'
          }
        }
        setBooking(prev => ({ ...prev, data: { ...prev.data, notificationMethod: 'email' } }))
        return {
          response: `Perfect! Here's your booking summary:\n\n👤 Name: ${booking.data.name}\n📧 Email: ${booking.data.email}\n📅 Date: ${booking.data.date}\n⏰ Time: ${booking.data.time}\n📝 Topic: ${userInput}\n\nShall I confirm this booking?`,
          options: ['✅ Confirm Booking', '❌ Cancel'],
          nextStep: 'confirm'
        }
      
      case 'notification':
        let method: 'email' | 'whatsapp' | 'both' = 'email'
        if (input.includes('whatsapp') && input.includes('email')) method = 'both'
        else if (input.includes('whatsapp')) method = 'whatsapp'
        else method = 'email'
        
        setBooking(prev => ({ ...prev, data: { ...prev.data, notificationMethod: method } }))
        
        const methodText = method === 'both' ? 'Email & WhatsApp' : method === 'whatsapp' ? 'WhatsApp' : 'Email'
        return {
          response: `Perfect! Here's your booking summary:\n\n👤 Name: ${booking.data.name}\n📧 Email: ${booking.data.email}\n📱 Phone: ${booking.data.phone}\n📅 Date: ${booking.data.date}\n⏰ Time: ${booking.data.time}\n📝 Topic: ${booking.data.topic}\n📬 Confirmation via: ${methodText}\n\nShall I confirm this booking?`,
          options: ['✅ Confirm Booking', '❌ Cancel'],
          nextStep: 'confirm'
        }
      
      case 'confirm':
        if (input.includes('confirm') || input.includes('yes') || input.includes('✅')) {
          // Submit the booking
          submitBooking()
          return {
            response: `🎉 Booking confirmed!\n\nYou'll receive a confirmation ${booking.data.notificationMethod === 'both' ? 'via email and WhatsApp' : booking.data.notificationMethod === 'whatsapp' ? 'on WhatsApp' : 'via email'}.\n\nEmmanuel will be in touch soon. Is there anything else I can help with?`,
            options: ['Book another meeting', 'View projects', 'Contact info'],
            nextStep: null
          }
        } else {
          setBooking({ active: false, step: null, data: { name: '', email: '', phone: '', date: '', time: '', topic: '', notificationMethod: null } })
          return {
            response: `No problem! The booking has been cancelled.\n\nIs there anything else I can help you with?`,
            options: ['Book a meeting', 'View skills', 'See projects'],
            nextStep: null
          }
        }
      
      default:
        return { response: '', nextStep: null }
    }
  }

  // Submit booking to API (saves to Vercel Blob + sends email)
  const submitBooking = async (): Promise<boolean> => {
    const newBooking = {
      id: `booking-${Date.now()}`,
      name: booking.data.name,
      email: booking.data.email,
      phone: booking.data.phone,
      date: booking.data.date,
      time: booking.data.time,
      timezone: 'Africa/Lusaka',
      duration: 30,
      topic: booking.data.topic,
      notificationMethod: booking.data.notificationMethod,
      submittedAt: new Date().toISOString(),
      status: 'pending' as const,
    }

    // Save server-side via API (stores in Vercel Blob + sends email)
    try {
      const response = await submitPortfolioForm('/api/booking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: booking.data.name,
          email: booking.data.email,
          phone: booking.data.phone,
          date: booking.data.date,
          time: booking.data.time,
          timezone: 'Africa/Lusaka',
          duration: 30,
          topic: booking.data.topic,
          whatsappConsent: booking.data.notificationMethod === 'whatsapp' || booking.data.notificationMethod === 'both',
          source: 'chatbot',
        }),
      })

      if (!response.ok || !(await response.json()).success) return false
      trackEvent('/intent/booking', 'ai-chatbot')
      return true
    } catch (error) {
      console.error('Booking submission error:', error)
      return false
    }
  }

  // Process lead capture steps
  const processLeadStep = (userInput: string): { response: string; options?: string[]; nextStep: LeadState['step'] } => {
    switch (lead.step) {
      case 'name':
        setLead(prev => ({ ...prev, data: { ...prev.data, name: userInput } }))
        return {
          response: `Nice to meet you, ${userInput}! 📧\n\nWhat's your email address so Emmanuel can reach you?`,
          nextStep: 'email'
        }

      case 'email':
        if (!userInput.includes('@')) {
          return { response: "That doesn't look like a valid email. Please enter your email:", nextStep: 'email' }
        }
        setLead(prev => ({ ...prev, data: { ...prev.data, email: userInput } }))
        return {
          response: `Which service are you interested in?`,
          options: ['IoT Development', 'Robotics Solutions', 'Full-Stack Development', 'PCB Design', 'Embedded Systems', 'AI/ML Integration', 'Other'],
          nextStep: 'service'
        }

      case 'service':
        setLead(prev => ({ ...prev, data: { ...prev.data, service: userInput } }))
        return {
          response: `Tell me briefly about your project or what you need help with:`,
          nextStep: 'details'
        }

      case 'details':
        setLead(prev => ({ ...prev, data: { ...prev.data, details: userInput } }))
        return {
          response: `Here's a summary of your inquiry:\n\n👤 Name: ${lead.data.name}\n📧 Email: ${lead.data.email}\n🔧 Service: ${lead.data.service}\n📝 Details: ${userInput}\n\nShall I send this to Emmanuel?`,
          options: ['✅ Yes, send it', '❌ Cancel'],
          nextStep: 'confirm'
        }

      case 'confirm':
        if (userInput.toLowerCase().includes('yes') || userInput.includes('✅')) {
          submitLead()
          return {
            response: `🎉 Your inquiry has been sent!\n\nEmmanuel has been notified via email and will get back to you soon at ${lead.data.email}.\n\nIs there anything else I can help with?`,
            options: ['Book a meeting', 'View skills', 'See projects'],
            nextStep: null
          }
        } else {
          setLead({ active: false, step: null, data: { name: '', email: '', service: '', details: '' } })
          return {
            response: `No problem! Your inquiry has been cancelled.\n\nAnything else I can help with?`,
            options: ['Book a meeting', 'View skills', 'See projects'],
            nextStep: null
          }
        }

      default:
        return { response: '', nextStep: null }
    }
  }

  // Submit lead to API (saves to Vercel Blob + sends email)
  const submitLead = async (): Promise<boolean> => {
    const newLead: ServiceLead = {
      id: `lead-${Date.now()}`,
      name: lead.data.name,
      email: lead.data.email,
      service: lead.data.service,
      details: lead.data.details,
      submittedAt: new Date().toISOString(),
      status: 'new',
    }

    // Save server-side via API (stores in Vercel Blob + sends email)
    try {
      const response = await submitPortfolioForm('/api/service-inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newLead),
      })

      if (!response.ok || !(await response.json()).success) return false
      trackEvent('/intent/service-inquiry', 'ai-chatbot')
      return true
    } catch (error) {
      console.error('Lead submission error:', error)
      return false
    }
  }

  const getSmartLocalAnswer = (text: string) => {
    const answer = answerPortfolioQuestion(text, {
      profile,
      projects,
      services,
      skillCategories,
      activeProjectId,
    })

    if (answer.activeProjectId !== undefined) {
      setActiveProjectId(answer.activeProjectId ?? null)
    }

    return answer
  }

  const getPortfolioAnswer = async (text: string) => {
    const conversation = [
      ...messages
        .filter(message => message.content.trim().length > 0)
        .map(message => ({ role: message.role, content: message.content })),
      { role: 'user' as const, content: text },
    ].slice(-10)

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // In voice chat the AI answers in short spoken sentences and allows for misheard words.
        body: JSON.stringify({ messages: conversation, voice: listeningRef.current, today: localDay(), timeZone: visitorTimeZone() }),
      })

      if (response.ok) {
        const payload = await response.json()
        if (typeof payload?.answer === 'string' && payload.answer.trim()) {
          trackEvent('/intent/ai-question', 'ai-chatbot')
          return {
            response: payload.answer.trim(),
            options: ['Get AI quotation', '📩 Send inquiry', 'Book a meeting', 'See projects'],
          }
        }
      }
    } catch {
      // The local assistant below keeps the portfolio useful when the AI provider is unavailable.
    }

    return getSmartLocalAnswer(text)
  }

  const thinkingDelay = () => new Promise<void>(resolve => {
    window.setTimeout(resolve, 550)
  })

  const resetBookingFlow = () => {
    setBooking({
      active: false,
      step: null,
      data: { name: '', email: '', phone: '', date: '', time: '', topic: '', notificationMethod: null },
    })
  }

  const resetLeadFlow = () => {
    setLead({
      active: false,
      step: null,
      data: { name: '', email: '', service: '', details: '' },
    })
  }

  const isCancelIntent = (text: string) =>
    /^(cancel|stop|exit|go back|never ?mind|start over|quit)( booking| inquiry| meeting)?[.!]?$/i.test(text.trim())

  const looksLikeOpenQuestion = (text: string) => {
    const trimmed = text.trim()
    if (trimmed.includes('?')) return true

    return /^(tell me|show me|explain|what\b|why\b|how\b|who\b|where\b|which\b|can\b|could\b|would\b|does\b|do\b|is\b|are\b|has\b|have\b|give me|describe|compare|i want to know|i need to know)/i.test(trimmed)
  }

  const shouldInterruptBooking = (text: string) => {
    if (!booking.active || !booking.step) return false
    if (booking.step === 'topic') return false

    const trimmed = text.trim()
    if (booking.step === 'email' && trimmed.includes('@')) return false
    if (booking.step === 'phone' && (/^skip$/i.test(trimmed) || /^\+?[\d\s()-]{7,}$/.test(trimmed))) return false
    if (booking.step === 'date' && getAvailableDates().includes(trimmed)) return false
    if (booking.step === 'time' && getAvailableTimes().includes(trimmed)) return false
    if (booking.step === 'notification' && /email|whatsapp|both/i.test(trimmed)) return false
    if (booking.step === 'confirm' && /confirm|yes|no|cancel|✅|❌/i.test(trimmed)) return false

    return looksLikeOpenQuestion(trimmed)
  }

  const shouldInterruptLead = (text: string) => {
    if (!lead.active || !lead.step) return false
    if (lead.step === 'details') return false

    const trimmed = text.trim()
    if (lead.step === 'email' && trimmed.includes('@')) return false
    if (lead.step === 'service' && dynamicServices.some(service => service.toLowerCase() === trimmed.toLowerCase())) return false
    if (lead.step === 'confirm' && /yes|no|send|cancel|✅|❌/i.test(trimmed)) return false

    return looksLikeOpenQuestion(trimmed)
  }

  // Generate deterministic fallback and action-flow responses
  function generateResponse(query: string): { response: string; options?: string[] } {
    const lowerQuery = query.toLowerCase()
    
    // Check if lead capture flow is active
    if (lead.active && lead.step) {
      const result = processLeadStep(query)
      if (result.nextStep === null) {
        setLead(prev => ({ ...prev, active: false, step: null }))
      } else {
        setLead(prev => ({ ...prev, step: result.nextStep }))
      }
      return { response: result.response, options: result.options }
    }

    // Check if booking flow is active
    if (booking.active && booking.step) {
      const result = processBookingStep(query)
      if (result.nextStep === null) {
        setBooking(prev => ({ ...prev, active: false, step: null }))
      } else {
        setBooking(prev => ({ ...prev, step: result.nextStep }))
      }
      return { response: result.response, options: result.options }
    }

    // Start booking flow
    if (lowerQuery.includes('book') || lowerQuery.includes('meeting') || lowerQuery.includes('schedule') || lowerQuery.includes('appointment')) {
      setBooking(prev => ({ ...prev, active: true, step: 'name' }))
      return {
        response: "Great! Let's schedule a meeting with Emmanuel. 📅\n\nFirst, what's your name?\n\nYou can type “cancel” at any time or ask another question to leave booking mode."
      }
    }
    
    // Greetings
    if (lowerQuery.match(/^(hi|hello|hey|greetings)/)) {
      return {
        response: `Hello! 👋 I'm Emmanuel's AI client assistant. I can explain his services and projects, discuss your idea, or prepare a project quotation.`,
        options: ['Get AI quotation', 'What can Emmanuel build?', 'See projects', '📩 Send inquiry']
      }
    }
    
    // Skills
    if (lowerQuery.includes('skill') || lowerQuery.includes('know') || lowerQuery.includes('tech')) {
      return {
        response: `Emmanuel's current skills include:\n\n${skillLines}\n\nWant to discuss a project using these skills?`,
        options: ['Book a meeting', 'See projects', 'Contact info']
      }
    }
    
    // Projects
    if (lowerQuery.includes('project') || lowerQuery.includes('work') || lowerQuery.includes('built')) {
      return {
        response: `Emmanuel's current featured projects:\n\n${projectLines}\n\nInterested in discussing a similar project?`,
        options: ['Book a meeting', 'View skills', 'Contact info']
      }
    }
    
    // Services / pricing / quotation
    if (lowerQuery.includes('service') || lowerQuery.includes('offer') || lowerQuery.includes('hire') || lowerQuery.includes('help') || lowerQuery.includes('need') || lowerQuery.includes('interested') || lowerQuery.includes('quote') || lowerQuery.includes('price') || lowerQuery.includes('cost')) {
      return {
        response: `For new project quotations, Emmanuel's current pricing starts from:\n\n• Website — ZMW 5,000\n• E-commerce — + ZMW 3,000\n• Admin dashboard — + ZMW 2,500\n• Payment integration — + ZMW 2,000\n• Mobile application — ZMW 12,000\n• IoT integration — custom quotation\n\nThe AI Project Quotation assistant can ask the scope questions, explain each charge and generate a downloadable quotation.`,
        options: ['Get AI quotation', '📩 Send inquiry', 'Book a meeting']
      }
    }

    // Start lead capture flow
    if (lowerQuery.includes('inquiry') || lowerQuery.includes('send inquiry') || lowerQuery.includes('get started') || lowerQuery.includes('interested in')) {
      setLead(prev => ({ ...prev, active: true, step: 'name' }))
      return {
        response: "Great! Let's get your inquiry to Emmanuel. 📩\n\nFirst, what's your name?\n\nYou can type “cancel” at any time or ask another question to leave inquiry mode."
      }
    }
    
    // Contact
    if (lowerQuery.includes('contact') || lowerQuery.includes('email') || lowerQuery.includes('reach')) {
      return {
        response: `You can reach Emmanuel at:\n\n📧 Email: ${profile.email}\n📱 WhatsApp: ${profile.phone}\n🔗 Direct WhatsApp: https://wa.me/${profile.phone.replace(/\D/g, '')}\n\nOr book a meeting directly!`,
        options: ['Book a meeting', 'View skills', 'See projects']
      }
    }
    
    // Default
    return {
      response: `I can help you understand what Emmanuel builds, explore relevant projects, discuss your idea, prepare a project quotation, send an inquiry, or book a meeting.\n\nWhat would you like to do?`,
      options: ['Get AI quotation', 'What can Emmanuel build?', 'See projects', '📩 Send inquiry']
    }
  }

  const handleSend = async (messageText?: string, opts?: { interrupt?: boolean }) => {
    const text = messageText || input.trim()
    // Voice chat may ask a new question while the AI is still working on the last one.
    if (!text || (isTyping && !opts?.interrupt)) return
    const gen = ++sendGenRef.current

    setInput('')
    const userMessage: Message = { role: 'user', content: text }
    setMessages(prev => [...prev, userMessage])
    setIsTyping(true)

    const lower = text.toLowerCase().trim()
    const isPositiveConfirmation =
      lower.includes('confirm') || lower.includes('yes') || text.includes('✅')

    // A visitor can leave a transactional flow at any time without the chatbot
    // misreading a new portfolio question as form data.
    if ((booking.active || lead.active) && isCancelIntent(text)) {
      if (booking.active) resetBookingFlow()
      if (lead.active) resetLeadFlow()
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: 'No problem — I stopped that flow. What would you like to know about Emmanuel or his work?',
        options: ['See projects', 'View skills', 'Book a meeting'],
      }])
      setIsTyping(false)
      return
    }

    if (shouldInterruptBooking(text) || shouldInterruptLead(text)) {
      if (booking.active) resetBookingFlow()
      if (lead.active) resetLeadFlow()

      await thinkingDelay()
      const answer = await getPortfolioAnswer(text)
      if (gen !== sendGenRef.current) return // a newer question replaced this one
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: answer.response,
        options: answer.options,
      }])
      setIsTyping(false)
      return
    }

    // Transactional actions stay deterministic and only report success after the API confirms it.
    if (booking.active && booking.step === 'confirm' && isPositiveConfirmation) {
      const ok = await submitBooking()
      setBooking({ active: false, step: null, data: { name: '', email: '', phone: '', date: '', time: '', topic: '', notificationMethod: null } })
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: ok
          ? '🎉 Booking request received successfully. Emmanuel will follow up to confirm availability.'
          : 'I could not submit the booking right now. Your details were not confirmed as saved. Please try again or use the contact option.',
        options: ok ? ['See projects', 'Contact info'] : ['Book a meeting', 'Contact info'],
      }])
      setIsTyping(false)
      return
    }

    if (lead.active && lead.step === 'confirm' && isPositiveConfirmation) {
      const ok = await submitLead()
      setLead({ active: false, step: null, data: { name: '', email: '', service: '', details: '' } })
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: ok
          ? `🎉 Your inquiry was sent successfully. Emmanuel can follow up using ${lead.data.email}.`
          : 'I could not submit the inquiry right now. It has not been confirmed as saved. Please try again or use the contact option.',
        options: ok ? ['Book a meeting', 'See projects'] : ['📩 Send inquiry', 'Contact info'],
      }])
      setIsTyping(false)
      return
    }

    // Existing multi-step booking/inquiry flows remain deterministic.
    if (booking.active || lead.active) {
      const { response, options } = generateResponse(text)
      setMessages(prev => [...prev, { role: 'assistant', content: response, options }])
      setIsTyping(false)
      return
    }

    // Explicit action buttons should open the existing flows immediately.
    const actionRequest =
      lower === 'book a meeting' ||
      lower === 'book another meeting' ||
      lower === '📩 send inquiry' ||
      lower === 'send inquiry' ||
      lower === 'contact info'

    if (actionRequest) {
      const { response, options } = generateResponse(text)
      setMessages(prev => [...prev, { role: 'assistant', content: response, options }])
      setIsTyping(false)
      return
    }

    // Use the server-side grounded AI when configured. Fall back to the live local portfolio assistant.
    await thinkingDelay()
    const answer = await getPortfolioAnswer(text)
    if (gen !== sendGenRef.current) return // a newer question replaced this one
    setMessages(prev => [...prev, {
      role: 'assistant',
      content: answer.response,
      options: answer.options,
    }])
    setIsTyping(false)
  }

  handleSendRef.current = handleSend

  const handleOptionClick = (option: string) => {
    if (option === 'Get AI quotation') {
      openInternalLink('/start-project')
      return
    }
    handleSend(option)
  }

  useEffect(() => {
    if (!floatingVisible) setIsOpen(false)
  }, [floatingVisible])

  if (!floatingVisible) return null

  return (
    <>
      {/* Chat Button */}
      <motion.button
        onClick={() => setIsOpen(!isOpen)}
        className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 w-12 h-12 sm:w-14 sm:h-14 rounded-full shadow-lg flex items-center justify-center text-white hover:scale-110 transition-transform overflow-hidden border-2 border-white/20"
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.95 }}
        aria-label="Open AI Chat"
      >
        {profile.image ? (
          <Image
            src={profile.image}
            alt={profile.name}
            fill
            className={`object-cover transition-all ${isOpen ? 'opacity-40' : 'opacity-100'}`}
            sizes="56px"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-r from-blue-600 to-purple-600" />
        )}

        <AnimatePresence mode="wait">
          {isOpen ? (
            <motion.svg
              key="close"
              initial={{ rotate: -90, opacity: 0 }}
              animate={{ rotate: 0, opacity: 1 }}
              exit={{ rotate: 90, opacity: 0 }}
              className="w-6 h-6 relative z-10"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </motion.svg>
          ) : (
            <motion.svg
              key="chat"
              initial={{ rotate: 90, opacity: 0 }}
              animate={{ rotate: 0, opacity: 1 }}
              exit={{ rotate: -90, opacity: 0 }}
              className="w-6 h-6 relative z-10"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </motion.svg>
          )}
        </AnimatePresence>
      </motion.button>

      {/* No unread-count badge: there are never unread messages, and a fake "1" erodes trust. */}

      {/* Chat Window */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className="fixed bottom-20 sm:bottom-24 right-2 sm:right-6 z-50 w-[calc(100vw-16px)] sm:w-[360px] max-w-[400px] bg-white dark:bg-gray-800 rounded-2xl shadow-2xl overflow-hidden border border-gray-200 dark:border-gray-700"
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-blue-600 to-purple-600 p-4 text-white">
              <div className="flex items-center gap-3">
                <div className="relative w-10 h-10 rounded-full overflow-hidden border-2 border-white/40 bg-white/20 shrink-0">
                  {profile.image ? (
                    <Image src={profile.image} alt={profile.name} fill className="object-cover" sizes="40px" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center font-semibold">E</div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold">AI Client Assistant</h3>
                  <p className="truncate text-xs text-white/80">Projects • Services • Quotations</p>
                </div>
                {canSpeak && (
                  <button
                    type="button"
                    onClick={toggleVoiceReplies}
                    aria-pressed={voiceReplies}
                    aria-label={voiceReplies ? 'Turn off spoken replies' : 'Read replies aloud'}
                    title={voiceReplies ? 'Spoken replies are on. Click to mute.' : 'Read replies aloud'}
                    className={`shrink-0 rounded-full border p-1.5 transition-colors ${voiceReplies ? 'border-white bg-white/25' : 'border-white/30 hover:bg-white/15'}`}
                  >
                    {voiceReplies ? (
                      <svg className={`h-4 w-4 ${speaking ? 'animate-pulse' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M11 5L6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13" />
                      </svg>
                    ) : (
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M11 5L6 9H3v6h3l5 4V5zM16 9l5 6M21 9l-5 6" />
                      </svg>
                    )}
                  </button>
                )}
                {messages.length > 1 && (
                  <button
                    type="button"
                    onClick={startNewChat}
                    disabled={isTyping}
                    className="shrink-0 rounded-full border border-white/30 px-3 py-1 text-xs font-medium text-white hover:bg-white/15 disabled:opacity-50"
                    title="Clear this conversation and start again"
                  >
                    New chat
                  </button>
                )}
              </div>
            </div>

            <div className="relative">
            {/* Voice globe: during a voice conversation the 3D skill globe covers the
                chat and moves with the visitor's or the AI's voice. */}
            <AnimatePresence>
              {showVoiceGlobe && (
                <motion.div
                  key="voice-globe"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.35 }}
                  className="absolute inset-0 z-10 overflow-hidden bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950"
                >
                  <VoiceGlobe categories={skillCategories} voice />
                  <div className="pointer-events-none absolute bottom-0 left-0 right-0 bg-gradient-to-t from-slate-950/95 via-slate-950/70 to-transparent px-4 pb-3 pt-12 text-center" aria-live="polite">
                    {/* What the visitor said: live while they talk, then the question that was sent. */}
                    {(listening && input) || voiceYou ? (
                      <p className="mx-auto mb-2 line-clamp-2 max-w-[90%] text-sm italic text-emerald-200/90">
                        “{listening && input ? input : voiceYou}”
                      </p>
                    ) : null}
                    {/* The AI's answer, the part being read out now. */}
                    {speaking && voiceAi && <SpokenWords text={voiceAi} charIndex={voiceCharIdx} />}
                    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70">
                      {speaking ? 'Speaking…' : listening && input ? 'Listening…' : isTyping ? 'Thinking…' : voiceNote || (listening ? 'Listening…' : '')}
                    </p>
                    {listening && !input && (speaking || isTyping) && (
                      <p className="mt-1 text-[11px] text-white/50">Talk any time to interrupt · tap the mic to end</p>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Messages */}
            <div className="h-[300px] sm:h-[350px] overflow-y-auto p-3 sm:p-4 space-y-3 sm:space-y-4">
              {messages.map((message, index) => (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`flex gap-2 ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {message.role === 'assistant' && (
                    <div className="relative w-8 h-8 rounded-full overflow-hidden border border-blue-200 dark:border-blue-700 bg-blue-100 dark:bg-blue-900/40 shrink-0 mt-1">
                      {profile.image ? (
                        <Image src={profile.image} alt={profile.name} fill className="object-cover" sizes="32px" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs font-semibold text-blue-700 dark:text-blue-300">E</div>
                      )}
                    </div>
                  )}

                  <div className={`flex flex-col ${message.role === 'user' ? 'items-end' : 'items-start'} max-w-[85%]`}>
                    <div
                      className={`p-3 rounded-2xl ${
                        message.role === 'user'
                          ? 'bg-blue-600 text-white rounded-br-none'
                          : 'bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-bl-none'
                      }`}
                    >
                      <MessageText content={message.content} onInternalLink={openInternalLink} />
                    </div>

                    {message.role === 'assistant' && message.options && index === messages.length - 1 && !isTyping && (
                      <div className="flex flex-wrap gap-2 mt-2 max-w-full">
                        {message.options.map((option, optIdx) => (
                          <button
                            key={optIdx}
                            onClick={() => handleOptionClick(option)}
                            className="px-3 py-1.5 text-xs font-medium bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded-full hover:bg-blue-200 dark:hover:bg-blue-900/50 transition-colors"
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </motion.div>
              ))}

              {isTyping && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex items-center gap-2 justify-start"
                >
                  <div className="relative w-8 h-8 rounded-full overflow-hidden border border-blue-200 dark:border-blue-700 bg-blue-100 dark:bg-blue-900/40 shrink-0">
                    {profile.image ? (
                      <Image src={profile.image} alt={profile.name} fill className="object-cover" sizes="32px" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs font-semibold text-blue-700 dark:text-blue-300">E</div>
                    )}
                  </div>
                  <div className="bg-gray-100 dark:bg-gray-700 px-3 py-2 rounded-2xl rounded-bl-none">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-500 dark:text-gray-300">Thinking</span>
                      <div className="flex gap-1">
                        <span className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                        <span className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                        <span className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
              <div ref={messagesEndRef} />
            </div>
            </div>

            {/* Input */}
            <div className="p-4 border-t border-gray-200 dark:border-gray-700">
              <form 
                onSubmit={(e) => {
                  e.preventDefault()
                  handleSend()
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={listening ? 'Listening… speak any time' : booking.active || lead.active ? "Type your answer..." : "Ask about a project or your idea..."}
                  className="min-w-0 flex-1 px-4 py-2 bg-gray-100 dark:bg-gray-700 rounded-full text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-800 dark:text-gray-200"
                  disabled={isTyping}
                  readOnly={listening}
                />
                {canListen && (
                  <button
                    type="button"
                    onClick={listening ? () => endVoiceChat() : startVoiceChat}
                    aria-pressed={listening}
                    aria-label={listening ? 'End voice chat' : 'Start voice chat'}
                    title={listening ? 'End voice chat' : 'Talk to the AI. It keeps listening, and you can interrupt it.'}
                    className={`relative w-10 h-10 shrink-0 rounded-full flex items-center justify-center transition-colors disabled:opacity-50 ${
                      listening ? 'bg-red-500 text-white' : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600'
                    }`}
                  >
                    {listening && <span className="absolute inset-0 rounded-full bg-red-500/60 animate-ping" aria-hidden="true" />}
                    <svg className="relative w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 15a3 3 0 003-3V6a3 3 0 10-6 0v6a3 3 0 003 3zM19 11a7 7 0 01-14 0M12 18v3" />
                    </svg>
                  </button>
                )}
                <motion.button
                  type="submit"
                  disabled={!input.trim() || isTyping}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  className="w-10 h-10 bg-blue-600 rounded-full flex items-center justify-center text-white disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                  </svg>
                </motion.button>
              </form>
              {micError && <p className="mt-2 text-xs text-red-600 dark:text-red-300" role="alert">{micError}</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
