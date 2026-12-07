import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../api/client'
import { COUNTRY_CODES, DEFAULT_COUNTRY_CODE, emailError, phoneError } from '../../api/validators'

/* a fresh enrol form; a function so the date is today's each time it is opened */
const emptyEnrol = () => ({
  fullName: '', email: '', phone: '', whatsapp: '',
  phoneCountry: DEFAULT_COUNTRY_CODE, whatsappCountry: DEFAULT_COUNTRY_CODE,
  bundleId: '', trackType: 'PREMIUM', batchId: '', mentorId: '',
  joinedOn: new Date().toISOString().slice(0, 10)
})
import { useToast } from '../../context/ToastContext'
import { useDialog } from '../../components/Dialog'
import { useAuth } from '../../context/AuthContext'
import Avatar from '../../components/Avatar'
import { TableSkeleton } from '../../components/Skeletons'
import Pager, { useDebounced, usePagedList } from '../../components/Pager'
import { Card, Empty, Page, Tag, TrackTag, fmtDateTime } from '../../components/Ui'

export default function Register() {
  const toast = useToast()
  const { ask } = useDialog()
  const { user } = useAuth()
  const isSuper = user?.role === 'SUPER_ADMIN'
  const [mentors, setMentors] = useState([])
  const [track, setTrack] = useState('')
  const [q, setQ] = useState('')
  const [batchFilter, setBatchFilter] = useState('')
  const [onboarded, setOnboarded] = useState('')
  /* the Mentors screen links in here with ?mentorId=, so clicking a mentor's name shows
     their learners instead of leaving you to scan the whole register by eye */
  const [params, setParams] = useSearchParams()
  const mentorFilter = params.get('mentorId') || ''
  const [enrol, setEnrol] = useState(emptyEnrol)
  const [showEnrol, setShowEnrol] = useState(false)
  const [courses, setCourses] = useState([])
  const [batches, setBatches] = useState([])
  /* what will be issued, fetched as they type the name, so nobody has to guess */
  const [preview, setPreview] = useState(null)
  /* what WAS issued, kept on screen until dismissed: this is the one moment the
     password is readable, and an admin is usually on the phone when it appears */
  const [issued, setIssued] = useState(null)
  const [lockouts, setLockouts] = useState([])
  /* the device list for one learner, opened from their row. Nothing is fetched until
     an admin asks, because it is only ever needed for the person on the phone */
  const [devices, setDevices] = useState(null)

  const loadLockouts = () =>
    api.get('/admin/access/lockouts').then(setLockouts).catch(() => setLockouts([]))

  const unlock = async (row) => {
    try {
      await api.post('/admin/access/lockouts/unlock', { email: row.email })
      toast.push(`${row.email} can sign in again.`)
      await loadLockouts()
    } catch (e) { toast.push(e.message, 'bad') }
  }

  /* "it says I am on too many devices" is a sign-in problem, so it is answered from
     the same page as the password reset and the unlock rather than a separate screen */
  const openDevices = async (l) => {
    setDevices({ learner: l, rows: null })
    try {
      setDevices({ learner: l, rows: await api.get(`/admin/access/users/${l.userId}/devices`) })
    } catch (e) {
      toast.push(e.message, 'bad')
      setDevices(null)
    }
  }

  const releaseDevice = async (row) => {
    const ok = await ask({
      title: 'Release this device?',
      body: 'It frees a slot straight away. It is not a block: if they sign in from that '
        + 'same device again it simply registers again.',
      confirmLabel: 'Release'
    })
    if (!ok) return
    try {
      await api.post(`/admin/access/devices/${row.id}/release`, {})
      toast.push('Device released.')
      await openDevices(devices.learner)
    } catch (e) { toast.push(e.message, 'bad') }
  }

  /* the sharing kill switch: every session ends now, nothing on the record changes */
  const toggleSuspend = async (l) => {
    if (l.suspended) {
      const ok = await ask({ title: `Restore ${l.name}?`, body: 'They can sign in again straight away.', confirmLabel: 'Restore' })
      if (!ok) return
      try {
        await api.post(`/admin/access/users/${l.userId}/suspend`, { suspended: false })
        toast.push(`${l.name} can sign in again.`)
        await load()
      } catch (e) { toast.push(e.message, 'bad') }
      return
    }
    const r = await ask({
      title: `Suspend ${l.name}?`,
      intent: 'danger',
      body: 'Every session they have ends now and they cannot sign in until restored. '
        + 'Use it when an account is being shared. Nothing on their record changes.',
      fields: [{ name: 'reason', label: 'Reason, kept on the record', required: true }],
      confirmLabel: 'Suspend'
    })
    if (!r) return
    try {
      await api.post(`/admin/access/users/${l.userId}/suspend`, { suspended: true, reason: r.reason })
      toast.push(`${l.name} is suspended.`)
      await load()
    } catch (e) { toast.push(e.message, 'bad') }
  }

  /* removing a learner switches them off; their history stays, and it can be undone */
  const toggleActive = async (l) => {
    const off = l.active !== false
    const ok = await ask({
      title: off ? `Deactivate ${l.name}?` : `Reactivate ${l.name}?`,
      intent: off ? 'danger' : 'default',
      body: off
        ? 'They cannot sign in and drop out of the working lists. Nothing is deleted: '
          + 'progress, tasks, projects and history all stay, and reactivating restores them.'
        : 'They can sign in again and everything is where they left it.',
      confirmWord: off ? 'deactivate' : undefined,
      confirmLabel: off ? 'Deactivate' : 'Reactivate'
    })
    if (!ok) return
    try {
      await api.post(`/super/learners/${l.learnerId}/active`, { active: !off })
      toast.push(off ? `${l.name} is deactivated.` : `${l.name} is active again.`)
      await load()
    } catch (e) { toast.push(e.message, 'bad') }
  }

  /*
   * The register a page of fifty at a time, filtered and searched on the server.
   *
   * It used to fetch every learner and filter in the browser, which at twenty thousand
   * is a page that takes as long to load as the slowest learner row. The search box
   * waits 300ms after the last key before asking, and every filter change goes back to
   * the first page while paging keeps the filters.
   *
   * A failed load shows the error card rather than an endless skeleton.
   */
  const qSettled = useDebounced(q.trim(), 300)
  const list = usePagedList((qs) => api.get(`/admin/register?${qs}`), {
    trackType: track, q: qSettled, mentorId: mentorFilter, batchId: batchFilter, onboarded
  })
  const rows = list.data ? list.rows : (list.error ? [] : null)
  const failed = list.error
  const load = list.reload

  useEffect(() => {
    /* /super/people is super admin only, so an admin got a 403 here and an empty
       mentor dropdown on the page whose job is assigning mentors */
    api.get('/admin/mentors').then((p) => setMentors(p.filter((x) => x.active !== false)))
      .catch(() => setMentors([]))
    api.get('/super/catalogue').then((t) => setCourses(t.bundles || [])).catch(() => setCourses([]))
    api.get('/admin/batches').then(setBatches).catch(() => setBatches([]))
    loadLockouts()
  }, [])

  /* the name is the only input either credential depends on, so it is the only one
     worth asking the server about */
  useEffect(() => {
    if (!showEnrol || !enrol.fullName.trim()) { setPreview(null); return }
    const t = setTimeout(() => {
      const p = new URLSearchParams({ fullName: enrol.fullName, email: enrol.email || '' })
      api.get(`/admin/credential-preview?${p}`).then(setPreview).catch(() => setPreview(null))
    }, 350)
    return () => clearTimeout(t)
  }, [enrol.fullName, enrol.email, showEnrol])

  if (!rows) return <TableSkeleton />

  /**
   * Mentors are sticky on purpose: the relationship carries the learner's context.
   * A change is deliberate, needs a reason, and is kept on the record.
   */
  const changeMentor = async (l) => {
    const r = await ask({
      title: l.mentor ? `Move ${l.name} to another mentor` : `Assign a mentor to ${l.name}`,
      body: l.mentor
        ? `Currently with ${l.mentor}. Mentors stay with a learner on purpose, because they carry `
          + 'the context. A change is kept on the record with the reason.'
        : 'Leave the mentor empty to let round robin pick the next one.',
      fields: [
        {
          name: 'mentorId', label: 'New mentor', required: true,
          options: mentors.map((m) => ({ value: m.id, label: `${m.name} · ${m.learners} learners` }))
        },
        {
          name: 'reason', label: 'Reason', required: Boolean(l.mentor), multiline: true,
          placeholder: 'Why is this learner moving?',
          hint: 'Kept on the learner record for good.'
        }
      ],
      confirmLabel: l.mentor ? 'Move learner' : 'Assign'
    })
    if (!r) return
    try {
      await api.post(`/admin/learners/${l.learnerId}/mentor`,
        { mentorId: r.mentorId, reason: r.reason })
      toast.push('Mentor updated.')
      await load()
    } catch (e) { toast.push(e.message, 'bad') }
  }

  const resend = async (learnerId) => {
    try {
      const r = await api.post(`/admin/learners/${learnerId}/resend-credentials`, {})
      toast.push(`Login mailed to ${r.sentTo}.`)
    } catch (e) { toast.push(e.message, 'bad') }
  }

  /* the message an admin actually gets is "I cannot log in", so the answer is one
     button that puts the account back to the password made from their own name */
  const resetPassword = async (l) => {
    const ok = await ask({
      title: `Reset the password for ${l.name}?`,
      body: 'It goes back to the one made from their name, they are forced to change it '
        + 'at the next sign in, and whatever they had set stops working.',
      confirmLabel: 'Reset it'
    })
    if (!ok) return
    try {
      const r = await api.post(`/admin/learners/${l.learnerId}/reset-password`, {})
      setIssued({ name: l.name, ...r })
    } catch (e) { toast.push(e.message, 'bad') }
  }

  const submitEnrol = async () => {
    try {
      const r = await api.post('/admin/enrol', enrol)
      if (r.password) setIssued({ name: enrol.fullName, ...r })
      else toast.push(`${r.status}: ${r.detail}`)
      setEnrol(emptyEnrol())
      setShowEnrol(false)
      await load()
    } catch (e) { toast.push(e.message, 'bad') }
  }

  const set = (k) => (e) => setEnrol((d) => ({ ...d, [k]: e.target.value }))

  /*
   * What stops the Create button.
   *
   * A batch learner could be created with the batch box empty, which fell through to the
   * automatic Tuesday placement and dropped them into whichever cohort happened to be
   * running, with that cohort's mentor. That rule is right for the sheet import, where
   * nobody is watching; here somebody is on the form with the batch in front of them and
   * an empty box is a slip rather than an instruction.
   *
   * A number is required because credentials go out by mail and every follow up after
   * that happens on WhatsApp. An account with neither is one nobody can reach.
   */
  const enrolEmailProblem = emailError(enrol.email)
  const enrolPhoneProblem = phoneError(enrol.phone, enrol.phoneCountry)
  const enrolWhatsappProblem = phoneError(enrol.whatsapp, enrol.whatsappCountry)
  const noContact = !enrol.phone.trim() && !enrol.whatsapp.trim()
  const noBatch = enrol.trackType === 'BATCH' && !enrol.batchId
  const enrolReady = enrol.email && enrol.fullName && enrol.bundleId
    && !noBatch && !noContact && !enrolEmailProblem && !enrolPhoneProblem && !enrolWhatsappProblem

  return (
    <Page
      title="All learners"
      lede="Every learner on both tracks, with their mentor, batch and course."
      actions={<button className="btn btn-pib" onClick={() => setShowEnrol((v) => !v)}>Enrol one learner</button>}
    >
      {/*
        * Locked out accounts, moved here from the video security page when that page was
        * removed. This is where the rest of the sign-in trouble already lives: issuing
        * credentials, resending them, resetting a password. Somebody locked out is
        * somebody who cannot sign in, so it belongs next to those and not on a page about
        * video. It only appears when there is somebody to let back in.
        */}
      {lockouts.length > 0 && (
        <Card
          title="Locked out"
          note="Shut out by the sign-in guard after repeated failed attempts"
        >
          <table className="table table-pib mb-0">
            <thead>
              <tr><th>Account</th><th>Failed attempts</th><th>Until</th><th /></tr>
            </thead>
            <tbody>
              {lockouts.map((row) => (
                <tr key={row.email}>
                  <td>{row.email}</td>
                  <td className="mono">{row.attempts ?? row.failures ?? '\u2014'}</td>
                  <td className="mono">{row.until ? fmtDateTime(row.until) : '\u2014'}</td>
                  <td className="text-end">
                    <button className="btn btn-quiet" onClick={() => unlock(row)}>Unlock</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {failed && (
        <Card title="The learner list did not load">
          <p className="small muted mb-2">{failed}</p>
          <button className="btn btn-pib" onClick={load}>Try again</button>
        </Card>
      )}

      {issued && (
        <Card
          title="Their login"
          note="This is the only time the password is readable. Nothing stores it."
          actions={<button className="btn btn-quiet" onClick={() => setIssued(null)}>Done</button>}
        >
          <div className="creds">
            <div>
              <span className="creds-label">Login ID</span>
              <span className="creds-value mono">{issued.loginId}</span>
            </div>
            <div>
              <span className="creds-label">Password</span>
              <span className="creds-value mono">{issued.password}</span>
            </div>
          </div>
          <p className="small text-muted mb-0">
            {issued.name} is asked to choose their own the moment they sign in
            {issued.expiresInDays > 0
              ? `, and this one stops working if the account is unused for ${issued.expiresInDays} days.`
              : '.'}
            {' '}They can sign in with the login ID or with their email.
          </p>
        </Card>
      )}

      {showEnrol && (
        <Card
          title="Enrol a learner"
          note="Same path as the sheet import, so the rules cannot drift apart."
        >
          <div className="row g-3">
            <div className="col-md-4">
              <label className="form-label" htmlFor="en-name">Full name</label>
              <input id="en-name" className="form-control" value={enrol.fullName}
                onChange={set('fullName')} placeholder="Priya Sharma" />
            </div>
            <div className="col-md-4">
              <label className="form-label" htmlFor="en-email">Email</label>
              <input id="en-email"
                className={`form-control ${enrolEmailProblem ? 'is-invalid' : ''}`}
                type="email" value={enrol.email}
                onChange={set('email')} placeholder="priya@example.com" />
              {enrolEmailProblem && <div className="invalid-feedback">{enrolEmailProblem}</div>}
            </div>
            <div className="col-md-4">
              <label className="form-label" htmlFor="en-phone">Mobile number</label>
              {/* only +91 is offered for now; the list and the rule per code live in validators.js */}
              <div className={`input-group ${enrolPhoneProblem ? 'has-validation' : ''}`}>
                <select className="form-select" style={{ maxWidth: 110 }} aria-label="Mobile country code"
                  value={enrol.phoneCountry} onChange={set('phoneCountry')}>
                  {COUNTRY_CODES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                </select>
                <input id="en-phone"
                  className={`form-control ${enrolPhoneProblem ? 'is-invalid' : ''}`}
                  inputMode="tel" value={enrol.phone} onChange={set('phone')} placeholder="98765 43210" />
                {enrolPhoneProblem && <div className="invalid-feedback">{enrolPhoneProblem}</div>}
              </div>
              <div className="small muted mt-1">Each learner needs their own mobile number.</div>
            </div>
            <div className="col-md-4">
              <label className="form-label" htmlFor="en-wa">WhatsApp</label>
              <div className={`input-group ${enrolWhatsappProblem ? 'has-validation' : ''}`}>
                <select className="form-select" style={{ maxWidth: 110 }} aria-label="WhatsApp country code"
                  value={enrol.whatsappCountry} onChange={set('whatsappCountry')}>
                  {COUNTRY_CODES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                </select>
                <input id="en-wa"
                  className={`form-control ${enrolWhatsappProblem ? 'is-invalid' : ''}`}
                  inputMode="tel" value={enrol.whatsapp}
                  onChange={set('whatsapp')} placeholder="If different" />
                {enrolWhatsappProblem && <div className="invalid-feedback">{enrolWhatsappProblem}</div>}
              </div>
              {noContact && !enrolPhoneProblem && (
                <div className="small mt-1" style={{ color: 'var(--warn)' }}>
                  One of the two is needed. The login goes out by mail and everything after
                  it happens on WhatsApp.
                </div>
              )}
            </div>

            <div className="col-md-4">
              <label className="form-label" htmlFor="en-course">Course</label>
              <select id="en-course" className="form-select" value={enrol.bundleId} onChange={set('bundleId')}>
                <option value="">Choose a course</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.published ? '' : ' (draft)'}
                  </option>
                ))}
              </select>
              {courses.length === 0 && (
                <div className="small text-muted mt-1">
                  No courses yet. Build one under Courses first: without one, every video
                  answers that it is not part of their course.
                </div>
              )}
            </div>

            <div className="col-md-2">
              <label className="form-label" htmlFor="en-track">Track</label>
              <select id="en-track" className="form-select" value={enrol.trackType} onChange={set('trackType')}>
                <option value="PREMIUM">Premium</option>
                <option value="BATCH">Batch</option>
              </select>
            </div>

            {/* the batch is chosen here, never guessed. A premium learner has no batch. */}
            {enrol.trackType === 'BATCH' && (
              <div className="col-md-3">
                <label className="form-label" htmlFor="en-batch">Batch</label>
                <select id="en-batch"
                  className={`form-select ${noBatch ? 'is-invalid' : ''}`}
                  value={enrol.batchId} onChange={set('batchId')}>
                  <option value="">Choose a batch</option>
                  {/*
                    * A closed batch used to be dropped from this list entirely. Closing
                    * is about intake, not about the cohort ending, so a late joiner who
                    * belongs in a running batch left the admin with no way to place them
                    * and they went to Batches and tried to create it again, which is the
                    * "that batch code already exists" report. Closed batches are listed
                    * and say so.
                    */}
                  {[...batches]
                    .sort((a, b) => (a.open === false) - (b.open === false))
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} · starts {b.startDate}{b.mentor ? ` · ${b.mentor}` : ''}
                        {b.open === false ? ' · closed to new intake' : ''}
                      </option>
                    ))}
                </select>
                <div className="small text-muted mt-1">
                  They become this batch's mentor's learner. A batch closed to new intake
                  is still listed here, for a late joiner who belongs in a running cohort.
                </div>
              </div>
            )}

            <div className="col-md-3">
              <label className="form-label" htmlFor="en-mentor">Mentor</label>
              <select id="en-mentor" className="form-select" value={enrol.mentorId} onChange={set('mentorId')}>
                <option value="">Assign later</option>
                {mentors.map((m) => (
                  <option key={m.id} value={m.id}>{m.name} · {m.learners} learners</option>
                ))}
              </select>
            </div>

            <div className="col-md-2">
              <label className="form-label" htmlFor="en-joined">Joined on</label>
              <input id="en-joined" className="form-control" type="date" value={enrol.joinedOn}
                onChange={set('joinedOn')} />
            </div>

            {preview && (
              <div className="col-12">
                <div className="creds creds-preview">
                  <div>
                    <span className="creds-label">Login ID will be</span>
                    <span className="creds-value mono">{preview.loginId}</span>
                  </div>
                  <div>
                    <span className="creds-label">Password will be</span>
                    <span className="creds-value mono">{preview.password}</span>
                  </div>
                </div>
              </div>
            )}

            <div className="col-12 d-flex gap-2 align-items-center flex-wrap">
              <button className="btn btn-pib" onClick={submitEnrol} disabled={!enrolReady}>
                Create account and mail the login
              </button>
              <button className="btn btn-quiet" onClick={() => setShowEnrol(false)}>Cancel</button>
              <span className="small text-muted">
                They can sign in with either the login ID or the email.
              </span>
            </div>
          </div>
        </Card>
      )}

      {devices && (
        <Card
          title={`Devices \u2014 ${devices.learner.name}`}
          note="Every device this account has signed in from. Releasing one frees a slot."
          actions={<button className="btn btn-quiet" onClick={() => setDevices(null)}>Close</button>}
        >
          {devices.rows === null ? <p className="small muted mb-0">Loading\u2026</p>
            : devices.rows.length === 0 ? <p className="small muted mb-0">No devices registered yet.</p> : (
            <table className="table table-pib mb-0">
              <thead><tr><th>Device</th><th>Last used</th><th>Last address</th><th /></tr></thead>
              <tbody>
                {devices.rows.map((d) => (
                  <tr key={d.id}>
                    <td>{d.label || 'Browser'}</td>
                    <td className="mono">{d.lastSeen ? fmtDateTime(d.lastSeen) : '\u2014'}</td>
                    <td className="mono">{d.lastIp || '\u2014'}</td>
                    <td className="text-end">
                      <button className="btn btn-quiet" onClick={() => releaseDevice(d)}>Release</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      <Card
        title="Learners"
        actions={
          <>
            <select className="form-select" style={{ width: 150 }} value={track} onChange={(e) => setTrack(e.target.value)}>
              <option value="">All tracks</option>
              <option value="PREMIUM">Premium</option>
              <option value="BATCH">Batch</option>
            </select>
            <select className="form-select" style={{ width: 150 }} value={batchFilter}
              aria-label="Batch" onChange={(e) => setBatchFilter(e.target.value)}>
              <option value="">All batches</option>
              {batches.map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
            </select>
            <select className="form-select" style={{ width: 160 }} value={onboarded}
              aria-label="Onboarding" onChange={(e) => setOnboarded(e.target.value)}>
              <option value="">Any onboarding</option>
              <option value="true">Onboarding done</option>
              <option value="false">Onboarding open</option>
            </select>
            <input className="form-control" style={{ width: 220 }}
              placeholder="Search name, email or login ID"
              aria-label="Search learners"
              value={q} onChange={(e) => setQ(e.target.value)} />
            {mentorFilter && (
              <button className="btn btn-quiet" onClick={() => setParams({})}>
                Showing {mentors.find((m) => m.id === mentorFilter)?.name || 'one mentor'}
                &nbsp;&middot; clear
              </button>
            )}
          </>
        }
      >
        {rows.length === 0 ? <Empty title="No learners match that" /> : (
          <div className="table-responsive">
            <table className="table table-pib mb-0">
              <thead><tr><th>Learner</th><th>Track</th><th>Batch</th><th>Course</th><th>Progress</th><th>Onboarding</th><th>Mentor</th><th /></tr></thead>
              <tbody>
                {rows.map((l) => (
                  <tr key={l.learnerId}>
                    <td>
                      <span className="who-cell">
                        <Avatar name={l.name} size={34} track={l.trackType} />
                        <span>
                          <Link to={`/mentor/learners/${l.learnerId}`}>{l.name}</Link>
                          <div className="mono" style={{ fontSize: '.72rem', color: 'var(--ink-30)' }}>
                            {l.loginId ? `${l.loginId} · ${l.email}` : l.email}
                          </div>
                        </span>
                      </span>
                    </td>
                    <td><TrackTag type={l.trackType} /></td>
                    <td className="mono">{l.batch || '\u2014'}</td>
                    <td>{l.bundle || '\u2014'}</td>
                    <td className="mono">{l.percent}%</td>
                    <td>
                      {l.onboarded ? <Tag kind="ok">Done</Tag> : <Tag kind="wait">Open</Tag>}
                      {l.suspended && <> <Tag kind="stop">Suspended</Tag></>}
                      {l.active === false && <> <Tag kind="stop">Deactivated</Tag></>}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {l.mentor
                        ? <span>{l.mentor}</span>
                        : <span className="text-muted small">Not assigned</span>}
                      <button className="btn btn-s ms-2" onClick={() => changeMentor(l)}>
                        {l.mentor ? 'Change' : 'Assign'}
                      </button>
                    </td>
                    <td className="text-end">
                      <div className="row-actions">
                        {/* the course and the track are changed on the learner's own record,
                            under Move; these open it there, since nobody found the tab */}
                        <Link className="btn btn-s" to={`/mentor/learners/${l.learnerId}?tab=move`}>Change course</Link>
                        <Link className="btn btn-s" to={`/mentor/learners/${l.learnerId}?tab=move`}>
                          {l.trackType === 'PREMIUM' ? 'Move to batch' : 'Move to premium'}
                        </Link>
                        <button className="btn btn-s" onClick={() => resend(l.learnerId)}>Resend login</button>
                        <button className="btn btn-s" onClick={() => resetPassword(l)}>Reset password</button>
                        <button className="btn btn-s" onClick={() => openDevices(l)}>Devices</button>
                        <button className="btn btn-s" onClick={() => toggleSuspend(l)}>
                          {l.suspended ? 'Restore' : 'Suspend'}
                        </button>
                        {isSuper && (
                          <button className="btn btn-s" onClick={() => toggleActive(l)}>
                            {l.active === false ? 'Reactivate' : 'Deactivate'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={list.page} size={list.size} total={list.total}
          onPage={list.setPage} loading={list.loading} noun="learners" />
      </Card>
    </Page>
  )
}
