import { AudioLines, Captions, Clock, Cpu, Languages, ListChecks, Redo2, Search, Square, Undo2, Users, Play } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { BurnButton } from './components/BurnButton'
import { CaptionPanel } from './components/CaptionPanel'
import { CaptionStage } from './components/CaptionStage'
import { ExportMenu, type ExportKind } from './components/ExportMenu'
import { FindBar } from './components/FindBar'
import { JobStatus, type Job } from './components/JobStatus'
import { RulesPanel } from './components/RulesPanel'
import { Sidebar } from './components/Sidebar'
import { SpeakersPanel, type SpeakerJob } from './components/SpeakersPanel'
import { StartScreen } from './components/StartScreen'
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
import { downloadBlob, downloadExport, formatClock, stripExt } from './lib/export'
import { frameGeometry } from './lib/frame'
import { defaultTier, detectDevice, LANGUAGES, modelForTask, type DeviceInfo } from './lib/models'
import { newId } from './lib/segments'
import { Transcriber } from './lib/transcriber'
import { Diarizer } from './lib/diarizer'
import { activeSpeakers, applyDiarization, mergeSpeaker, nextSpeakerId, setSpeaker, speakerColor } from './lib/speakers'
import { DEFAULT_RULES, type ModelTier, type Project, type Segment, type SubtitleRules } from './lib/types'
import { Tabs } from './ui/Tabs'
import { toast } from './ui/toast'

const transcriber = new Transcriber()
const diarizer = new Diarizer()
const NO_SEGMENTS: Segment[] = []
const storedSetting = (key: string) => localStorage.getItem(`hushscribe.${key}`)
const storeSetting = (key: string, v: string) => localStorage.setItem(`hushscribe.${key}`, v)

/** Swap screens with a cross-fade where the browser supports view transitions. */
function withTransition(update: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
  if (!doc.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return update()
  doc.startViewTransition(() => flushSync(update))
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
    withTransition(() => {
      setProject(p)
      setCurrentTime(0)
    })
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

  const [tab, setTab] = useState('captions')
  const tabs = [
    ...(isVideo ? [{ id: 'captions', label: <><Captions /> Captions</> }] : []),
    { id: 'speakers', label: <><Users /> Speakers</>, badge: shownSpeakers.length ? <span className="badge accent">{shownSpeakers.length}</span> : undefined },
    { id: 'rules', label: <><ListChecks /> Rules</>, badge: issues.size ? <span className="badge warn">{issues.size}</span> : undefined },
  ]
  const shownTab = tabs.some((t) => t.id === tab) ? tab : tabs[0].id

  const exportAs = (kind: ExportKind) => {
    if (!project) return
    const base = stripExt(project.name)
    if (kind === 'ass') {
      const v = mediaRef.current
      const g = isVideo && v?.videoWidth ? frameGeometry(v.videoWidth, v.videoHeight, captions.framing) : { width: 1920, height: 1080 }
      const text = toAss(project.segments, captions.style, g.width, g.height, shownSpeakers)
      downloadBlob(new Blob([text], { type: 'text/x-ssa' }), `${base}.ass`)
    } else {
      downloadExport(project.segments, kind, { name: project.name, language: spokenLanguage, duration: project.duration }, rules, shownSpeakers)
    }
    toast({ kind: 'ok', title: `Saved ${base}.${kind}`, sub: `${project.segments.length} lines · check your downloads` })
  }

  return (
    <div className="app">
      <Sidebar
        projects={projects}
        currentId={project?.id}
        busy={busy}
        onNew={() => withTransition(() => setProject(null))}
        onOpen={openProject}
        onDelete={removeProject}
      />

      <main className="main">
        {!project ? (
          <StartScreen
            device={device}
            tier={tier}
            onTier={(t) => (setTier(t), storeSetting('tier', t))}
            language={language}
            onLanguage={(code) => (setLanguage(code), storeSetting('language', code))}
            task={task}
            onTask={(t) => (setTask(t), storeSetting('task', t))}
            vocabulary={vocabulary}
            onVocabulary={(v) => (setVocabulary(v), storeSetting('vocabulary', v))}
            model={model}
            busy={busy}
            onFile={handleFile}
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
                    {device ? modelForTask(project.tier, device, project.task).label : project.tier}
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
                <ExportMenu disabled={project.segments.length === 0} onExport={exportAs} />
                {isVideo && <BurnButton project={project} settings={captions} speakers={shownSpeakers} disabled={busy} />}
              </div>
            </header>

            <div className="player">
              <div className="card media-card">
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
                {canTranslate && (
                  <button onClick={makeEnglishVersion} title="Translate the speech into English with Whisper (makes a new project)">
                    <Languages /> Make an English version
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
            />
            <div className="editor" ref={editorRef}>
              {findOpen && (
                <FindBar segments={project.segments} onReplaceOne={replaceOne} onReplaceAll={replaceEvery} onClose={() => setFindOpen(false)} />
              )}
              <div className="editor-head">
                <span>Transcript</span>
                <span className="grow" />
                <span className="faint" data-tip="Enter splits a line at the cursor · Backspace at the start joins it to the line above">
                  Editing tips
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
                  live={job.phase === 'transcribing' && job.projectId === project.id}
                />
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  )
}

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
