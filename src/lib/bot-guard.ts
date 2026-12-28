import { checkBotId } from 'botid/server'

// True when Vercel BotID says the request comes from an automated script rather than a
// visitor's browser. Used on the AI, voice and login routes so bots cannot burn the AI
// allowance or guess passwords. The routes are listed in bot-routes.ts.
//
// BotID only works on Vercel, so local runs skip it. If the check itself fails, the request
// is let through (and logged): the routes keep their own rate limits and lockouts, and a
// BotID outage must not take the chat or the admin login down.
export async function isAutomatedRequest(): Promise<boolean> {
  if (!process.env.VERCEL) return false
  try {
    const verdict = await checkBotId()
    return verdict.isBot
  } catch (error) {
    console.warn('BotID check failed; allowing the request.', error instanceof Error ? error.message : error)
    return false
  }
}
