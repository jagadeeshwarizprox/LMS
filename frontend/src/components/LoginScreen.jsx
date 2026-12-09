import { useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icon'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import '../styles/login.css'

/**
 * The sign-in screen, shared by both doors.
 *
 * Learners sign in at / and staff (mentors, admins, super admins) at /staff. The two
 * look the same now; what differs is the portal sent with the credentials, which the
 * server checks, and where "forgot password" and the switch link go.
 *
 * The left panel is a picture of the product, not a working view, so it is hidden from
 * screen readers and its wording names no subject (the product must not know what it
 * teaches).
 */
export default function LoginScreen({ portal, forgotTo, switchText, switchLinkText, switchTo, extra }) {
  const { signIn } = useAuth()
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [remember, setRemember] = useState(false)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      await signIn(email, password, portal, remember)
    } catch (err) {
      toast.push(err.message, 'bad')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={`zl ${portal === 'STAFF' ? 'zl-staff' : ''}`}>
      <section className="zl-hero">
        <div className="zl-rings" aria-hidden="true">
          <span className="zl-ring r1" /><span className="zl-ring r2" />
          <span className="zl-ring r3" /><span className="zl-ring r4" />
          <span className="zl-ring-dot" />
        </div>

        <div className="zl-hero-top">
          <ZLogo />
          <span className="zl-badge"><i aria-hidden="true" />AI-powered LMS</span>
        </div>

        <h1 className="zl-headline">
          Your Learning. Your Growth.
          <span>Your Future.</span>
        </h1>
        <p className="zl-lede">
          One platform to learn smarter, build practical skills, and achieve more.
        </p>

        <ProductPicture />

        <div className="zl-built">
          <span>Built for</span>
          <span className="zl-chip">Learners</span>
          <span className="zl-chip">Mentors</span>
          <span className="zl-chip">Administrators</span>
        </div>
      </section>

      <section className="zl-side">
        <div className="zl-arcs" aria-hidden="true"><span /><span /><span /></div>

        <div className="zl-form-wrap">
          {portal === 'STAFF'
            ? <h2 className="zl-title">Welcome Team!</h2>
            : <>
                <h2 className="zl-title">Welcome Back!</h2>
                <p className="zl-sub">Continue where your learning journey left off.</p>
              </>}

          <form onSubmit={submit} className="zl-form">
            <label className="zl-label" htmlFor="email">Email address</label>
            <div className="zl-field">
              <Icon name="mail" size={19} />
              <input
                id="email"
                type="text"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                required
              />
            </div>

            <label className="zl-label" htmlFor="password">Password</label>
            <div className="zl-field">
              <Icon name="lock" size={19} />
              <input
                id="password"
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
              />
              <button
                type="button"
                className="zl-eye"
                onClick={() => setShow((v) => !v)}
                aria-label={show ? 'Hide password' : 'Show password'}
                aria-pressed={show}
              >
                <Icon name={show ? 'eyeOff' : 'eye'} size={20} />
              </button>
            </div>

            <div className="zl-row">
              <label className="zl-check">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                <span>Remember me</span>
              </label>
              <Link to={forgotTo} className="zl-forgot">Forgot password?</Link>
            </div>

            <button className="zl-submit" disabled={busy}>
              {busy ? 'Signing In' : 'Sign In'}
              <span className="zl-submit-icon" aria-hidden="true"><Icon name="arrowRight" size={17} strokeWidth={2.4} /></span>
            </button>
          </form>

          <div className="zl-divider" />
          <p className="zl-help">Trouble signing in? Contact your administrator.</p>
          <p className="zl-switch">{switchText} <Link to={switchTo}>{switchLinkText}</Link></p>
          {extra}
        </div>

        <footer className="zl-foot">© {new Date().getFullYear()} Zacademy. All rights reserved.</footer>
      </section>
    </div>
  )
}

/** The Z tile and the wordmark. */
function ZLogo() {
  return (
    <span className="zl-logo" role="img" aria-label="Zacademy">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <defs>
          <linearGradient id="zl-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#1C4FD8" />
            <stop offset="1" stopColor="#071F5E" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="38" height="38" rx="9" fill="url(#zl-g)"
          stroke="rgba(255,255,255,.6)" strokeWidth="1.4" />
        <path d="M11.5 13.5h13.5L12.5 27.5h16" fill="none" stroke="#fff" strokeWidth="4.4"
          strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="29.6" cy="12.2" r="2.7" fill="#19D9F2" />
      </svg>
      <span className="zl-word">academy</span>
    </span>
  )
}

const MODULES = [
  { n: 6, t: 'Core concepts', s: 'done' },
  { n: 7, t: 'Applying the basics', s: 'done' },
  { n: 8, t: 'Putting it together', s: 'now' },
  { n: 9, t: 'Going further', s: 'locked' },
  { n: 10, t: 'Final project', s: 'locked' }
]

/** A still picture of a learner's week: video, modules, teach back, progress, a reviewed task. */
function ProductPicture() {
  return (
    <div className="zl-mock-wrap" aria-hidden="true">
      <div className="zl-mock">
        <div className="zl-card zl-video">
          <div className="zl-screen">
            <span className="zl-pill-dark">Chapter 8 · Watch</span>
            <span className="zl-play"><Icon name="play" size={16} strokeWidth={2} /></span>
            <span className="zl-time">08:24 / 21:10</span>
            <span className="zl-track"><i /></span>
          </div>
          <div className="zl-video-title">Putting it together</div>
          <div className="zl-video-sub">Professional programme</div>
          <div className="zl-tabs">
            <span className="on">Watch</span><span>Test</span><span>Teach back</span><span>Task</span>
          </div>
        </div>

        <div className="zl-card zl-modules">
          <div className="zl-modules-head"><b>Course modules</b><span>7 of 12 complete</span></div>
          {MODULES.map((m) => (
            <div key={m.n} className={`zl-mod ${m.s}`}>
              <span className="zl-mod-icon">
                {m.s === 'done' && <Icon name="check" size={10} strokeWidth={3.4} />}
                {m.s === 'locked' && <Icon name="lock" size={12} strokeWidth={2} />}
              </span>
              <span className="zl-mod-text">{m.n} · {m.t}</span>
              {m.s === 'now' && <span className="zl-now">Now</span>}
            </div>
          ))}
        </div>

        <div className="zl-card zl-teach">
          <div className="zl-teach-top">
            <span className="zl-score">
              <svg viewBox="0 0 44 44">
                <circle cx="22" cy="22" r="19" className="bg" />
                <circle cx="22" cy="22" r="19" className="fg" pathLength="100" strokeDasharray="86 100" />
              </svg>
              <b>86</b>
            </span>
            <div>
              <div className="zl-teach-title">Teach back <span className="zl-tag">AI feedback</span></div>
              <div className="zl-teach-text">One thing to fix: say why each step comes next.</div>
            </div>
          </div>
          <div className="zl-ask">
            <span>Ask a doubt about this chapter</span>
            <span className="zl-ask-btn"><Icon name="up" size={11} strokeWidth={2.6} /></span>
          </div>
        </div>

        <div className="zl-card zl-progress">
          <div className="zl-muted">Course progress</div>
          <div className="zl-big">58%</div>
          <div className="zl-segs">{Array.from({ length: 12 }, (_, i) => <i key={i} className={i < 7 ? 'on' : ''} />)}</div>
          <div className="zl-muted">7 of 12 chapters complete</div>
        </div>

        <div className="zl-card zl-task">
          <span className="zl-avatar">RS</span>
          <div className="zl-task-body">
            <div className="zl-task-title">Task 7 · Case study <span className="zl-tag">Reviewed</span></div>
            <div className="zl-task-text">Mentor review: clean structure. Cover the edge cases before you resubmit.</div>
          </div>
          <div className="zl-rubric">
            <div className="zl-muted">Rubric score</div>
            <div className="zl-rubric-score">8/10</div>
            <span className="zl-bar"><i style={{ width: '100%' }} /></span>
            <span className="zl-bar"><i style={{ width: '80%' }} /></span>
            <span className="zl-bar"><i style={{ width: '60%' }} /></span>
          </div>
        </div>
      </div>
    </div>
  )
}
