import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import Icon from '../../components/Icon'
import OfferingDetails, { phaseText } from '../../components/OfferingDetails'
import { Card, Empty, LoadError, Loading, Page, Tag, fmtDate } from '../../components/Ui'

/**
 * Project opportunities: every announced project, and for each whether this learner can
 * apply. Eligibility comes from their own progress (each mandatory module completed with
 * Mark as completed) or a permission a mentor or admin gave; the page shows which.
 *
 * Applying is joining: there is no selection step.
 */
export default function ProjectOpportunities() {
  const { id } = useParams()
  return id ? <Detail id={id} /> : <List />
}

/** The learner's standing on a project, as a tag. */
export function MyStanding({ o }) {
  const my = o.my
  if (my?.status === 'JOINED') return <Tag kind="ok">Joined</Tag>
  if (my?.status === 'REMOVED') return <Tag kind="stop">Removed</Tag>
  if (o.status === 'CANCELLED') return <Tag kind="stop">Cancelled</Tag>
  if (o.eligibility?.canApply) return <Tag kind="ok">You can apply</Tag>
  if (!o.eligibility?.applicationsOpen) return <Tag kind="mono">Applications closed</Tag>
  return <Tag kind="wait">Not eligible yet</Tag>
}

function List() {
  const navigate = useNavigate()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const load = () => api.get('/learner/offerings').then(setRows).catch((e) => setError(e.message))
  useEffect(() => { load() }, [])

  return (
    <Page title="Project opportunities" lede="Real-world projects you can join. Open one to see whether you can apply.">
      {error ? <LoadError error={error} onRetry={load} />
        : !rows ? <Loading />
        : rows.length === 0 ? (
          <Empty title="No projects announced yet">When a project is announced, it appears here and on your dashboard.</Empty>
        ) : rows.map((o) => (
          <Card key={o.id}>
            <button className="offering-row" onClick={() => navigate(`/learn/opportunities/${o.id}`)}>
              <span className="me-auto text-start">
                <strong>{o.title}</strong>
                {o.category && <span className="small muted"> {'·'} {o.category}</span>}
                {o.summary && <span className="small d-block mt-1">{o.summary}</span>}
                <span className="small muted d-block mt-1">
                  {o.weeksCount} weeks {'·'} starts {fmtDate(o.startDate)} {'·'} apply by {fmtDate(o.applyBy)}
                  {o.mentors?.length > 0 && <> {'·'} mentor{o.mentors.length > 1 ? 's' : ''} {o.mentors.map((m) => m.name).join(', ')}</>}
                </span>
              </span>
              <MyStanding o={o} />
              <span className="rec-action">Open</span>
            </button>
          </Card>
        ))}
    </Page>
  )
}

function Detail({ id }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [o, setO] = useState(null)
  const [error, setError] = useState(null)
  const [applying, setApplying] = useState(false)
  const [form, setForm] = useState({ why: '', understanding: '', similarWork: '' })
  const [busy, setBusy] = useState(false)

  const load = () => api.get(`/learner/offerings/${id}`).then(setO).catch((e) => setError(e.message))
  useEffect(() => { load() }, [id])

  const back = <button className="btn btn-quiet" onClick={() => navigate('/learn/opportunities')}>All projects</button>
  if (error) return <Page title="Project" actions={back}><LoadError error={error} onRetry={load} /></Page>
  if (!o) return <Page title="Project" actions={back}><Loading /></Page>

  const e = o.eligibility || {}
  const mandatory = (o.prerequisiteModules || []).filter((m) => m.mandatory)
  const recommended = (o.prerequisiteModules || []).filter((m) => !m.mandatory)

  const submit = async (ev) => {
    ev.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      await api.post(`/learner/offerings/${id}/apply`, form)
      toast.push('You have joined the project.')
      setApplying(false)
      load()
    } catch (err) { toast.push(err.message, 'bad') }
    finally { setBusy(false) }
  }

  const moduleRow = (m) => (
    <li key={m.moduleId} className="d-flex align-items-center gap-2 py-1">
      <span className={m.complete ? 'elig-ok' : 'elig-no'} aria-hidden="true">
        <Icon name={m.complete ? 'check' : 'close'} size={14} />
      </span>
      <span>{m.name}</span>
      <span className="small muted ms-auto">
        {m.complete ? 'Completed' : `${m.done || 0} of ${m.total || 0} chapters completed`}
      </span>
    </li>
  )

  return (
    <Page title={o.title} lede={<>{o.category ? `${o.category} · ` : ''}{phaseText(o)}</>} actions={back}>
      <Card title="Can you apply?">
        <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
          <MyStanding o={o} />
          <span>{e.message}</span>
        </div>
        {o.my?.status === 'JOINED' && (
          <div className="small muted mb-2">
            You joined on {fmtDate(o.my.joinedAt)}. The next step, the NDA, will appear here.
          </div>
        )}
        {o.my?.status === 'REMOVED' && o.my.removeReason && (
          <div className="locked-note mb-2">Removed on {fmtDate(o.my.removedAt)}: {o.my.removeReason}</div>
        )}
        {mandatory.length > 0 && (
          <>
            <div className="eyebrow mt-3 mb-1">Mandatory modules</div>
            <ul className="list-unstyled mb-0">{mandatory.map(moduleRow)}</ul>
          </>
        )}
        {recommended.length > 0 && (
          <>
            <div className="eyebrow mt-3 mb-1">Recommended (not needed to apply)</div>
            <ul className="list-unstyled mb-0">{recommended.map(moduleRow)}</ul>
          </>
        )}
        {mandatory.length === 0 && (
          <div className="small muted mt-2">
            {o.modulesRequired === false
              ? 'Any learner can apply to this project. The modules above are recommended.'
              : 'This project has no mandatory modules.'}
          </div>
        )}
        {e.permitted && !e.modulesComplete && o.my?.status !== 'JOINED' && (
          <div className="small mt-2">A mentor has given you permission to apply.</div>
        )}

        {e.canApply && !applying && (
          <button className="btn btn-pib mt-3" onClick={() => setApplying(true)}>Apply now</button>
        )}
        {e.canApply && applying && (
          <form className="mt-3" onSubmit={submit}>
            <div className="row">
              <div className="col-md-4 mb-3">
                <label className="form-label" htmlFor="ap-name">Name</label>
                <input id="ap-name" className="form-control" value={o.me?.name || ''} readOnly />
              </div>
              <div className="col-md-4 mb-3">
                <label className="form-label" htmlFor="ap-email">Email</label>
                <input id="ap-email" className="form-control" value={o.me?.email || ''} readOnly />
              </div>
              <div className="col-md-4 mb-3">
                <label className="form-label" htmlFor="ap-phone">Contact number</label>
                <input id="ap-phone" className="form-control" value={o.me?.phone || ''} readOnly />
              </div>
            </div>
            <div className="mb-3">
              <label className="form-label" htmlFor="ap-why">Why do you want to join this project?</label>
              <textarea id="ap-why" className="form-control" rows={3} required minLength={10}
                value={form.why} onChange={(ev) => setForm((f) => ({ ...f, why: ev.target.value }))} />
            </div>
            <div className="mb-3">
              <label className="form-label" htmlFor="ap-und">What do you already understand about this kind of problem?</label>
              <textarea id="ap-und" className="form-control" rows={3}
                value={form.understanding} onChange={(ev) => setForm((f) => ({ ...f, understanding: ev.target.value }))} />
            </div>
            <div className="mb-3">
              <label className="form-label" htmlFor="ap-sim">Have you worked on a similar project before? Tell us briefly.</label>
              <textarea id="ap-sim" className="form-control" rows={2}
                value={form.similarWork} onChange={(ev) => setForm((f) => ({ ...f, similarWork: ev.target.value }))} />
            </div>
            <div className="d-flex gap-2">
              <button className="btn btn-pib" type="submit" disabled={busy || form.why.trim().length < 10}>
                {busy ? 'Applying…' : 'Apply and join'}
              </button>
              <button className="btn btn-quiet" type="button" onClick={() => setApplying(false)} disabled={busy}>
                Not now
              </button>
            </div>
          </form>
        )}
      </Card>

      <Card title="About this project">
        <OfferingDetails o={o} showModules={false} />
      </Card>
    </Page>
  )
}
