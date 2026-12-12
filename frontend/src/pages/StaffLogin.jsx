import { Link } from 'react-router-dom'
import Icon from '../components/Icon'
import { DOORS } from '../components/StaffForm'
import ZLogo from '../components/ZLogo'
import '../styles/staff-login.css'

const CONSOLES = [
  { role: 'MENTOR', label: 'Mentor', icon: 'monitor', text: 'My desk · tasks to review · my learners · at risk · sessions' },
  { role: 'ADMIN', label: 'Admin', icon: 'window', text: 'Enrol and import · batches and mentors · week board · access and sharing' },
  { role: 'SUPER_ADMIN', label: 'Super admin', icon: 'gear', text: 'Modules and chapters · courses · rubrics · people · app settings' }
]

/**
 * /staff: picks the staff sign-in page. Each staff role has its own page now
 * (/staff/mentor, /staff/admin, /staff/super-admin); this address stays so older links,
 * bookmarks and "Back to sign in" still land somewhere useful.
 */
export default function StaffLogin() {
  return (
    <div className="sl sl-admin sl-navy">
      <span className="sl-arc a1" aria-hidden="true" /><span className="sl-arc a2" aria-hidden="true" />
      <div className="sla-grid single">
        <section className="sla-left">
          <div className="sla-brand">
            <ZLogo tone="light" />
            <span className="sl-pill"><i aria-hidden="true" />Staff console</span>
          </div>
          <h1 className="sl-hero-title">Choose your <em>console</em>,<br />then sign in.</h1>
          <p className="sl-hero-text">
            Each console opens on what is waiting on you: the mentor's desk, the admin's
            operations board, or the super admin's content and settings.
          </p>
          {CONSOLES.map((c) => (
            <Link key={c.role} to={DOORS[c.role].path} className="sla-console">
              <span className="sla-console-icon"><Icon name={c.icon} size={20} /></span>
              <span className="sla-console-text"><b>{c.label}</b><span>{c.text}</span></span>
              <span className="sla-console-go"><Icon name="arrowRight" size={15} strokeWidth={2.4} /></span>
            </Link>
          ))}
        </section>
      </div>
      <footer className="sl-bottom">
        <span>© {new Date().getFullYear()} zAcademy · Staff access is logged</span>
        <span>Learner? <Link to="/">Go to the learner sign-in</Link></span>
      </footer>
    </div>
  )
}
