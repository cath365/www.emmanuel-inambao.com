'use client'

import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CalendarDays, MessageCircle, Send, X } from 'lucide-react'
import { useProfile } from '@/lib/profile'
import { OPEN_BOOKING_EVENT } from '@/components/ui/BookingScheduler'

/**
 * One floating "Contact" button replacing separate WhatsApp and booking
 * buttons, so fewer controls cover the page. Sits above the chat assistant.
 */
export default function ContactLauncher() {
  const { profile } = useProfile()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  const phone = profile.phone.replace(/\D/g, '')
  const whatsappHref = `https://wa.me/${phone}?text=${encodeURIComponent(
    'Hello Emmanuel, I visited your portfolio and would like to discuss a project.'
  )}`

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)
    const onClick = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [open])

  const item =
    'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-[#10243E] transition-colors hover:bg-[#EEF1F3] dark:text-white dark:hover:bg-dark-700'

  return (
    <div ref={rootRef} className="fixed bottom-20 end-4 z-40 flex flex-col items-end gap-2 sm:bottom-24 sm:end-6">
      <AnimatePresence>
        {open && (
          <motion.div
            id="contact-launcher-menu"
            role="menu"
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.15 }}
            className="w-56 rounded-xl border border-[#DDD7CC] bg-white p-1.5 shadow-xl dark:border-dark-700 dark:bg-dark-800"
          >
            {phone && (
              <a role="menuitem" href={whatsappHref} target="_blank" rel="noopener noreferrer" className={item} onClick={() => setOpen(false)}>
                <MessageCircle className="h-4 w-4 text-green-600" aria-hidden="true" />
                WhatsApp message
              </a>
            )}
            <button
              role="menuitem"
              type="button"
              className={`${item} w-full text-left`}
              onClick={() => {
                setOpen(false)
                window.dispatchEvent(new Event(OPEN_BOOKING_EVENT))
              }}
            >
              <CalendarDays className="h-4 w-4 text-primary-600 dark:text-primary-400" aria-hidden="true" />
              Book a call
            </button>
            <a role="menuitem" href="/#contact" className={item} onClick={() => setOpen(false)}>
              <Send className="h-4 w-4 text-[#526E8A] dark:text-primary-300" aria-hidden="true" />
              Send a message
            </a>
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
        aria-controls="contact-launcher-menu"
        aria-label={open ? 'Close contact options' : 'Contact options'}
        className="flex h-12 items-center gap-2 rounded-full bg-[#10243E] px-4 text-sm font-semibold text-white shadow-lg transition-transform hover:scale-105 dark:bg-primary-600"
      >
        {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Send className="h-5 w-5" aria-hidden="true" />}
        <span className="hidden sm:inline">Contact</span>
      </button>
    </div>
  )
}
