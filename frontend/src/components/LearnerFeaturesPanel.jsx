import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { useToast } from '../context/ToastContext'
import { useDialog } from './Dialog'
import { Card, Switch, Tag } from './Ui'

/**
 * Features for this one learner. Their track decides the default; an override here
 * wins over it, and "Use track default" removes the override again. Every change is
 * kept in the activity log.
 *
 * "Track gives" is a switch too. It used to be a label with no way to change it, so
 * turning a feature on or off for a whole track meant knowing to go to Features and
 * access. It saves through that same route, so the two places cannot disagree, and it
 * asks first, because it changes the feature for every learner on the track (a learner
 * with a by-hand setting keeps theirs).
 */
export default function LearnerFeaturesPanel({ learnerId }) {
  const toast = useToast()
  const { ask } = useDialog()
  const [rows, setRows] = useState(null)
  /* the feature whose switch is saving, so it cannot be pressed twice */
  const [busy, setBusy] = useState(null)

  const load = () => api.get(`/admin/learners/${learnerId}/features`)
    .then(setRows).catch(() => setRows(null))
  useEffect(() => { load() }, [learnerId])
  if (!rows) return null

  const set = async (f, enabled) => {
    try {
      await api.post(`/admin/learners/${learnerId}/features/${f.key}`, { enabled })
      toast.push(`${f.label}: ${enabled ? 'on' : 'off'} for this learner.`)
      await load()
    } catch (e) { toast.push(e.message, 'bad') }
  }

  const reset = async (f) => {
    try {
      await api.del(`/admin/learners/${learnerId}/features/${f.key}`)
      toast.push(`${f.label}: back to the track default.`)
      await load()
    } catch (e) { toast.push(e.message, 'bad') }
  }

  /* the default for the learner's whole track, the same setting as Features and access */
  const setTrackDefault = async (f, enabled) => {
    const trackName = f.track === 'PREMIUM' ? 'Premium' : 'Batch'
    const ok = await ask({
      title: `Turn ${f.label} ${enabled ? 'on' : 'off'} for every ${trackName} learner?`,
      body: `This changes the ${trackName} track's default, not just this learner. Learners with a `
        + 'by-hand setting for this feature keep theirs.',
      confirmLabel: enabled ? 'Turn on for the track' : 'Turn off for the track'
    })
    if (!ok) return
    const body = {
      forPremium: f.track === 'PREMIUM' ? enabled : f.forPremium,
      forBatch: f.track === 'BATCH' ? enabled : f.forBatch
    }
    const before = rows
    setBusy(f.key)
    /* moves under the finger, then the server's answer decides what stays on screen */
    setRows((list) => list.map((x) => (x.key === f.key
      ? { ...x, trackDefault: enabled, ...body, effective: x.override ?? enabled }
      : x)))
    try {
      await api.post(`/super/features/${f.key}`, body)
      toast.push(`${f.label}: ${enabled ? 'on' : 'off'} for the ${trackName} track.`)
    } catch (e) {
      setRows(before)
      toast.push(e.message, 'bad')
    } finally {
      setBusy(null)
      await load()
    }
  }

  const overridden = rows.filter((f) => f.override !== null && f.override !== undefined).length

  return (
    <Card
      title="Features for this learner"
      note={overridden
        ? `${overridden} set by hand. Everything else follows their track.`
        : 'Everything follows their track. Switch one to set it by hand.'}
    >
      <table className="table table-pib mb-0">
        <thead><tr><th>Feature</th><th>Track gives</th><th>For this learner</th><th /></tr></thead>
        <tbody>
          {rows.map((f) => {
            const isSet = f.override !== null && f.override !== undefined
            return (
              <tr key={f.key}>
                <td>{f.label}</td>
                <td>
                  <Switch
                    checked={f.trackDefault}
                    disabled={busy === f.key}
                    onChange={(v) => setTrackDefault(f, v)}
                    label={f.trackDefault ? 'On' : 'Off'}
                  />
                </td>
                <td>
                  <Switch checked={f.effective} disabled={busy === f.key} onChange={(v) => set(f, v)} />
                  {isSet && <Tag kind="batch">Set by hand</Tag>}
                </td>
                <td className="text-end">
                  {isSet && <button className="btn btn-s" onClick={() => reset(f)}>Use track default</button>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Card>
  )
}
