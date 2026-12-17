import 'server-only'

export type GroqMessage = {
  role: 'system' | 'user' | 'assistant'
  content: string
}

type GroqRequestOptions = {
  messages: GroqMessage[]
  model?: string
  maxCompletionTokens?: number
  temperature?: number
  reasoningEffort?: 'low' | 'medium' | 'high'
  responseFormat?: { type: 'text' | 'json_object' }
  timeoutMs?: number
}

export type GroqResult =
  | { ok: true; text: string; model: string; usage?: { promptTokens?: number; completionTokens?: number } }
  | { ok: false; reason: 'not_configured' | 'provider_error' | 'empty_response'; status?: number; detail?: string }

const DEFAULT_MODEL = 'openai/gpt-oss-20b'

// Free-tier limits are per minute; when Groq says to retry within a few seconds, wait once and retry.
async function requestWithRetry(options: GroqRequestOptions, model: string): Promise<GroqResult> {
  const result = await requestCompletion(options, model)
  if (result.ok || result.status !== 429) return result
  const seconds = Number(result.detail?.match(/try again in ([\d.]+)s/)?.[1])
  if (!Number.isFinite(seconds) || seconds > 8) return result
  await new Promise(resolve => setTimeout(resolve, Math.ceil(seconds * 1000) + 250))
  return requestCompletion(options, model)
}

// Groq's per-minute token limits apply to each model separately, so when the main model is out of
// tokens for this minute, a second model can still answer. Override with GROQ_FALLBACK_MODELS
// (comma-separated); set it to an empty value to turn the fallback off.
function fallbackModels(primary: string): string[] {
  const configured = process.env.GROQ_FALLBACK_MODELS
  const list = configured === undefined ? ['openai/gpt-oss-120b'] : configured.split(',')
  return list.map(model => model.trim()).filter(model => model && model !== primary)
}

function isTokenRateLimit(result: GroqResult) {
  return !result.ok && result.status === 429
}

export async function createGroqCompletion(options: GroqRequestOptions): Promise<GroqResult> {
  let model = options.model || process.env.GROQ_MODEL || DEFAULT_MODEL
  let result = await requestWithRetry(options, model)

  // Groq retires models; a stale GROQ_MODEL/GROQ_CHAT_MODEL env var must not take the assistant down.
  if (!result.ok && result.status === 404 && model !== DEFAULT_MODEL && result.detail?.includes('model_not_found')) {
    console.warn(`Groq model "${model}" is unavailable; falling back to ${DEFAULT_MODEL}. Update the model env var in Vercel.`)
    model = DEFAULT_MODEL
    result = await requestWithRetry(options, model)
  }

  for (const fallback of isTokenRateLimit(result) ? fallbackModels(model) : []) {
    console.warn(`Groq model "${model}" hit its per-minute limit; trying ${fallback}.`)
    result = await requestCompletion(options, fallback)
    if (!isTokenRateLimit(result)) break
  }
  return result
}

async function requestCompletion(options: GroqRequestOptions, model: string): Promise<GroqResult> {
  const apiKey = process.env.GROQ_API_KEY?.trim()
  if (!apiKey) {
    return { ok: false, reason: 'not_configured' }
  }

  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: options.messages,
        max_completion_tokens: options.maxCompletionTokens ?? 900,
        temperature: options.temperature ?? 0.25,
        ...(model.startsWith('openai/gpt-oss-') ? { reasoning_effort: options.reasoningEffort ?? 'low' } : {}),
        // GPT-OSS supports reasoning_effort but rejects reasoning_format.
        // JSON Object Mode is enough to keep the case-study response parseable.
        response_format: options.responseFormat ?? { type: 'text' },
      }),
      signal: AbortSignal.timeout(options.timeoutMs ?? 20_000),
    })

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 800)
      return {
        ok: false,
        reason: 'provider_error',
        status: response.status,
        detail,
      }
    }

    const payload = await response.json()
    const text = payload?.choices?.[0]?.message?.content

    if (typeof text !== 'string' || !text.trim()) {
      return { ok: false, reason: 'empty_response' }
    }

    return {
      ok: true,
      text: text.trim(),
      model,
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
