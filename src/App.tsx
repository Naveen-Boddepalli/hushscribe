import { ArrowDown, AudioLines, Braces, Captions, Check, ChevronLeft, ChevronRight, CircleHelp, Clock, Cpu, Eye, FileText, FileType2, Film, Hash, Keyboard, Languages, ListChecks, Mic, Monitor, MonitorUp, Moon, Palette, Pause, Play, Plus, Redo2, RotateCcw, Scissors, Search, Sparkles, Square, Sun, Undo2, Users, Wand2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react'
import { flushSync } from 'react-dom'
import { BrowserTools } from './components/BrowserTools'
import type { Request as BrowserRequest } from './lib/webmcp'
import { BURN_EVENT, BurnButton } from './components/BurnButton'
import { CaptionPanel } from './components/CaptionPanel'
import { CaptionStage } from './components/CaptionStage'
import { CommandPalette, type Command } from './components/CommandPalette'
import { ExportMenu, type ExportKind } from './components/ExportMenu'
import { FindBar } from './components/FindBar'
import { JobStatus, type Job } from './components/JobStatus'
import { RulesPanel } from './components/RulesPanel'
import { ShortcutsSheet } from './components/ShortcutsSheet'
import { Sidebar } from './components/Sidebar'
import { SpeakersPanel, type SpeakerJob } from './components/SpeakersPanel'
import { StartScreen } from './components/StartScreen'
import { Timeline } from './components/Timeline'
import { TranscriptEditor, type EditorActions } from './components/TranscriptEditor'
import { useKaraoke } from './components/useKaraoke'
import { useSkipCuts } from './components/useSkipCuts'
import { LivePanel, type LiveState } from './components/LivePanel'
import { canShareTab, canUseMic, LiveCapture, openSource, type LiveSource } from './lib/liveCapture'
import { LiveSession } from './lib/liveSession'
import { recordingName } from './lib/live'
import { remux } from './lib/remux'
import { cutSegments, editedDuration, fillerCuts, isCut, normalizeCuts, pauseCuts, toggleCut, totalCut, type Cut } from './lib/cuts'
import { markChecked, nextUnsure, unsureWords, type UnsureWord } from './lib/confidence'
import type { RenderMode } from './lib/burn'
import { decodeToMono16k, SAMPLE_RATE } from './lib/audio'
import { deleteProject, getProject, listProjects, requestPersistence, saveProject, type ProjectSummary } from './lib/db'
import { History, mergeWithNext, moveBy, remove, setText, setTimes, splitAt } from './lib/edit'
import { onLaunch } from './lib/launch'
import { connectMediaSession, showLine } from './lib/mediaSession'
import { languageLabel, translatedSegments } from './lib/translate'
import { TranslateDialog } from './components/TranslateDialog'
import { SummaryPanel } from './components/SummaryPanel'
import { actionItems, summaryMarkdown } from './lib/summarize'
import { computePeaks } from './lib/peaks'
import { replaceAll, replaceAt } from './lib/find'
import { checkAll, fixSegments } from './lib/rules'
import { withDefaults, type CaptionSettings } from './lib/captionStyle'
import { toAss } from './lib/ass'
import { exportFile, formatClock, stripExt } from './lib/export'
import { saveBlob, type FileKind } from './lib/save'
import { frameGeometry } from './lib/frame'
import { defaultTier, detectDevice, LANGUAGES, modelForTask, type DeviceInfo } from './lib/models'
import { newId } from './lib/segments'
import { Transcriber } from './lib/transcriber'
import { isTyping, MOD, ownsSpace } from './lib/keys'
import { setTheme } from './lib/theme'
import { Diarizer } from './lib/diarizer'
import { activeSpeakers, applyDiarization, mergeSpeaker, nextSpeakerId, setSpeaker, speakerColor } from './lib/speakers'
import { DEFAULT_RULES, type ModelTier, type Project, type Segment, type SubtitleRules } from './lib/types'
import { Tabs } from './ui/Tabs'
import { toast } from './ui/toast'

const transcriber = new Transcriber()
const diarizer = new Diarizer()
const NO_SEGMENTS: Segment[] = []
const NO_CUTS: Cut[] = []

/** What undo and redo restore: the transcript and what's cut from the recording. */
interface Snapshot {
  segments: Segment[]
  cuts: Cut[]
}
const snapshotOf = (p: Project): Snapshot => ({ segments: p.segments, cuts: p.cuts ?? NO_CUTS })
const storedSetting = (key: string) => localStorage.getItem(`hushscribe.${key}`)
const storeSetting = (key: string, v: string) => localStorage.setItem(`hushscribe.${key}`, v)

const PALETTE_EVENT = 'hushscribe:palette'

/** Play or pause whichever media element is on screen. */
function togglePlay() {
  const m = document.querySelector<HTMLMediaElement>('.stage-video, .media-card audio')
  if (m) void (m.paused ? m.play() : m.pause())
}

/** Swap screens with a cross-fade where the browser supports view transitions. */
function withTransition(update: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } }
  if (!doc.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return update()
  // A newer transition skips this one and rejects `ready`; the update still runs, so that's fine.
  doc.startViewTransition(() => flushSync(update)).ready.catch(() => {})
}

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
  /** Play the edited version, jumping over cut parts. */
  const [skipCuts, setSkipCuts] = useState(true)
  const [showUnsure, setShowUnsure] = useState(storedSetting('unsure') !== 'off')
  /** The unsure word last stepped to, and a counter so stepping to it again re-selects it. */
  const [pickedRaw, setPicked] = useState<(UnsureWord & { n: number; project: string }) | null>(null)
  /** Subtitle and document exports leave out the cut parts. */
  const [matchEdited, setMatchEdited] = useState(true)
  const [follow, setFollow] = useState(true)
  const mediaRef = useRef<HTMLVideoElement & HTMLAudioElement>(null)
  const editorRef = useRef<HTMLDivElement>(null)
  const [findOpen, setFindOpen] = useState(false)
  const [palette, setPalette] = useState<Command[] | null>(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)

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

  const model = device && tier ? modelForTask(tier, device, task, language) : null
  const [queued, setQueued] = useState<File[]>([])
  const [opening, setOpening] = useState(false)
  const busy = opening || queued.length > 0 || job.phase === 'live' || job.phase === 'decoding' || job.phase === 'loading' || job.phase === 'finding' || job.phase === 'transcribing'

  const runJob = useCallback(
    async (p: Project) => {
      if (!device || !tier) return
      const choice = modelForTask(p.tier, device, p.task, p.language)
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
        if (cancelled) setQueued([])
        else setProject((cur) => (cur?.id === p.id ? { ...cur, complete: true } : cur))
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
        setQueued([])
        setJob({ phase: 'error', projectId: p.id, error: err instanceof Error ? err.message : String(err) })
      }
    },
    [device, tier],
  )

  const handleFile = async (file: File, rest: File[] = []) => {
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
    setOpening(true)
    try {
      await saveProject(p)
      const start = () => {
        setQueued(rest)
        setProject(p)
        setCurrentTime(0)
        setOpening(false)
        refreshList()
        void runJob(p)
      }
      if (queued.length) start()
      else withTransition(start)
    } catch (err) {
      setOpening(false)
      setQueued([])
      toast({ kind: 'error', title: `Could not save ${file.name}`, sub: String(err) })
    }
  }

  // ── Live transcription: the microphone or a tab, transcribed phrase by phrase ──
  const [live, setLive] = useState<LiveState | null>(null)
  const liveRun = useRef<{ projectId: string; capture: LiveCapture; session: Promise<LiveSession | null>; startedAt: number } | null>(null)

  const startLive = async (source: LiveSource) => {
    if (!device || !tier || busy || liveRun.current) return
    let capture: LiveCapture
    try {
      // Straight from the click: the browser asks for permission here.
      capture = await LiveCapture.start(await openSource(source))
    } catch (err) {
      toast({ kind: 'error', title: source === 'mic' ? "Couldn't use the microphone" : "Couldn't share a tab", sub: err instanceof Error ? err.message : String(err) })
      return
    }
    const p: Project = {
      id: newId(),
      name: recordingName(source),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      mediaType: capture.mediaType,
      media: new Blob([], { type: capture.mediaType }),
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
    withTransition(() => {
      setProject(p)
      setCurrentTime(0)
    })
    setJob({ phase: 'live', projectId: p.id })
    setLive({ source, capture, heard: 0, done: 0, loading: 'starting', stopping: false })
    refreshList()
    // Sharing stopped from the browser's own bar ends the session too.
    for (const t of capture.stream.getTracks()) t.addEventListener('ended', () => void stopLiveRef.current())

    const choice = modelForTask(tier, device, task, language)
    const session = transcriber
      .load(choice, (loaded, total) => setLive((l) => l && { ...l, loading: { loaded, total } }))
      .then(() => {
        const s = new LiveSession(
          capture,
          transcriber,
          { language: language === 'auto' ? 'auto' : language, task, vocabulary: vocabulary.trim() || undefined, rules: DEFAULT_RULES },
          {
            onSegments: (segs) => setProject((cur) => (cur?.id === p.id ? { ...cur, segments: [...cur.segments, ...segs], updatedAt: Date.now() } : cur)),
            onLanguage: (code) => setProject((cur) => (cur?.id === p.id ? { ...cur, detectedLanguage: code } : cur)),
            onProgress: (heard, done) => {
              setLive((l) => l && { ...l, heard, done })
              setProject((cur) => (cur?.id === p.id ? { ...cur, duration: heard, processedSeconds: done } : cur))
            },
          },
        )
        setLive((l) => l && { ...l, loading: null })
        s.start()
        return s
      })
      .catch((err) => {
        console.error(err)
        toast({ kind: 'error', title: "Couldn't load the model", sub: `${err instanceof Error ? err.message : String(err)}. The recording is kept.` })
        return null
      })
    liveRun.current = { projectId: p.id, capture, session, startedAt: performance.now() }
  }

  /** Stop, transcribe what's left, and keep the recording as the project's media. */
  const stopLive = async () => {
    const run = liveRun.current
    if (!run) return
    liveRun.current = null
    setLive((l) => l && { ...l, stopping: true })
    const recording = run.capture.stop()
    const session = await run.session
    await session?.finish()
    const heard = run.capture.samples / SAMPLE_RATE
    const media = await remux(await recording)
    setProject((cur) =>
      cur?.id === run.projectId
        ? { ...cur, media, mediaType: media.type || cur.mediaType, duration: heard, processedSeconds: session ? heard : 0, complete: !!session, updatedAt: Date.now() }
        : cur,
    )
    setLive(null)
    setJob({ phase: 'done', projectId: run.projectId })
    refreshList()
    toast({ kind: 'ok', title: 'Recording saved', sub: `${formatClock(heard)} · ${session ? 'transcribed as it played' : 'not transcribed yet'}` })
  }
  // Closing the page would lose the recording: ask first.
  useEffect(() => {
    if (!live) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [live])
  const stopLiveRef = useRef(stopLive)
  useEffect(() => {
    stopLiveRef.current = stopLive
  })

  /** Stop and throw the recording away. */
  const discardLive = async () => {
    const run = liveRun.current
    if (!run) return
    liveRun.current = null
    void run.session.then((s) => s?.cancel())
    await run.capture.stop()
    await deleteProject(run.projectId)
    setLive(null)
    setJob({ phase: 'idle', projectId: null })
    withTransition(() => setProject(null))
    refreshList()
  }

  // Files opened with Hushscribe from the file manager, or shared to it. They
  // can arrive before the device check finishes or while a job runs, so they
  // wait here until a new transcript can start.
  const [incoming, setIncoming] = useState<File | null>(null)
  const opened = useRef<File | null>(null)
  const toldWaiting = useRef<File | null>(null)
  // The latest handleFile, so the effect below needn't re-run on every render.
  const startFile = useRef(handleFile)
  useEffect(() => {
    startFile.current = handleFile
  })
  useEffect(
    () =>
      onLaunch((a) => {
        if ('error' in a) toast({ kind: 'error', title: "Couldn't open that file", sub: a.error })
        else setIncoming(a.file)
      }),
    [],
  )
  useEffect(() => {
    if (!incoming || incoming === opened.current || !device || !tier) return
    if (busy) {
      if (toldWaiting.current !== incoming) toast({ kind: 'info', title: `${incoming.name} is next`, sub: 'It starts when the current transcript finishes.' })
      toldWaiting.current = incoming
      return
    }
    opened.current = incoming
    void startFile.current(incoming)
  }, [incoming, device, tier, busy])

  // Wait for React to apply the last streamed lines, then flush the project
  // before switching files. The ordinary debounced save would be cancelled.
  useEffect(() => {
    if (!queued.length || opening) return
    if (job.phase !== 'done' || !project?.complete || job.projectId !== project.id) return
    let active = true
    void saveProject(project).then(() => {
      if (active) void startFile.current(queued[0], queued.slice(1))
    }, err => {
      if (!active) return
      setQueued([])
      toast({ kind: 'error', title: 'Folder stopped. Could not save the transcript.', sub: String(err) })
    })
    return () => { active = false }
  }, [queued, opening, job.phase, job.projectId, project])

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

  /** A new project with the same recording and timings, each line translated into `to`. */
  const [translateOpen, setTranslateOpen] = useState(false)
  const saveTranslation = async (texts: string[], to: string) => {
    const src = latest.current
    if (!src) return
    const from = src.language === 'auto' ? src.detectedLanguage : src.language
    const p: Project = {
      id: newId(),
      name: `${stripExt(src.name)} (${languageLabel(to)})${src.name.match(/\.[^.]+$/)?.[0] ?? ''}`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      mediaType: src.mediaType,
      media: src.media,
      duration: src.duration,
      language: to,
      translatedFrom: src.translatedFrom ?? from,
      tier: src.tier,
      task: 'transcribe',
      segments: translatedSegments(src.segments, texts),
      // Finished: there's no audio left for Whisper to transcribe.
      processedSeconds: src.duration,
      complete: true,
      peaks: src.peaks,
      rules: src.rules,
      captions: src.captions,
      speakers: src.speakers,
    }
    await saveProject(p)
    setTranslateOpen(false)
    withTransition(() => {
      setProject(p)
      setJob({ phase: 'idle', projectId: p.id })
      setCurrentTime(0)
    })
    refreshList()
    toast({ kind: 'ok', title: `Translated into ${languageLabel(to)}`, sub: `${p.segments.length} lines · a new transcript, the original is unchanged` })
  }

  const openProject = async (id: string) => {
    if (busy) return
    const p = await getProject(id)
    if (p)
      withTransition(() => {
        setProject(p)
        setJob({ phase: 'idle', projectId: p.id })
        setCurrentTime(0)
      })
  }

  const removeProject = async (id: string) => {
    if (busy && job.projectId === id) return
    if (!confirm('Delete this project and its transcript from this device?')) return
    await deleteProject(id)
    if (project?.id === id) setProject(null)
    refreshList()
  }

  // Every transcript edit goes through `edit` so it can be undone.
  const history = useRef(new History<Snapshot>(200, (a, b) => a.segments === b.segments && a.cuts === b.cuts))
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
        history.current.push(snapshotOf(cur))
        return { ...cur, segments: next, updatedAt: Date.now() }
      })
    },
    [],
  )
  /** Change what's cut from the recording, undoably. */
  const editCuts = useCallback((fn: (cuts: Cut[], cur: Project) => Cut[]) => {
    setProject((cur) => {
      if (!cur) return cur
      const before = cur.cuts ?? NO_CUTS
      const next = fn(before, cur)
      if (next === before || JSON.stringify(next) === JSON.stringify(before)) return cur
      history.current.push(snapshotOf(cur))
      return { ...cur, cuts: next, updatedAt: Date.now() }
    })
  }, [])
  // Refresh Undo/Redo once an edit has landed. React may run the updater above later
  // than this call (always, for edits made outside a click, such as from ⌘K or after an await).
  const segmentsNow = project?.segments
  const cutsNow = project?.cuts
  useEffect(() => {
    syncHistory()
  }, [segmentsNow, cutsNow, syncHistory])

  const undoRedo = useCallback(
    (dir: 'undo' | 'redo') => {
      const cur = latest.current
      if (!cur) return
      const snap = dir === 'undo' ? history.current.undo(snapshotOf(cur)) : history.current.redo(snapshotOf(cur))
      if (!snap) return
      const next = { ...cur, segments: snap.segments, cuts: snap.cuts, updatedAt: Date.now() }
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

  const stepUnsureRef = useRef<(dir: 1 | -1) => void>(() => {})
  // App-wide shortcuts. Lines and fields handle their own keys while you type in them.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (mod && k === 'k') {
        e.preventDefault()
        setShortcutsOpen(false)
        window.dispatchEvent(new Event(PALETTE_EVENT))
        return
      }
      if (document.querySelector('dialog[open]')) return
      if (mod && k === 'f' && latest.current) {
        e.preventDefault()
        setFindOpen(true)
        return
      }
      // Step through unsure words, even while editing one.
      if (e.key === 'F8' && !mod) {
        e.preventDefault()
        stepUnsureRef.current(e.shiftKey ? -1 : 1)
        return
      }
      if (isTyping(e.target)) return
      if (e.key === '?' && !mod) {
        e.preventDefault()
        setShortcutsOpen(true)
      } else if (e.key === ' ' && !mod && !ownsSpace(e.target) && mediaRef.current) {
        e.preventDefault()
        togglePlay()
      } else if (mod && (k === 'z' || k === 'y')) {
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
      onCut: (id, text, from, to) => {
        edit((segs) => setText(segs, id, text))
        editCuts((cuts, cur) => {
          const i = cur.segments.findIndex((x) => x.id === id)
          return i < 0 ? cuts : toggleCut(cuts, cur.segments, i, from, to, cur.duration)
        })
      },
    }),
    [seek, edit, editCuts, undoRedo],
  )

  // A live recording has no media until it stops; then the URL follows the new recording.
  const media = project?.media
  const mediaUrl = useMemo(() => (media?.size ? URL.createObjectURL(media) : null), [media])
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

  // Media keys, headset buttons and the lock screen control the open recording.
  const projectName = project ? stripExt(project.name) : null
  useEffect(() => {
    const m = mediaRef.current
    if (!m || !mediaUrl || !projectName) return
    return connectMediaSession(m, projectName, () => latest.current?.segments ?? NO_SEGMENTS)
  }, [mediaUrl, projectName])
  const activeText = useMemo(() => project?.segments.find((s) => s.id === activeId)?.text ?? null, [project?.segments, activeId])
  useEffect(() => showLine(activeText), [activeText, mediaUrl, projectName])
  const isVideo = project?.mediaType.startsWith('video') ?? false
  const cuts = project?.cuts ?? NO_CUTS
  const cutSeconds = useMemo(() => totalCut(cuts), [cuts])
  useSkipCuts(mediaRef, cuts, skipCuts)
  const shortenPauses = () => {
    if (!project) return
    const add = pauseCuts(project.segments, project.duration)
    const next = normalizeCuts([...cuts, ...add], project.duration)
    const saved = totalCut(next) - cutSeconds
    if (saved < 0.05) return toast({ title: 'No long pauses to shorten', sub: 'Every pause is already under a second.' })
    editCuts(() => next)
    toast({ kind: 'ok', title: `Shortened ${add.length} pause${add.length === 1 ? '' : 's'}`, sub: `${saved.toFixed(1)} s shorter · ${MOD}Z undoes it` })
  }
  const restoreCuts = () => editCuts(() => NO_CUTS)

  // Words Whisper was unsure of, leaving out cut ones.
  const unsure = useMemo(() => unsureWords(project?.segments ?? []).filter((u) => !isCut(cuts, u.start, u.end)), [project?.segments, cuts])
  // The pick only counts while its word is still unsure, in this project.
  const picked = pickedRaw && pickedRaw.project === project?.id && unsure.some((u) => u.id === pickedRaw.id && u.index === pickedRaw.index) ? pickedRaw : null
  const unsureRef = useRef(unsure)
  const pickedRef = useRef(picked)
  const projectIdRef = useRef(project?.id)
  useLayoutEffect(() => {
    unsureRef.current = unsure
    pickedRef.current = picked
    projectIdRef.current = project?.id
  })
  const clipEnd = useRef<number | null>(null)
  /** Select the next (or previous) unsure word and play it with a little around it. */
  const goToUnsure = useCallback((u: UnsureWord | null) => {
    if (!u) return
    setShowUnsure(true)
    setPicked((p) => ({ ...u, n: (p?.n ?? 0) + 1, project: projectIdRef.current ?? '' }))
    const m = mediaRef.current
    if (!m) return
    m.currentTime = Math.max(0, u.start - 0.8)
    clipEnd.current = u.end + 0.6
    void m.play()
  }, [])
  const stepUnsure = useCallback(
    (dir: 1 | -1) => {
      const from = pickedRef.current?.start ?? (mediaRef.current?.currentTime ?? 0) - (dir === 1 ? 0.02 : -0.02)
      goToUnsure(nextUnsure(unsureRef.current, from, dir))
    },
    [goToUnsure],
  )
  // Stop the clip shortly after the word.
  useEffect(() => {
    if (clipEnd.current !== null && currentTime >= clipEnd.current) {
      clipEnd.current = null
      mediaRef.current?.pause()
    }
  }, [currentTime])
  /** The picked word is right as it is: stop marking it, and go to the next. */
  const confirmPicked = () => {
    const p = pickedRef.current
    if (!p) return
    edit((segs) => markChecked(segs, p.id, p.index))
    setPicked(null)
    const rest = unsureRef.current.filter((u) => !(u.id === p.id && u.index === p.index))
    goToUnsure(nextUnsure(rest, p.start - 0.02, 1))
  }
  useLayoutEffect(() => {
    stepUnsureRef.current = stepUnsure
  }, [stepUnsure])
  useEffect(() => storeSetting('unsure', showUnsure ? 'on' : 'off'), [showUnsure])
  const renderEdited = (mode: RenderMode) => window.dispatchEvent(new CustomEvent(BURN_EVENT, { detail: mode }))
  const resumable = project && !project.complete && !busy && project.media.size > 0 && project.processedSeconds < project.duration
  const spokenLanguage = project?.language === 'auto' ? project.detectedLanguage : project?.language
  const fillers = useMemo(() => {
    if (!project || busy || spokenLanguage !== 'en' || project.translatedFrom || project.task === 'translate') return []
    return fillerCuts(project.segments, cuts)
  }, [project, busy, spokenLanguage, cuts])
  const removeFillers = () => {
    editCuts((old, cur) => normalizeCuts([...old, ...fillers], cur.duration))
    toast({ kind: 'ok', title: 'Cut filler words', sub: `Review the recording · ${MOD}Z undoes it` })
  }
  const canTranslate = !!project && project.complete && !busy && project.task !== 'translate' && !project.translatedFrom && !!spokenLanguage && spokenLanguage !== 'en'
  const canTranslateText = !!project && project.complete && !busy && !!spokenLanguage && project.segments.length > 0

  const [tab, setTab] = useState('captions')
  const tabs = [
    ...(isVideo ? [{ id: 'captions', label: <><Captions /> Captions</> }] : []),
    { id: 'speakers', label: <><Users /> Speakers</>, badge: shownSpeakers.length ? <span className="badge accent">{shownSpeakers.length}</span> : undefined },
    { id: 'rules', label: <><ListChecks /> Rules</>, badge: issues.size ? <span className="badge warn">{issues.size}</span> : undefined },
    { id: 'summary', label: <><Sparkles /> Summary</> },
  ]
  const shownTab = tabs.some((t) => t.id === tab) ? tab : tabs[0].id

  const renameChapter = (index: number, title: string) =>
    setProject((cur) => (cur?.summary ? { ...cur, summary: { ...cur.summary, chapters: cur.summary.chapters.map((c, i) => (i === index ? { ...c, title } : c)) }, updatedAt: Date.now() } : cur))
  const summaryLanguage = project?.task === 'translate' ? 'en' : spokenLanguage ?? 'en'
  const saveSummary = async () => {
    if (!project?.summary) return
    const name = `${stripExt(project.name)} summary.md`
    const text = summaryMarkdown(stripExt(project.name), project.summary, formatClock, actionItems(project.segments, summaryLanguage))
    try {
      const r = await saveBlob(new Blob([text], { type: 'text/markdown;charset=utf-8' }), name, { description: 'Markdown', mime: 'text/markdown;charset=utf-8', ext: 'md' })
      if (!('cancelled' in r)) toast({ kind: 'ok', title: `Saved ${r.saved}`, sub: r.where === 'file' ? 'Written to the folder you chose' : 'Check your downloads' })
    } catch (err) {
      toast({ kind: 'error', title: `Couldn't save ${name}`, sub: err instanceof Error ? err.message : String(err) })
    }
  }

  const exportAs = async (kind: ExportKind) => {
    if (!project) return
    let file: { blob: Blob; name: string; kind: FileKind }
    const edited = matchEdited && cuts.length > 0
    const segments = edited ? cutSegments(project.segments, cuts) : project.segments
    const duration = edited ? editedDuration(cuts, project.duration) : project.duration
    if (kind === 'ass') {
      const v = mediaRef.current
      const g = isVideo && v?.videoWidth ? frameGeometry(v.videoWidth, v.videoHeight, captions.framing) : { width: 1920, height: 1080 }
      const text = toAss(segments, captions.style, g.width, g.height, shownSpeakers)
      file = { blob: new Blob([text], { type: 'text/x-ssa' }), name: `${stripExt(project.name)}.ass`, kind: { description: 'Styled subtitles', mime: 'text/x-ssa', ext: 'ass' } }
    } else {
      file = exportFile(segments, kind, { name: project.name, language: spokenLanguage, duration }, rules, shownSpeakers)
    }
    const lines = `${segments.length} lines${edited ? ', edited version' : ''}`
    try {
      const r = await saveBlob(file.blob, file.name, file.kind)
      if ('cancelled' in r) return
      toast({ kind: 'ok', title: `Saved ${r.saved}`, sub: r.where === 'file' ? `${lines} · written to the folder you chose` : `${lines} · check your downloads` })
    } catch (err) {
      console.error(err)
      toast({ kind: 'error', title: `Couldn't save ${file.name}`, sub: err instanceof Error ? err.message : String(err) })
    }
  }

  const handleBrowserRequest = (request: BrowserRequest) => {
    if (!project || busy || !['idle', 'done', 'error'].includes(spkJob.phase)) return 'Project unavailable.'
    switch (request.kind) {
      case 'resume':
        if (!resumable) return 'No unfinished transcription to resume.'
        void runJob(project)
        return 'Transcription requested.'
      case 'export':
        if (!project.segments.length) return 'No subtitles to export.'
        void exportAs(request.format)
        return 'Local export requested. Check the browser for the result.'
      case 'rename': {
        const id = 'S' + request.speaker
        if (!shownSpeakers.some(s => s.id === id)) return 'Speaker unavailable.'
        renameSpeaker(id, request.name)
        return 'Speaker renamed.'
      }
    }
  }

  /** Everything the palette can do right now. Built when it opens, so it reads current state. */
  const buildCommands = (): Command[] => {
    const commands: Command[] = []
    const add = (group: string, list: (Omit<Command, 'group'> | false | null | undefined)[]) => {
      for (const c of list) if (c) commands.push({ ...c, group })
    }
    const hasLines = !!project && project.segments.length > 0
    add('Actions', [
      !busy && !!project && { id: 'new', label: 'New transcript', icon: Plus, keywords: 'start upload file drop', run: () => withTransition(() => setProject(null)) },
      hasLines && isVideo && !busy && { id: 'burn', label: 'Export MP4 with captions', icon: Film, keywords: 'burn video render', run: () => window.dispatchEvent(new Event(BURN_EVENT)) },
      !!project && busy && job.phase === 'transcribing' && { id: 'stop', label: 'Stop transcribing', icon: Square, run: () => transcriber.cancel() },
      !busy && !!device && canUseMic() && { id: 'live-mic', label: 'Transcribe the microphone live', icon: Mic, keywords: 'record dictate meeting voice', run: () => void startLive('mic') },
      !busy && !!device && canShareTab() && { id: 'live-tab', label: 'Transcribe a browser tab live', icon: MonitorUp, keywords: 'share meeting stream video record', run: () => void startLive('tab') },
      job.phase === 'live' && { id: 'live-stop', label: 'Stop recording', icon: Square, run: () => void stopLive() },
      resumable && { id: 'resume', label: 'Resume transcription', icon: Play, run: () => runJob(project) },
      unsure.length > 0 && { id: 'unsure-next', label: 'Next unsure word', keys: 'F8', icon: CircleHelp, keywords: 'confidence check proofread wrong mistake', run: () => stepUnsure(1) },
      unsure.length > 0 && { id: 'unsure-show', label: showUnsure ? 'Stop underlining unsure words' : 'Underline unsure words', icon: CircleHelp, keywords: 'confidence', run: () => setShowUnsure((v) => !v) },
      canTranslate && { id: 'english', label: 'Make an English version', icon: Languages, keywords: 'translate', run: makeEnglishVersion },
      canTranslateText && { id: 'translate', label: 'Translate the transcript…', icon: Languages, keywords: 'language subtitles spanish french german', run: () => setTranslateOpen(true) },
    ])
    if (project) {
      add('Edit', [
        { id: 'play', label: 'Play / pause', icon: mediaRef.current?.paused === false ? Pause : Play, keys: 'Space', run: togglePlay },
        canUndo && { id: 'undo', label: 'Undo', icon: Undo2, keys: `${MOD}Z`, run: () => undoRedo('undo') },
        canRedo && { id: 'redo', label: 'Redo', icon: Redo2, keys: `⇧${MOD}Z`, run: () => undoRedo('redo') },
        { id: 'find', label: 'Find and replace', icon: Search, keys: `${MOD}F`, keywords: 'search', run: () => setFindOpen(true) },
        hasLines && issues.size > 0 && !busy && { id: 'fix', label: `Fix ${issues.size} hard-to-read line${issues.size === 1 ? '' : 's'}`, icon: Wand2, keywords: 'rules subtitles', run: () => edit((segs) => fixSegments(segs, rules, project.duration)) },
        issues.size > 0 && { id: 'next-issue', label: 'Next line to check', icon: ArrowDown, keywords: 'rules issue', run: () => (setTab('rules'), nextIssue()) },
        hasLines && !busy && { id: 'speakers', label: shownSpeakers.length ? 'Find speakers again' : 'Find speakers', icon: Users, keywords: 'diarize who', run: () => (setTab('speakers'), void findSpeakers()) },
        fillers.length > 0 && { id: 'fillers', label: 'Cut filler words', icon: Scissors, keywords: 'um uh remove', run: removeFillers },
        hasLines && !busy && { id: 'pauses', label: 'Shorten long pauses', icon: Scissors, keywords: 'cut silence trim edit video', run: shortenPauses },
        cuts.length > 0 && !busy && { id: 'restore-cuts', label: 'Put back everything cut', icon: RotateCcw, keywords: 'restore uncut', run: restoreCuts },
        cuts.length > 0 && { id: 'skip-cuts', label: skipCuts ? 'Play cut parts too' : 'Skip cut parts while playing', icon: Scissors, run: () => setSkipCuts((v) => !v) },
        { id: 'follow', label: follow ? 'Stop following playback' : 'Follow playback', icon: Eye, keywords: 'scroll', run: () => setFollow((f) => !f) },
      ])
      if (hasLines)
        add('Export', [
          { id: 'x-srt', label: 'Export SubRip subtitles (.srt)', icon: Captions, run: () => exportAs('srt') },
          { id: 'x-vtt', label: 'Export WebVTT subtitles (.vtt)', icon: Captions, run: () => exportAs('vtt') },
          { id: 'x-ass', label: 'Export styled subtitles (.ass)', icon: Palette, run: () => exportAs('ass') },
          { id: 'x-docx', label: 'Export Word document (.docx)', icon: FileType2, run: () => exportAs('docx') },
          { id: 'x-md', label: 'Export Markdown (.md)', icon: Hash, run: () => exportAs('md') },
          { id: 'x-txt', label: 'Export plain text (.txt)', icon: FileText, run: () => exportAs('txt') },
          { id: 'x-json', label: 'Export JSON with word timings (.json)', icon: Braces, run: () => exportAs('json') },
          cuts.length > 0 && !busy && isVideo && { id: 'x-cut-video', label: 'Export edited video without captions (.mp4)', icon: Film, keywords: 'cut', run: () => renderEdited('video') },
          cuts.length > 0 && !busy && { id: 'x-cut-audio', label: 'Export edited audio (.m4a)', icon: AudioLines, keywords: 'cut sound', run: () => renderEdited('audio') },
        ])
      add(
        'Go to',
        tabs.map((t) => ({
          id: `tab-${t.id}`,
          label: `${t.id[0].toUpperCase()}${t.id.slice(1)} panel`,
          icon: t.id === 'captions' ? Captions : t.id === 'speakers' ? Users : t.id === 'summary' ? Sparkles : ListChecks,
          run: () => setTab(t.id),
        })),
      )
    }
    add('Preferences', [
      { id: 'theme-dark', label: 'Dark theme', icon: Moon, keywords: 'appearance mode', run: () => setTheme('dark') },
      { id: 'theme-light', label: 'Light theme', icon: Sun, keywords: 'appearance mode', run: () => setTheme('light') },
      { id: 'theme-system', label: 'Match system theme', icon: Monitor, keywords: 'appearance mode auto', run: () => setTheme('system') },
      { id: 'shortcuts', label: 'Keyboard shortcuts', icon: Keyboard, keys: '?', keywords: 'help keys', run: () => setShortcutsOpen(true) },
    ])
    if (!busy)
      add(
        'Projects',
        projects
          .filter((p) => p.id !== project?.id)
          .map((p) => ({ id: `open-${p.id}`, label: p.name, icon: p.mediaType?.startsWith('video') ? Film : AudioLines, keywords: 'open project', run: () => void openProject(p.id) })),
      )
    return commands
  }
  const openPalette = () => setPalette(buildCommands())
  // ⌘K arrives from the shortcut handler as an event; resubscribing each render keeps the commands current.
  useEffect(() => {
    const on = () => (palette ? setPalette(null) : openPalette())
    window.addEventListener(PALETTE_EVENT, on)
    return () => window.removeEventListener(PALETTE_EVENT, on)
  })

  return (
    <div className="app">
      {palette && <CommandPalette commands={palette} onClose={() => setPalette(null)} />}
      {shortcutsOpen && <ShortcutsSheet onClose={() => setShortcutsOpen(false)} />}
      {translateOpen && project && spokenLanguage && (
        <TranslateDialog key={project.id} from={spokenLanguage} segments={project.segments} onDone={(texts, to) => void saveTranslation(texts, to)} onClose={() => setTranslateOpen(false)} />
      )}
      <Sidebar
        projects={projects}
        currentId={project?.id}
        busy={busy}
        onNew={() => withTransition(() => setProject(null))}
        onOpen={openProject}
        onDelete={removeProject}
        onCommand={openPalette}
      />

      <main className="main">
        {!project ? (
          <StartScreen
            device={device}
            tier={tier}
            onTier={(t) => {
              setTier(t)
              storeSetting('tier', t)
              // Instant is English only: picking it means English, unless another language was chosen on purpose.
              if (t === 'instant' && language === 'auto') {
                setLanguage('en')
                storeSetting('language', 'en')
              }
            }}
            language={language}
            onLanguage={(code) => (setLanguage(code), storeSetting('language', code))}
            task={task}
            onTask={(t) => (setTask(t), storeSetting('task', t))}
            vocabulary={vocabulary}
            onVocabulary={(v) => (setVocabulary(v), storeSetting('vocabulary', v))}
            model={model}
            busy={busy}
            onFile={handleFile}
            onFiles={files => void handleFile(files[0], files.slice(1))}
            onLive={(s) => void startLive(s)}
          />
        ) : (
          <section className="workspace">
            <header className="topbar">
              <div className="tb-title">
                <h2 className="p-title" title={project.name}>
                  {project.name}
                </h2>
                <div className="tb-meta">
                  <span className="chip">
                    <Languages />
                    {languageName(spokenLanguage) ?? 'Detecting language…'}
                    {project.language === 'auto' && project.detectedLanguage && ' (detected)'}
                    {project.task === 'translate' && ' → English'}
                  </span>
                  <span className="chip">
                    <Cpu />
                    {device ? modelForTask(project.tier, device, project.task, project.language).label : project.tier}
                  </span>
                  {project.duration > 0 && (
                    <span className="chip">
                      <Clock />
                      {formatClock(project.duration)}
                    </span>
                  )}
                  {project.segments.length > 0 && <span className="chip">{project.segments.length} lines</span>}
                </div>
              </div>
              <div className="tb-actions">
                <button className="ghost icon" onClick={() => undoRedo('undo')} disabled={!canUndo} data-tip="Undo  ⌘Z" aria-label="Undo">
                  <Undo2 />
                </button>
                <button className="ghost icon" onClick={() => undoRedo('redo')} disabled={!canRedo} data-tip="Redo  ⇧⌘Z" aria-label="Redo">
                  <Redo2 />
                </button>
                <button className="ghost icon" onClick={() => setFindOpen(true)} data-tip="Find and replace  ⌘F" aria-label="Find and replace">
                  <Search />
                </button>
                <span className="tb-sep" />
                <ExportMenu
                  disabled={project.segments.length === 0}
                  onExport={exportAs}
                  edited={cuts.length && !busy ? { count: cuts.length, seconds: cutSeconds, match: matchEdited, onMatch: setMatchEdited, isVideo, onMedia: renderEdited } : undefined}
                />
                <BurnButton project={project} settings={captions} speakers={shownSpeakers} cuts={cuts} isVideo={isVideo} disabled={busy} />
              </div>
            </header>

            <div className="player">
              <div className="card media-card">
                {live && job.projectId === project.id && <LivePanel live={live} onStop={() => void stopLive()} onDiscard={() => void discardLive()} />}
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
                    <>
                      <div className="audio-art">
                        <span className="p-icon">
                          <AudioLines />
                        </span>
                        <div className="tb-title">
                          <span className="job-title">Audio recording</span>
                          <span className="job-sub">Click a line or the timeline to jump there</span>
                        </div>
                      </div>
                      <audio ref={mediaRef} src={mediaUrl} controls onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)} />
                    </>
                  ))}
              </div>
              <JobStatus job={job} project={project} />
              <div className="actions">
                {queued.length > 0 && (
                  <button disabled={opening} onClick={() => setQueued([])} title="Finish this file and skip the rest">
                    Clear queue ({queued.length})
                  </button>
                )}
                {busy && job.phase === 'transcribing' && (
                  <button onClick={() => transcriber.cancel()}>
                    <Square /> Stop
                  </button>
                )}
                {resumable && (
                  <button className="primary" onClick={() => runJob(project)}>
                    <Play /> Resume transcription
                  </button>
                )}
                {!busy && <BrowserTools key={project.id} title={project.name} onRequest={handleBrowserRequest} />}
                {canTranslate && (
                  <button onClick={makeEnglishVersion} title="Translate the speech into English with Whisper (makes a new project)">
                    <Languages /> Make an English version
                  </button>
                )}
                {canTranslateText && (
                  <button onClick={() => setTranslateOpen(true)} title="Translate every line into another language, keeping the timings (makes a new project)">
                    <Languages /> Translate…
                  </button>
                )}
              </div>
              <div className="inspector">
                <Tabs tabs={tabs} value={shownTab} onChange={setTab} label="Inspector" />
                <div className="tab-panel" key={shownTab}>
                  {shownTab === 'captions' && <CaptionPanel settings={captions} onChange={setCaptions} hasSpeakers={shownSpeakers.length > 1} />}
                  {shownTab === 'speakers' && (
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
                  )}
                  {shownTab === 'rules' && (
                    <RulesPanel
                      rules={rules}
                      issueCount={issues.size}
                      disabled={busy}
                      onChange={setRules}
                      onFix={() => edit((segs) => fixSegments(segs, rules, project.duration))}
                      onNext={nextIssue}
                    />
                  )}
                  {shownTab === 'summary' && (
                    <SummaryPanel
                      key={project.id}
                      summary={project.summary}
                      segments={project.segments}
                      duration={project.duration}
                      language={summaryLanguage}
                      disabled={busy || !project.complete || project.segments.length === 0}
                      onSummary={(summary) => setProject((cur) => (cur ? { ...cur, summary, updatedAt: Date.now() } : cur))}
                      onSeek={seekOnly}
                      onRename={renameChapter}
                      onSave={saveSummary}
                    />
                  )}
                </div>
              </div>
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
              cuts={cuts}
            />
            <div className="editor" ref={editorRef}>
              {findOpen && (
                <FindBar segments={project.segments} onReplaceOne={replaceOne} onReplaceAll={replaceEvery} onClose={() => setFindOpen(false)} />
              )}
              <div className="editor-head">
                <span>Transcript</span>
                <span className="grow" />
                {cuts.length > 0 ? (
                  <span className="cut-summary" title={`Edited version: ${formatClock(editedDuration(cuts, project.duration))}`}>
                    <Scissors /> {cuts.length} cut{cuts.length === 1 ? '' : 's'}, {seconds(cutSeconds)} shorter
                    <label className="check" title="Jump over cut parts while playing">
                      <input type="checkbox" checked={skipCuts} onChange={(e) => setSkipCuts(e.target.checked)} /> Skip
                    </label>
                    <button className="ghost icon sm" onClick={restoreCuts} disabled={busy} title="Put every cut part back" aria-label="Put all back">
                      <RotateCcw />
                    </button>
                  </span>
                ) : null}
                {unsure.length > 0 && (
                  <span className={`unsure-summary${showUnsure ? '' : ' off'}`}>
                    <button className="ghost sm" onClick={() => setShowUnsure((v) => !v)} aria-pressed={showUnsure} title={showUnsure ? 'Stop underlining words Whisper was unsure of' : 'Underline words Whisper was unsure of'}>
                      <CircleHelp /> {unsure.length} unsure
                    </button>
                    <button className="ghost icon sm" onClick={() => stepUnsure(-1)} title="Previous unsure word (⇧F8)" aria-label="Previous unsure word">
                      <ChevronLeft />
                    </button>
                    <button className="ghost icon sm" onClick={() => stepUnsure(1)} title="Next unsure word: selects it and plays it (F8)" aria-label="Next unsure word">
                      <ChevronRight />
                    </button>
                    {picked && (
                      <button className="ghost icon sm" onClick={confirmPicked} title="This word is right: stop marking it" aria-label="Mark as right">
                        <Check />
                      </button>
                    )}
                  </span>
                )}
                {fillers.length > 0 && (
                  <button className="ghost sm" onClick={removeFillers} title="Cut timed English hesitations like ‘um’ and ‘uh’. Undo to restore them.">
                    <Scissors /> Cut {fillers.length} filler{fillers.length === 1 ? '' : 's'}
                  </button>
                )}
                {project.segments.length > 0 && !busy && (
                  <button className="ghost sm" onClick={shortenPauses} title="Cut every pause over a second down to 0.4 s, including silence at the start and end">
                    <Scissors /> Shorten pauses
                  </button>
                )}
                <span className="faint" data-tip={`Enter splits a line at the cursor · Backspace at the start joins it to the line above · select words and press ${MOD}⇧X to cut them from the video`}>
                  Tips
                </span>
                <label className="check">
                  <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Follow playback
                </label>
              </div>
              {project.segments.length === 0 ? (
                busy ? (
                  <div className="empty" aria-label="Text will appear here as it is transcribed">
                    {[92, 78, 85, 60, 88, 70].map((w, i) => (
                      <div key={i} className="skeleton" style={{ width: `${w}%`, animationDelay: `${i * 0.12}s` }} />
                    ))}
                    <p className="muted small">Text will appear here as it is transcribed…</p>
                  </div>
                ) : (
                  <div className="empty-state">
                    <AudioLines />
                    <p>No speech found.</p>
                  </div>
                )
              ) : (
                <TranscriptEditor
                  segments={project.segments}
                  activeId={activeId}
                  follow={follow}
                  actions={editorActions}
                  issues={issues}
                  speakers={shownSpeakers}
                  live={(job.phase === 'transcribing' || job.phase === 'live') && job.projectId === project.id}
                  cuts={cuts}
                  unsure={showUnsure}
                  pick={picked}
                />
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  )
}

/** A length for people: seconds under a minute, else m:ss. */
const seconds = (s: number) => (s < 59.95 ? `${s.toFixed(1)} s` : formatClock(s))

const languageName = (code?: string) =>
  code ? (LANGUAGES.find(([c]) => c === code)?.[1] ?? new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code) : null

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
