'use client'

import Script from 'next/script'
import { useEffect, useState } from 'react'
import { CONSENT_EVENT, GA_MEASUREMENT_ID, hasAnalyticsConsent } from '@/lib/analytics'

/**
 * Loads Google Analytics 4 only after the visitor accepts analytics cookies, so nothing is sent
 * to Google before consent. Page changes inside the site are counted by GA's enhanced measurement
 * (browser history changes), which is on by default in a new GA4 web stream.
 */
export default function GoogleAnalytics() {
  const [allowed, setAllowed] = useState(false)

  useEffect(() => {
    const update = () => setAllowed(hasAnalyticsConsent())
    update()
    window.addEventListener(CONSENT_EVENT, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(CONSENT_EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])

  // The owner's own admin visits are not counted.
  const onAdmin = typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')
  if (!GA_MEASUREMENT_ID || !allowed || onAdmin) return null

  const id = JSON.stringify(GA_MEASUREMENT_ID)
  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        strategy="afterInteractive"
      />
      <Script id="ga4-init" strategy="afterInteractive">
        {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
window.gtag = gtag;
gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
gtag('js', new Date());
gtag('config', ${id});`}
      </Script>
    </>
  )
}
