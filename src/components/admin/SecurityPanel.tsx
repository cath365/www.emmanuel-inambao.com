'use client'

import { useCallback, useEffect, useState } from 'react'
import { ShieldCheck, ShieldAlert, Smartphone, Copy, Check, Loader2, Bell } from 'lucide-react'

interface Status { enabled: boolean; enabledAt: string | null; resetActive: boolean }

const groupKey = (secret: string) => secret.replace(/(.{4})/g, '$1 ').trim()

export default function SecurityPanel() {
  const [status, setStatus] = useState<Status | null>(null)
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null)
  const [copied, setCopied] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/2fa', { cache: 'no-store', credentials: 'include' })
      const data = await res.json()
      if (res.ok) setStatus(data)
      else setMessage({ type: 'error', text: data.error || 'Could not load security settings.' })
    } catch {
      setMessage({ type: 'error', text: 'Could not load security settings.' })
    }
  }, [])

  useEffect(() => { load() }, [load])

  const post = async (body: Record<string, string>) => {
    setBusy(true)
    setMessage(null)
    try {
      const res = await fetch('/api/auth/2fa', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      return { ok: res.ok, data }
    } catch {
      return { ok: false, data: { error: 'Network error. Please try again.' } }
    } finally {
      setBusy(false)
    }
  }

  const start = async () => {
    const { ok, data } = await post({ action: 'start' })
    if (ok) { setSetup(data); setCode('') } else setMessage({ type: 'error', text: data.error })
  }

  const confirm = async () => {
    const { ok, data } = await post({ action: 'confirm', code: code.replace(/\s/g, '') })
    if (ok) {
      setSetup(null); setCode('')
      setMessage({ type: 'ok', text: 'Two-factor login is ON. Next time you sign in, enter the code from your app after your password.' })
      load()
    } else setMessage({ type: 'error', text: data.error })
  }

  const disable = async () => {
    const { ok, data } = await post({ action: 'disable', code: code.replace(/\s/g, '') })
    if (ok) {
      setCode('')
      setMessage({ type: 'ok', text: 'Two-factor login is OFF.' })
      load()
    } else setMessage({ type: 'error', text: data.error })
  }

  const copy = async () => {
    if (!setup) return
    await navigator.clipboard.writeText(setup.secret).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const codeInput = (
    <input
      value={code}
      onChange={(e) => setCode(e.target.value.replace(/[^\d\s]/g, '').slice(0, 7))}
      inputMode="numeric"
      autoComplete="one-time-code"
      placeholder="000000"
      aria-label="6-digit code"
      className="w-40 rounded-lg border border-dark-700 bg-dark-950 px-4 py-2.5 text-center font-mono text-lg tracking-[0.3em] text-white outline-none focus:border-primary-500"
    />
  )

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white">Security</h2>
        <p className="mt-1 text-sm text-dark-400">Protect the admin with a code from your phone, and get alerted on every login.</p>
      </div>

      {message && (
        <div role="status" className={`rounded-lg border px-4 py-3 text-sm ${message.type === 'ok' ? 'border-green-500/30 bg-green-500/10 text-green-300' : 'border-red-500/30 bg-red-500/10 text-red-300'}`}>
          {message.text}
        </div>
      )}

      <section className="rounded-2xl border border-dark-700 bg-dark-900/60 p-6">
        <div className="flex items-start gap-4">
          {status?.enabled ? <ShieldCheck className="h-8 w-8 flex-none text-green-400" /> : <ShieldAlert className="h-8 w-8 flex-none text-amber-400" />}
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-semibold text-white">Two-factor login (authenticator app)</h3>
            {!status ? (
              <p className="mt-2 flex items-center gap-2 text-sm text-dark-400"><Loader2 className="h-4 w-4 animate-spin" /> Checking…</p>
            ) : status.enabled ? (
              <>
                <p className="mt-1 text-sm text-green-300">ON{status.enabledAt ? ` since ${new Date(status.enabledAt).toLocaleDateString()}` : ''}. Every login needs your password and the 6-digit code from your phone.</p>
                {status.resetActive && (
                  <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-300">
                    ADMIN_2FA_RESET is set in Vercel, so codes are not being checked. Turn 2FA off here, set it up again, then delete ADMIN_2FA_RESET and redeploy.
                  </p>
                )}
                <div className="mt-5 border-t border-dark-700 pt-5">
                  <p className="text-sm text-dark-300">Changing phones? Turn it off with a current code, then set it up again on the new phone.</p>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    {codeInput}
                    <button onClick={disable} disabled={busy || (!status.resetActive && code.replace(/\s/g, '').length !== 6)} className="rounded-lg border border-red-500/40 px-4 py-2.5 text-sm font-medium text-red-300 hover:bg-red-500/10 disabled:opacity-50">
                      Turn off two-factor login
                    </button>
                  </div>
                </div>
              </>
            ) : setup ? (
              <ol className="mt-4 space-y-5 text-sm text-dark-200">
                <li>
                  <p className="font-medium text-white">1. Install an authenticator app on your phone</p>
                  <p className="mt-1 text-dark-400">Google Authenticator or Microsoft Authenticator (free on Play Store / App Store).</p>
                </li>
                <li>
                  <p className="font-medium text-white">2. Add this account</p>
                  <p className="mt-1 text-dark-400">In the app tap <strong>+</strong> → <strong>Enter a setup key</strong>. Account name: <em>Portfolio admin</em>. Key:</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <code className="select-all rounded-lg border border-dark-700 bg-dark-950 px-3 py-2 font-mono text-base tracking-wider text-primary-300">{groupKey(setup.secret)}</code>
                    <button onClick={copy} className="inline-flex items-center gap-1 rounded-lg border border-dark-700 px-3 py-2 text-xs text-dark-300 hover:text-white">
                      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <p className="mt-2 text-dark-400">Choose <strong>Time based</strong> if asked. On the phone itself you can instead tap:{' '}
                    <a href={setup.uri} className="inline-flex items-center gap-1 text-primary-400 underline"><Smartphone className="h-4 w-4" /> Open in authenticator app</a>
                  </p>
                  <p className="mt-2 text-xs text-amber-300">Keep this key private. Do not screenshot it into chats or email.</p>
                </li>
                <li>
                  <p className="font-medium text-white">3. Enter the 6-digit code the app shows</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    {codeInput}
                    <button onClick={confirm} disabled={busy || code.replace(/\s/g, '').length !== 6} className="btn-primary disabled:opacity-50">
                      {busy ? 'Checking…' : 'Turn on two-factor login'}
                    </button>
                    <button onClick={() => { setSetup(null); setCode('') }} className="text-sm text-dark-400 hover:text-white">Cancel</button>
                  </div>
                </li>
              </ol>
            ) : (
              <>
                <p className="mt-1 text-sm text-amber-300">OFF. Anyone with your password can open the admin.</p>
                <button onClick={start} disabled={busy} className="btn-primary mt-4 disabled:opacity-50">
                  {busy ? 'Preparing…' : 'Set up two-factor login'}
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-dark-700 bg-dark-900/60 p-6">
        <div className="flex items-start gap-4">
          <Bell className="h-8 w-8 flex-none text-primary-400" />
          <div>
            <h3 className="text-lg font-semibold text-white">Login alerts</h3>
            <p className="mt-1 text-sm text-dark-300">
              Every successful admin login sends a Telegram message with the time, device and approximate location.
              Five wrong attempts lock that address out for 15 minutes and also alert you. If you ever get a login alert that was not you,
              change <code className="text-primary-300">ADMIN_PASSWORD</code> and <code className="text-primary-300">SESSION_SECRET</code> in Vercel and redeploy.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-dark-700 bg-dark-900/60 p-6 text-sm text-dark-300">
        <h3 className="text-lg font-semibold text-white">Lost your phone?</h3>
        <p className="mt-1">
          In Vercel → Settings → Environment Variables add <code className="text-primary-300">ADMIN_2FA_RESET</code> = <code className="text-primary-300">true</code> and redeploy.
          You can then log in with just your password, turn 2FA off here and set it up on the new phone. Delete ADMIN_2FA_RESET afterwards.
        </p>
      </section>
    </div>
  )
}
