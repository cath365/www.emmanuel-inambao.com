'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Menu, X, Cpu, Search } from 'lucide-react'
import Link from 'next/link'
import ThemeToggle from '@/components/ui/ThemeToggle'
import { LanguageSwitcher, useLanguage } from '@/lib/i18n'

// Navigation links configuration
const navLinks: Array<{ href: string; labelKey?: string; label?: string }> = [
  { href: '/#about', labelKey: 'nav.about' },
  { href: '/#skills', labelKey: 'nav.skills' },
  { href: '/#projects', labelKey: 'nav.projects' },
  { href: '/hire', label: 'Hire / Work With Me' },
  { href: '/capabilities', label: 'Capabilities' },
  { href: '/start-project', label: 'Start a Project' },
  { href: '/case-studies', labelKey: 'nav.caseStudies' },
  { href: '/research', label: 'Research' },
  { href: '/blog', labelKey: 'nav.blog' },
]

export default function Navbar() {
  const [isOpen, setIsOpen] = useState(false)
  const [isScrolled, setIsScrolled] = useState(false)
  const { t } = useLanguage()

  // Handle scroll effect for navbar background
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 50)
    }
    window.addEventListener('scroll', handleScroll)
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  // Close mobile menu when clicking a link
  const handleLinkClick = () => {
    setIsOpen(false)
  }

  // Open command palette
  const openCommandPalette = () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
  }

  return (
    <header
      className={`fixed left-0 right-0 top-0 z-50 transition-all duration-300 ${
        isScrolled
          ? 'border-b border-[#DDD7CC] bg-[#F7F5EF]/95 backdrop-blur-xl dark:border-dark-800/80 dark:bg-dark-950/95'
          : 'border-b border-[#E5E0D6]/80 bg-[#F7F5EF]/90 backdrop-blur-md dark:border-transparent dark:bg-transparent'
      }`}
    >
      <nav className="section-container" aria-label="Main navigation">
        <div className="flex h-16 items-center justify-between lg:h-20">
          {/* Logo */}
          <Link
            href="/"
            className="flex items-center gap-2.5 text-lg font-semibold tracking-tight text-[#10243E] transition-colors hover:text-[#526E8A] dark:text-white dark:hover:text-primary-300"
            aria-label="Emmanuel Inambao - Home"
          >
            <Cpu className="h-5 w-5 text-[#526E8A] dark:text-primary-400" aria-hidden="true" />
            <span translate="no" className="notranslate hidden sm:inline">
              E.Inambao
            </span>
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden items-center gap-5 xl:flex">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="whitespace-nowrap text-sm font-medium text-[#566273] transition-colors duration-200 hover:text-[#10243E] dark:text-dark-300 dark:hover:text-white"
              >
                {link.label || t(link.labelKey || '')}
              </Link>
            ))}
          </div>

          {/* Tools stay visible at every width; the links above collapse into the menu below xl,
              where they no longer fit on one line. */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Command Palette Trigger */}
            <button
              onClick={openCommandPalette}
              className="hidden items-center gap-2 whitespace-nowrap rounded-sm border border-[#D9D4CA] bg-white/45 px-3 py-1.5 text-xs text-[#667384]
                         transition-all hover:border-[#AAB6C2] hover:text-[#10243E] dark:border-dark-700 dark:bg-dark-800/50 dark:text-dark-400 dark:hover:border-dark-600 dark:hover:text-dark-300 2xl:flex"
              aria-label="Search (Ctrl+K)"
            >
              <Search className="h-3.5 w-3.5" />
              <kbd className="font-mono text-[10px] text-dark-500">Ctrl K</kbd>
            </button>

            <LanguageSwitcher />
            <ThemeToggle />
            <Link
              href="/#contact"
              className="btn-primary !hidden whitespace-nowrap rounded-md !px-5 !py-2.5 text-sm sm:!inline-flex"
            >
              {t('hero.cta.contact')}
            </Link>

            {/* Mobile menu button */}
            <button
              onClick={() => setIsOpen(!isOpen)}
              className="p-2 text-[#566273] transition-colors hover:text-[#10243E] dark:text-dark-300 dark:hover:text-white xl:hidden"
              aria-label={isOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={isOpen}
              aria-controls="mobile-menu"
            >
              {isOpen ? (
                <X className="h-6 w-6" aria-hidden="true" />
              ) : (
                <Menu className="h-6 w-6" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Navigation */}
        <AnimatePresence>
          {isOpen && (
            <motion.div
              id="mobile-menu"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.3 }}
              className="max-h-[calc(100vh-5rem)] overflow-y-auto xl:hidden"
            >
              <div className="space-y-2 border-t border-[#DDD7CC] py-4 dark:border-dark-800">
                {navLinks.map((link, index) => (
                  <motion.div
                    key={link.href}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: index * 0.05 }}
                  >
                    <Link
                      href={link.href}
                      onClick={handleLinkClick}
                      className="block rounded-lg px-4 py-3 text-center font-medium text-[#566273] transition-all duration-200 hover:bg-white/60
                                 hover:text-[#10243E] dark:text-dark-300 dark:hover:bg-dark-800/50 dark:hover:text-white"
                    >
                      {link.label || t(link.labelKey || '')}
                    </Link>
                  </motion.div>
                ))}
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: navLinks.length * 0.05 }}
                  className="pt-2"
                >
                  <Link
                    href="/#contact"
                    onClick={handleLinkClick}
                    className="btn-primary w-full text-center"
                  >
                    {t('hero.cta.contact')}
                  </Link>
                </motion.div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>
    </header>
  )
}
