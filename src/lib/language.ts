import { Tensor, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'

/**
 * Transformers.js has no Whisper language detection: with no language set it
 * silently assumes English. Do what Whisper does: run one decoder step after
 * <|startoftranscript|> and pick the most likely language token.
 */
export async function detectLanguage(
  asr: AutomaticSpeechRecognitionPipeline,
  audio: Float32Array,
): Promise<string | null> {
  const config = asr.model.generation_config as unknown as {
    decoder_start_token_id: number
    lang_to_id?: Record<string, number>
    is_multilingual?: boolean
  }
  const langToId = config.lang_to_id
  if (!langToId || config.is_multilingual === false) return null

  const { input_features } = await (asr.processor as unknown as (a: Float32Array) => Promise<{ input_features: Tensor }>)(audio)
  const decoder_input_ids = new Tensor('int64', BigInt64Array.from([BigInt(config.decoder_start_token_id)]), [1, 1])
  const out = (await (asr.model as unknown as (x: object) => Promise<{ logits: Tensor }>)({ input_features, decoder_input_ids }))
  const raw = out.logits.data as ArrayLike<number>
  const logits = raw instanceof Uint16Array ? Array.from(raw, halfToFloat) : raw
  // logits: [1, 1, vocab]; the last position is the only one here.
  const vocab = out.logits.dims.at(-1)!
  const base = logits.length - vocab

  let best: string | null = null
  let bestScore = -Infinity
  for (const [token, id] of Object.entries(langToId)) {
    const score = Number(logits[base + id])
    if (score > bestScore) {
      bestScore = score
      best = token
    }
  }
  return best ? best.replace(/^<\|/, '').replace(/\|>$/, '') : null
}

/** IEEE 754 half-precision bits → number (for fp16 logits stored as Uint16). */
function halfToFloat(h: number): number {
  const sign = h & 0x8000 ? -1 : 1
  const exp = (h >> 10) & 0x1f
  const frac = h & 0x3ff
  if (exp === 0) return sign * 2 ** -14 * (frac / 1024)
  if (exp === 31) return frac ? NaN : sign * Infinity
  return sign * 2 ** (exp - 15) * (1 + frac / 1024)
}
