import OpenAI from 'openai'
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions'
import { AnalyzerError, BillAnalyzerProvider, RawBillData, SpecialistAnalysis } from './types'
import { cleanJsonText } from './parsers'
import { EXTRACTION_PROMPT, buildAnalysisPrompt } from './prompts'
import { readDocumentWithAI, completeTextWithAI } from '@/backend/shared/ai/document-ai'

/* ------------------------------------------------------------------ */
/*  Config                                                              */
/* ------------------------------------------------------------------ */

const DEFAULT_MODEL = 'gpt-5-mini'

function getModel(): string {
  return process.env.BILL_ANALYZER_OPENAI_MODEL ?? DEFAULT_MODEL
}

/* ------------------------------------------------------------------ */
/*  Factory & implementation (best-effort stub)                         */
/* ------------------------------------------------------------------ */

export function createOpenAIBillAnalyzer(): BillAnalyzerProvider {
  // Construct the SDK client lazily so that simply selecting this
  // provider does not require a live OPENAI_API_KEY.
  let client: OpenAI | null = null

  function getClient(): OpenAI {
    if (!client) {
      const apiKey = process.env.OPENAI_API_KEY
      if (!apiKey) {
        throw new AnalyzerError(
          'OPENAI_API_KEY environment variable is not set',
        )
      }
      client = new OpenAI({ apiKey })
    }
    return client
  }

  return {
    name: 'openai',

    async extract({ buffer, mimeType }) {
      if (!process.env.OPENAI_API_KEY) throw new AnalyzerError('OPENAI_API_KEY environment variable is not set')
      const text = await readDocumentWithAI({ buffer, mimeType, prompt: EXTRACTION_PROMPT })
      try {
        return JSON.parse(cleanJsonText(text)) as RawBillData
      } catch (err) {
        throw new AnalyzerError('Failed to parse OpenAI extraction response as JSON', err)
      }
    },

    async analyze({ raw, flags }) {
      if (!process.env.OPENAI_API_KEY) throw new AnalyzerError('OPENAI_API_KEY environment variable is not set')
      const text = await completeTextWithAI(buildAnalysisPrompt(raw, flags))
      try {
        return JSON.parse(cleanJsonText(text)) as SpecialistAnalysis
      } catch (err) {
        throw new AnalyzerError('Failed to parse OpenAI analysis response as JSON', err)
      }
    },

    async chat({ system, messages }) {
      const completion = await getClient().chat.completions.create({
        model: getModel(),
        stream: true,
        messages: [
          { role: 'system', content: system },
          ...messages.map((m): ChatCompletionMessageParam => ({ role: m.role, content: m.content })),
        ],
      })

      const encoder = new TextEncoder()
      return new ReadableStream<Uint8Array>({
        async start(controller) {
          try {
            for await (const chunk of completion) {
              const delta = chunk.choices[0]?.delta?.content
              if (delta) controller.enqueue(encoder.encode(delta))
            }
            controller.close()
          } catch (err) {
            controller.error(err)
          }
        },
      })
    },
  }
}
