import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import { useDialog } from '../../components/Dialog'
import OfferingDetails, { StatusBadge, phaseText } from '../../components/OfferingDetails'
import OfferingPeople from '../../components/OfferingPeople'
import ApplicantSheetButton from '../../components/ApplicantSheetButton'
import { Card, Empty, LoadError, Loading, Page, Switch, fmtDate } from '../../components/Ui'

/**
 * Announced projects, admin side: create one, publish it to every learner, see who
 * joined, give permission to apply, remove, cancel.
 *
 * One page, three views picked by the address: the list, one project (?id=), and the
 * form (?edit=new or ?edit=<id>).
 */
const BLANK = {
  title: '', category: '', summary: '', startDate: '', applyBy: '', mentorIds: [],
  prerequisites: [], weeks: [1, 2, 3, 4, 5].map((n) => ({ number: n, title: '', agenda: '' })),
  allowRejoin: false,
  modulesRequired: true
}

export default function ProjectAnnouncements() {
  const [params, setParams] = useSearchParams()
  const id = params.get('id')
  const edit = params.get('edit')

  if (edit) return <Editor editId={edit === 'new' ? null : edit} onDone={(savedId) => setParams(savedId ? { id: savedId } : {})} />
  if (id) return <Detail id={id} onBack={() => setParams({})} onEdit={() => setParams({ edit: id })} />
  return <List onOpen={(oid) => setParams({ id: oid })} onNew={() => setParams({ edit: 'new' })} />
}

function List({ onOpen, onNew }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const load = () => api.get('/admin/offerings').then(setRows).catch((e) => setError(e.message))
  useEffect(() => { load() }, [])

  return (
    <Page
      title="Announced projects"
      lede="Projects every learner sees. Those who have completed the mandatory modules, or were given permission, can apply and join."
      actions={<>
        <ApplicantSheetButton role="admin" />
        <button className="btn btn-pib" onClick={onNew}>New project</button>
      </>}
    >
      {error ? <LoadError error={error} onRetry={load} />
        : !rows ? <Loading />
        : rows.length === 0 ? (
          <Empty title="No projects announced yet" action={<button className="btn btn-pib" onClick={onNew}>New project</button>}>
            Create one, then publish it. Every learner sees it on their dashboard.
          </Empty>
        ) : (
          <Card>
            <div className="table-responsive">
              <table className="table align-middle mb-0">
                <thead>
                  <tr><th>Project</th><th>Status</th><th>Where it is</th><th>Applications close</th><th>Joined</th></tr>
                </thead>
                <tbody>
                  {rows.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <button className="btn btn-link p-0 text-start" onClick={() => onOpen(o.id)}>
                          <strong>{o.title}</strong>
                        </button>
                        {o.category && <span className="small muted d-block">{o.category}</span>}
                      </td>
                      <td><StatusBadge o={o} /></td>
                      <td className="small">{phaseText(o)}</td>
                      <td className="small">{fmtDate(o.applyBy)}</td>
                      <td className="mono">
                        {o.joined}
                        {o.joinedThisWeek > 0 && <span className="small muted ms-1">({o.joinedThisWeek} new)</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
    </Page>
  )
}

function Detail({ id, onBack, onEdit }) {
  const toast = useToast()
  const { ask } = useDialog()
  const [o, setO] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const load = () => api.get(`/admin/offerings/${id}`).then(setO).catch((e) => setError(e.message))
  useEffect(() => { load() }, [id])

  const publish = async () => {
    const ok = await ask({
      title: 'Publish this project',
      body: 'Every learner will see it on their dashboard straight away, with whether they can apply.',
      confirmLabel: 'Publish'
    })
    if (!ok) return
    setBusy(true)
    try { await api.post(`/admin/offerings/${id}/publish`); toast.push('Published. Learners can see it now.'); load() }
    catch (e) { toast.push(e.message, 'bad') }
    finally { setBusy(false) }
  }

  const cancel = async () => {
    const r = await ask({
      title: 'Cancel this project',
      intent: 'danger',
      body: 'Learners who joined keep their record and see this reason. A cancelled project cannot be reopened.',
      fields: [{ name: 'reason', label: 'Why', required: true }],
      confirmLabel: 'Cancel the project'
    })
    if (!r) return
    setBusy(true)
    try { await api.post(`/admin/offerings/${id}/cancel`, { reason: r.reason }); toast.push('Project cancelled.'); load() }
    catch (e) { toast.push(e.message, 'bad') }
    finally { setBusy(false) }
  }

  const back = <button className="btn btn-quiet" onClick={onBack}>All projects</button>
  if (error) return <Page title="Project" actions={back}><LoadError error={error} onRetry={load} /></Page>
  if (!o) return <Page title="Project" actions={back}><Loading /></Page>

  const open = o.status === 'DRAFT' || o.status === 'PUBLISHED'
  return (
    <Page
      title={o.title}
      lede={<>{o.category ? `${o.category} · ` : ''}{phaseText(o)}</>}
      actions={<>
        {back}
        {open && <button className="btn btn-quiet" onClick={onEdit} disabled={busy}>Edit</button>}
        {open && <button className="btn btn-quiet" onClick={cancel} disabled={busy}>Cancel project</button>}
        {o.status === 'DRAFT' && <button className="btn btn-pib" onClick={publish} disabled={busy}>Publish</button>}
      </>}
    >
      <div className="d-flex align-items-center gap-2 mb-3"><StatusBadge o={o} /></div>
      {o.status !== 'DRAFT' && (
        <Card title="Learners" note="Who joined, who may apply, who was removed. The project's mentors see the same list.">
          <OfferingPeople role="admin" offering={o} onChanged={load} />
        </Card>
      )}
      <Card title="Details">
        <OfferingDetails o={o} />
        <div className="small muted mt-3">
          {o.allowRejoin
            ? 'Learners removed from this project can apply again by themselves.'
            : 'Learners removed from this project can come back only with a new permission.'}
        </div>
      </Card>
    </Page>
  )
}

function Editor({ editId, onDone }) {
  const toast = useToast()
  const [form, setForm] = useState(editId ? null : BLANK)
  const [opts, setOpts] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [pick, setPick] = useState('')
  const [categories, setCategories] = useState([])
  const { ask } = useDialog()

  useEffect(() => {
    api.get('/admin/offerings/options')
      .then((o) => { setOpts(o); setCategories(o.categories || []) })
      .catch((e) => setError(e.message))
    if (editId) {
      api.get(`/admin/offerings/${editId}`).then((o) => setForm({
        ...BLANK, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v != null)),
        weeks: BLANK.weeks.map((w) => ({ ...w, ...(o.weeks || []).find((x) => x.number === w.number) }))
      })).catch((e) => setError(e.message))
    }
  }, [editId])

  if (error) return <Page title="Project"><LoadError error={error} /></Page>
  if (!form || !opts) return <Page title="Project"><Loading /></Page>

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const addCategory = async () => {
    const r = await ask({
      title: 'Add a category',
      body: 'It is added to the list every project picks from.',
      fields: [{ name: 'name', label: 'Category name', required: true }],
      confirmLabel: 'Add'
    })
    if (!r) return
    try {
      const list = await api.post('/admin/offerings/categories', { name: r.name })
      setCategories(list)
      setForm((f) => ({ ...f, category: list.find((c) => c.toLowerCase() === r.name.trim().toLowerCase()) || f.category }))
    } catch (e) { toast.push(e.message, 'bad') }
  }

  const removeCategory = async () => {
    const name = form.category
    const ok = await ask({
      title: `Take "${name}" off the list`,
      body: 'New projects can no longer pick it. Projects already filed under it keep it.',
      confirmLabel: 'Take off the list'
    })
    if (!ok) return
    try {
      setCategories(await api.post('/admin/offerings/categories/remove', { name }))
    } catch (e) { toast.push(e.message, 'bad') }
  }
  const moduleName = (mid) => opts.modules.find((m) => m.id === mid)?.name || 'A module that no longer exists'
  const toggleMentor = (mid) => setForm((f) => ({
    ...f, mentorIds: f.mentorIds.includes(mid) ? f.mentorIds.filter((x) => x !== mid) : [...f.mentorIds, mid]
  }))
  const addModule = () => {
    if (!pick || form.prerequisites.some((p) => p.moduleId === pick)) return
    setForm((f) => ({ ...f, prerequisites: [...f.prerequisites, { moduleId: pick, mandatory: true }] }))
    setPick('')
  }
  const setWeek = (n, k, v) => setForm((f) => ({
    ...f, weeks: f.weeks.map((w) => (w.number === n ? { ...w, [k]: v } : w))
  }))

  const save = async () => {
    if (busy) return
    setBusy(true)
    try {
      const saved = await api.post('/admin/offerings', {
        id: editId || undefined,
        title: form.title, category: form.category, summary: form.summary,
        startDate: form.startDate, applyBy: form.applyBy,
        mentorIds: form.mentorIds, prerequisites: form.prerequisites, weeks: form.weeks, allowRejoin: form.allowRejoin,
        modulesRequired: form.modulesRequired
      })
      toast.push(editId ? 'Saved.' : 'Saved as a draft. Publish it when it is ready.')
      onDone(saved.id)
    } catch (e) { toast.push(e.message, 'bad') }
    finally { setBusy(false) }
  }

  const field = (k, label, opts2 = {}) => (
    <div className="mb-3">
      <label className="form-label" htmlFor={`f-${k}`}>{label}</label>
      {opts2.rows
        ? <textarea id={`f-${k}`} className="form-control" rows={opts2.rows} value={form[k] || ''} onChange={set(k)}
            placeholder={opts2.placeholder} />
        : <input id={`f-${k}`} className="form-control" type={opts2.type || 'text'} value={form[k] || ''}
            onChange={set(k)} placeholder={opts2.placeholder} />}
      {opts2.hint && <div className="small muted mt-1">{opts2.hint}</div>}
    </div>
  )

  return (
    <Page
      title={editId ? `Edit: ${form.title || 'project'}` : 'New project'}
      lede="Saved as a draft until you publish it. Learners see nothing before then."
      actions={<>
        <button className="btn btn-quiet" onClick={() => onDone(editId)} disabled={busy}>Back</button>
        <button className="btn btn-pib" onClick={save} disabled={busy || !form.title.trim()}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </>}
    >
      <Card title="The project">
        {field('title', 'Project name')}
        <div className="mb-3">
          <label className="form-label" htmlFor="f-category">Category</label>
          <div className="d-flex flex-wrap gap-2">
            <select id="f-category" className="form-select" style={{ maxWidth: 360 }} value={form.category || ''}
              onChange={set('category')}>
              <option value="">Choose a category…</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              {form.category && !categories.includes(form.category) && (
                <option value={form.category}>{form.category} (no longer on the list)</option>
              )}
            </select>
            <button type="button" className="btn btn-quiet" onClick={addCategory}>Add a category</button>
            {form.category && categories.includes(form.category) && (
              <button type="button" className="btn btn-quiet" onClick={removeCategory}>Take off the list</button>
            )}
          </div>
          <div className="small muted mt-1">
            The list is yours to keep. Projects already filed under a category keep it if it is taken off.
          </div>
        </div>
        {field('summary', 'Short description', { rows: 4, hint: 'What the project is, in a few lines. Learners see this in the list and on the project page.' })}
      </Card>

      <Card title="Dates" note="Five project weeks from the start date, then two weeks for submissions only.">
        <div className="row">
          <div className="col-md-6">{field('startDate', 'Start date (first day of week 1)', { type: 'date' })}</div>
          <div className="col-md-6">
            {field('applyBy', 'Applications close', {
              type: 'date', hint: 'No later than the end of week 1. Nobody can apply after this date.'
            })}
          </div>
        </div>
      </Card>

      <Card title="Mentors" note="They see who joins, can give permission to apply, and can remove learners.">
        {opts.mentors.length === 0 ? <div className="small muted">No mentor accounts yet.</div> : (
          <div className="d-flex flex-wrap gap-3">
            {opts.mentors.map((m) => (
              <label key={m.id} className="d-flex align-items-center gap-2">
                <input type="checkbox" checked={form.mentorIds.includes(m.id)} onChange={() => toggleMentor(m.id)} />
                {m.name}
              </label>
            ))}
          </div>
        )}
      </Card>

      <Card title="Modules needed"
        note={form.modulesRequired
          ? 'A learner can apply once every mandatory module is completed (Mark as completed on all its chapters). Recommended ones are shown but do not block anyone.'
          : 'Any learner can apply. The modules below are shown to learners as recommended only.'}>
        <div className="mb-3">
          <Switch
            checked={form.modulesRequired}
            onChange={(v) => setForm((f) => ({ ...f, modulesRequired: v }))}
            label="Learners must complete the mandatory modules to apply"
          />
        </div>
        {form.prerequisites.length > 0 && (
          <ul className="list-unstyled mb-3">
            {form.prerequisites.map((p) => (
              <li key={p.moduleId} className="d-flex flex-wrap align-items-center gap-3 py-2 border-bottom">
                <span className="me-auto">{moduleName(p.moduleId)}</span>
                {form.modulesRequired && <Switch
                  checked={p.mandatory}
                  label={p.mandatory ? 'Mandatory' : 'Recommended'}
                  onChange={(v) => setForm((f) => ({
                    ...f, prerequisites: f.prerequisites.map((x) => (x.moduleId === p.moduleId ? { ...x, mandatory: v } : x))
                  }))}
                />}
                <button className="btn btn-quiet btn-sm"
                  onClick={() => setForm((f) => ({ ...f, prerequisites: f.prerequisites.filter((x) => x.moduleId !== p.moduleId) }))}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="d-flex gap-2">
          <select className="form-select" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Module to add">
            <option value="">Choose a module…</option>
            {opts.modules.filter((m) => !form.prerequisites.some((p) => p.moduleId === m.id)).map((m) => (
              <option key={m.id} value={m.id}>{m.name}{m.published ? '' : ' (draft)'}</option>
            ))}
          </select>
          <button className="btn btn-quiet" onClick={addModule} disabled={!pick}>Add</button>
        </div>
      </Card>

      <Card title="Week by week" note="What each of the five weeks is about. Learners see this on the project page.">
        {form.weeks.map((w) => (
          <div key={w.number} className="mb-3">
            <label className="form-label" htmlFor={`w-${w.number}`}>Week {w.number}</label>
            <input id={`w-${w.number}`} className="form-control mb-2" value={w.title || ''}
              onChange={(e) => setWeek(w.number, 'title', e.target.value)} placeholder="Title" />
            <textarea className="form-control" rows={2} value={w.agenda || ''} aria-label={`Week ${w.number} agenda`}
              onChange={(e) => setWeek(w.number, 'agenda', e.target.value)} placeholder="Agenda" />
          </div>
        ))}
      </Card>

      <Card title="Removed learners">
        <Switch
          checked={form.allowRejoin}
          onChange={(v) => setForm((f) => ({ ...f, allowRejoin: v }))}
          label="A learner removed by a mentor can apply again by themselves"
        />
        <div className="small muted mt-2">
          Off: they can come back only when a mentor or admin gives them permission again.
        </div>
      </Card>
    </Page>
  )
}
