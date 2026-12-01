import type { Segment, Word } from './types'
import { makeSegment } from './words'

/*
 * Speaker diarization in the style of pyannote 3: a small segmentation model
 * finds up to 3 local speakers in each 10 s window, a speaker-embedding model
 * describes each local speaker's voice, and clustering links local speakers
 * across windows into global ones. Then every word gets the speaker who was
 * most active while it was spoken.
 */

export const SR = 16000
/** pyannote/segmentation-3.0 geometry: 10 s windows, one frame per 270 samples. */
export const WINDOW = 10 * SR
export const STEP = 5 * SR
export const FRAME_STEP = 270
export const FRAME_SIZE = 990
export const FRAME_SEC = FRAME_STEP / SR

/** Powerset classes of the segmentation model → active local speakers. */
const POWERSET: number[][] = [[], [0], [1], [2], [0, 1], [0, 2], [1, 2]]

/** Window start offsets (samples) covering the whole file. */
export function windowStarts(total: number): number[] {
  const starts: number[] = []
  for (let s = 0; ; s += STEP) {
    starts.push(s)
    if (s + WINDOW >= total) break
  }
  return starts
}

/** Frames of a 10 s window. */
export const framesPerWindow = (logitsLength: number) => logitsLength / POWERSET.length

/**
 * Per-frame activity (0/1) of the 3 local speakers in one window, from the
 * model's powerset logits [frames × 7].
 */
export function decodeWindow(logits: Float32Array | number[], frames: number): Uint8Array[] {
  const act = [new Uint8Array(frames), new Uint8Array(frames), new Uint8Array(frames)]
  for (let f = 0; f < frames; f++) {
    let best = 0
    for (let c = 1; c < POWERSET.length; c++) if (logits[f * 7 + c] > logits[f * 7 + best]) best = c
    for (const s of POWERSET[best]) act[s][f] = 1
  }
  return act
}

export interface LocalSpeaker {
  window: number
  local: number
  /** Frame ranges [from, to) inside the window used for the voice embedding. */
  frames: [number, number][]
  /** Seconds of speech used. */
  seconds: number
}

/**
 * Local speakers worth an embedding: at least `minSeconds` of speech. Uses
 * only the frames where they speak alone when there are enough of those,
 * since overlapping speech blurs the voice print.
 */
export function localSpeakers(window: number, act: Uint8Array[], minSeconds = 0.5): LocalSpeaker[] {
  const out: LocalSpeaker[] = []
  const frames = act[0].length
  for (let s = 0; s < act.length; s++) {
    const alone = (f: number) => act[s][f] === 1 && act.every((a, o) => o === s || a[f] === 0)
    const any = (f: number) => act[s][f] === 1
    for (const pick of [alone, any]) {
      const ranges: [number, number][] = []
      let n = 0
      for (let f = 0; f < frames; f++) {
        if (!pick(f)) continue
        n++
        const last = ranges[ranges.length - 1]
        if (last && last[1] === f) last[1] = f + 1
        else ranges.push([f, f + 1])
      }
      if (n * FRAME_SEC >= minSeconds) {
        out.push({ window, local: s, frames: ranges, seconds: n * FRAME_SEC })
        break
      }
    }
  }
  return out
}

/** The audio a local speaker's frames cover, joined end to end. */
export function speakerAudio(audio: Float32Array, windowStart: number, ls: LocalSpeaker): Float32Array {
  const parts: Float32Array[] = []
  let len = 0
  for (const [a, b] of ls.frames) {
    const from = windowStart + a * FRAME_STEP
    const to = Math.min(audio.length, windowStart + b * FRAME_STEP + (FRAME_SIZE - FRAME_STEP))
    if (to <= from) continue
    parts.push(audio.subarray(from, to))
    len += to - from
  }
  const out = new Float32Array(len)
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

export function normalize(v: Float32Array): Float32Array {
  let n = 0
  for (const x of v) n += x * x
  n = Math.sqrt(n) || 1
  return v.map((x) => x / n)
}

const dot = (a: Float32Array, b: Float32Array) => {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s
}

export interface ClusterOptions {
  /** Stop merging when clusters are further apart than this (cosine distance). */
  threshold?: number
  /** Exact number of speakers, when the user knows it. */
  speakers?: number
  /** Weight of each item (seconds of speech), for the small-cluster cleanup. */
  weights?: number[]
  /** Clusters with less than this share of all speech join their nearest neighbour. */
  minShare?: number
}

/**
 * Average-linkage agglomerative clustering on cosine distance of unit
 * vectors. Items from the same group (window) can never share a cluster:
 * two voices heard at once in a window are different people.
 */
export function cluster(emb: Float32Array[], groups: number[], opts: ClusterOptions = {}): number[] {
  const n = emb.length
  if (n === 0) return []
  // Tuned on test interviews: one voice's prints average ~0.2 apart, similar
  // voices of different people ~0.45, different voices ~0.85.
  const threshold = opts.threshold ?? 0.4
  const target = opts.speakers ?? 0
  const weights = opts.weights ?? emb.map(() => 1)
  const D = Array.from({ length: n }, () => new Float64Array(n))
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const d = groups[i] === groups[j] ? Infinity : 1 - dot(emb[i], emb[j])
      D[i][j] = D[j][i] = d
    }
  const size = new Array(n).fill(1)
  const alive = new Array(n).fill(true)
  const parent = Array.from({ length: n }, (_, i) => i)
  const nn = new Int32Array(n)
  const nnD = new Float64Array(n)
  const scan = (i: number) => {
    nn[i] = -1
    nnD[i] = Infinity
    for (let j = 0; j < n; j++)
      if (j !== i && alive[j] && D[i][j] < nnD[i]) {
        nnD[i] = D[i][j]
        nn[i] = j
      }
  }
  for (let i = 0; i < n; i++) scan(i)

  let clusters = n
  while (clusters > 1) {
    let a = -1
    for (let i = 0; i < n; i++) if (alive[i] && (a < 0 || nnD[i] < nnD[a])) a = i
    const b = nn[a]
    const d = nnD[a]
    if (b < 0 || d === Infinity) break
    if (target ? clusters <= target : d > threshold) break
    // Merge b into a (Lance–Williams update for average linkage).
    for (let k = 0; k < n; k++) {
      if (!alive[k] || k === a || k === b) continue
      const v = D[a][k] === Infinity || D[b][k] === Infinity ? Infinity : (size[a] * D[a][k] + size[b] * D[b][k]) / (size[a] + size[b])
      D[a][k] = D[k][a] = v
    }
    size[a] += size[b]
    alive[b] = false
    parent[b] = a
    clusters--
    for (let k = 0; k < n; k++) if (alive[k] && (k === a || nn[k] === a || nn[k] === b)) scan(k)
    // A merge can also make a cluster closer to others than their old nearest.
    for (let k = 0; k < n; k++)
      if (alive[k] && k !== a && D[a][k] < nnD[k]) {
        nnD[k] = D[a][k]
        nn[k] = a
      }
  }

  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])))
  let labels = emb.map((_, i) => root(i))

  // Fold clusters with very little speech into the nearest big one; they are
  // usually noise, laughter or a voice print spoilt by overlap.
  const minShare = opts.minShare ?? (target ? 0 : 0.05)
  if (minShare > 0) {
    const total = weights.reduce((x, y) => x + y, 0)
    const mass = new Map<number, number>()
    labels.forEach((l, i) => mass.set(l, (mass.get(l) ?? 0) + weights[i]))
    const big = [...mass].filter(([, m]) => m >= minShare * total).map(([l]) => l)
    if (big.length) {
      const centroid = (l: number) => {
        const c = new Float32Array(emb[0].length)
        labels.forEach((x, i) => x === l && emb[i].forEach((v, k) => (c[k] += v)))
        return normalize(c)
      }
      const cents = new Map(big.map((l) => [l, centroid(l)]))
      labels = labels.map((l, i) => {
        if (cents.has(l)) return l
        let best = big[0]
        for (const c of big) if (dot(emb[i], cents.get(c)!) > dot(emb[i], cents.get(best)!)) best = c
        return best
      })
    }
  }

  // Renumber 0..k-1 by first appearance.
  const ids = new Map<number, number>()
  return labels.map((l) => {
    if (!ids.has(l)) ids.set(l, ids.size)
    return ids.get(l)!
  })
}

/**
 * Global per-frame activity [speaker][frame] on a grid of FRAME_STEP samples,
 * averaged over the overlapping windows that saw each frame.
 */
export function aggregate(
  total: number,
  starts: number[],
  acts: Uint8Array[][],
  locals: LocalSpeaker[],
  labels: number[],
  speakers: number,
): Float32Array[] {
  const frames = Math.ceil(total / FRAME_STEP) + 1
  const sum = Array.from({ length: speakers }, () => new Float32Array(frames))
  const cover = new Float32Array(frames)
  const label = new Map(locals.map((l, i) => [`${l.window}:${l.local}`, labels[i]]))
  starts.forEach((start, w) => {
    const g0 = Math.round(start / FRAME_STEP)
    const n = acts[w][0].length
    for (let f = 0; f < n && g0 + f < frames; f++) cover[g0 + f]++
    for (let s = 0; s < 3; s++) {
      const k = label.get(`${w}:${s}`)
      if (k === undefined) continue
      const a = acts[w][s]
      for (let f = 0; f < n && g0 + f < frames; f++) if (a[f]) sum[k][g0 + f] += 1
    }
  })
  for (const row of sum) for (let f = 0; f < frames; f++) row[f] = cover[f] ? row[f] / cover[f] : 0
  return sum
}

/** Most active speaker over [start, end), or -1. Looks nearby for silent spans. */
export function speakerAt(act: Float32Array[], start: number, end: number): number {
  const frameOf = (t: number) => Math.round((t * SR - FRAME_SIZE / 2) / FRAME_STEP)
  const score = (a: number, b: number) => {
    let best = -1
    let bestV = 0
    act.forEach((row, k) => {
      let v = 0
      for (let f = Math.max(0, a); f <= Math.min(row.length - 1, b); f++) v += row[f]
      if (v > bestV) {
        bestV = v
        best = k
      }
    })
    return best
  }
  const a = frameOf(start)
  const b = Math.max(a, frameOf(end))
  const direct = score(a, b)
  if (direct >= 0) return direct
  for (let pad = 15; pad <= 120; pad *= 2) {
    const k = score(a - pad, b + pad)
    if (k >= 0) return k
  }
  return -1
}

export const speakerId = (k: number) => `S${k + 1}`

/**
 * Give each line a speaker, splitting lines where the speaker changes between
 * words. Runs of less than half a second are folded into their neighbours.
 */
export function assignSpeakers(segments: Segment[], act: Float32Array[]): Segment[] {
  const out: Segment[] = []
  for (const s of segments) {
    if (!s.words?.length) {
      const k = speakerAt(act, s.start, s.end)
      out.push(k >= 0 ? { ...s, speaker: speakerId(k) } : s)
      continue
    }
    const ks = s.words.map((w) => speakerAt(act, w.start, w.end))
    // Fill unknowns from neighbours.
    for (let i = 0; i < ks.length; i++) if (ks[i] < 0) ks[i] = ks[i - 1] ?? -1
    for (let i = ks.length - 2; i >= 0; i--) if (ks[i] < 0) ks[i] = ks[i + 1]
    // Fold short runs.
    const runs: { k: number; from: number; to: number }[] = []
    ks.forEach((k, i) => {
      const r = runs[runs.length - 1]
      if (r && r.k === k) r.to = i + 1
      else runs.push({ k, from: i, to: i + 1 })
    })
    const words = s.words
    const dur = (r: { from: number; to: number }) => words[r.to - 1].end - words[r.from].start
    for (let i = 0; i < runs.length && runs.length > 1; i++) {
      if (dur(runs[i]) >= 0.5) continue
      const into = i === 0 ? runs[1] : i === runs.length - 1 ? runs[i - 1] : dur(runs[i - 1]) >= dur(runs[i + 1]) ? runs[i - 1] : runs[i + 1]
      for (let w = runs[i].from; w < runs[i].to; w++) ks[w] = into.k
    }
    // Split into one line per speaker turn.
    let from = 0
    for (let i = 1; i <= ks.length; i++) {
      if (i < ks.length && ks[i] === ks[from]) continue
      const part: Word[] = words.slice(from, i)
      const base = from === 0 ? { ...makeSegment(part), id: s.id, start: s.start } : makeSegment(part)
      if (i === ks.length) base.end = s.end
      out.push(ks[from] >= 0 ? { ...base, speaker: speakerId(ks[from]) } : base)
      from = i
    }
  }
  return out
}

/**
 * Diarization error measured against reference turns: the share of
 * reference speech whose hypothesis speaker (mapped greedily to the best
 * matching reference speaker) is wrong. Used by tests and benchmarks.
 */
export function speakerError(ref: { speaker: string; start: number; end: number }[], hyp: { speaker?: string; start: number; end: number }[]): number {
  const step = 0.05
  const end = Math.max(...ref.map((r) => r.end))
  const at = (list: { speaker?: string; start: number; end: number }[], t: number) => list.find((x) => t >= x.start && t < x.end)?.speaker
  const pairs = new Map<string, Map<string, number>>()
  let total = 0
  const samples: [string, string | undefined][] = []
  for (let t = 0; t < end; t += step) {
    const r = at(ref, t)
    if (!r) continue
    const h = at(hyp, t)
    total++
    samples.push([r, h])
    if (!h) continue
    const m = pairs.get(h) ?? new Map<string, number>()
    m.set(r, (m.get(r) ?? 0) + 1)
    pairs.set(h, m)
  }
  // Greedy one-to-one mapping by overlap.
  const all = [...pairs].flatMap(([h, m]) => [...m].map(([r, c]) => ({ h, r, c }))).sort((a, b) => b.c - a.c)
  const map = new Map<string, string>()
  const used = new Set<string>()
  for (const { h, r } of all)
    if (!map.has(h) && !used.has(r)) {
      map.set(h, r)
      used.add(r)
    }
  const wrong = samples.filter(([r, h]) => !h || map.get(h) !== r).length
  return total ? wrong / total : 0
}
