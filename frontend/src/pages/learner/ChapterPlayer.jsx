import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { api } from '../../api/client'
import { FormSkeleton } from '../../components/Skeletons'
import { LoadError, Page } from '../../components/Ui'

/**
 * /learn/chapter/:id, kept so links from search, Continue watching and the command
 * palette still work. Everything about a chapter (its videos, test, teach back, task,
 * doubts and notes) is on its module's page now, so this only finds the module and
 * sends the learner there, on the chapter's first video not yet watched.
 *
 * A link may ask for a step (state.step: test, teach or task); that tab opens.
 */
export default function ChapterPlayer() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [error, setError] = useState(null)

  const go = () => {
    setError(null)
    api.get(`/learner/chapters/${id}`)
      .then((d) => {
        const moduleId = d?.chapter?.moduleId
        if (!moduleId) { navigate('/learn', { replace: true }); return }
        const ts = d.topics || []
        const first = ts.find((t) => !t.watched && !t.locked) || ts.find((t) => !t.locked)
        const q = new URLSearchParams()
        if (first) q.set('topic', first.id); else q.set('chapter', id)
        if (location.state?.step) q.set('tab', location.state.step)
        navigate(`/learn/module/${moduleId}?${q}`, { replace: true })
      })
      .catch((e) => setError(e.message))
  }

  useEffect(() => { go() }, [id])

  if (error) return <Page title="Chapter"><LoadError error={error} onRetry={go} /></Page>
  return <FormSkeleton />
}
