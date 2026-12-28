// Routes protected by Vercel BotID. The browser script (in the root layout) attaches
// challenge headers to these requests, and each route checks them with isAutomatedRequest().
// A route listed here must call the check, and a route that calls the check must be listed.
export const BOT_PROTECTED_ROUTES = [
  { path: '/api/ai/chat', method: 'POST' },
  { path: '/api/ai/transcribe', method: 'POST' },
  { path: '/api/ai/project-quote', method: 'POST' },
  { path: '/api/auth/login', method: 'POST' },
]
