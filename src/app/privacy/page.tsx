import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'
import Link from 'next/link'

export const metadata: Metadata = pageMetadata({
  title: 'Privacy Policy',
  description:
    'Privacy Policy for the Emmanuel Inambao engineering portfolio — what data is collected, how it is stored, and your rights.',
  path: '/privacy',
})

const LAST_UPDATED = '29 December 2026'

// The Tailwind typography plugin is not installed, so prose styles are applied
// explicitly here (same approach as the blog article body).
const H2 = 'mt-10 font-display text-xl font-medium text-[#10243E] dark:text-white'
const P = 'mt-3 text-[#39495A] leading-relaxed dark:text-dark-300'
const UL =
  'mt-3 space-y-2 pl-5 list-disc text-[#39495A] leading-relaxed dark:text-dark-300 marker:text-[#526E8A] dark:marker:text-primary-400'
const A =
  'text-[#526E8A] underline underline-offset-2 hover:text-[#10243E] dark:text-primary-400 dark:hover:text-white'

export default function PrivacyPage() {
  return (
    <main className="section-container py-16 lg:py-24">
      <div className="mx-auto max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#526E8A] dark:text-primary-400">
          Legal
        </p>
        <h1 className="mt-3 font-display text-4xl font-medium tracking-tight text-[#10243E] dark:text-white">
          Privacy Policy
        </h1>
        <p className="mt-3 text-sm text-[#667384] dark:text-dark-400">
          Last updated: {LAST_UPDATED}
        </p>

        <div className="mt-4">
          <h2 className={H2}>Who I am</h2>
          <p className={P}>
            This website is the engineering portfolio of Emmanuel Inambao, based in Lusaka, Zambia.
            It presents projects, case studies, services and contact options. Contact details are
            listed in the footer and on the{' '}
            <Link href="/#contact" className={A}>
              contact section
            </Link>
            .
          </p>

          <h2 className={H2}>What I collect — and why</h2>
          <ul className={UL}>
            <li>
              <strong className="text-[#10243E] dark:text-white">
                Contact, booking and project enquiries.
              </strong>{' '}
              When you submit a form, I collect the details you provide (name, email, phone, project
              details and any files or links you include) so I can respond to your enquiry. These
              records are stored in private storage and used only to reply to you and manage the
              enquiry.
            </li>
            <li>
              <strong className="text-[#10243E] dark:text-white">Newsletter sign-ups.</strong> If
              you subscribe, I store your email address so I can send occasional updates. You can
              unsubscribe at any time via the link in any email.
            </li>
            <li>
              <strong className="text-[#10243E] dark:text-white">Testimonials.</strong> If you
              submit a testimonial (including an optional photo or video), it is saved as{' '}
              <em>pending</em> and is only shown publicly after I review and approve it.
            </li>
            <li>
              <strong className="text-[#10243E] dark:text-white">Analytics.</strong> I use Vercel
              Analytics and first-party visitor tracking, which set no cookies, to understand which
              pages and sections visitors use. If you accept analytics cookies in the cookie banner,
              Google Analytics also records the pages you visit, the projects you open and your
              approximate location (country and city). Google Analytics does not load unless you
              accept, and you can decline in the cookie banner.
            </li>
            <li>
              <strong className="text-[#10243E] dark:text-white">AI assistant.</strong> If you use
              the on-site AI assistant, your messages are sent to AI providers (Google Gemini
              through Vercel AI Gateway, with Groq as a backup) to generate a reply. If you talk to
              it, your voice recording is sent to Groq to be turned into text and is not kept, and
              spoken answers are made by Groq; some browsers use their own speech service instead
              (for example Google&apos;s in Chrome). I do not use your messages to train models. To
              learn what visitors need, the text of each question is kept for up to 35 days with
              your country only. Email addresses and phone numbers in it are removed, and it is not linked
              to your IP address or to you, so please do not type other personal details into the chat.
            </li>
            <li>
              <strong className="text-[#10243E] dark:text-white">Cookies.</strong> Essential cookies
              keep the site working (for example, your cookie choice and admin session). Analytics
              and marketing cookies are only set with your consent.
            </li>
          </ul>

          <h2 className={H2}>How data is stored</h2>
          <ul className={UL}>
            <li>
              Portfolio content (profile, projects, case studies) and visitor and client data
              (messages, bookings, newsletter addresses, analytics) are stored in a Postgres
              database hosted by Neon. Visitor and client data is never published.
            </li>
            <li>
              Uploaded media (project photos and videos, testimonial photos and videos, documents)
              is stored on Cloudinary.
            </li>
            <li>Admin access is protected by an HMAC-signed, httpOnly session cookie.</li>
          </ul>

          <h2 className={H2}>Third parties</h2>
          <p className={P}>
            Depending on how you contact me, your message may be delivered via one of these
            providers:
          </p>
          <ul className={UL}>
            <li>Resend (email delivery, when configured)</li>
            <li>Formspree or Web3Forms (form delivery fallbacks)</li>
            <li>Vercel (hosting and Analytics)</li>
            <li>Google Analytics, only if you accept analytics cookies</li>
            <li>Neon (database)</li>
            <li>Cloudinary (media storage)</li>
            <li>
              Google Translate, only if you choose a language other than English: the page text is
              sent to Google to be translated.
            </li>
            <li>Google Gemini through Vercel AI Gateway (AI assistant)</li>
            <li>Groq (AI assistant backup, voice to text, spoken answers and case-study generation)</li>
          </ul>
          <p className={P}>
            I do not sell personal data. I do not use your details for advertising. Data is shared
            only with the providers above, and only to deliver the service you requested.
          </p>

          <h2 className={H2}>Your rights</h2>
          <p className={P}>
            You can ask me at any time to see, correct or delete the personal data I hold about you.
            Email{' '}
            <a href="mailto:denuelinambao@gmail.com" className={A}>
              denuelinambao@gmail.com
            </a>{' '}
            with your request and I will respond within a reasonable time. You can also clear
            cookies in your browser and decline analytics in the cookie banner.
          </p>

          <h2 className={H2}>Children</h2>
          <p className={P}>
            This site is intended for professional enquiries. I do not knowingly collect data from
            children.
          </p>

          <h2 className={H2}>Changes</h2>
          <p className={P}>
            I may update this policy as the site changes. The date above shows the latest version.
            Significant changes will be noted here.
          </p>

          <h2 className={H2}>Contact</h2>
          <p className={P}>
            Emmanuel Inambao · Lusaka, Zambia ·{' '}
            <a href="mailto:denuelinambao@gmail.com" className={A}>
              denuelinambao@gmail.com
            </a>{' '}
            · +260 973 914 432
          </p>
        </div>

        <div className="mt-12 border-t border-[#D7D0C4] pt-6 dark:border-dark-800">
          <Link href="/" className={A}>
            ← Back to home
          </Link>
        </div>
      </div>
    </main>
  )
}
