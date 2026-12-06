'use client'

import { submitPortfolioForm } from '@/lib/submit-form'

import { motion, useInView } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import {
  Mail,
  Phone,
  MapPin,
  Github,
  Linkedin,
  Send,
  MessageSquare,
  CheckCircle,
  AlertCircle,
  Loader2,
  Youtube,
} from 'lucide-react'
import { useLanguage } from '@/lib/i18n'
import { useProfile } from '@/lib/profile'
import TikTokIcon from '@/components/ui/TikTokIcon'
import { COLLABORATION_TYPES } from '@/lib/contact-guard'

// "https://www.tiktok.com/@denuel29" -> "@denuel29"
function handleFromUrl(url?: string) {
  return url?.match(/@[\w.-]+/)?.[0] || ''
}

export default function Contact() {
  const ref = useRef(null)
  const isInView = useInView(ref, { once: true, margin: '-100px' })
  const { t } = useLanguage()
  const { profile } = useProfile()

  const phoneDigits = profile.phone.replace(/\D/g, '')
  const whatsappMessage = encodeURIComponent('Hello Emmanuel, I visited your portfolio and would like to discuss a project.')

  const contactInfo = [
    {
      icon: Mail,
      label: 'Email',
      value: profile.email,
      href: `mailto:${profile.email}`,
    },
    {
      icon: Phone,
      label: 'Phone / WhatsApp',
      value: profile.phone,
      href: `https://wa.me/${phoneDigits}?text=${whatsappMessage}`,
    },
    {
      icon: MapPin,
      label: 'Location',
      value: profile.location,
      href: null,
    },
  ]

  const socialLinks = [
    {
      icon: Github,
      label: 'GitHub',
      href: profile.socialLinks.github || 'https://github.com/cath365',
      username: '@cath365',
    },
    {
      icon: Linkedin,
      label: 'LinkedIn',
      href: profile.socialLinks.linkedin || 'https://www.linkedin.com/in/emmanuelinambaob',
      username: profile.name,
    },
    {
      icon: TikTokIcon,
      label: 'TikTok',
      href: profile.socialLinks.tiktok || '',
      username: handleFromUrl(profile.socialLinks.tiktok),
    },
    {
      icon: Youtube,
      label: 'YouTube',
      href: profile.socialLinks.youtube || '',
      username: handleFromUrl(profile.socialLinks.youtube),
    },
  ].filter(link => link.href)
  
  // Form state
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    subject: '',
    organisation: '',
    message: '',
  })
  // When the form became usable; the API refuses submissions made faster than
  // a person could fill it in, which stops most scripted spam.
  const startedAt = useRef(0)
  useEffect(() => {
    startedAt.current = Date.now()
  }, [])
  const [formStatus, setFormStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [errorMessage, setErrorMessage] = useState<string>('')
  const [successMessage, setSuccessMessage] = useState<string>('')
  // 'delivered' only when an email provider confirmed delivery; 'saved' when the
  // message is stored but no email went out, so the visitor is not misled.
  const [delivery, setDelivery] = useState<'delivered' | 'saved'>('delivered')

  // Handle input changes
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.email.trim() && !formData.phone.trim()) {
      setFormStatus('error')
      setErrorMessage('Please provide an email address, a WhatsApp number, or both.')
      return
    }
    setFormStatus('loading')
    setErrorMessage('')
    setSuccessMessage('')

    try {
      // Include honeypot field for spam detection
      const honeypotEl = (e.target as HTMLFormElement).querySelector<HTMLInputElement>('input[name="_honeypot"]')
      const response = await submitPortfolioForm('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          _honeypot: honeypotEl?.value || '',
          _startedAt: startedAt.current,
        }),
      })

      const result = await response.json().catch(() => ({}))

      if (response.ok && result.success) {
        if (result.duplicate) {
          setDelivery('delivered')
          setSuccessMessage(result.message)
        } else if (result.emailSent) {
          setDelivery('delivered')
          setSuccessMessage('Thank you. Your message was delivered to my inbox, and I will reply using the contact details you gave.')
        } else {
          setDelivery('saved')
          setSuccessMessage('Your message is saved and I will see it, but the email alert did not go through, so my reply may be slower. For anything urgent, message me on WhatsApp.')
        }
        setFormStatus('success')
        // Clear the form straight away but leave the status visible long
        // enough to read, since it says whether email delivery worked.
        setFormData({ name: '', email: '', phone: '', subject: '', organisation: '', message: '' })
        setTimeout(() => setFormStatus('idle'), 10000)
      } else {
        setFormStatus('error')
        setErrorMessage(result.error || 'Something went wrong. Please try again or email directly.')
      }
    } catch {
      setFormStatus('error')
      setErrorMessage('Network error. Please check your connection and try again.')
    }
  }

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1,
        delayChildren: 0.2,
      },
    },
  }

  const itemVariants = {
    hidden: { opacity: 0, y: 30 },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration: 0.6,
        ease: [0.25, 0.1, 0.25, 1],
      },
    },
  }

  return (
    <section
      id="contact"
      ref={ref}
      className="py-20 lg:py-32 bg-[#F7F5EF] dark:bg-dark-950"
      aria-labelledby="contact-heading"
    >
      <div className="section-container">
        <motion.div
          variants={containerVariants}
          initial="hidden"
          animate={isInView ? 'visible' : 'hidden'}
        >
          {/* Section header */}
          <motion.div variants={itemVariants} className="text-center mb-16">
            <span className="text-[#526E8A] dark:text-primary-500 font-medium text-sm uppercase tracking-[0.18em]">
              08 — Contact
            </span>
            <h2 id="contact-heading" className="section-heading mt-2">
              {t('contact.subtitle')}
            </h2>
            <p className="section-subheading mx-auto mt-4">
              {t('contact.description')}
            </p>
          </motion.div>

          <div className="grid lg:grid-cols-2 gap-8 lg:gap-16">
            {/* Contact Information */}
            <motion.div variants={itemVariants}>
              <h3 className="text-xl font-semibold text-[#10243E] dark:text-white mb-6">
                Contact Information
              </h3>
              
              {/* Contact cards */}
              <div className="space-y-4 mb-8">
                {contactInfo.map((item) => {
                  const Icon = item.icon
                  const content = (
                    <div className="flex items-center gap-4 p-4 bg-white/65 dark:bg-dark-800/50 border border-[#DDD7CC] dark:border-dark-700 rounded-sm hover:border-[#AAB6C2] dark:hover:border-primary-500/50 transition-colors duration-200">
                      <div className="p-3 rounded-sm bg-[#EEF1F3] dark:bg-primary-600/10">
                        <Icon className="w-5 h-5 text-[#526E8A] dark:text-primary-400" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-[#697483] dark:text-dark-400 text-sm">{item.label}</p>
                        <p className="text-[#10243E] dark:text-white font-medium">{item.value}</p>
                      </div>
                    </div>
                  )

                  return item.href ? (
                    <a
                      key={item.label}
                      href={item.href}
                      target={item.href.startsWith('http') ? '_blank' : undefined}
                      rel={item.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                      className="block"
                    >
                      {content}
                    </a>
                  ) : (
                    <div key={item.label}>{content}</div>
                  )
                })}
              </div>

              {/* Social links */}
              <h3 className="text-xl font-semibold text-[#10243E] dark:text-white mb-4">
                Connect Online
              </h3>
              <div className="flex flex-wrap gap-3">
                {socialLinks.map((social) => {
                  const Icon = social.icon
                  return (
                    <a
                      key={social.label}
                      href={social.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-2 sm:py-3 bg-white/65 dark:bg-dark-800/50 border border-[#DDD7CC] dark:border-dark-700 rounded-sm hover:border-[#AAB6C2] dark:hover:border-primary-500/50 transition-colors duration-200 group"
                      aria-label={`${social.label}: ${social.username}`}
                    >
                      <Icon className="w-5 h-5 text-[#697483] dark:text-dark-400 group-hover:text-[#526E8A] dark:text-primary-400 transition-colors" aria-hidden="true" />
                      <div>
                        <p className="text-white text-sm font-medium">{social.label}</p>
                        <p className="text-[#7C8792] dark:text-dark-500 text-xs">{social.username}</p>
                      </div>
                    </a>
                  )
                })}
              </div>

              {/* Availability note */}
              <div className="mt-8 p-4 bg-[#F1EEE7] dark:bg-green-900/20 border border-[#CDBB92] dark:border-green-700/30 rounded-sm">
                <div className="flex items-start gap-3">
                  <div className="w-3 h-3 mt-1 rounded-full bg-[#B59A62] dark:bg-green-500" aria-hidden="true" />
                  <div>
                    <p className="text-[#7C6840] dark:text-green-400 font-medium">Available for Projects</p>
                    <p className="text-[#697483] dark:text-dark-400 text-sm mt-1">
                      Open to relevant engineering roles, technical projects, R&amp;D collaboration, STEM programme work and professional partnerships.
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Contact Form */}
            <motion.div variants={itemVariants}>
              <div className="card">
                <div className="flex items-center gap-3 mb-6">
                  <MessageSquare className="w-5 h-5 text-[#526E8A] dark:text-primary-400" aria-hidden="true" />
                  <h3 className="text-xl font-semibold text-[#10243E] dark:text-white">Send a Message</h3>
                </div>

                <form onSubmit={handleSubmit} className="space-y-5">
                  {/* Honeypot field - hidden from real users, bots fill it */}
                  <input
                    type="text"
                    name="_honeypot"
                    tabIndex={-1}
                    autoComplete="off"
                    style={{ position: 'absolute', left: '-9999px', opacity: 0 }}
                    aria-hidden="true"
                  />

                  {/* Name field */}
                  <div>
                    <label 
                      htmlFor="name" 
                      className="block text-sm font-medium text-[#465465] dark:text-dark-300 mb-2"
                    >
                      {t('contact.name')} *
                    </label>
                    <input
                      type="text"
                      id="name"
                      name="name"
                      value={formData.name}
                      onChange={handleChange}
                      required
                      className="w-full px-4 py-3 bg-white/80 dark:bg-dark-900 border border-[#D4CEC4] dark:border-dark-700 rounded-sm text-[#10243E] dark:text-white placeholder-[#9A9FA4] dark:placeholder-dark-500 focus:outline-none focus:border-[#526E8A] dark:focus:border-primary-500 focus:ring-1 focus:ring-[#526E8A] dark:focus:ring-primary-500 transition-colors"
                      placeholder="John Doe"
                    />
                  </div>

                  {/* Email field */}
                  <div>
                    <label 
                      htmlFor="email" 
                      className="block text-sm font-medium text-[#465465] dark:text-dark-300 mb-2"
                    >
                      {t('contact.email')}
                    </label>
                    <input
                      type="email"
                      id="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      className="w-full px-4 py-3 bg-white/80 dark:bg-dark-900 border border-[#D4CEC4] dark:border-dark-700 rounded-sm text-[#10243E] dark:text-white placeholder-[#9A9FA4] dark:placeholder-dark-500 focus:outline-none focus:border-[#526E8A] dark:focus:border-primary-500 focus:ring-1 focus:ring-[#526E8A] dark:focus:ring-primary-500 transition-colors"
                      placeholder="john@example.com"
                    />
                  </div>

                  {/* WhatsApp contact option */}
                  <div>
                    <label htmlFor="phone" className="block text-sm font-medium text-[#465465] dark:text-dark-300 mb-2">
                      WhatsApp number
                    </label>
                    <input
                      type="tel"
                      id="phone"
                      name="phone"
                      value={formData.phone}
                      onChange={handleChange}
                      autoComplete="tel"
                      inputMode="tel"
                      maxLength={25}
                      className="w-full px-4 py-3 bg-white/80 dark:bg-dark-900 border border-[#D4CEC4] dark:border-dark-700 rounded-sm text-[#10243E] dark:text-white placeholder-[#9A9FA4] dark:placeholder-dark-500 focus:outline-none focus:border-[#526E8A] dark:focus:border-primary-500 focus:ring-1 focus:ring-[#526E8A] dark:focus:ring-primary-500 transition-colors"
                      placeholder="e.g. +260 97 391 4432"
                    />
                    <p className="mt-2 text-sm text-[#697483] dark:text-dark-400">
                      Add an email address, a WhatsApp number, or both. For numbers outside Zambia, include the country code.
                    </p>
                  </div>

                  {/* Subject field */}
                  <div>
                    <label 
                      htmlFor="subject" 
                      className="block text-sm font-medium text-[#465465] dark:text-dark-300 mb-2"
                    >
                      What would you like to discuss? *
                    </label>
                    <select
                      id="subject"
                      name="subject"
                      value={formData.subject}
                      onChange={handleChange}
                      required
                      className="w-full px-4 py-3 bg-white/80 dark:bg-dark-900 border border-[#D4CEC4] dark:border-dark-700 rounded-sm text-[#10243E] dark:text-white focus:outline-none focus:border-[#526E8A] dark:focus:border-primary-500 focus:ring-1 focus:ring-[#526E8A] dark:focus:ring-primary-500 transition-colors"
                    >
                      <option value="">Select a collaboration type</option>
                      {Object.entries(COLLABORATION_TYPES).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Organisation (optional) */}
                  <div>
                    <label
                      htmlFor="organisation"
                      className="block text-sm font-medium text-[#465465] dark:text-dark-300 mb-2"
                    >
                      Organisation <span className="font-normal text-[#7C8792] dark:text-dark-500">(optional)</span>
                    </label>
                    <input
                      type="text"
                      id="organisation"
                      name="organisation"
                      value={formData.organisation}
                      onChange={handleChange}
                      maxLength={200}
                      autoComplete="organization"
                      className="w-full px-4 py-3 bg-white/80 dark:bg-dark-900 border border-[#D4CEC4] dark:border-dark-700 rounded-sm text-[#10243E] dark:text-white placeholder-[#9A9FA4] dark:placeholder-dark-500 focus:outline-none focus:border-[#526E8A] dark:focus:border-primary-500 focus:ring-1 focus:ring-[#526E8A] dark:focus:ring-primary-500 transition-colors"
                      placeholder="Company, university, school or project"
                    />
                  </div>

                  {/* Message field */}
                  <div>
                    <label 
                      htmlFor="message" 
                      className="block text-sm font-medium text-[#465465] dark:text-dark-300 mb-2"
                    >
                      {t('contact.message')} *
                    </label>
                    <textarea
                      id="message"
                      name="message"
                      value={formData.message}
                      onChange={handleChange}
                      required
                      rows={5}
                      className="w-full px-4 py-3 bg-white/80 dark:bg-dark-900 border border-[#D4CEC4] dark:border-dark-700 rounded-sm text-[#10243E] dark:text-white placeholder-[#9A9FA4] dark:placeholder-dark-500 focus:outline-none focus:border-[#526E8A] dark:focus:border-primary-500 focus:ring-1 focus:ring-[#526E8A] dark:focus:ring-primary-500 transition-colors resize-none"
                      placeholder="Tell me about your project or inquiry..."
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={formStatus === 'success' || formStatus === 'loading'}
                    aria-busy={formStatus === 'loading'}
                    className="w-full btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {formStatus === 'loading' ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                        Sending...
                      </>
                    ) : formStatus === 'success' ? (
                      <>
                        <CheckCircle className="w-5 h-5" aria-hidden="true" />
                        {delivery === 'delivered' ? 'Message Sent' : 'Message Saved'}
                      </>
                    ) : (
                      <>
                        <Send className="w-5 h-5" aria-hidden="true" />
                        {t('contact.send')}
                      </>
                    )}
                  </button>

                  {/* Form status messages */}
                  {formStatus === 'success' && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      role="status"
                      className={`flex items-start gap-2 p-3 rounded-lg border ${
                        delivery === 'delivered'
                          ? 'bg-green-900/20 border-green-700/30'
                          : 'bg-amber-900/20 border-amber-700/30'
                      }`}
                    >
                      <CheckCircle
                        className={`w-5 h-5 flex-shrink-0 mt-0.5 ${delivery === 'delivered' ? 'text-green-500' : 'text-amber-500'}`}
                        aria-hidden="true"
                      />
                      <p className={`text-sm ${delivery === 'delivered' ? 'text-green-700 dark:text-green-400' : 'text-amber-800 dark:text-amber-300'}`}>
                        {successMessage || "Thank you! Your message has been received."}
                      </p>
                    </motion.div>
                  )}

                  {formStatus === 'error' && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      role="alert"
                      className="flex items-start gap-2 p-3 bg-red-900/20 border border-red-700/30 rounded-lg"
                    >
                      <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
                      <p className="text-red-400 text-sm">
                        {errorMessage || 'Something went wrong. Please try again or email directly.'}
                      </p>
                    </motion.div>
                  )}
                </form>

                {/* Direct email option */}
                <div className="mt-6 pt-6 border-t border-[#D7D0C4] dark:border-dark-700">
                  <p className="text-[#697483] dark:text-dark-400 text-sm text-center mb-3">
                    Prefer email? Reach me directly at:
                  </p>
                  <a 
                    href={`mailto:${profile.email}?subject=Portfolio%20Contact`} 
                    className="flex items-center justify-center gap-2 w-full py-3 bg-dark-800/50 border border-dark-700 rounded-lg text-[#526E8A] dark:text-primary-400 hover:bg-dark-700/50 hover:border-primary-500/50 transition-all"
                  >
                    <Mail className="w-5 h-5" />
                    {profile.email}
                  </a>
                </div>
              </div>
            </motion.div>
          </div>
        </motion.div>
      </div>
    </section>
  )
}
