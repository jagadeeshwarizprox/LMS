import { useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLearner } from '../../context/LearnerContext'
import { useToast } from '../../context/ToastContext'
import ChapterRows from '../../components/ChapterRows'
import { RoadmapSkeleton } from '../../components/Skeletons'
import { Bar, Empty, Page } from '../../components/Ui'

/**
 * One module of the learner's course: its chapters and their videos.
 *
 * The roadmap lists modules only; this is where a module's chapters are, one click in.
 * It reads the same roadmap the home page does, refreshed on arrival so a chapter just
 * marked completed shows as done.
 */
export default function ModulePage() {
  const { moduleId } = useParams()
  const { roadmap, loading, error, reload } = useLearner()
  const navigate = useNavigate()
  const toast = useToast()

  useEffect(() => { reload() }, [moduleId])

  const back = (
    <button className="btn btn-quiet" onClick={() => navigate('/learn')}>Back to roadmap</button>
  )

  if (error) return <Page title="Module" actions={back}><div className="locked-note">{error}</div></Page>
  if (loading || !roadmap) return <RoadmapSkeleton />

  const m = roadmap.find((x) => x.moduleId === moduleId)
  if (!m) {
    return (
      <Page title="Module" actions={back}>
        <Empty title="This module is not on your roadmap">
          It may not be published yet, or it is not part of your course.
        </Empty>
      </Page>
    )
  }

  const openChapter = (ch) => {
    if (m.locked || ch.locked) {
      toast.push('That chapter is not open yet.', 'bad')
      return
    }
    navigate(`/learn/chapter/${ch.id}`)
  }

  return (
    <Page
      title={m.name}
      lede={m.total > 0 ? `${m.done} of ${m.total} chapters completed` : null}
      actions={back}
    >
      {m.locked ? (
        <div className="locked-note">{m.lockReason || 'This module is not open yet.'}</div>
      ) : (m.chapters || []).length === 0 ? (
        <Empty title="No chapters here yet">Chapters appear here as soon as they are published.</Empty>
      ) : (
        <div className="module">
          <div className="module-head" style={{ cursor: 'default' }}>
            <div className="module-name">Chapters</div>
            <div className="ms-auto"><Bar done={m.done} total={m.total} id={m.moduleId} /></div>
          </div>
          <ChapterRows module={m} onOpen={openChapter} />
        </div>
      )}
    </Page>
  )
}
