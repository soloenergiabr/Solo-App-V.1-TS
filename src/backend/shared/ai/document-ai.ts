import OpenAI from 'openai'
import { GoogleGenerativeAI } from '@google/generative-ai'

/**
 * Reads a document (PDF or image) with a vision model and returns the model's text.
 * Uses OpenAI when OPENAI_API_KEY is set (default), Gemini otherwise.
 */
export async function readDocumentWithAI(params: {
    buffer: Buffer
    mimeType: string
    prompt: string
    filename?: string
}): Promise<string> {
    const { buffer, mimeType, prompt } = params
    const base64 = buffer.toString('base64')

    if (process.env.OPENAI_API_KEY) {
        const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
        const filePart = mimeType === 'application/pdf'
            ? { type: 'input_file' as const, filename: params.filename ?? 'fatura.pdf', file_data: `data:application/pdf;base64,${base64}` }
            : { type: 'input_image' as const, image_url: `data:${mimeType};base64,${base64}`, detail: 'high' as const }
        const response = await client.responses.create({
            // Reading scanned bills needs a stronger vision model than the text-only default.
            model: process.env.DOCUMENT_AI_OPENAI_MODEL ?? 'gpt-5.4',
            input: [{ role: 'user', content: [filePart, { type: 'input_text', text: prompt }] }],
        })
        return response.output_text
    }

    const geminiKey = process.env.GEMINI_API_KEY
    if (!geminiKey) throw new Error('Nenhuma chave de IA configurada (OPENAI_API_KEY ou GEMINI_API_KEY).')
    const model = new GoogleGenerativeAI(geminiKey).getGenerativeModel({ model: 'gemini-2.5-flash' })
    const result = await model.generateContent([prompt, { inlineData: { data: base64, mimeType } }])
    return result.response.text()
}

/** Text-only completion with the same provider choice. */
export async function completeTextWithAI(prompt: string): Promise<string> {
    if (process.env.OPENAI_API_KEY) {
        const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
        const response = await client.responses.create({ model: getOpenAIModel(), input: prompt })
        return response.output_text
    }
    const geminiKey = process.env.GEMINI_API_KEY
    if (!geminiKey) throw new Error('Nenhuma chave de IA configurada (OPENAI_API_KEY ou GEMINI_API_KEY).')
    const model = new GoogleGenerativeAI(geminiKey).getGenerativeModel({ model: 'gemini-2.5-flash' })
    return (await model.generateContent(prompt)).response.text()
}

export function getOpenAIModel(): string {
    return process.env.BILL_ANALYZER_OPENAI_MODEL ?? 'gpt-5-mini'
}

export function hasDocumentAI(): boolean {
    return Boolean(process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY)
}
