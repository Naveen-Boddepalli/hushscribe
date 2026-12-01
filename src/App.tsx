import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BurnButton } from './components/BurnButton'
import { CaptionPanel } from './components/CaptionPanel'
import { CaptionStage } from './components/CaptionStage'
import { Dropzone } from './components/Dropzone'
import { FindBar } from './components/FindBar'
import { RulesPanel } from './components/RulesPanel'
import { SpeakersPanel, type SpeakerJob } from './components/SpeakersPanel'
import { Timeline } from './components/Timeline'
import { TranscriptEditor, type EditorActions } from './components/TranscriptEditor'
import { useKaraoke } from './components/useKaraoke'
import { decodeToMono16k, SAMPLE_RATE } from './lib/audio'
import { deleteProject, getProject, listProjects, requestPersistence, saveProject, type ProjectSummary } from './lib/db'
import { History, mergeWithNext, moveBy, remove, setText, setTimes, splitAt } from './lib/edit'
import { computePeaks } from './lib/peaks'
import { replaceAll, replaceAt } from './lib/find'
import { checkAll, fixSegments } from './lib/rules'
import { withDefaults, type CaptionSettings } from './lib/captionStyle'
import { toAss } from './lib/ass'
import { downloadBlob, downloadExport, formatClock, stripExt, type ExportFormat } from './lib/export'
import { frameGeometry } from './lib/frame'
import { defaultTier, detectDevice, LANGUAGES, modelFor, modelForTask, type DeviceInfo } from './lib/models'
import { newId } from './lib/segments'
import { Transcriber } from './lib/transcriber'
import { Diarizer } from './lib/diarizer'
import { activeSpeakers, applyDiarization, mergeSpeaker, nextSpeakerId, setSpeaker, speakerColor } from './lib/speakers'
import { DEFAULT_RULES, type ModelTier, type Project, type Segment, type SubtitleRules } from './lib/types'

type Phase = 'idle' | 'decoding' | 'loading' | 'finding' | 'transcribing' | 'done' | 'cancelled' | 'error'

interface Job {
  phase: Phase
  projectId: string | null
  download?: { loaded: number; total: number }
  /** Wall-clock start of transcription and the audio position it started from. */
  startedAt?: number
  startedFrom?: number
  /** Wall-clock time of the latest progress update, for the ETA. */
  lastUpdate?: number
  error?: string
  vadProgress?: number
  /** Seconds of audio the VAD marked as speech. */
  speechSeconds?: number
  /** Run summary shown when a job finishes. */
  elapsed?: number
  audioSeconds?: number
  model?: string
  device?: string
}

const transcriber = new Transcriber()
const diarizer = new Diarizer()
const NO_SEGMENTS: Segment[] = []
const TIERS: ModelTier[] = ['fast', 'balanced', 'best']

const EXPORT_HINTS: Record<ExportFormat, string> = {
  srt: 'Subtitles for video players and YouTube',
  vtt: 'Subtitles for the web (with speaker voices)',
  txt: 'Plain text',
  docx: 'Word document with timestamps',
  md: 'Markdown with timestamps',
  json: 'Everything, including word timings, for other tools',
}

const storedSetting = (key: string) => localStorage.getItem(`hushscribe.${key}`)
const storeSetting = (key: string, v: string) => localStorage.setItem(`hushscribe.${key}`, v)

export default function App() {
  const [device, setDevice] = useState<DeviceInfo | null>(null)
  const [tier, setTier] = useState<ModelTier | null>(storedSetting('tier') as ModelTier | null)
  const [language, setLanguage] = useState(storedSetting('language') ?? 'auto')
  const [vocabulary, setVocabulary] = useState(storedSetting('vocabulary') ?? '')
  const [task, setTask] = useState<'transcribe' | 'translate'>(storedSetting('task') === 'translate' ? 'translate' : 'transcribe')
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [project, setProject] = useState<Project | null>(null)
  const [job, setJob] = useState<Job>({ phase: 'idle', projectId: null })
  const [currentTime, setCurrentTime] = useState(0)
  const [follow, setFollow] = useState(true)
  const mediaRef = useRef<HTMLVideoElement & HTMLAudioElement>(null)
  const editorRef = useRef<HTMLDivElement>(null)
  const [findOpen, setFindOpen] = useState(false)

  useEffect(() => {
    void detectDevice().then((info) => {
      setDevice(info)
      setTier((t) => t ?? defaultTier(info))
    })
    void listProjects().then(setProjects)
    requestPersistence()
  }, [])

  const refreshList = useCallback(() => void listProjects().then(setProjects), [])

  // Persist the open project shortly after every change (new segments or edits).
  useEffect(() => {
    if (!project) return
    const t = setTimeout(() => void saveProject(project).then(refreshList), 400)
    return () => clearTimeout(t)
  }, [project, refreshList])

  // Save straight away if the tab is hidden or closed before the debounce fires.
  const latest = useRef(project)
  useEffect(() => {
    latest.current = project
  }, [project])
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden' && latest.current) void saveProject(latest.current)
    }
    document.addEventListener('visibilitychange', flush)
    return () => document.removeEventListener('visibilitychange', flush)
  }, [])

  const model = device && tier ? modelForTask(tier, device, task) : null
  const busy = job.phase === 'decoding' || job.phase === 'loading' || job.phase === 'finding' || job.phase === 'transcribing'

  const runJob = useCallback(
    async (p: Project) => {
      if (!device || !tier) return
      const choice = modelForTask(p.tier, device, p.task)
      setJob({ phase: 'decoding', projectId: p.id })
      try {
        const audio = await decodeToMono16k(p.media)
        const duration = audio.length / SAMPLE_RATE
        const peaks = p.peaks ?? computePeaks(audio, SAMPLE_RATE)
        setProject((cur) => (cur?.id === p.id ? { ...cur, duration, peaks } : cur))

        setJob({ phase: 'loading', projectId: p.id })
        await transcriber.load(choice, (loaded, total) =>
          setJob((j) => ({ ...j, download: { loaded, total } })),
        )

        setJob({ phase: 'finding', projectId: p.id, vadProgress: 0 })
        const { cancelled } = await transcriber.run({
          audio,
          fromSeconds: p.processedSeconds,
          onVad: (vadProgress) => setJob((j) => ({ ...j, vadProgress })),
          onChunks: ({ speechSeconds, method, vadMs }) => {
            console.info(`Chunking: ${method} in ${Math.round(vadMs)} ms, ${speechSeconds.toFixed(1)} s of speech`)
            setJob((j) => ({
              ...j,
              phase: 'transcribing',
              speechSeconds,
              startedAt: performance.now(),
              startedFrom: p.processedSeconds,
            }))
          },
          // Reuse an earlier detection so a resumed job stays in one language.
          language: p.language === 'auto' ? (p.detectedLanguage ?? 'auto') : p.language,
          task: p.task,
          vocabulary: p.vocabulary,
          lastSegment: p.segments.at(-1),
          rules: p.rules ?? DEFAULT_RULES,
          onLanguage: (code) => setProject((cur) => (cur?.id === p.id ? { ...cur, detectedLanguage: code } : cur)),
          onSegments: (segs, audioDone) => {
            setJob((j) => ({ ...j, lastUpdate: performance.now() }))
            setProject((cur) =>
              cur?.id === p.id
                ? { ...cur, segments: [...cur.segments, ...segs], processedSeconds: audioDone, updatedAt: Date.now() }
                : cur,
            )
          },
        })
        if (!cancelled) setProject((cur) => (cur?.id === p.id ? { ...cur, complete: true } : cur))
        setJob((j) => ({
          phase: cancelled ? 'cancelled' : 'done',
          projectId: p.id,
          speechSeconds: j.speechSeconds,
          elapsed: j.startedAt ? (performance.now() - j.startedAt) / 1000 : undefined,
          audioSeconds: duration - p.processedSeconds,
          model: choice.label,
          device: choice.device,
        }))
      } catch (err) {
        console.error(err)
        setJob({ phase: 'error', projectId: p.id, error: err instanceof Error ? err.message : String(err) })
      }
    },
    [device, tier],
  )

  const handleFile = async (file: File) => {
    if (!tier) return
    const p: Project = {
      id: newId(),
      name: file.name,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      mediaType: file.type || guessType(file.name),
      media: file,
      duration: 0,
      language,
      tier,
      task,
      vocabulary: vocabulary.trim() || undefined,
      segments: [],
      processedSeconds: 0,
      complete: false,
    }
    await saveProject(p)
    setProject(p)
    refreshList()
    void runJob(p)
  }

  /** A new project with the same recording, translated into English. */
  const makeEnglishVersion = async () => {
    const src = latest.current
    if (!src || !tier) return
    const p: Project = {
      id: newId(),
      name: `${stripExt(src.name)} (English)${src.name.match(/\.[^.]+$/)?.[0] ?? ''}`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      mediaType: src.mediaType,
      media: src.media,
      duration: src.duration,
      // Tell Whisper the source language rather than detecting it again.
      language: src.language === 'auto' ? (src.detectedLanguage ?? 'auto') : src.language,
      tier: src.tier,
      task: 'translate',
      vocabulary: src.vocabulary,
      segments: [],
      processedSeconds: 0,
      complete: false,
      peaks: src.peaks,
      rules: src.rules,
      captions: src.captions,
    }
    await saveProject(p)
    setProject(p)
    refreshList()
    void runJob(p)
  }

  const openProject = async (id: string) => {
    if (busy) return
    const p = await getProject(id)
    if (p) {
      setProject(p)
      setJob({ phase: 'idle', projectId: p.id })
      setCurrentTime(0)
    }
  }

  const removeProject = async (id: string) => {
    if (busy && job.projectId === id) return
    if (!confirm('Delete this project and its transcript from this device?')) return
    await deleteProject(id)
    if (project?.id === id) setProject(null)
    refreshList()
  }

  // Every transcript edit goes through `edit` so it can be undone.
  const history = useRef(new History())
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)
  const syncHistory = useCallback(() => {
    setCanUndo(history.current.canUndo)
    setCanRedo(history.current.canRedo)
  }, [])

  const edit = useCallback(
    (fn: (segs: Segment[]) => Segment[]) => {
      // Updaters may run twice in dev; fn is pure and History.push ignores repeats.
      setProject((cur) => {
        if (!cur) return cur
        const next = fn(cur.segments)
        if (next === cur.segments) return cur
        history.current.push(cur.segments)
        return { ...cur, segments: next, updatedAt: Date.now() }
      })
      queueMicrotask(syncHistory)
    },
    [syncHistory],
  )

  const undoRedo = useCallback(
    (dir: 'undo' | 'redo') => {
      const cur = latest.current
      if (!cur) return
      const segs = dir === 'undo' ? history.current.undo(cur.segments) : history.current.redo(cur.segments)
      if (!segs) return
      const next = { ...cur, segments: segs, updatedAt: Date.now() }
      latest.current = next
      setProject(next)
      syncHistory()
    },
    [syncHistory],
  )

  const projectId = project?.id
  useEffect(() => {
    history.current.clear()
    syncHistory()
  }, [projectId, syncHistory])

  // Projects saved before waveforms existed: decode once and store the peaks.
  const needsPeaks = !!project && !project.peaks && !busy
  useEffect(() => {
    if (!needsPeaks || !latest.current) return
    const { id, media } = latest.current
    let stale = false
    decodeToMono16k(media)
      .then((audio) => {
        if (stale) return
        const peaks = computePeaks(audio, SAMPLE_RATE)
        setProject((cur) => (cur?.id === id ? { ...cur, peaks } : cur))
      })
      .catch((err) => console.warn('Could not draw the waveform', err))
    return () => {
      stale = true
    }
  }, [needsPeaks, projectId])

  // Undo/redo shortcuts when not typing in a field (a line handles its own).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f' && latest.current) {
        e.preventDefault()
        setFindOpen(true)
        return
      }
      const t = e.target as HTMLElement
      if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return
      if (!(e.metaKey || e.ctrlKey)) return
      const k = e.key.toLowerCase()
      if (k === 'z' || k === 'y') {
        e.preventDefault()
        undoRedo(k === 'y' || e.shiftKey ? 'redo' : 'undo')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undoRedo])

  /** Move the playhead without starting playback (timeline clicks). */
  const seekOnly = useCallback((t: number) => {
    const m = mediaRef.current
    if (!m) return
    m.currentTime = t
    setCurrentTime(t)
  }, [])

  const seek = useCallback((t: number) => {
    const m = mediaRef.current
    if (!m) return
    m.currentTime = t
    void m.play()
  }, [])

  const editorActions = useMemo<EditorActions>(
    () => ({
      onSeek: seek,
      onEdit: (id, text) => edit((segs) => setText(segs, id, text)),
      onSplit: (id, text, offset, rightId) =>
        edit((segs) => {
          const s1 = setText(segs, id, text)
          return splitAt(s1, id, offset, rightId)?.segments ?? s1
        }),
      onMergePrev: (id, text) =>
        edit((segs) => {
          const s1 = setText(segs, id, text)
          const i = s1.findIndex((s) => s.id === id)
          if (i < 0) return s1 // text was cleared, so the line is already gone
          return i > 0 ? mergeWithNext(s1, s1[i - 1].id) : s1
        }),
      onMergeNext: (id, text) => edit((segs) => mergeWithNext(setText(segs, id, text), id)),
      onDelete: (id) => edit((segs) => remove(segs, id)),
      onUndo: () => undoRedo('undo'),
      onSpeaker: (id, speaker) => {
        let target = speaker
        if (speaker === 'new') {
          const list = latest.current?.speakers ?? []
          target = nextSpeakerId(list)
          const name = `Speaker ${list.length + 1}`
          setProject((cur) => (cur ? { ...cur, speakers: [...(cur.speakers ?? []), { id: target, name }] } : cur))
        }
        edit((segs) => setSpeaker(segs, id, target))
      },
    }),
    [seek, edit, undoRedo],
  )

  const mediaUrl = useMemo(() => (project ? URL.createObjectURL(project.media) : null), [project?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => void (mediaUrl && URL.revokeObjectURL(mediaUrl)), [mediaUrl])

  const captions = useMemo(() => withDefaults(project?.captions), [project?.captions])
  const setCaptions = useCallback(
    (c: CaptionSettings) => setProject((cur) => (cur ? { ...cur, captions: c, updatedAt: Date.now() } : cur)),
    [],
  )
  const moveCaption = useCallback(
    (x: number, y: number) =>
      setProject((cur) => {
        if (!cur) return cur
        const c = withDefaults(cur.captions)
        return { ...cur, captions: { ...c, style: { ...c.style, x, y } }, updatedAt: Date.now() }
      }),
    [],
  )

  const rules = project?.rules ?? DEFAULT_RULES
  const issues = useMemo(() => checkAll(project?.segments ?? [], rules), [project?.segments, rules])
  const setRules = (r: SubtitleRules) => setProject((cur) => (cur ? { ...cur, rules: r, updatedAt: Date.now() } : cur))
  const nextIssue = () => {
    const rows = document.querySelectorAll<HTMLElement>('.seg.has-issue')
    if (!rows.length) return
    // The first flagged line below the one currently in view.
    const editor = document.querySelector('.editor')
    const top = editor?.getBoundingClientRect().top ?? 0
    const next = [...rows].find((r) => r.getBoundingClientRect().top > top + 40) ?? rows[0]
    next.scrollIntoView({ block: 'center', behavior: 'smooth' })
    next.classList.add('flash')
    setTimeout(() => next.classList.remove('flash'), 900)
  }

  const retime = useCallback(
    (id: string, start: number, end: number) =>
      edit((segs) => {
        const s = segs.find((x) => x.id === id)
        if (!s) return segs
        const dur = latest.current?.duration ?? Infinity
        // Same length means the line was moved: shift its words along with it.
        return Math.abs(end - start - (s.end - s.start)) < 1e-6 ? moveBy(segs, id, start - s.start, dur) : setTimes(segs, id, start, end, dur)
      }),
    [edit],
  )
  const issueIds = useMemo(() => new Set(issues.keys()), [issues])
  useKaraoke(mediaRef, project?.segments ?? NO_SEGMENTS, editorRef)

  const replaceOne = useCallback(
    (id: string, offset: number, length: number, text: string) => edit((segs) => replaceAt(segs, id, offset, length, text)),
    [edit],
  )
  const replaceEvery = useCallback(
    (query: string, text: string, matchCase: boolean) => {
      const count = latest.current ? replaceAll(latest.current.segments, query, text, matchCase).count : 0
      if (count) edit((segs) => replaceAll(segs, query, text, matchCase).segments)
      return count
    },
    [edit],
  )

  // Speaker-finding status, tied to the project it was started on.
  const [spk, setSpk] = useState<{ pid: string; job: SpeakerJob } | null>(null)
  const spkJob: SpeakerJob = spk && spk.pid === project?.id ? spk.job : { phase: 'idle' }
  const speakerCounts = useMemo(() => {
    const m = new Map<string, number>()
    for (const s of project?.segments ?? []) if (s.speaker) m.set(s.speaker, (m.get(s.speaker) ?? 0) + 1)
    return m
  }, [project?.segments])
  const findSpeakers = async (count?: number) => {
    const p = latest.current
    if (!p) return
    const t0 = performance.now()
    const setSpkJob = (job: SpeakerJob) => setSpk({ pid: p.id, job })
    try {
      setSpkJob({ phase: 'decoding' })
      const audio = await decodeToMono16k(p.media)
      setSpkJob({ phase: 'loading' })
      const r = await diarizer.run({
        audio,
        speakers: count,
        onDownload: (loaded, total) => setSpkJob({ phase: 'download', loaded, total }),
        onProgress: (phase, fraction) => setSpkJob({ phase, fraction }),
      })
      if (!r) return setSpkJob({ phase: 'idle' })
      console.info('Speakers', r.stats)
      const cur = latest.current
      if (!cur || cur.id !== p.id) return setSpkJob({ phase: 'idle' })
      const { segments, speakers } = applyDiarization(cur.segments, r.activity)
      edit(() => segments)
      setProject((c) => (c?.id === p.id ? { ...c, speakers } : c))
      setSpkJob({ phase: 'done', seconds: (performance.now() - t0) / 1000, found: speakers.length })
    } catch (err) {
      console.error(err)
      setSpkJob({ phase: 'error', message: err instanceof Error ? err.message : String(err) })
    }
  }
  const renameSpeaker = (id: string, name: string) =>
    setProject((cur) => (cur ? { ...cur, speakers: cur.speakers?.map((x) => (x.id === id ? { ...x, name } : x)), updatedAt: Date.now() } : cur))
  const mergeSpeakers = (from: string, into: string) => {
    // The merged speaker stays in the list (hidden once it has no lines) so undo can restore it.
    edit((segs) => mergeSpeaker(segs, from, into))
  }
  const clearSpeakers = () => {
    edit((segs) => segs.map((x) => (x.speaker ? { ...x, speaker: undefined } : x)))
    setProject((cur) => (cur ? { ...cur, speakers: undefined } : cur))
    setSpk(null)
  }
  const shownSpeakers = useMemo(() => activeSpeakers(project?.speakers, project?.segments ?? []), [project?.speakers, project?.segments])
  const segColor = useCallback((s: Segment) => speakerColor(project?.speakers, s.speaker), [project?.speakers])

  const activeId = useMemo(() => findActive(project?.segments ?? [], currentTime), [project?.segments, currentTime])
  const isVideo = project?.mediaType.startsWith('video') ?? false
  const resumable = project && !project.complete && !busy && project.processedSeconds < project.duration
  const spokenLanguage = project?.language === 'auto' ? project.detectedLanguage : project?.language
  const canTranslate = !!project && project.complete && !busy && project.task !== 'translate' && !!spokenLanguage && spokenLanguage !== 'en'

  return (
    <div className="app">
      <aside className="sidebar">
        <h1 className="brand">
          Hushscribe <span className="tag">private</span>
        </h1>
        <button className="new" onClick={() => !busy && setProject(null)} disabled={busy}>
          + New transcript
        </button>
        <h2 className="side-h">On this device</h2>
        {projects.length === 0 && <p className="muted small">Nothing yet.</p>}
        <ul className="projects">
          {projects.map((p) => (
            <li key={p.id} className={p.id === project?.id ? 'current' : ''}>
              <button className="p-open" onClick={() => openProject(p.id)} disabled={busy}>
                <span className="p-name">{p.name}</span>
                <span className="p-meta">
                  {p.duration ? formatClock(p.duration) : '—'}
                  {!p.complete && ' · unfinished'}
                </span>
              </button>
              <button className="p-del" onClick={() => removeProject(p.id)} title="Delete" aria-label={`Delete ${p.name}`}>
                ×
              </button>
            </li>
          ))}
        </ul>
        <p className="muted small foot">No upload. No account. Works offline once loaded.</p>
      </aside>

      <main className="main">
        {!project ? (
          <section className="start">
            <h2>Transcribe audio and video, privately</h2>
            <p className="muted">Everything runs in your browser. No upload, no signup, no minute limits.</p>
            <div className="settings">
              <label>
                Model
                <select value={tier ?? ''} onChange={(e) => (setTier(e.target.value as ModelTier), storeSetting('tier', e.target.value))}>
                  {device &&
                    TIERS.map((t) => {
                      const m = modelFor(t, device)
                      return (
                        <option key={t} value={t}>
                          {m.label} · ~{m.sizeMb} MB{t === defaultTier(device) ? ' · recommended' : ''}
                        </option>
                      )
                    })}
                </select>
              </label>
              <label>
                Language
                <select value={language} onChange={(e) => (setLanguage(e.target.value), storeSetting('language', e.target.value))}>
                  {LANGUAGES.map(([code, name]) => (
                    <option key={code} value={code}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Output
                <select value={task} onChange={(e) => (setTask(e.target.value as typeof task), storeSetting('task', e.target.value))}>
                  <option value="transcribe">Transcript in the spoken language</option>
                  <option value="translate">English translation</option>
                </select>
              </label>
            </div>
            <details className="vocab" open={vocabulary.trim().length > 0}>
              <summary className="small">Custom words (names, jargon)</summary>
              <textarea
                rows={3}
                value={vocabulary}
                placeholder={'One per line or comma separated, e.g.\nAna Lopez, Hushscribe, ONNX'}
                onChange={(e) => (setVocabulary(e.target.value), storeSetting('vocabulary', e.target.value))}
              />
              <p className="muted small">Whisper sees these before it listens, so it spells them your way. It nudges, it doesn’t force.</p>
            </details>
            {task === 'translate' && (
              <p className="muted small">
                Whisper translates any language into English as it listens.{tier === 'best' && ' The Best model can’t translate, so Balanced is used.'}
              </p>
            )}
            <p className="muted small">
              {!device
                ? 'Checking your device…'
                : device.webgpu
                  ? 'WebGPU available: using your GPU.'
                  : 'No WebGPU in this browser: running on the CPU, which is slower. Chrome or Edge on desktop is fastest.'}
              {model && ` The model downloads once (~${model.sizeMb} MB) and is cached for offline use.`}
            </p>
            <Dropzone onFile={handleFile} disabled={!device || busy} />
          </section>
        ) : (
          <section className="workspace">
            <div className="player">
              {mediaUrl &&
                (isVideo ? (
                  <CaptionStage
                    key={mediaUrl}
                    mediaRef={mediaRef}
                    src={mediaUrl}
                    segments={project.segments}
                    speakers={shownSpeakers}
                    knownDuration={project.duration}
                    settings={captions}
                    onTime={setCurrentTime}
                    onMove={moveCaption}
                  />
                ) : (
                  <audio ref={mediaRef} src={mediaUrl} controls onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)} />
                ))}
              <h2 className="p-title">{project.name}</h2>
              <p className="muted small">
                {languageName(project.language === 'auto' ? project.detectedLanguage : project.language) ?? 'Detecting language…'}
                {project.language === 'auto' && project.detectedLanguage && ' (detected)'}
                {' · '}
                {device ? modelForTask(project.tier, device, project.task).label : project.tier}
                {project.task === 'translate' && ' · English translation'}
              </p>
              <Status job={job} project={project} />
              <div className="actions">
                {busy && job.phase === 'transcribing' && (
                  <button onClick={() => transcriber.cancel()}>Stop</button>
                )}
                {resumable && <button onClick={() => runJob(project)}>Resume transcription</button>}
                {canTranslate && (
                  <button onClick={makeEnglishVersion} title="Translate the speech into English with Whisper (makes a new project)">
                    Make an English version
                  </button>
                )}
              </div>
              <div className="exports">
                <span className="muted small">Export</span>
                {(['srt', 'vtt', 'txt', 'docx', 'md', 'json'] as ExportFormat[]).map((f) => (
                  <button
                    key={f}
                    disabled={project.segments.length === 0}
                    title={EXPORT_HINTS[f]}
                    onClick={() =>
                      downloadExport(
                        project.segments,
                        f,
                        { name: project.name, language: project.language === 'auto' ? project.detectedLanguage : project.language, duration: project.duration },
                        rules,
                        shownSpeakers,
                      )
                    }
                  >
                    {f.toUpperCase()}
                  </button>
                ))}
                <button
                  disabled={project.segments.length === 0}
                  title="Styled subtitles for video editors (Premiere, Resolve, Aegisub, VLC)"
                  onClick={() => {
                    const v = mediaRef.current
                    const g = isVideo && v?.videoWidth ? frameGeometry(v.videoWidth, v.videoHeight, captions.framing) : { width: 1920, height: 1080 }
                    const text = toAss(project.segments, captions.style, g.width, g.height, shownSpeakers)
                    downloadBlob(new Blob([text], { type: 'text/x-ssa' }), `${stripExt(project.name)}.ass`)
                  }}
                >
                  ASS
                </button>
                {isVideo && <BurnButton project={project} settings={captions} speakers={shownSpeakers} disabled={busy} />}
              </div>
              <div className="edit-bar">
                <button onClick={() => undoRedo('undo')} disabled={!canUndo} title="Undo (⌘Z / Ctrl+Z)">
                  Undo
                </button>
                <button onClick={() => undoRedo('redo')} disabled={!canRedo} title="Redo (⇧⌘Z / Ctrl+Y)">
                  Redo
                </button>
                <button onClick={() => setFindOpen(true)} title="Find and replace (⌘F / Ctrl+F)">
                  Find
                </button>
                <label className="follow small">
                  <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Follow playback
                </label>
              </div>
              <SpeakersPanel
                speakers={shownSpeakers}
                counts={speakerCounts}
                job={spkJob}
                disabled={busy || project.segments.length === 0}
                onFind={findSpeakers}
                onCancel={() => diarizer.cancel()}
                onRename={renameSpeaker}
                onMerge={mergeSpeakers}
                onClear={clearSpeakers}
              />
              <RulesPanel
                rules={rules}
                issueCount={issues.size}
                disabled={busy}
                onChange={setRules}
                onFix={() => edit((segs) => fixSegments(segs, rules, project.duration))}
                onNext={nextIssue}
              />
              {isVideo && <CaptionPanel settings={captions} onChange={setCaptions} hasSpeakers={shownSpeakers.length > 1} />}
              <p className="muted small hint">Enter splits a line at the cursor · Backspace at the start joins it to the line above</p>
            </div>
            <Timeline
              duration={project.duration}
              peaks={project.peaks}
              segments={project.segments}
              currentTime={currentTime}
              activeId={activeId}
              issueIds={issueIds}
              follow={follow}
              onSeek={seekOnly}
              onRetime={retime}
              colorOf={segColor}
            />
            <div className="editor" ref={editorRef}>
              {findOpen && (
                <FindBar segments={project.segments} onReplaceOne={replaceOne} onReplaceAll={replaceEvery} onClose={() => setFindOpen(false)} />
              )}
              {project.segments.length === 0 ? (
                <p className="muted empty">{busy ? 'Text will appear here as it is transcribed…' : 'No speech found.'}</p>
              ) : (
                <TranscriptEditor segments={project.segments} activeId={activeId} follow={follow} actions={editorActions} issues={issues} speakers={shownSpeakers} />
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  )
}

function Status({ job, project }: { job: Job; project: Project }) {
  const mine = job.projectId === project.id
  if (!mine || job.phase === 'idle') {
    return <p className="status muted">{project.complete ? 'Transcript complete.' : `Transcribed ${formatClock(project.processedSeconds)} of ${formatClock(project.duration)}.`}</p>
  }
  switch (job.phase) {
    case 'decoding':
      return <p className="status">Reading audio…</p>
    case 'loading': {
      const d = job.download
      const pct = d && d.total ? Math.round((d.loaded / d.total) * 100) : null
      return (
        <div className="status">
          <p>{pct === null ? 'Loading model…' : `Downloading model: ${mb(d!.loaded)} of ${mb(d!.total)} MB`}</p>
          {pct !== null && <progress value={pct} max={100} />}
        </div>
      )
    }
    case 'finding':
      return (
        <div className="status">
          <p>Finding speech… {Math.round((job.vadProgress ?? 0) * 100)}%</p>
          <progress value={job.vadProgress ?? 0} max={1} />
        </div>
      )
    case 'transcribing': {
      const done = project.processedSeconds
      const total = project.duration || 1
      const elapsed = ((job.lastUpdate ?? 0) - (job.startedAt ?? 0)) / 1000
      const speed = elapsed > 1 ? (done - (job.startedFrom ?? 0)) / elapsed : 0
      const remaining = speed > 0 ? (total - done) / speed : null
      return (
        <div className="status">
          <p>
            Transcribing {formatClock(done)} / {formatClock(total)}
            {remaining !== null && ` · about ${formatClock(remaining)} left · ${speed.toFixed(1)}× real time`}
          </p>
          <progress value={done} max={total} />
        </div>
      )
    }
    case 'done':
      return (
        <div className="status ok">
          <p>Done. Click any line to edit it, then export.</p>
          {job.elapsed !== undefined && job.audioSeconds !== undefined && job.elapsed > 0 && (
            <p className="muted small">
              {formatClock(job.audioSeconds)} of audio in {formatClock(job.elapsed)} (
              {(job.audioSeconds / job.elapsed).toFixed(1)}× real time) · {job.model} on {job.device === 'webgpu' ? 'WebGPU' : 'WASM'}
              {job.speechSeconds !== undefined && ` · ${formatClock(job.speechSeconds)} of speech`}
            </p>
          )}
        </div>
      )
    case 'cancelled':
      return <p className="status muted">Stopped. You can resume where it left off.</p>
    case 'error':
      return <p className="status error">Something went wrong: {job.error}</p>
  }
}

const languageName = (code?: string) =>
  code ? (LANGUAGES.find(([c]) => c === code)?.[1] ?? new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code) : null

const mb = (b: number) => (b / 1e6).toFixed(0)

function findActive(segments: Segment[], t: number): string | null {
  let lo = 0
  let hi = segments.length - 1
  let ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (segments[mid].start <= t) {
      ans = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  return ans >= 0 && t < segments[ans].end + 0.5 ? segments[ans].id : null
}

function guessType(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase()
  return ext && ['mp4', 'mov', 'webm', 'mkv'].includes(ext) ? `video/${ext === 'mov' ? 'quicktime' : ext}` : 'audio/mpeg'
}
