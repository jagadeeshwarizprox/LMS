import { Tag, fmtDate } from './Ui'

/**
 * An announced project's details, as text: what it is, the problem, objectives,
 * skills, outcomes, the five weeks and the modules it needs. Shared by the admin, the
 * mentor and the learner pages, so all three read the same thing.
 */

/** Where the project is in its calendar, in words. */
export function phaseText(o) {
  if (o.status === 'DRAFT') return 'Draft, not visible to learners'
  if (o.status === 'CANCELLED') return 'Cancelled'
  if (o.status === 'COMPLETED') return 'Completed'
  switch (o.phase) {
    case 'UPCOMING': return `Starts ${fmtDate(o.startDate)}`
    case 'RUNNING': return `Week ${o.currentWeek} of ${o.weeksCount}`
    case 'SUBMISSIONS': return `Submission weeks, until ${fmtDate(o.submissionsClose)}`
    case 'CLOSED': return 'Finished'
    default: return 'Dates not set yet'
  }
}

export function StatusBadge({ o }) {
  if (o.status === 'DRAFT') return <Tag kind="mono">Draft</Tag>
  if (o.status === 'CANCELLED') return <Tag kind="stop">Cancelled</Tag>
  if (o.status === 'COMPLETED' || o.phase === 'CLOSED') return <Tag kind="mono">Finished</Tag>
  if (o.phase === 'RUNNING' || o.phase === 'SUBMISSIONS') return <Tag kind="ok">Ongoing</Tag>
  return <Tag kind="ok">Published</Tag>
}

function Block({ title, text }) {
  if (!text) return null
  return (
    <div className="mb-3">
      <div className="eyebrow mb-1">{title}</div>
      <div className="offering-text">{text}</div>
    </div>
  )
}

export default function OfferingDetails({ o, showModules = true }) {
  return (
    <div>
      <div className="offering-facts mb-3">
        <div><span className="muted small d-block">Starts</span>{fmtDate(o.startDate)}</div>
        <div><span className="muted small d-block">Applications close</span>{fmtDate(o.applyBy)}</div>
        <div><span className="muted small d-block">Project weeks</span>{o.weeksCount}, then 2 for submissions</div>
        {o.submissionsClose && (
          <div><span className="muted small d-block">Submissions close</span>{fmtDate(o.submissionsClose)}</div>
        )}
        {o.mentors?.length > 0 && (
          <div><span className="muted small d-block">Mentors</span>{o.mentors.map((m) => m.name).join(', ')}</div>
        )}
      </div>
      {o.status === 'CANCELLED' && o.cancelReason && (
        <div className="locked-note mb-3"><strong>Cancelled:</strong> {o.cancelReason}</div>
      )}
      <Block title="About the project" text={o.description || o.summary} />
      <Block title="The real-world problem" text={o.problemStatement} />
      <Block title="Objectives" text={o.objectives} />
      <Block title="Skills required" text={o.skillsRequired} />
      <Block title="What you will come away with" text={o.expectedOutcomes} />

      {showModules && o.prerequisiteModules?.length > 0 && (
        <div className="mb-3">
          <div className="eyebrow mb-1">Modules needed</div>
          <ul className="list-unstyled mb-0">
            {o.prerequisiteModules.map((m) => (
              <li key={m.moduleId} className="d-flex align-items-center gap-2 py-1">
                <span>{m.name}</span>
                {m.mandatory ? <Tag kind="mono">Mandatory</Tag> : <Tag kind="wait">Recommended</Tag>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {o.weeks?.length > 0 && (
        <div>
          <div className="eyebrow mb-1">Week by week</div>
          <ol className="offering-weeks">
            {o.weeks.map((w) => (
              <li key={w.number}>
                <strong>Week {w.number}{w.title ? `: ${w.title}` : ''}</strong>
                {w.from && <span className="small muted ms-2">{fmtDate(w.from)} to {fmtDate(w.to)}</span>}
                {w.agenda && <div className="small mt-1 offering-text">{w.agenda}</div>}
              </li>
            ))}
            <li>
              <strong>Weeks 6 and 7: submissions only</strong>
              <div className="small mt-1 muted">
                No sessions or doubt slots. Finish and hand in any weekly task still open; mentors keep reviewing.
              </div>
            </li>
          </ol>
        </div>
      )}
    </div>
  )
}
