import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../../api/client'
import { useLearner } from '../../context/LearnerContext'
import { useToast } from '../../context/ToastContext'
import SecurePlayer from '../../components/SecurePlayer'
import Materials from '../../components/Materials'
import Icon from '../../components/Icon'
import DoubtBlock from '../../components/DoubtBlock'
import ChapterNotes from '../../components/ChapterNotes'
import FaqBlock from '../../components/FaqBlock'
import TabBar from '../../components/TabBar'
import { ChapterSessions, ChapterTask, ChapterTeachBack, ChapterTest } from '../../components/ChapterSteps'
import { FormSkeleton, RoadmapSkeleton } from '../../components/Skeletons'
import { Bar, Card, Empty, Page, Tag } from '../../components/Ui'

/**
 * One module of the learner's course, as a watch page: the player on the left, every
 * chapter of the module on the right. Picking a video on the right plays it on the
 * left without leaving the page; "Expand" hides the list so the player takes the width.
 *
 * The chapter list and what is watched come from the roadmap the home page already
 * loads. The open video is in the address (?topic=) so a refresh stays on it; a chapter
 * with no video yet is opened with ?chapter=. Under the player, tabs hold the playing
 * chapter's test, teach back and task, its doubts, notes and live session recaps, so
 * nothing about a module needs another page. /learn/chapter/:id now sends here.
 */

/* the video to start on: the first one not yet watched in the first chapter not yet
   complete, so a learner coming back carries on where they stopped */
function resumeTopic(chapters) {
  for (const ch of chapters) {
    if (ch.locked || ch.complete) continue
    const t = (ch.topics || []).find((x) => !x.watched && !x.locked)
    if (t) return t.id
  }
  for (const ch of chapters) {
    if (ch.locked) continue
    const t = (ch.topics || []).find((x) => !x.locked)
    if (t) return t.id
  }
  return null
}

export default function ModulePage() {
  const { moduleId } = useParams()
  const [params, setParams] = useSearchParams()
  const { roadmap, error, reload, can } = useLearner()
  const navigate = useNavigate()
  const toast = useToast()

  const [topicData, setTopicData] = useState(null)
  const [topicError, setTopicError] = useState(null)
  /* the video was reached by finishing the one before it (or by a click), so it plays */
  const [autoStart, setAutoStart] = useState(false)
  const [wide, setWide] = useState(false)
  const [openChapters, setOpenChapters] = useState(() => new Set())
  const [busy, setBusy] = useState(false)
  /* watched as this page saw it, ahead of the roadmap catching up */
  const [seenHere, setSeenHere] = useState(() => new Set())

  useEffect(() => { reload() }, [moduleId])

  const m = (roadmap || []).find((x) => x.moduleId === moduleId)
  const chapters = m?.chapters || []

  /* topic id -> { topic, chapter } over the whole module */
  const index = useMemo(() => {
    const out = new Map()
    for (const ch of chapters) for (const t of ch.topics || []) out.set(t.id, { topic: t, chapter: ch })
    return out
  }, [m])

  const asked = params.get('topic')
  /* a chapter asked for by itself: one with nothing to watch yet still has its tabs */
  const askedChapter = chapters.find((c) => c.id === params.get('chapter') && !c.locked)
  const current = asked && index.has(asked) && !index.get(asked).topic.locked
    ? asked
    : askedChapter ? null : resumeTopic(chapters)
  const currentChapter = current ? index.get(current)?.chapter : askedChapter || null

  /* pin the resumed video in the address: otherwise watching it to 95 percent would move
     "the first unwatched video" on to the next one and swap the player mid-play */
  useEffect(() => {
    if (current && asked !== current) setParams({ topic: current }, { replace: true })
  }, [current, asked])

  /* the playing chapter's detail: its questions, scores, task brief and recaps */
  const [chData, setChData] = useState(null)
  const [chSessions, setChSessions] = useState([])
  const [tab, setTab] = useState(null)
  const chId = currentChapter?.id
  const loadChapter = () => {
    if (!chId) return Promise.resolve()
    const want = chId
    return api.get(`/learner/chapters/${want}`)
      .then((d) => setChData((prev) => (d?.chapter?.id === want ? d : prev)))
      .catch(() => {})
  }
  useEffect(() => {
    setChData(null)
    setChSessions([])
    /* the old chapter links can ask for a step (?tab=test); otherwise the first tab */
    setTab(params.get('tab'))
    if (!chId) return
    loadChapter()
    api.get(`/learner/chapters/${chId}/recordings`).then(setChSessions).catch(() => setChSessions([]))
  }, [chId])

  /* the chapter of the playing video is always open in the list */
  useEffect(() => {
    if (!currentChapter) return
    setOpenChapters((s) => (s.has(currentChapter.id) ? s : new Set(s).add(currentChapter.id)))
  }, [currentChapter?.id])

  /* the study heartbeat credits the chapter being watched */
  useEffect(() => {
    if (currentChapter) document.body.dataset.studyChapter = currentChapter.id
    return () => { delete document.body.dataset.studyChapter }
  }, [currentChapter?.id])

  /* load the open video's attachments; a stale answer for a video since left is dropped */
  const loadingFor = useRef(null)
  useEffect(() => {
    if (!current) { setTopicData(null); return }
    loadingFor.current = current
    setTopicData(null)
    setTopicError(null)
    api.get(`/learner/topics/${current}`)
      .then((d) => { if (loadingFor.current === current) setTopicData(d) })
      .catch((e) => { if (loadingFor.current === current) setTopicError(e.message) })
  }, [current])

  const back = (
    <button className="btn btn-quiet" onClick={() => navigate('/learn')}>Back to roadmap</button>
  )

  if (error && !roadmap) return <Page title="Module" actions={back}><div className="locked-note">{error}</div></Page>
  /* only the first load shows the skeleton: a refresh after a video is watched must not
     take the player off the page */
  if (!roadmap) return <RoadmapSkeleton />

  if (!m) {
    return (
      <Page title="Module" actions={back}>
        <Empty title="This module is not on your roadmap">
          It may not be published yet, or it is not part of your course.
        </Empty>
      </Page>
    )
  }

  const isWatched = (t) => t.watched || seenHere.has(t.id)

  const play = (topicId, auto = true) => {
    setAutoStart(auto)
    setParams({ topic: topicId }, { replace: true })
  }

  const toggleChapter = (id) => setOpenChapters((s) => {
    const n = new Set(s)
    if (n.has(id)) n.delete(id); else n.add(id)
    return n
  })

  /* the player reports real progress; 95 percent counts as watched */
  const onWatchProgress = async (pct) => {
    const here = current
    if (pct < 95 || !here) return
    const t = index.get(here)?.topic
    if (!t || isWatched(t)) return
    setSeenHere((s) => new Set(s).add(here))
    try {
      await api.post(`/learner/topics/${here}/watched`)
      await reload()
    } catch (e) {
      /* the server checks the recorded playback and can refuse; say why */
      setSeenHere((s) => { const n = new Set(s); n.delete(here); return n })
      toast.push(e.message, 'bad')
    }
  }

  /* the next video of the same chapter starts by itself; at a chapter's end the player
     stops and "Mark as completed" is right underneath */
  const afterTopic = async () => {
    if (!currentChapter) return
    const ts = currentChapter.topics || []
    const i = ts.findIndex((t) => t.id === current)
    const next = ts.slice(i + 1).find((t) => !t.locked)
    if (next) { play(next.id, true); return }
    /* step by step order: the chapter's test (or teach back, or task) is next */
    if (!currentChapter.markRule) {
      const first = ['test', 'teach', 'task'].find((k) => tabs.some((t) => t.key === k))
      if (first) setTab(first)
    }
    /* the watch lands just before the end; let it, then show the chapter as it stands */
    await new Promise((r) => setTimeout(r, 600))
    reload()
  }

  const ch = currentChapter
  const chTopics = ch?.topics || []
  const chAllWatched = chTopics.length > 0 && chTopics.every(isWatched)
  const nextChapter = ch ? chapters.slice(chapters.indexOf(ch) + 1).find((c) => !c.locked) : null

  const markComplete = async () => {
    if (busy || !ch) return
    setBusy(true)
    try {
      await api.post(`/learner/chapters/${ch.id}/complete`)
      await reload()
      const first = nextChapter && ((nextChapter.topics || []).find((t) => !t.watched && !t.locked)
        || (nextChapter.topics || [])[0])
      if (first) {
        toast.push('Marked as completed. Here is the next chapter.')
        play(first.id, true)
      } else {
        toast.push('Marked as completed. That was the last chapter of this module.')
      }
    } catch (e) {
      toast.push(e.message, 'bad')
      reload()
    } finally { setBusy(false) }
  }

  /* the tabs under the player: the chapter's own steps (optional while markRule is on),
     then doubts, notes and any live session recaps. The steps wait for the chapter's
     detail, which carries the questions and the task brief. */
  const ready = chData && chData.chapter?.id === ch?.id
  const tabs = ch ? [
    ready && chData.chapter.hasQuiz && { key: 'test', label: 'Test', done: !!chData.chapter.testPassed },
    ready && chData.chapter.hasConceptCheck && can('ai_teach_back')
      && { key: 'teach', label: 'Teach back', done: chData.progress?.conceptCheckScore != null },
    ready && chData.chapter.hasTask
      && { key: 'task', label: 'Task', done: chData.progress?.taskStatus === 'APPROVED' },
    { key: 'doubts', label: 'Doubts' },
    { key: 'notes', label: 'My notes' },
    chSessions.length > 0 && { key: 'sessions', label: 'Live sessions' }
  ].filter(Boolean) : []
  const shownTab = tabs.some((t) => t.key === tab) ? tab : tabs[0]?.key

  /* something handed in: the chapter shows the new score, the roadmap its markers */
  const afterStep = async () => { await loadChapter(); reload() }

  const markCard = ch && ch.markRule && chTopics.length > 0 && (
    <div className="watch-mark">
      {ch.complete ? (
        <>
          <Tag kind="ok">Completed</Tag>
          <span className="small muted">You marked this chapter completed.</span>
          {nextChapter && (
            <button className="btn btn-quiet btn-sm ms-auto" onClick={() => {
              const first = (nextChapter.topics || []).find((t) => !t.watched && !t.locked)
                || (nextChapter.topics || [])[0]
              if (first) play(first.id, true)
            }}>
              Next chapter
            </button>
          )}
        </>
      ) : (
        <>
          <span className="small">
            {chAllWatched
              ? 'You have watched every video in this chapter. Mark it as completed to finish it.'
              : 'Watch every video in this chapter, then mark it as completed. The chapter only counts once you do.'}
          </span>
          <button className="btn btn-pib btn-sm ms-auto" disabled={!chAllWatched || busy} onClick={markComplete}>
            {busy ? 'Saving…' : 'Mark as completed'}
          </button>
        </>
      )}
    </div>
  )

  const player = !current ? (
    <div className="locked-note">
      {ch ? 'No video in this chapter yet. Its test, teach back and task are below.'
        : chapters.length === 0
        ? 'No chapters here yet. They appear as soon as they are published.'
        : 'Nothing to watch here yet. Your mentor will know.'}
    </div>
  ) : topicError ? (
    <div className="locked-note">{topicError}</div>
  ) : !topicData ? (
    <FormSkeleton />
  ) : topicData.resources?.length > 0 ? (
    /* the topic's own video is already the first of its attachments */
    <Materials
      key={topicData.topic.id}
      resources={topicData.resources}
      codeRunner={topicData.topic.codeRunner}
      onVideoProgress={onWatchProgress}
      onVideoEnded={afterTopic}
      autoStart={autoStart}
    />
  ) : topicData.topic.videoRef ? (
    <SecurePlayer
      key={topicData.topic.videoRef}
      autoStart={autoStart}
      videoRef={topicData.topic.videoRef}
      poster={topicData.topic.title}
      onProgress={onWatchProgress}
      onEnded={afterTopic}
    />
  ) : (
    <div className="locked-note">Nothing has been attached to this video yet. Your mentor will know.</div>
  )

  return (
    <Page
      title={m.name}
      lede={m.total > 0 ? `${m.done} of ${m.total} chapters completed` : null}
      actions={back}
    >
      {m.locked ? (
        <div className="locked-note">{m.lockReason || 'This module is not open yet.'}</div>
      ) : (
        <div className={`watch-layout${wide ? ' is-wide' : ''}`}>
          <div className="watch-main">
            <Card
              eyebrow={ch ? `Chapter ${String(ch.position).padStart(2, '0')} · ${ch.title}` : null}
              title={topicData?.topic?.title || index.get(current)?.topic?.title || 'Nothing playing'}
              note={topicData?.topic?.summary || null}
              actions={
                <button className="btn btn-quiet btn-sm" onClick={() => setWide((w) => !w)}
                  aria-label={wide ? 'Show the chapter list' : 'Expand the player'}>
                  <Icon name={wide ? 'collapse' : 'expand'} size={15} />
                  <span className="ms-1">{wide ? 'Show chapters' : 'Expand'}</span>
                </button>
              }
            >
              {player}
              {markCard}
            </Card>
            {ch && tabs.length > 0 && (
              <Card>
                <TabBar items={tabs} active={shownTab} onChange={setTab} />
                <div className="watch-tab">
                  {ch.markRule && ['test', 'teach', 'task'].includes(shownTab) && (
                    <div className="small muted mb-3">
                      Optional. The chapter completes with its videos and Mark as completed.
                    </div>
                  )}
                  {/* kept mounted while another tab is open, so a half-written answer survives
                      a look at the notes; a new chapter starts them afresh */}
                  {ready && chData.chapter.hasQuiz && (
                    <div hidden={shownTab !== 'test'}>
                      <ChapterTest key={ch.id} data={chData} onChanged={afterStep} />
                    </div>
                  )}
                  {ready && chData.chapter.hasConceptCheck && can('ai_teach_back') && (
                    <div hidden={shownTab !== 'teach'}>
                      <ChapterTeachBack key={ch.id} data={chData} onChanged={afterStep} />
                    </div>
                  )}
                  {ready && chData.chapter.hasTask && (
                    <div hidden={shownTab !== 'task'}>
                      <ChapterTask key={ch.id} data={chData} onChanged={afterStep} />
                    </div>
                  )}
                  {shownTab === 'doubts' && (
                    <>
                      <DoubtBlock chapterId={ch.id} />
                      <div className="mt-3"><FaqBlock placement="CHAPTER" /></div>
                    </>
                  )}
                  {shownTab === 'notes' && (
                    <>
                      <div className="small muted mb-2">Yours alone. Nobody else reads these.</div>
                      <ChapterNotes chapterId={ch.id} />
                    </>
                  )}
                  {shownTab === 'sessions' && <ChapterSessions sessions={chSessions} />}
                </div>
              </Card>
            )}
          </div>

          {!wide && (
            <aside className="watch-side" aria-label="Chapters in this module">
              <div className="watch-side-head">
                <strong>Chapters</strong>
                <div className="ms-auto"><Bar done={m.done} total={m.total} id={m.moduleId} /></div>
              </div>
              {chapters.length === 0 && (
                <div className="small muted p-3">Chapters appear here as soon as they are published.</div>
              )}
              {chapters.map((c) => {
                const open = openChapters.has(c.id)
                const ts = c.topics || []
                return (
                  <div key={c.id} className={`watch-ch${c.locked ? ' locked' : ''}`}>
                    <button className="watch-ch-head" onClick={() => toggleChapter(c.id)}
                      aria-expanded={open}>
                      <span className="mono chapter-no">{String(c.position).padStart(2, '0')}</span>
                      <span className="watch-ch-title">
                        {c.title}
                        <span className="small muted d-block">
                          {c.complete ? 'Completed'
                            : c.needsMark ? 'Videos watched. Press Mark as completed.'
                            : `${ts.filter(isWatched).length} of ${ts.length} watched`}
                        </span>
                      </span>
                      {c.complete
                        ? <Icon name="check" size={15} />
                        : c.locked ? <Icon name="lock" size={14} /> : null}
                      <span className={`watch-chev${open ? ' open' : ''}`}><Icon name="chevron" size={15} /></span>
                    </button>
                    {open && (
                      <ul className="watch-topics">
                        {ts.length === 0 && <li className="small muted px-3 py-2">Nothing added yet.</li>}
                        {ts.map((t) => (
                          <li key={t.id}>
                            <button
                              className={`watch-topic${t.id === current ? ' is-current' : ''}`
                                + `${isWatched(t) ? ' is-done' : ''}`}
                              disabled={t.locked}
                              aria-current={t.id === current ? 'true' : undefined}
                              onClick={() => play(t.id, true)}
                            >
                              <Icon name={t.locked ? 'lock' : isWatched(t) ? 'check' : 'play'} size={13} />
                              <span className="watch-topic-title">{t.title}</span>
                              {t.durationMin > 0 && <span className="small muted">{t.durationMin} min</span>}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )
              })}
            </aside>
          )}
        </div>
      )}
    </Page>
  )
}
