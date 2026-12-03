'use client'

import Link from 'next/link'
import { Cpu, Github, Linkedin, Mail, Phone, Rss, Youtube } from 'lucide-react'
import TikTokIcon from '@/components/ui/TikTokIcon'
import { useLanguage } from '@/lib/i18n'

export default function Footer() {
  const currentYear = new Date().getFullYear()
  const { t } = useLanguage()

  return (
    <footer className="bg-[#EEEAE2] dark:bg-dark-900 border-t border-[#D7D0C4] dark:border-dark-800" role="contentinfo">
      <div className="section-container py-12 lg:py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-12">
          {/* Brand Section */}
          <div className="lg:col-span-2">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-[#10243E] dark:text-white font-display font-medium text-2xl mb-4"
              aria-label="Emmanuel Inambao - Home"
            >
              <Cpu className="w-6 h-6 text-[#526E8A] dark:text-primary-500" aria-hidden="true" />
              Emmanuel Inambao
            </Link>
            <p className="text-[#667384] dark:text-dark-400 max-w-md mb-6">
              Robotics & IoT Engineer, Full-Stack Systems Developer and Technical Project Manager.
              I plan, design, build, test and deliver practical systems that connect hardware,
              software and real operating needs.
            </p>
            {/* Social Links */}
            <div className="flex items-center gap-4">
              <a
                href="https://github.com/cath365"
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 text-[#667384] dark:text-dark-400 hover:text-[#10243E] dark:hover:text-white hover:bg-white/55 dark:hover:bg-dark-800 rounded-sm transition-all duration-200"
                aria-label="GitHub Profile"
              >
                <Github className="w-5 h-5" aria-hidden="true" />
              </a>
              <a
                href="https://www.linkedin.com/in/emmanuelinambaob"
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 text-[#667384] dark:text-dark-400 hover:text-[#10243E] dark:hover:text-white hover:bg-white/55 dark:hover:bg-dark-800 rounded-sm transition-all duration-200"
                aria-label="LinkedIn Profile"
              >
                <Linkedin className="w-5 h-5" aria-hidden="true" />
              </a>
              <a
                href="https://www.tiktok.com/@denuel29"
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 text-[#667384] dark:text-dark-400 hover:text-[#10243E] dark:hover:text-white hover:bg-white/55 dark:hover:bg-dark-800 rounded-sm transition-all duration-200"
                aria-label="TikTok Profile"
              >
                <TikTokIcon className="w-5 h-5" />
              </a>
              <a
                href="https://www.youtube.com/@InamTechOfficial"
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 text-[#667384] dark:text-dark-400 hover:text-[#10243E] dark:hover:text-white hover:bg-white/55 dark:hover:bg-dark-800 rounded-sm transition-all duration-200"
                aria-label="YouTube Channel"
              >
                <Youtube className="w-5 h-5" aria-hidden="true" />
              </a>
              <a
                href="mailto:denuelinambao@gmail.com"
                className="p-2 text-[#667384] dark:text-dark-400 hover:text-[#10243E] dark:hover:text-white hover:bg-white/55 dark:hover:bg-dark-800 rounded-sm transition-all duration-200"
                aria-label="Email Emmanuel"
              >
                <Mail className="w-5 h-5" aria-hidden="true" />
              </a>
              <a
                href="https://wa.me/260973914432"
                className="p-2 text-[#667384] dark:text-dark-400 hover:text-[#10243E] dark:hover:text-white hover:bg-white/55 dark:hover:bg-dark-800 rounded-sm transition-all duration-200"
                aria-label="WhatsApp Emmanuel"
              >
                <Phone className="w-5 h-5" aria-hidden="true" />
              </a>
              <a
                href="/api/rss"
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 text-[#667384] dark:text-dark-400 hover:text-orange-400 hover:bg-white/55 dark:hover:bg-dark-800 rounded-sm transition-all duration-200"
                aria-label="RSS Feed"
              >
                <Rss className="w-5 h-5" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="text-[#10243E] dark:text-white font-semibold mb-4">{t('footer.quickLinks')}</h3>
            <ul className="space-y-2">
              {[
                { key: 'nav.about', href: '/#about' },
                { key: 'nav.skills', href: '/#skills' },
                { key: 'nav.projects', href: '/#projects' },
                { key: 'nav.education', href: '/#education' },
                { key: 'nav.contact', href: '/#contact' }
              ].map((link) => (
                <li key={link.key}>
                  <Link
                    href={link.href}
                    className="text-[#667384] dark:text-dark-400 hover:text-[#526E8A] dark:hover:text-primary-400 transition-colors duration-200"
                  >
                    {t(link.key)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Resources */}
          <div>
            <h3 className="text-[#10243E] dark:text-white font-semibold mb-4">Resources</h3>
            <ul className="space-y-2">
              <li>
                <Link href="/hire" className="text-[#667384] dark:text-dark-400 hover:text-[#526E8A] dark:hover:text-primary-400 transition-colors duration-200">
                  Hire / Work With Me
                </Link>
              </li>
              <li>
                <Link href="/hire/dossier" className="text-[#667384] dark:text-dark-400 hover:text-[#526E8A] dark:hover:text-primary-400 transition-colors duration-200">
                  Professional Dossier
                </Link>
              </li>
              <li>
                <Link href="/capabilities" className="text-[#667384] dark:text-dark-400 hover:text-[#526E8A] dark:hover:text-primary-400 transition-colors duration-200">
                  Institutional Capabilities
                </Link>
              </li>
              <li>
                <Link href="/capabilities/request" className="text-[#667384] dark:text-dark-400 hover:text-[#526E8A] dark:hover:text-primary-400 transition-colors duration-200">
                  Institutional RFQ
                </Link>
              </li>
              <li>
                <Link href="/start-project" className="text-[#667384] dark:text-dark-400 hover:text-[#526E8A] dark:hover:text-primary-400 transition-colors duration-200">
                  Start Project
                </Link>
              </li>
              <li>
                <Link href="/blog" className="text-[#667384] dark:text-dark-400 hover:text-[#526E8A] dark:hover:text-primary-400 transition-colors duration-200">
                  Blog
                </Link>
              </li>
              <li>
                <Link href="/case-studies" className="text-[#667384] dark:text-dark-400 hover:text-[#526E8A] dark:hover:text-primary-400 transition-colors duration-200">
                  Case Studies
                </Link>
              </li>
              <li>
                <Link href="/changelog" className="text-[#667384] dark:text-dark-400 hover:text-[#526E8A] dark:hover:text-primary-400 transition-colors duration-200">
                  Changelog
                </Link>
              </li>
              <li>
                <a href="/api/rss" target="_blank" className="text-[#667384] dark:text-dark-400 hover:text-[#526E8A] dark:hover:text-primary-400 transition-colors duration-200">
                  RSS Feed
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Keyboard Shortcut Hint */}
        <div className="mt-8 pt-6 border-t border-[#D7D0C4] dark:border-dark-800/50 text-center">
          <p className="text-[#8A918F] dark:text-dark-600 text-xs">
            Press <kbd className="px-1.5 py-0.5 bg-dark-800 rounded text-[#667384] dark:text-dark-400 font-mono text-[10px]">Ctrl</kbd> + <kbd className="px-1.5 py-0.5 bg-dark-800 rounded text-[#667384] dark:text-dark-400 font-mono text-[10px]">K</kbd> to search anywhere
          </p>
        </div>

        {/* Bottom Bar */}
        <div className="mt-6 pt-6 border-t border-[#D7D0C4] dark:border-dark-800">
          <div className="flex flex-col sm:flex-row justify-between items-center gap-4 text-center sm:text-left">
            <p className="text-[#7D8791] dark:text-dark-500 text-sm">
              &copy; {currentYear} Emmanuel Inambao. {t('footer.rights')}
            </p>
            <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4">
              <Link
                href="/privacy"
                className="text-[#8A918F] dark:text-dark-600 hover:text-[#667384] dark:text-dark-400 text-sm transition-colors"
              >
                {t('cookie.privacy')}
              </Link>
              <Link
                href="/admin"
                className="text-[#8A918F] dark:text-dark-600 hover:text-[#667384] dark:text-dark-400 text-sm transition-colors"
              >
                Admin
              </Link>
              <p className="text-[#8A918F] dark:text-dark-600 text-sm">
                Designed & Built with precision in Lusaka, Zambia
              </p>
            </div>
          </div>
        </div>
      </div>
    </footer>
  )
}
