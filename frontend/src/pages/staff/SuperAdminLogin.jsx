import { Link } from 'react-router-dom'
import StaffForm, { ConsoleSwitch } from '../../components/StaffForm'
import ZLogo from '../../components/ZLogo'
import '../../styles/staff-login.css'

const DESKS = [
  { who: 'Mentor', title: 'Your desk', text: "Tasks to review, learners at risk, today's sessions, in the order they will bite." },
  { who: 'Admin', title: 'Operations', text: 'Enrol and import learners, staff batches, release the week, watch access and sharing.' },
  { who: 'Super admin', title: 'Content and settings', text: 'Modules, chapters, courses, rubrics, people and the settings that change live.' }
]

/** Super admin sign-in (/staff/super-admin): navy band, the three desks, the form card. */
export default function SuperAdminLogin() {
  return (
    <div className="sl sl-super">
      <header className="sls-band sl-navy">
        <span className="sl-arc a1" aria-hidden="true" />
        <div className="sls-top">
          <ZLogo tone="light" />
          <nav className="sls-nav" aria-label="Sign-in pages">
            <Link to="/staff" className="on"><b>Staff</b> sign-in</Link>
            <Link to="/">Learner sign-in</Link>
            <Link to="/forgot?staff=1">Help</Link>
          </nav>
        </div>
        <div className="sls-hero">
          <h1 className="sl-hero-title">Run the programme.<br /><em>Miss no one.</em></h1>
          <p className="sl-hero-text">
            Mentors, admins and super admins sign in here. Learners have their own door.
          </p>
        </div>
      </header>

      <div className="sls-body">
        <div className="sls-desks">
          {DESKS.map((d) => (
            <div key={d.who} className="sls-desk">
              <div className="sl-eyebrow">{d.who}</div>
              <b>{d.title}</b>
              <p>{d.text}</p>
            </div>
          ))}
        </div>

        <section className="sl-card sls-card">
          <div className="sl-eyebrow">Staff console</div>
          <h2 className="sl-title">Sign in</h2>
          <p className="sl-sub">Your console opens according to your role.</p>
          <StaffForm
            role="SUPER_ADMIN"
            footer={<p className="sl-trouble">Trouble signing in? Contact your administrator.</p>}
          />
        </section>
      </div>

      <footer className="sl-bottom light">
        <span>© {new Date().getFullYear()} zAcademy · zPROx.AI · Staff access is logged</span>
        <ConsoleSwitch current="SUPER_ADMIN" tone="light" />
        <span>Learner? <Link to="/">Go to the learner sign-in</Link></span>
      </footer>
    </div>
  )
}
