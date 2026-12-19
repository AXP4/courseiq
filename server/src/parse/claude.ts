import { createHash } from 'node:crypto'
import Anthropic from '@anthropic-ai/sdk'
import { ApiError } from '../errors.ts'
import { PROMPT } from './prompt.ts'

export const MODEL = 'claude-haiku-5-5'
const EFFORT = 'high'
// Changes by itself whenever the prompt does, so old cached answers stop being used
export const PROMPT_VERSION = createHash('sha256').update(`${EFFORT}\n${PROMPT}`).digest('hex').slice(0, 12)
const TIMEOUT_MS = 170_000 // Azure App Service cuts requests off at 230 s

export type Reading = { raw: string; stopReason: string | null; inputTokens: number; outputTokens: number; cacheReadTokens: number; costUsd: number }
export type ReadOutline = (pdf: Buffer) => Promise<Reading>

/** charged: the call may have cost money even though it failed */
export class AiError extends ApiError {
  charged: boolean
  constructor(code: string, message: string, charged: boolean, retryAfterSeconds?: number) {
    super(code === 'AI_BUSY' ? 503 : 502, code, message, retryAfterSeconds)
    this.charged = charged
  }
}

function costOf(usage: Anthropic.Usage) {
  const read = usage.cache_read_input_tokens ?? 0
  const write = usage.cache_creation_input_tokens ?? 0
  // US$ per million tokens; Haiku 5.5 costs more above 100K prompt tokens
  const [input, output] = usage.input_tokens + read + write > 100_000 ? [0.5, 2.5] : [0.1, 0.5]
  return (usage.input_tokens * input + write * input * 1.25 + read * input * 0.1 + usage.output_tokens * output) / 1e6
}

function explain(error: unknown): AiError {
  console.error('Claude call failed:', error)
  const api = error instanceof Anthropic.APIError ? error : undefined
  if (api?.status === 429 || api?.status === 529) {
    const wait = Number(api.headers?.get('retry-after'))
    return new AiError('AI_BUSY', 'The AI is busy right now.', false, wait > 0 ? Math.ceil(wait) : 30)
  }
  // With a status, Anthropic refused the request and didn't bill it. Without one (timeout, lost connection) we can't know.
  return new AiError('AI_UNAVAILABLE', "The AI couldn't be reached. Please try again.", api?.status === undefined)
}

export function createOutlineReader(apiKey: string): ReadOutline {
  const client = new Anthropic({ apiKey, maxRetries: 2 })
  return async pdf => {
    try {
      const message = await client.messages.stream({
        model: MODEL,
        max_tokens: 32000,
        output_config: { effort: EFFORT },
        system: [{ type: 'text', text: PROMPT, cache_control: { type: 'ephemeral' } }],
        messages: [{
          role: 'user',
          content: [
            { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdf.toString('base64') } },
            { type: 'text', text: 'Extract this course outline.' },
          ],
        }],
      }, { signal: AbortSignal.timeout(TIMEOUT_MS) }).finalMessage()
      const { usage } = message
      return {
        raw: message.content.map(block => block.type === 'text' ? block.text : '').join(''),
        stopReason: message.stop_reason,
        inputTokens: usage.input_tokens + (usage.cache_creation_input_tokens ?? 0),
        outputTokens: usage.output_tokens,
        cacheReadTokens: usage.cache_read_input_tokens ?? 0,
        costUsd: costOf(usage),
      }
    } catch (error) {
      throw explain(error)
    }
  }
}
