import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { Tag, fmtDate } from './Ui'

/**
 * The dashboard notification for announced projects. There is no separate inbox: the
 * home page itself says what is new.
 *
 * Learner: every project still taking applications, and any they joined, each with
 * whether they can apply. Mentor: the projects they mentor, with who joined this week.
 * Shows nothing at all when there is nothing to say.
 */
export function LearnerProjectNotice() {
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  useEffect(() => { api.get('/learner/offerings').then(setRows).catch(() => setRows([])) }, [])

  const shown = rows.filter((o) => o.my?.status === 'JOINED'
    || (o.status === 'PUBLISHED' && o.eligibility?.applicationsOpen))
  if (shown.length === 0) return null

  return (
    <section className="card-pib project-notice" aria-label="Project opportunities">
      <div className="eyebrow mb-2">Project opportunities</div>
      {shown.map((o) => (
        <button key={o.id} className="offering-row" onClick={() => navigate(`/learn/opportunities/${o.id}`)}>
          <span className="me-auto text-start">
            <strong>{o.my?.status === 'JOINED' ? o.title : `New project: ${o.title}`}</strong>
            <span className="small muted d-block">
              {o.my?.status === 'JOINED'
                ? `You joined. Starts ${fmtDate(o.startDate)}.`
                : `Starts ${fmtDate(o.startDate)} · apply by ${fmtDate(o.applyBy)}. Open it to see whether you can apply.`}
            </span>
          </span>
          {o.my?.status === 'JOINED' ? <Tag kind="ok">Joined</Tag>
            : o.eligibility?.canApply ? <Tag kind="ok">You can apply</Tag>
            : <Tag kind="wait">Not eligible yet</Tag>}
          <span className="rec-action">Open</span>
        </button>
      ))}
    </section>
  )
}

export function MentorProjectNotice() {
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  useEffect(() => { api.get('/mentor/offerings').then(setRows).catch(() => setRows([])) }, [])

  const shown = rows.filter((o) => o.status === 'PUBLISHED')
  if (shown.length === 0) return null

  return (
    <section className="card-pib project-notice" aria-label="Your projects">
      <div className="eyebrow mb-2">Your projects</div>
      {shown.map((o) => (
        <button key={o.id} className="offering-row" onClick={() => navigate(`/mentor/announced-projects?id=${o.id}`)}>
          <span className="me-auto text-start">
            <strong>{o.title}</strong>
            <span className="small muted d-block">
              {o.joined} joined {'·'} applications close {fmtDate(o.applyBy)}
            </span>
          </span>
          {o.joinedThisWeek > 0 && <Tag kind="ok">{o.joinedThisWeek} new this week</Tag>}
          <span className="rec-action">Open</span>
        </button>
      ))}
    </section>
  )
}
