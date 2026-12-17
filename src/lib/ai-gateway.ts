import 'server-only'

import type { GroqMessage, GroqResult } from '@/lib/groq'

// Vercel AI Gateway, OpenAI-compatible chat completions.
// https://vercel.com/docs/ai-gateway/sdks-and-apis/openai-chat-completions
const GATEWAY_URL = 'https://ai-gateway.vercel.sh/v1/chat/completions'

// Tried in order; each model has its own free-tier rate limit. All are on AI Gateway's free tier
// (checked 17 Dec 2026; Claude Haiku is not), and with reasoning off each gave a complete
// ~100-word answer within the token allowance. In a 12-conversation client test the Gemini models
// kept to the assistant's rules; gpt-oss-120b, the last resort, invented details more often.
// Override with AI_GATEWAY_MODEL (comma-separated); set it to "off" to use Groq only.
const DEFAULT_GATEWAY_MODELS = ['google/gemini-2.5-flash', 'google/gemini-2.5-flash-lite', 'openai/gpt-oss-120b']

export function gatewayModels(): string[] {
  const configured = process.env.AI_GATEWAY_MODEL?.trim()
  if (configured === 'off') return []
  const list = configured ? configured.split(',').map(model => model.trim()).filter(Boolean) : []
  return list.length > 0 ? list : DEFAULT_GATEWAY_MODELS
}

/**
 * On Vercel, each function invocation receives the project's OIDC token in the
 * x-vercel-oidc-token header; AI Gateway accepts it in place of an API key. An explicit
 * AI_GATEWAY_API_KEY takes priority. Locally, `vercel env pull` provides VERCEL_OIDC_TOKEN.
 */
export function gatewayCredential(oidcHeader?: string | null): string {
  return (
    process.env.AI_GATEWAY_API_KEY?.trim() ||
    oidcHeader?.trim() ||
    process.env.VERCEL_OIDC_TOKEN?.trim() ||
    ''
  )
}

export async function createGatewayCompletion(options: {
  messages: GroqMessage[]
  credential: string
  maxTokens?: number
  timeoutMs?: number
}): Promise<GroqResult> {
  const models = gatewayModels()
  if (models.length === 0 || !options.credential) return { ok: false, reason: 'not_configured' }

  let result: GroqResult = { ok: false, reason: 'not_configured' }
  for (const model of models) {
    result = await requestModel(model, options)
    // A bad credential fails every model; anything else (no access, busy, provider down) may
    // succeed on the next one.
    if (result.ok || result.status === 401) return result
  }
  return result
}

async function requestModel(
  model: string,
  options: { messages: GroqMessage[]; credential: string; maxTokens?: number; timeoutMs?: number }
): Promise<GroqResult> {
  try {
    const response = await fetch(GATEWAY_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.credential}`,
        'Content-Type': 'application/json',
      },
      // No temperature: some models reject it. Reasoning off: otherwise hidden reasoning used most
      // of the allowance and cut answers short (gpt-oss-120b) or cost 4x the tokens (Gemini).
      body: JSON.stringify({
        model,
        messages: options.messages,
        max_tokens: options.maxTokens ?? 650,
        reasoning: { enabled: false },
      }),
      signal: AbortSignal.timeout(options.timeoutMs ?? 20_000),
    })

    if (!response.ok) {
      return {
        ok: false,
        reason: 'provider_error',
        status: response.status,
        detail: (await response.text()).slice(0, 800),
      }
    }

    const payload = await response.json()
    const text = payload?.choices?.[0]?.message?.content
    if (typeof text !== 'string' || !text.trim()) return { ok: false, reason: 'empty_response' }

    return {
      ok: true,
      text: text.trim(),
      model: typeof payload?.model === 'string' ? payload.model : model,
      usage: {
        promptTokens: payload?.usage?.prompt_tokens,
        completionTokens: payload?.usage?.completion_tokens,
      },
    }
  } catch (error) {
    return {
      ok: false,
      reason: 'provider_error',
      detail: error instanceof Error ? error.message : String(error),
    }
  }
}
