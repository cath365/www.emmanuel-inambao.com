'use client'

// Whole-page machine translation through Google's website translator.
//
// The site is written in English. Choosing another language sets Google's
// "googtrans" cookie and reloads; the translator script then translates every
// piece of text on every page, including content added later in the admin.
// The script is only loaded after a visitor picks a language, so English
// visitors never contact Google.

export type TranslationLanguage = 'en' | 'fr' | 'pt' | 'es' | 'de' | 'ar' | 'zh'

/** Google's code for each site language. */
const GOOGLE_CODES: Record<TranslationLanguage, string> = {
  en: 'en', fr: 'fr', pt: 'pt', es: 'es', de: 'de', ar: 'ar', zh: 'zh-CN',
}

const COOKIE = 'googtrans'

function cookieDomains(): Array<string | undefined> {
  const host = window.location.hostname
  // Google may set the cookie on the host or on the parent domain; clear and set both.
  const parts = host.split('.')
  const domains: Array<string | undefined> = [undefined, host]
  if (parts.length > 2) domains.push('.' + parts.slice(-2).join('.'))
  domains.push('.' + host)
  return domains
}

function writeCookie(value: string, maxAge: number) {
  for (const domain of cookieDomains()) {
    document.cookie = `${COOKIE}=${value}; path=/; max-age=${maxAge}; SameSite=Lax${domain ? `; domain=${domain}` : ''}`
  }
}

/** The language currently being shown, read from Google's cookie. */
export function activeTranslation(): TranslationLanguage {
  if (typeof document === 'undefined') return 'en'
  const match = document.cookie.match(/(?:^|;\s*)googtrans=\/[^/]+\/([^;]+)/)
  const code = match ? decodeURIComponent(match[1]) : 'en'
  const entry = (Object.entries(GOOGLE_CODES) as Array<[TranslationLanguage, string]>).find(([, google]) => google === code)
  return entry ? entry[0] : 'en'
}

/** Switches the whole site to a language (or back to the English original) and reloads. */
export function chooseTranslation(language: TranslationLanguage) {
  if (language === 'en') {
    writeCookie('', 0)
  } else {
    writeCookie(`/en/${GOOGLE_CODES[language]}`, 60 * 60 * 24 * 365)
  }
  window.location.reload()
}

declare global {
  interface Window {
    googleTranslateElementInit?: () => void
    google?: { translate?: { TranslateElement: new (options: object, elementId: string) => unknown } }
    __translationDomPatched?: boolean
  }
}

/**
 * Google Translate replaces text nodes, and React then fails to remove or insert
 * next to nodes it no longer owns ("Failed to execute 'removeChild'"), crashing
 * the page. These guards make those calls no-ops instead (facebook/react#11538).
 */
function patchDomForTranslation() {
  if (window.__translationDomPatched || typeof Node !== 'function') return
  window.__translationDomPatched = true
  const removeChild = Node.prototype.removeChild
  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) return child
    return removeChild.call(this, child) as T
  }
  const insertBefore = Node.prototype.insertBefore
  Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, reference: Node | null): T {
    if (reference && reference.parentNode !== this) return node
    return insertBefore.call(this, node, reference) as T
  }
}

let loading = false

/** Loads Google's translator; it applies the language stored in the cookie. */
export function loadTranslator(containerId: string) {
  if (loading || typeof window === 'undefined') return
  loading = true
  patchDomForTranslation()
  window.googleTranslateElementInit = () => {
    if (!window.google?.translate) return
    new window.google.translate.TranslateElement(
      {
        pageLanguage: 'en',
        includedLanguages: Object.values(GOOGLE_CODES).filter(code => code !== 'en').join(','),
        autoDisplay: false,
      },
      containerId
    )
  }
  const script = document.createElement('script')
  script.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit'
  script.async = true
  document.body.appendChild(script)
}
