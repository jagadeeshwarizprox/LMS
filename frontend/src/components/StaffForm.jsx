import { useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icon'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'

/* one sign-in page per staff role; the role's own page is where it is sent back to */
export const DOORS = {
  MENTOR: { path: '/staff/mentor', name: 'mentor' },
  ADMIN: { path: '/staff/admin', name: 'admin' },
  SUPER_ADMIN: { path: '/staff/super-admin', name: 'super admin' }
}

const CONSOLE_LABELS = { MENTOR: 'Mentor', ADMIN: 'Admin', SUPER_ADMIN: 'Super admin' }

/**
 * Links to the other two staff sign-in pages, so someone on the wrong page moves
 * straight to the right one instead of going back to /staff. `tone` is "dark" on navy,
 * "light" on the pale super admin page.
 */
export function ConsoleSwitch({ current, tone = 'dark' }) {
  return (
    <nav className={`sl-switch ${tone}`} aria-label="Other staff sign-in pages">
      <span>Other consoles</span>
      {Object.keys(DOORS).filter((r) => r !== current).map((r) => (
        <Link key={r} to={DOORS[r].path}>{CONSOLE_LABELS[r]}</Link>
      ))}
    </nav>
  )
}

/**
 * The staff sign-in form, shared by the mentor, admin and super admin pages; each page
 * styles it through its own wrapper class.
 *
 * `role` is who the page is for. Anyone else is signed back out by the sign-in itself
 * (AuthContext), and the form then says which page is theirs instead of a bare refusal.
 */
export default function StaffForm({ role, buttonLabel = 'Sign in', footer }) {
  const { signIn } = useAuth()
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [remember, setRemember] = useState(false)
  const [busy, setBusy] = useState(false)
  const [wrongDoor, setWrongDoor] = useState(null)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setWrongDoor(null)
    try {
      await signIn(email, password, 'STAFF', remember, [role])
    } catch (err) {
      if (err.wrongDoor && DOORS[err.wrongDoor]) setWrongDoor(err.wrongDoor)
      else toast.push(err.message, 'bad')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="sf">
      <label className="sf-label" htmlFor="staff-id">Staff ID or email</label>
      <div className="sf-field">
        <Icon name="mail" size={17} />
        <input
          id="staff-id"
          type="text"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@zprox.ai"
          required
        />
      </div>

      <label className="sf-label" htmlFor="staff-pw">Password</label>
      <div className="sf-field">
        <Icon name="lock" size={17} />
        <input
          id="staff-pw"
          type={show ? 'text' : 'password'}
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter your password"
          required
        />
        <button
          type="button"
          className="sf-eye"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? 'Hide password' : 'Show password'}
          aria-pressed={show}
        >
          <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
        </button>
      </div>

      <div className="sf-row">
        <label className="sf-check">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>Remember me</span>
        </label>
        <Link to="/forgot?staff=1" className="sf-forgot">Forgot password?</Link>
      </div>

      {wrongDoor && (
        <div className="sf-wrong" role="alert">
          This page is for {DOORS[role].name}s, and your account is a {DOORS[wrongDoor].name} account.{' '}
          <Link to={DOORS[wrongDoor].path}>Go to the {DOORS[wrongDoor].name} sign-in</Link>
        </div>
      )}

      <button className="sf-submit" disabled={busy}>
        {busy ? 'Signing in' : buttonLabel}
        <span className="sf-submit-icon" aria-hidden="true"><Icon name="arrowRight" size={15} strokeWidth={2.4} /></span>
      </button>
      {footer}
    </form>
  )
}
