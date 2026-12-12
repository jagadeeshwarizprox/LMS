import { Link } from 'react-router-dom'
import StaffForm, { DOORS } from '../../components/StaffForm'
import ZLogo from '../../components/ZLogo'
import '../../styles/staff-login.css'

/* a still picture of a mentor's day; neutral wording, no real people (product rules) */
const TODAY = [
  { kind: 'Live class', main: '10:00 · Chapter 8 recap', note: 'Group session', tag: 'Held', tone: 'ok' },
  { kind: 'Tasks', main: 'Task 7 · Case study', note: 'A learner · waiting 2 days', tag: 'Review', tone: 'warn' },
  { kind: 'At risk', main: 'One learner', note: 'No sign in for 6 days · 2 overdue tasks', tag: 'Nudge', tone: 'warn' },
  { kind: 'Doubt session', main: '6:00 PM · Chapters 7 and 8', note: '13 booked', tag: 'Today', tone: 'muted' }
]

/** Mentor sign-in (/staff/mentor): the form on white, a mentor's day on navy. */
export default function MentorLogin() {
  return (
    <div className="sl sl-mentor">
      <section className="slm-form">
        <ZLogo tone="ink" className="slm-logo" />
        <div className="slm-form-body">
          <div className="sl-eyebrow">Staff sign-in</div>
          <h1 className="sl-title slm-title">Welcome Team.</h1>
          <StaffForm
            role="MENTOR"
            footer={(
              <p className="slm-foot-links">
                Learner? <Link to="/">Go to the learner sign-in</Link>
                <span aria-hidden="true"> · </span>
                Trouble signing in? Contact your administrator.
              </p>
            )}
          />
        </div>
        <footer className="sl-copy">© {new Date().getFullYear()} zAcademy. All rights reserved.</footer>
      </section>

      <section className="slm-panel sl-navy">
        <span className="sl-arc a1" aria-hidden="true" /><span className="sl-arc a2" aria-hidden="true" />
        <div className="sl-eyebrow cyan">Mentors · Admins · Super admins</div>
        <h2 className="sl-hero-title">
          Every learner <em>reviewed</em>.<br />No learner <em>missed</em>.
        </h2>
        <p className="sl-hero-text">
          One desk for what is waiting on you today: the review queue, the sessions, the
          learners who have gone quiet.
        </p>
        <div className="slm-stats" aria-hidden="true">
          <div><b>24</b><span>learners on your desk</span></div>
          <div><b>6</b><span>tasks waiting</span></div>
          <div><b>3</b><span>at risk tonight</span></div>
        </div>
        <div className="slm-today" aria-hidden="true">
          <div className="slm-today-head">Today</div>
          {TODAY.map((r) => (
            <div key={r.kind} className="slm-today-row">
              <span className="slm-kind">{r.kind}</span>
              <span className="slm-main"><b>{r.main}</b> <span>{r.note}</span></span>
              <span className={`slm-tag ${r.tone}`}>{r.tag}</span>
            </div>
          ))}
        </div>
        <nav className="slm-consoles" aria-label="Staff sign-in pages">
          <span>Consoles</span>
          <Link to={DOORS.MENTOR.path} className="on" aria-current="page">Mentor</Link>
          <Link to={DOORS.ADMIN.path}>Admin</Link>
          <Link to={DOORS.SUPER_ADMIN.path}>Super admin</Link>
        </nav>
      </section>
    </div>
  )
}
