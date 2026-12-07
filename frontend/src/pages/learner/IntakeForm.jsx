import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../../api/client'
import { useLearner } from '../../context/LearnerContext'
import { useToast } from '../../context/ToastContext'
import { FormSkeleton } from '../../components/Skeletons'
import TabBar from '../../components/TabBar'
import { Card, Empty, Page, Tag } from '../../components/Ui'
import { emailError, phoneError } from '../../api/validators'

/**
 * The information and career form, rendered from configuration.
 *
 * Every question used to be written into this file as JSX. The sections around them were
 * editable in the database, which was the wrong half: what a section is called matters far
 * less than what it asks, and what it asks is exactly what differs between one client and
 * the next. Changing a single question meant shipping code.
 *
 * Now the sections and the questions both come from the server, and this file only knows
 * how to draw a question of each type. Answers were already stored as a free-form map
 * keyed by section, so nothing needed migrating and every answer already given still lines
 * up against the question that asked it.
 *
 * Two behaviours worth knowing while reading it:
 *
 *   Each section saves on its own, so a long form survives being abandoned halfway.
 *
 *   The professional section asks completely different things of a fresher, somebody in
 *   work, and somebody returning from a break. That branch is data too: a question carries
 *   the profile types it applies to and is simply not drawn for the others.
 */

const SKILL_SECTION = 'technical'

/* answered from the learner's record, not typed here; the server applies the same rule */
const RECORD_KEYS = ['email', 'phone', 'whatsapp']

/* the YEAR question's range: the same bounds LearnerService checks */
const YEAR_FIRST = 1990
const yearOptions = () => {
  const last = new Date().getFullYear() + 4
  return Array.from({ length: last - YEAR_FIRST + 1 }, (_, i) => String(last - i))
}

const fieldId = (field) => `f_${field.sectionKey}_${field.key}`

function Field({ field, value, onChange, locked, problem }) {
  const id = fieldId(field)
  const common = {
    id,
    name: field.key,
    value: value ?? '',
    onChange,
    className: `form-control ${problem ? 'is-invalid' : ''}`,
    disabled: locked,
    'aria-invalid': problem ? true : undefined
  }

  const control = () => {
    switch (field.type) {
      case 'LONG_TEXT':
        return <textarea {...common} rows={3} />
      case 'CHOICE':
        return (
          <select {...common} className={`form-select ${problem ? 'is-invalid' : ''}`}>
            <option value="">Choose one</option>
            {(field.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        )
      case 'YEAR':
        return (
          <select {...common} className={`form-select ${problem ? 'is-invalid' : ''}`}>
            <option value="">Choose a year</option>
            {yearOptions().map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        )
      case 'MULTI_CHOICE':
        return (
          <div className={`chips-pick ${problem ? 'is-invalid-group' : ''}`}>
            {(field.options || []).map((o) => {
              const picked = String(value || '').split('|').filter(Boolean)
              const on = picked.includes(o)
              return (
                <button
                  type="button"
                  key={o}
                  className={`chip-pick ${on ? 'is-on' : ''}`}
                  aria-pressed={on}
                  onClick={() => onChange({
                    target: {
                      name: field.key,
                      value: (on ? picked.filter((x) => x !== o) : [...picked, o]).join('|')
                    }
                  })}
                >
                  {o}
                </button>
              )
            })}
          </div>
        )
      case 'NUMBER': return <input {...common} type="number" />
      case 'DATE': return <input {...common} type="date" />
      case 'MONTH': return <input {...common} type="month" />
      case 'EMAIL': return <input {...common} type="email" />
      case 'PHONE': return <input {...common} type="tel" />
      case 'LINK': return <input {...common} type="url" placeholder="https://" />
      default: return <input {...common} type="text" />
    }
  }

  /* a checkbox is its own shape: the label sits beside the box, not above it */
  if (field.type === 'CHECKBOX') {
    return (
      <div className="col-12 mb-3">
        <label className={`d-flex gap-2 align-items-start ${problem ? 'text-danger' : ''}`} style={{ fontSize: '.88rem' }}>
          <input
            id={id}
            type="checkbox"
            checked={value === 'yes'}
            onChange={(e) => onChange({
              target: { name: field.key, value: e.target.checked ? 'yes' : 'no' }
            })}
          />
          <span>{field.label}</span>
        </label>
        {field.help && <div className="small muted ms-4">{field.help}</div>}
        {problem && <div className="small text-danger ms-4">{problem}</div>}
      </div>
    )
  }

  return (
    <div className={field.type === 'LONG_TEXT' ? 'col-12 mb-3' : 'col-md-6 mb-3'}>
      <label className="form-label" htmlFor={id}>
        {field.label}
        {field.required && <span className="req"> *</span>}
      </label>
      {control()}
      {problem && <div className="invalid-feedback d-block">{problem}</div>}
      {field.help && <div className="small muted mt-1">{field.help}</div>}
      {locked && (
        <div className="small muted mt-1">From your record, so it is not edited here.</div>
      )}
    </div>
  )
}

export default function IntakeForm() {
  const { learner, loading, reload } = useLearner()
  const nav = useNavigate()
  const toast = useToast()
  const [form, setForm] = useState(null)
  const [sections, setSections] = useState(null)
  const [fields, setFields] = useState([])
  const [active, setActive] = useState(null)
  const [draft, setDraft] = useState({})
  /* empty means the organisation has not set any, so the question is dropped rather
     than shown with nothing in it */
  const [skills, setSkills] = useState([])
  const [busy, setBusy] = useState(false)
  /* key -> what is wrong with it, shown in red after a save is refused */
  const [problems, setProblems] = useState({})
  const [banner, setBanner] = useState(null)

  useEffect(() => {
    api.get('/learner/settings/skills')
      .then((r) => setSkills(r.skills || []))
      .catch(() => setSkills([]))

    Promise.all([
      api.get('/learner/intake'),
      api.get('/learner/form-sections').catch(() => []),
      api.get('/learner/form-fields').catch(() => [])
    ]).then(([f, secs, flds]) => {
      const live = (secs || []).filter((s) => s.active !== false)
      setForm(f)
      setSections(live)
      setFields(flds || [])
      const first = live[0]?.key || null
      setActive(first)
      setDraft(first ? (f.sections?.[first] || {}) : {})
    }).catch(() => setSections([]))
  }, [])

  if (loading || !learner || !form || !sections) return <FormSkeleton />

  if (sections.length === 0) {
    return (
      <Page title="Information and career form">
        <Empty title="There is nothing to fill in yet" icon="intake">
          The form has not been set up. Nothing is being asked of you until it is.
        </Empty>
      </Page>
    )
  }

  const done = new Set(form.completedSections || [])
  const total = sections.length
  const set = (e) => {
    const { name, value } = e.target
    setDraft((d) => ({ ...d, [name]: value }))
    /* the red goes as soon as the learner deals with it */
    setProblems((p) => {
      if (!p[name]) return p
      const next = { ...p }
      delete next[name]
      return next
    })
    setBanner(null)
  }

  const switchTo = (key) => {
    setActive(key)
    setDraft(form.sections?.[key] || {})
    setProblems({})
    setBanner(null)
  }

  /*
   * Email and contact number always come from the record. WhatsApp comes from the record
   * when it has one; when it does not, the learner gives it here and it is saved to the
   * record, after which it is shown locked like the others.
   */
  const recordValue = (key) => {
    if (key === 'email') return learner.email || ''
    if (key === 'phone') return learner.phone || ''
    if (key === 'whatsapp') return learner.whatsapp || ''
    return undefined
  }
  const isLocked = (f) => f.readOnly || f.key === 'email' || f.key === 'phone'
    || (f.key === 'whatsapp' && !!learner.whatsapp)
  const valueOf = (f) => (RECORD_KEYS.includes(f.key) && isLocked(f) ? recordValue(f.key) : draft[f.key])

  const profileType = draft.profileType || form.profileType

  /*
   * The questions for the section on screen. A field with showWhen applies only to some
   * profile types, which is how one section asks a fresher and somebody in work
   * completely different things without being two sections.
   */
  const visible = fields
    .filter((f) => f.sectionKey === active && f.active !== false)
    .filter((f) => !f.showWhen?.length || f.showWhen.includes(profileType))

  const blank = (v) => !String(v ?? '').trim()
  const missing = visible
    .filter((f) => f.required && !isLocked(f) && blank(draft[f.key]))
    .map((f) => f.label)

  /*
   * Why this section cannot be saved yet, as red marks on the fields. Mirrors the server:
   * a section that asks anything needs at least one answer, every required question needs
   * one, and a phone or email answer has to be a real one.
   */
  const checkSection = () => {
    const found = {}
    const askable = visible.filter((f) => !isLocked(f))
    const skillKeys = active === SKILL_SECTION ? skills.map((s) => `skill_${s}`) : []
    const given = askable.some((f) => !blank(draft[f.key]) && draft[f.key] !== 'no')
      || skillKeys.some((k) => !blank(draft[k]))
    if (askable.length + skillKeys.length > 0 && !given) {
      askable.forEach((f) => { found[f.key] = f.required ? 'Required.' : 'Fill this in.' })
      return { found, message: 'Nothing was entered in this section. Fill in the highlighted fields before saving.' }
    }
    askable.forEach((f) => {
      if (f.required && blank(draft[f.key])) found[f.key] = 'Required.'
      else if (f.type === 'PHONE' && phoneError(draft[f.key])) found[f.key] = phoneError(draft[f.key])
      else if (f.type === 'EMAIL' && emailError(draft[f.key])) found[f.key] = emailError(draft[f.key])
    })
    const n = Object.keys(found).length
    return { found, message: n ? `${n} field${n === 1 ? '' : 's'} still need${n === 1 ? 's' : ''} attention.` : null }
  }

  const save = async () => {
    const { found, message } = checkSection()
    if (message) {
      setProblems(found)
      setBanner(message)
      /* take the learner to the first one */
      const first = visible.find((f) => found[f.key])
      const el = first && document.getElementById(fieldId(first))
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.focus({ preventScroll: true }) }
      return
    }
    setBusy(true)
    try {
      const gaveWhatsapp = !learner.whatsapp && !blank(draft.whatsapp)
      const updated = await api.put(`/learner/intake/${active}`, draft)
      setForm(updated)
      setProblems({})
      setBanner(null)
      toast.push('Section saved.')
      /* a WhatsApp number given here is now on the record, and shown locked */
      if (gaveWhatsapp) await reload()
      const next = sections.find((s) => !new Set(updated.completedSections).has(s.key))
      if (next) { switchTo(next.key); return }
      /*
       * Finishing the last section used to leave the learner sitting on the completed
       * form with a toast, which is a dead end: onboarding carries on with the
       * prerequisite video and nothing said so or took them there. The home page is
       * where that gate lives, so that is where finishing the form goes.
       */
      toast.push('Form complete. Next is the prerequisite video.')
      await reload()
      nav('/learn')
    } catch (e) {
      /* the server's reason (for example a number already refused) shown on the form too */
      setBanner(e.message)
      toast.push(e.message, 'bad')
    } finally {
      setBusy(false)
    }
  }

  const current = sections.find((s) => s.key === active)

  return (
    <Page
      lede={`${done.size} of ${total} sections saved. Your modules open once the required ones are in.`}
      title="Information and career form"
      actions={done.size === total ? <Tag kind="ok">Complete</Tag> : <Tag kind="wait">In progress</Tag>}
    >
      <p className="text-muted mb-3" style={{ fontSize: '.88rem', maxWidth: 640 }}>
        Each section saves on its own, so you can stop and come back. What you write here
        goes to your mentor and shapes the roadmap you get.
      </p>

      <TabBar
        active={active}
        onChange={switchTo}
        items={sections.map((s) => ({ key: s.key, label: s.label, done: done.has(s.key) }))}
      />

      <Card note={current?.note}>
        {banner && (
          <div className="alert alert-danger py-2 small" role="alert">{banner}</div>
        )}
        <div className="row">
          {visible.length === 0 && !(active === SKILL_SECTION && skills.length > 0) && (
            <div className="col-12">
              <p className="muted mb-0">Nothing is asked in this section.</p>
            </div>
          )}

          {/*
            * The skills grid is the one thing still generated rather than configured, and
            * deliberately: it is one question repeated for whatever an organisation
            * teaches, and that list is already a setting. Forty rows in the question table
            * saying the same thing would be worse.
            */}
          {active === SKILL_SECTION && skills.length > 0 && (
            <>
              <div className="col-12 mb-2">
                <div className="text-muted" style={{ fontSize: '.85rem' }}>
                  Rate each one honestly. Where you are already strong, we route you past it.
                </div>
              </div>
              {skills.map((s) => (
                <Field
                  key={s}
                  field={{
                    sectionKey: active,
                    key: `skill_${s}`,
                    label: s,
                    type: 'CHOICE',
                    options: ['Beginner', 'Intermediate', 'Advanced']
                  }}
                  value={draft[`skill_${s}`]}
                  onChange={set}
                  problem={problems[`skill_${s}`]}
                />
              ))}
            </>
          )}

          {visible.map((f) => (
            <Field
              key={f.id || f.key}
              field={f}
              value={valueOf(f)}
              locked={isLocked(f)}
              problem={problems[f.key]}
              onChange={set}
            />
          ))}
        </div>

        <div className="d-flex gap-2 mt-2 align-items-center">
          <button className="btn btn-pib" onClick={save} disabled={busy}>
            {busy ? 'Saving' : 'Save this section'}
          </button>
          {missing.length > 0 && (
            <span className="small muted">{missing.length} still needed in this section</span>
          )}
        </div>
      </Card>
    </Page>
  )
}
