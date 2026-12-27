import { env } from '../config/env.js';

export class GeminiUnavailableError extends Error {
  constructor(message, cause = null) {
    super(message);
    this.name = 'GeminiUnavailableError';
    this.cause = cause;
  }
}

export function isGeminiConfigured() {
  return Boolean((process.env.GEMINI_API_KEY || env.geminiApiKey || '').trim());
}

/**
 * Minimal REST wrapper around Gemini generateContent with hard timeout and
 * optional structured JSON mode. Accepts fetchFn override for testing.
 */
export async function generateGeminiContent({
  systemInstruction,
  userPrompt,
  responseMimeType = 'text/plain',
  responseSchema = null,
  temperature = 0.2,
  maxOutputTokens = 160,
  timeoutMs = env.geminiTimeoutMs,
  modelOverride = null,
  fetchFn = globalThis.fetch,
}) {
  const apiKey = (process.env.GEMINI_API_KEY || env.geminiApiKey || '').trim();
  const model = (
    modelOverride ||
    process.env.GEMINI_MODEL ||
    env.geminiModel ||
    'gemini-3.5-flash-lite'
  ).trim();

  if (!apiKey) {
    throw new GeminiUnavailableError('Gemini API key is not configured.');
  }
  if (typeof fetchFn !== 'function') {
    throw new GeminiUnavailableError('HTTP fetch client is unavailable.');
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const body = {
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    generationConfig: {
      temperature,
      maxOutputTokens,
      responseMimeType,
    },
  };
  if (systemInstruction) {
    body.systemInstruction = { parts: [{ text: systemInstruction }] };
  }
  if (responseSchema) {
    body.generationConfig.responseSchema = responseSchema;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new GeminiUnavailableError(`Gemini API returned HTTP ${response.status}`);
    }

    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || '')
      .join('')
      .trim();

    if (!text) {
      throw new GeminiUnavailableError('Gemini API returned an empty response.');
    }
    return text;
  } catch (err) {
    if (err instanceof GeminiUnavailableError) throw err;
    if (err?.name === 'AbortError') {
      throw new GeminiUnavailableError('Gemini API request timed out.', err);
    }
    throw new GeminiUnavailableError('Gemini API request failed.', err);
  } finally {
    clearTimeout(timer);
  }
}

export async function generateGeminiJson(options) {
  const raw = await generateGeminiContent({
    ...options,
    responseMimeType: 'application/json',
  });
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new GeminiUnavailableError('Gemini API returned malformed JSON.', err);
  }
}
