import Link from 'next/link'
import { ArrowRight, Briefcase, Download, Globe2, Plane, Wrench } from 'lucide-react'

// Home-page "Available for hire" block: what kind of work, where, and the
// next step. The full engagement page lives at /hire.
const options = [
  {
    icon: Briefcase,
    title: 'Full-time remote role',
    text: 'Embedded, IoT or full-stack engineering for a team anywhere. I work well with written requirements, code review and regular demos.',
  },
  {
    icon: Plane,
    title: 'Relocation',
    text: 'Open to relocating for the right engineering role. I would need visa sponsorship.',
  },
  {
    icon: Wrench,
    title: 'Freelance & contract',
    text: 'ESP32 devices, firmware, dashboards, web and mobile apps, delivered in milestones with code and documentation handed over.',
  },
]

const roles = ['Embedded Systems Engineer', 'IoT Engineer', 'Firmware Engineer', 'Full-Stack Developer']

export default function HireMe() {
  return (
    <section id="hire" className="bg-[#EEF2F6] py-20 dark:bg-dark-900/40 lg:py-24" aria-labelledby="hire-heading">
      <div className="section-container">
        <div className="rounded-sm border border-[#D3DCE6] bg-white/80 p-6 sm:p-10 dark:border-dark-800 dark:bg-dark-950/60">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:items-start">
            <div>
              <p className="inline-flex items-center gap-2 text-sm font-medium uppercase tracking-[0.2em] text-[#2B6A3A] dark:text-green-400">
                <span className="h-2 w-2 rounded-full bg-green-500" aria-hidden="true" /> Available for hire
              </p>
              <h2 id="hire-heading" className="section-heading mt-2">Open to remote roles, relocation and freelance work.</h2>
              <p className="section-subheading mt-4">
                I build connected products end to end: device firmware and electronics, the backend, and the web or mobile app.
              </p>
              <p className="mt-4 flex items-center gap-2 text-sm text-[#566273] dark:text-dark-400">
                <Globe2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                Lusaka, Zambia (UTC+2), which overlaps with working hours in Europe and the Middle East.
              </p>

              <ul className="mt-6 flex flex-wrap gap-2" aria-label="Roles I am looking for">
                {roles.map((role) => (
                  <li key={role} className="rounded-full border border-[#D3DCE6] px-3 py-1 text-xs font-semibold text-[#39495A] dark:border-dark-700 dark:text-dark-200">
                    {role}
                  </li>
                ))}
              </ul>

              <div className="mt-8 flex flex-wrap gap-3">
                <a href="/cv/emmanuel-inambao-cv.pdf" download className="btn-primary">
                  <Download className="h-4 w-4" aria-hidden="true" /> Download CV
                </a>
                <Link href="/hire" className="btn-secondary">
                  Discuss a role <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link href="/start-project" className="btn-secondary">
                  Start a freelance project
                </Link>
              </div>
            </div>

            <ul className="grid gap-4">
              {options.map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex items-start gap-4 rounded-sm border border-[#DDD7CC] p-5 dark:border-dark-800">
                  <span className="shrink-0 rounded-sm bg-[#E9EEF3] p-2.5 text-[#1F4E79] dark:bg-primary-500/10 dark:text-primary-300">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="font-semibold text-[#10243E] dark:text-white">{title}</h3>
                    <p className="mt-1 text-sm leading-6 text-[#667384] dark:text-dark-400">{text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}
