/**
 * Custom vocabulary: names and jargon the user lists are given to Whisper as a
 * "previous text" prompt (<|startofprev|> … <|startoftranscript|>), the way
 * Whisper's own `initial_prompt` works. It nudges spelling towards those words
 * without forcing them. Transformers.js has no prompt option, so we build the
 * decoder's starting tokens ourselves.
 */

/** "Hushscribe, ONNX\nAna Lopez" → ["Hushscribe", "ONNX", "Ana Lopez"] (deduplicated, in order). */
export function parseVocabulary(text: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of text.split(/[\n,;]+/)) {
    const w = raw.trim().replace(/\s+/g, ' ')
    if (w && !seen.has(w.toLowerCase())) {
      seen.add(w.toLowerCase())
      out.push(w)
    }
  }
  return out
}

/** Whisper reads prompts best as ordinary text that came just before. */
export const promptText = (words: string[]) => (words.length ? ` ${words.join(', ')}.` : '')

/** Whisper allows up to 223 prompt tokens; stay well under so long chunks keep room to decode. */
export const MAX_PROMPT_TOKENS = 120

interface WhisperIds {
  startOfPrev: number
  startOfTranscript: number
  language: number
  task: number
}

/** [<|startofprev|>, …prompt, <|startoftranscript|>, <|lang|>, <|task|>]; keeps the end of an over-long prompt. */
export function promptTokens(prompt: number[], ids: WhisperIds): number[] {
  return [ids.startOfPrev, ...prompt.slice(-MAX_PROMPT_TOKENS), ids.startOfTranscript, ids.language, ids.task]
}
