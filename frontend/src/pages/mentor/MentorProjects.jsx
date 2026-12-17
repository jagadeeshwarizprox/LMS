import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../api/client'
import OfferingDetails, { StatusBadge, phaseText } from '../../components/OfferingDetails'
import OfferingPeople from '../../components/OfferingPeople'
import ApplicantSheetButton from '../../components/ApplicantSheetButton'
import { Card, Empty, LoadError, Loading, Page, fmtDate } from '../../components/Ui'

/**
 * The announced projects this mentor is assigned to: who joined (with track, batch and
 * contact), giving permission to apply, removing a learner, and one download of every
 * applicant across them.
 */
export default function MentorProjects() {
  const [params, setParams] = useSearchParams()
  const id = params.get('id')
  return id
    ? <Detail id={id} onBack={() => setParams({})} />
    : <List onOpen={(oid) => setParams({ id: oid })} />
}

function List({ onOpen }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const load = () => api.get('/mentor/offerings').then(setRows).catch((e) => setError(e.message))
  useEffect(() => { load() }, [])

  return (
    <Page
      title="My projects"
      lede="Announced projects you mentor, and the learners who joined them."
      actions={<ApplicantSheetButton role="mentor" />}
    >
      {error ? <LoadError error={error} onRetry={load} />
        : !rows ? <Loading />
        : rows.length === 0 ? (
          <Empty title="No projects yet">When an admin assigns you to an announced project, it appears here.</Empty>
        ) : rows.map((o) => (
          <Card key={o.id}>
            <button className="offering-row" onClick={() => onOpen(o.id)}>
              <span className="me-auto text-start">
                <strong>{o.title}</strong>
                <span className="small muted d-block">
                  {o.category ? `${o.category} · ` : ''}{phaseText(o)} {'·'} applications close {fmtDate(o.applyBy)}
                </span>
              </span>
              <StatusBadge o={o} />
              <span className="mono">{o.joined} joined</span>
              {o.joinedThisWeek > 0 && <span className="tag tag-ok">{o.joinedThisWeek} new this week</span>}
              {o.permitted > 0 && <span className="small muted">{o.permitted} may apply</span>}
            </button>
          </Card>
        ))}
    </Page>
  )
}

function Detail({ id, onBack }) {
  const [o, setO] = useState(null)
  const [error, setError] = useState(null)
  const load = () => api.get(`/mentor/offerings/${id}`).then(setO).catch((e) => setError(e.message))
  useEffect(() => { load() }, [id])

  const back = <button className="btn btn-quiet" onClick={onBack}>My projects</button>
  if (error) return <Page title="Project" actions={back}><LoadError error={error} onRetry={load} /></Page>
  if (!o) return <Page title="Project" actions={back}><Loading /></Page>

  return (
    <Page title={o.title} lede={<>{o.category ? `${o.category} · ` : ''}{phaseText(o)}</>} actions={back}>
      <div className="d-flex align-items-center gap-2 mb-3"><StatusBadge o={o} /></div>
      <Card title="Learners" note="Everyone who joined, anyone given permission to apply, and anyone removed.">
        <OfferingPeople role="mentor" offering={o} onChanged={load} />
      </Card>
      <Card title="Details">
        <OfferingDetails o={o} />
      </Card>
    </Page>
  )
}
