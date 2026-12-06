'use client'

import { useEffect, useState } from 'react'
import { Languages } from 'lucide-react'
import { activeTranslation, chooseTranslation, loadTranslator } from '@/lib/machine-translation'

const CONTAINER_ID = 'google_translate_element'

/**
 * Loads Google's whole-page translator when the visitor has chosen a language
 * other than English, and says plainly that the page is machine-translated,
 * with a way back to the original.
 */
export default function MachineTranslation() {
  const [active, setActive] = useState(false)

  useEffect(() => {
    if (activeTranslation() === 'en') return
    setActive(true)
    loadTranslator(CONTAINER_ID)
  }, [])

  if (!active) return null

  return (
    <>
      {/* Google's own widget is hidden (see globals.css); the language menu drives it. */}
      <div id={CONTAINER_ID} className="hidden" aria-hidden="true" />
      <div className="fixed bottom-4 start-4 z-40 flex max-w-[calc(100vw-7rem)] items-center gap-2 rounded-full border border-[#DDD7CC] bg-white/95 px-3 py-1.5 text-xs text-[#39495A] shadow-lg backdrop-blur dark:border-dark-700 dark:bg-dark-900/95 dark:text-dark-200">
        <Languages className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Machine translation by Google</span>
        <button
          type="button"
          translate="no"
          onClick={() => chooseTranslation('en')}
          className="notranslate shrink-0 font-semibold text-primary-600 underline-offset-2 hover:underline dark:text-primary-400"
        >
          Show original (English)
        </button>
      </div>
    </>
  )
}
