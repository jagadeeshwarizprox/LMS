import { Link } from 'react-router-dom'
import Icon from '../../components/Icon'
import StaffForm, { ConsoleSwitch } from '../../components/StaffForm'
import ZLogo from '../../components/ZLogo'
import '../../styles/staff-login.css'

/** Admin sign-in (/staff/admin): navy page, the admin console card, the form on the right. */
export default function AdminLogin() {
  return (
    <div className="sl sl-admin sl-navy">
      <span className="sl-arc a1" aria-hidden="true" /><span className="sl-arc a2" aria-hidden="true" />
      <div className="sla-grid">
        <section className="sla-left">
          <div className="sla-brand">
            <ZLogo tone="light" />
            <span className="sl-pill"><i aria-hidden="true" />Staff console</span>
          </div>
          <h1 className="sl-hero-title">Choose your <em>console</em>,<br />then sign in.</h1>
          <p className="sl-hero-text">
            Your console opens on what is waiting on you: the admin's operations board.
          </p>
          <div className="sla-console on" aria-hidden="true">
            <span className="sla-console-icon"><Icon name="window" size={20} /></span>
            <span className="sla-console-text">
              <b>Admin</b>
              <span>Enrol and import · batches and mentors · week board · access and sharing</span>
            </span>
            <span className="sla-console-go"><Icon name="arrowRight" size={15} strokeWidth={2.4} /></span>
          </div>
        </section>

        <section className="sl-card sla-card">
          <span className="sl-tag"><i aria-hidden="true" />Admin console</span>
          <h2 className="sl-title">Sign in</h2>
          <p className="sl-sub">Use your staff ID or email.</p>
          <StaffForm
            role="ADMIN"
            buttonLabel="Open my desk"
            footer={<p className="sl-trouble">Trouble signing in? Contact your administrator.</p>}
          />
        </section>
      </div>
      <footer className="sl-bottom">
        <span>© {new Date().getFullYear()} zAcademy · Staff access is logged</span>
        <ConsoleSwitch current="ADMIN" tone="dark" />
        <span>Learner? <Link to="/">Go to the learner sign-in</Link></span>
      </footer>
    </div>
  )
}
