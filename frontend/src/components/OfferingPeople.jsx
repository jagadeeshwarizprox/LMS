import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { useToast } from '../context/ToastContext'
import { useDialog } from './Dialog'
import { Empty, LoadError, Loading, Tag, TrackTag, fmtDate } from './Ui'

/*
 * Every call spelled out per role, so the wiring check can match each one to its route.
 * The server checks a mentor is on the project either way.
 */
const ROUTES = {
  admin: {
    people: (id) => `/admin/offerings/${id}/people`,
    find: (id, q) => `/admin/offerings/${id}/find-learners?q=${q}`,
    permit: (id) => `/admin/offerings/${id}/permit`,
    revoke: (id) => `/admin/offerings/${id}/revoke-permission`,
    remove: (id) => `/admin/offerings/${id}/remove`
  },
  mentor: {
    people: (id) => `/mentor/offerings/${id}/people`,
    find: (id, q) => `/mentor/offerings/${id}/find-learners?q=${q}`,
    permit: (id) => `/mentor/offerings/${id}/permit`,
    revoke: (id) => `/mentor/offerings/${id}/revoke-permission`,
    remove: (id) => `/mentor/offerings/${id}/remove`
  }
}

/**
 * Who is on one announced project, for its mentors and for admins: everyone who joined,
 * everyone given permission to apply, and everyone removed, with the actions on each.
 *
 * role is whose page this is: 'admin' or 'mentor'.
 */
const LABEL = { JOINED: 'Joined', PERMITTED: 'May apply', REMOVED: 'Removed' }

export default function OfferingPeople({ role, offering, onChanged }) {
  const r = ROUTES[role]
  const toast = useToast()
  const { ask } = useDialog()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [filter, setFilter] = useState('JOINED')
  const [q, setQ] = useState('')
  const [found, setFound] = useState([])

  const load = () => {
    setError(null)
    return api.get(r.people(offering.id)).then(setRows).catch((e) => setError(e.message))
  }
  useEffect(() => { load() }, [offering.id])

  /* the learner search for giving permission, after a pause in typing */
  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return }
    const t = setTimeout(() => {
      api.get(r.find(offering.id, encodeURIComponent(q.trim())))
        .then(setFound).catch(() => setFound([]))
    }, 300)
    return () => clearTimeout(t)
  }, [q, offering.id])

  const live = offering.status === 'PUBLISHED'

  const act = async (url, body, done) => {
    try {
      await api.post(url, body)
      toast.push(done)
      await load()
      onChanged?.()
    } catch (e) { toast.push(e.message, 'bad') }
  }

  const permit = async (p) => {
    const res = await ask({
      title: `Let ${p.name} apply`,
      body: p.modulesComplete
        ? 'They have already completed the mandatory modules, so they can apply without this.'
        : 'They have not completed every mandatory module. With your permission they can apply anyway.',
      fields: [{ name: 'reason', label: 'Why', required: true, placeholder: 'Already works with this in their job' }],
      confirmLabel: 'Give permission'
    })
    if (!res) return
    setQ('')
    setFound([])
    act(r.permit(offering.id), { learnerId: p.learnerId, reason: res.reason }, `${p.name} can now apply.`)
  }

  const revoke = async (p) => {
    const res = await ask({
      title: `Withdraw ${p.name}'s permission`,
      body: 'They have not applied yet. Without the permission they can apply only once their mandatory modules are complete.',
      fields: [{ name: 'reason', label: 'Why (optional)' }],
      confirmLabel: 'Withdraw'
    })
    if (!res) return
    act(r.revoke(offering.id), { learnerId: p.learnerId, reason: res.reason }, 'Permission withdrawn.')
  }

  const remove = async (p) => {
    const res = await ask({
      title: `Remove ${p.name} from the project`,
      intent: 'danger',
      body: offering.allowRejoin
        ? 'Their record is kept. This project lets removed learners apply again by themselves.'
        : 'Their record is kept. They can come back only if you or an admin give them permission again.',
      fields: [{ name: 'reason', label: 'Why', required: true, placeholder: 'Asked to leave the project' }],
      confirmLabel: 'Remove'
    })
    if (!res) return
    act(r.remove(offering.id), { learnerId: p.learnerId, reason: res.reason }, `${p.name} was removed.`)
  }

  if (error) return <LoadError error={error} onRetry={load} />
  if (!rows) return <Loading />

  const counts = rows.reduce((m, r) => ({ ...m, [r.status]: (m[r.status] || 0) + 1 }), {})
  const shown = rows.filter((r) => r.status === filter)

  return (
    <div>
      {live && (
        <div className="mb-3">
          <label className="form-label" htmlFor={`find-${offering.id}`}>Give a learner permission to apply</label>
          <input id={`find-${offering.id}`} className="form-control" value={q}
            onChange={(e) => setQ(e.target.value)} placeholder="Search by name, email or login ID" />
          {found.length > 0 && (
            <ul className="list-unstyled mt-2 mb-0 offering-found">
              {found.map((p) => (
                <li key={p.learnerId} className="d-flex flex-wrap align-items-center gap-2 py-2">
                  <span>
                    <strong>{p.name}</strong>
                    <span className="small muted d-block">{p.email}{p.batch ? ` · ${p.batch}` : ''}</span>
                  </span>
                  {p.track && <TrackTag type={p.track} />}
                  {p.modulesComplete && <Tag kind="ok">Modules complete</Tag>}
                  <span className="ms-auto">
                    {p.status === 'JOINED' ? <Tag kind="ok">Joined</Tag>
                      : p.permitted ? <Tag kind="wait">Already may apply</Tag>
                      : <button className="btn btn-quiet btn-sm" onClick={() => permit(p)}>Give permission</button>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {q.trim().length >= 2 && found.length === 0 && (
            <div className="small muted mt-2">No learner matches that.</div>
          )}
        </div>
      )}

      <div className="d-flex flex-wrap gap-2 mb-3" role="group" aria-label="Show">
        {['JOINED', 'PERMITTED', 'REMOVED'].map((k) => (
          <button key={k} className={`btn btn-sm ${filter === k ? 'btn-pib' : 'btn-quiet'}`}
            onClick={() => setFilter(k)} aria-pressed={filter === k}>
            {LABEL[k]} ({counts[k] || 0})
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <Empty title={filter === 'JOINED' ? 'Nobody has joined yet' : 'Nobody here'}>
          {filter === 'JOINED' ? 'Learners appear here as soon as they apply.' : null}
        </Empty>
      ) : (
        <div className="table-responsive">
          <table className="table table-sm align-middle">
            <thead>
              <tr>
                <th>Learner</th><th>Track</th><th>Batch</th><th>Phone</th>
                <th>{filter === 'REMOVED' ? 'Removed' : filter === 'PERMITTED' ? 'Permission' : 'Joined'}</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.learnerId}>
                  <td>
                    <strong>{p.name}</strong>
                    <span className="small muted d-block">{p.email}</span>
                    {p.status === 'JOINED' && p.why && <span className="small d-block mt-1">"{p.why}"</span>}
                  </td>
                  <td>{p.track ? <TrackTag type={p.track} /> : '—'}</td>
                  <td>{p.batch || '—'}</td>
                  <td className="mono small">{p.phone || '—'}</td>
                  <td className="small">
                    {p.status === 'JOINED' && (
                      <>
                        {fmtDate(p.joinedAt)}
                        {p.joinedOnPermission && <span className="d-block muted">On permission: {p.permitReason}</span>}
                      </>
                    )}
                    {p.status === 'PERMITTED' && <>{p.permitReason}<span className="d-block muted">by {p.permittedBy}</span></>}
                    {p.status === 'REMOVED' && (
                      <>
                        {fmtDate(p.removedAt)}: {p.removeReason}
                        <span className="d-block muted">by {p.removedBy}{p.permitted ? ' · may apply again' : ''}</span>
                      </>
                    )}
                  </td>
                  <td className="text-end">
                    {live && p.status === 'JOINED' && (
                      <button className="btn btn-quiet btn-sm" onClick={() => remove(p)}>Remove</button>
                    )}
                    {live && p.status === 'PERMITTED' && p.permitted && (
                      <button className="btn btn-quiet btn-sm" onClick={() => revoke(p)}>Withdraw</button>
                    )}
                    {live && p.status === 'REMOVED' && !p.permitted && (
                      <button className="btn btn-quiet btn-sm" onClick={() => permit(p)}>Let back in</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
