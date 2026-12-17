import 'server-only'

import type { GroqMessage, GroqResult } from '@/lib/groq'

// Vercel AI Gateway, OpenAI-compatible chat completions.
// https://vercel.com/docs/ai-gateway/sdks-and-apis/openai-chat-completions
const GATEWAY_URL = 'https://ai-gateway.vercel.sh/v1/chat/completions'

// Chosen for instruction-following and multilingual answers at low cost. Override with
// AI_GATEWAY_MODEL; set it to "off" to send every request to Groq instead.
const DEFAULT_GATEWAY_MODEL = 'anthropic/claude-haiku-5.5'

export function gatewayModel(): string | null {
  const configured = process.env.AI_GATEWAY_MODEL?.trim()
  if (configured === 'off') return null
  return configured || DEFAULT_GATEWAY_MODEL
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
  const model = gatewayModel()
  if (!model || !options.credential) return { ok: false, reason: 'not_configured' }

  try {
    const response = await fetch(GATEWAY_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.credential}`,
        'Content-Type': 'application/json',
      },
      // Only parameters every candidate model supports: some (e.g. Claude Haiku 5.5) reject temperature.
      body: JSON.stringify({
        model,
        messages: options.messages,
        max_tokens: options.maxTokens ?? 650,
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
