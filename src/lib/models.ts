import type { Device, ModelTier } from './types'

export interface ModelChoice {
  tier: ModelTier
  label: string
  /** Whisper times words itself; Moonshine returns text only, English only. */
  family: 'whisper' | 'moonshine'
  repo: string
  device: Device
  dtype: Record<string, string>
  /** Approximate download in MB for this device + dtype. */
  sizeMb: number
}

export interface DeviceInfo {
  webgpu: boolean
  shaderF16: boolean
  memoryGb: number | null
}

export async function detectDevice(): Promise<DeviceInfo> {
  const memoryGb = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<GPUAdapterLike | null> } }).gpu
  if (!gpu) return { webgpu: false, shaderF16: false, memoryGb }
  try {
    const adapter = await gpu.requestAdapter()
    if (!adapter) return { webgpu: false, shaderF16: false, memoryGb }
    return { webgpu: true, shaderF16: adapter.features.has('shader-f16'), memoryGb }
  } catch {
    return { webgpu: false, shaderF16: false, memoryGb }
  }
}

interface GPUAdapterLike {
  features: { has(name: string): boolean }
}

/**
 * File sizes (MB) from the onnx-community repos on Hugging Face. The
 * `_timestamped` exports also output cross-attention, which word timestamps need.
 */
export function modelFor(tier: ModelTier, info: DeviceInfo): ModelChoice {
  const gpu = info.webgpu
  switch (tier) {
    case 'instant':
      return gpu
        ? { tier, family: 'moonshine', label: 'Instant (Moonshine base, English)', repo: 'onnx-community/moonshine-base-ONNX', device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' }, sizeMb: 154 }
        : { tier, family: 'moonshine', label: 'Instant (Moonshine base, English)', repo: 'onnx-community/moonshine-base-ONNX', device: 'wasm', dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' }, sizeMb: 63 }
    case 'fast':
      return gpu
        ? { tier, family: 'whisper', label: 'Fast (Whisper base)', repo: 'onnx-community/whisper-base_timestamped', device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' }, sizeMb: 206 }
        : { tier, family: 'whisper', label: 'Fast (Whisper base)', repo: 'onnx-community/whisper-base_timestamped', device: 'wasm', dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' }, sizeMb: 77 }
    case 'balanced':
      return gpu
        ? { tier, family: 'whisper', label: 'Balanced (Whisper small)', repo: 'onnx-community/whisper-small_timestamped', device: 'webgpu', dtype: { encoder_model: 'q4', decoder_model_merged: 'q4' }, sizeMb: 299 }
        : { tier, family: 'whisper', label: 'Balanced (Whisper small)', repo: 'onnx-community/whisper-small_timestamped', device: 'wasm', dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' }, sizeMb: 249 }
    case 'best':
      if (gpu && info.shaderF16)
        return { tier, family: 'whisper', label: 'Best (Whisper large-v3 turbo)', repo: 'onnx-community/whisper-large-v3-turbo_timestamped', device: 'webgpu', dtype: { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' }, sizeMb: 564 }
      if (gpu)
        return { tier, family: 'whisper', label: 'Best (Whisper large-v3 turbo)', repo: 'onnx-community/whisper-large-v3-turbo_timestamped', device: 'webgpu', dtype: { encoder_model: 'q4', decoder_model_merged: 'q4' }, sizeMb: 759 }
      return { tier, family: 'whisper', label: 'Best (Whisper large-v3 turbo)', repo: 'onnx-community/whisper-large-v3-turbo_timestamped', device: 'wasm', dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' }, sizeMb: 1085 }
  }
}

/** Whether the Instant model (Moonshine, English only) can do this job. */
export const instantCan = (task: 'transcribe' | 'translate', language: string) => task === 'transcribe' && language === 'en'

/**
 * Model for a job. large-v3-turbo was fine-tuned without translation data
 * and translates poorly, so English translations use Whisper small instead.
 * Moonshine knows only English and can't detect a language, so anything
 * else falls back to Whisper base.
 */
export function modelForTask(tier: ModelTier, info: DeviceInfo, task: 'transcribe' | 'translate' = 'transcribe', language = 'en'): ModelChoice {
  if (tier === 'instant' && !instantCan(task, language)) return modelFor('fast', info)
  return modelFor(task === 'translate' && tier === 'best' ? 'balanced' : tier, info)
}

/** §5 auto-pick: WebGPU + ≥8 GB → best, WebGPU → balanced, otherwise fast. */
export function defaultTier(info: DeviceInfo): ModelTier {
  if (!info.webgpu) return 'fast'
  // deviceMemory is Chromium-only and capped at 8; treat unknown as capable.
  if (info.memoryGb === null || info.memoryGb >= 8) return 'best'
  return 'balanced'
}

export const LANGUAGES: [code: string, name: string][] = [
  ['auto', 'Detect automatically'],
  ['en', 'English'],
  ['hi', 'Hindi'],
  ['te', 'Telugu'],
  ['ta', 'Tamil'],
  ['bn', 'Bengali'],
  ['mr', 'Marathi'],
  ['ur', 'Urdu'],
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['de', 'German'],
  ['it', 'Italian'],
  ['pt', 'Portuguese'],
  ['nl', 'Dutch'],
  ['ru', 'Russian'],
  ['uk', 'Ukrainian'],
  ['pl', 'Polish'],
  ['tr', 'Turkish'],
  ['ar', 'Arabic'],
  ['zh', 'Chinese'],
  ['ja', 'Japanese'],
  ['ko', 'Korean'],
  ['id', 'Indonesian'],
  ['vi', 'Vietnamese'],
]
