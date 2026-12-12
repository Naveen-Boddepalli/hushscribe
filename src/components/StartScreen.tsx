import { Check, ChevronRight, Cpu, Gauge, Infinity as InfinityIcon, Lock, Mic, MonitorUp, Rabbit, Scale, SlidersHorizontal, Sparkles, WifiOff, Zap } from 'lucide-react'
import { canShareTab, canUseMic, type LiveSource } from '../lib/liveCapture'
import { defaultTier, instantCan, LANGUAGES, modelFor, type DeviceInfo, type ModelChoice } from '../lib/models'
import type { ModelTier } from '../lib/types'
import { FolderImport } from './FolderImport'
import { Dropzone } from './Dropzone'

type Task = 'transcribe' | 'translate'

interface Props {
  device: DeviceInfo | null
  tier: ModelTier | null
  onTier: (t: ModelTier) => void
  language: string
  onLanguage: (code: string) => void
  task: Task
  onTask: (t: Task) => void
  vocabulary: string
  onVocabulary: (v: string) => void
  model: ModelChoice | null
  busy: boolean
  onFile: (f: File) => void
  onFiles: (files: File[]) => void
  /** Transcribe the microphone or a tab as it plays. */
  onLive: (source: LiveSource) => void
}

const TIERS: { tier: ModelTier; icon: typeof Zap; speed: number; accuracy: number }[] = [
  { tier: 'instant', icon: Rabbit, speed: 4, accuracy: 2 },
  { tier: 'fast', icon: Zap, speed: 3, accuracy: 2 },
  { tier: 'balanced', icon: Scale, speed: 2, accuracy: 3 },
  { tier: 'best', icon: Sparkles, speed: 1, accuracy: 4 },
]

const Meter = ({ n }: { n: number }) => (
  <span className="meter" aria-hidden>
    {[1, 2, 3, 4].map((i) => (
      <i key={i} className={i <= n ? 'on' : ''} />
    ))}
  </span>
)

/** First screen: the pitch, the dropzone and the transcription settings. */
export function StartScreen({ device, tier, onTier, language, onLanguage, task, onTask, vocabulary, onVocabulary, model, busy, onFile, onFiles, onLive }: Props) {
  return (
    <div className="start-wrap">
      <div className="aurora" aria-hidden>
        <div className="aurora-grid" />
      </div>
      <section className="start">
        <div className="hero">
          <span className="eyebrow">
            <Sparkles /> Whisper AI, running on your device
          </span>
          <h2>
            Transcribe audio and video, <span className="grad-text">privately</span>
          </h2>
          <p className="lead">Accurate transcripts, subtitles and styled captions in minutes. Everything runs in your browser, so nothing is uploaded.</p>
          <div className="trust">
            <span>
              <Lock /> Never leaves your device
            </span>
            <span>
              <WifiOff /> Works offline
            </span>
            <span>
              <InfinityIcon /> No limits, no watermark
            </span>
          </div>
        </div>

        <Dropzone onFile={onFile} disabled={!device || busy} />
        <FolderImport onFiles={onFiles} disabled={!device || busy} />
        {(canUseMic() || canShareTab()) && (
          <div className="live-start">
            <span className="muted small">Or transcribe live, as it happens:</span>
            {canUseMic() && (
              <button onClick={() => onLive('mic')} disabled={!device || busy}>
                <Mic /> Microphone
              </button>
            )}
            {canShareTab() && (
              <button onClick={() => onLive('tab')} disabled={!device || busy} title="A meeting, a video or a stream playing in another tab">
                <MonitorUp /> A browser tab
              </button>
            )}
          </div>
        )}

        <div className="card setup">
          <div className="setup-h">
            <h3>
              <SlidersHorizontal /> Settings
            </h3>
            {!device ? (
              <span className="chip">
                <span className="spinner" /> Checking your device…
              </span>
            ) : device.webgpu ? (
              <span className="chip ok" title="Your browser can use the graphics card, which is much faster">
                <Gauge /> GPU accelerated
              </span>
            ) : (
              <span className="chip warn" title="No WebGPU in this browser. Chrome or Edge on desktop is fastest.">
                <Cpu /> CPU mode: slower
              </span>
            )}
          </div>

          <div className="tiers" role="radiogroup" aria-label="Model">
            {TIERS.map(({ tier: t, icon: Icon, speed, accuracy }) => {
              const m = device ? modelFor(t, device) : null
              const [name, inner] = m ? m.label.replace(')', '').split(' (') : [t, '']
              const selected = tier === t
              return (
                <button key={t} className="tier" role="radio" aria-checked={selected} disabled={!device} onClick={() => onTier(t)}>
                  {device && t === defaultTier(device) && <span className="tier-rec">Recommended</span>}
                  <span className="tier-top">
                    <span className="tier-icon">
                      <Icon />
                    </span>
                    <span className="tier-name">{name}</span>
                    <span className="tier-check">
                      <Check strokeWidth={3} />
                    </span>
                  </span>
                  <span className="tier-model">{inner || '…'}</span>
                  <span className="tier-meters">
                    Speed <Meter n={speed} />
                    Accuracy <Meter n={accuracy} />
                  </span>
                  <span className="tier-size">{m ? `~${m.sizeMb} MB download, once` : ' '}</span>
                </button>
              )
            })}
          </div>

          <div className="setup-row">
            <label className="field">
              Language
              <select value={language} onChange={(e) => onLanguage(e.target.value)}>
                {LANGUAGES.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <div className="field">
              Output
              <div className="segmented" role="group" aria-label="Output">
                <button aria-pressed={task === 'transcribe'} onClick={() => onTask('transcribe')}>
                  Spoken language
                </button>
                <button aria-pressed={task === 'translate'} onClick={() => onTask('translate')}>
                  English translation
                </button>
              </div>
            </div>
          </div>

          {tier === 'instant' && !instantCan(task, language) && (
            <p className="setup-note">
              <Rabbit />
              Instant knows only English{task === 'translate' ? ' and can’t translate' : language === 'auto' ? ' and can’t detect a language' : ''}, so Fast (Whisper base) is used.
              {task !== 'translate' && language === 'auto' && ' Set the language to English to use it.'}
            </p>
          )}
          {task === 'translate' && (
            <p className="setup-note">
              <Sparkles />
              Whisper translates any language into English as it listens.{tier === 'best' && ' The Best model can’t translate, so Balanced is used.'}
            </p>
          )}

          <details className="vocab" open={vocabulary.trim().length > 0}>
            <summary>
              <ChevronRight className="chev" /> Custom words <span className="faint">(names, jargon)</span>
            </summary>
            <textarea
              rows={3}
              value={vocabulary}
              placeholder={'One per line or comma separated, e.g.\nAna Lopez, Hushscribe, ONNX'}
              onChange={(e) => onVocabulary(e.target.value)}
            />
            <p className="hint">
              Whisper sees these before it listens, so it spells them your way. It nudges, it doesn’t force.
              {tier === 'instant' && ' Instant doesn’t use them; your rules still apply.'}
            </p>
          </details>

          {model && (
            <p className="setup-note">
              <Lock />
              The model downloads once (~{model.sizeMb} MB) and is cached for offline use. After that, nothing touches the network.
            </p>
          )}
        </div>
      </section>
    </div>
  )
}
