import { useState } from 'react'
import { api } from '../api/client'
import { useToast } from '../context/ToastContext'
import Icon from './Icon'

/**
 * "Download all applicants": one sheet, every project this person can see, one row per
 * learner and project. Built in the browser from the server's rows, so it is current at
 * the moment of the click and nothing personal is left on a server or a shared drive.
 */
const COLUMNS = [
  ['project', 'Project'], ['category', 'Category'], ['name', 'Learner'], ['email', 'Email'],
  ['phone', 'Phone'], ['track', 'Track'], ['batch', 'Batch'], ['status', 'Status'],
  ['joinedAt', 'Joined on'], ['joinedOnPermission', 'Joined on permission'],
  ['permitReason', 'Permission reason'], ['permittedBy', 'Permission given by'],
  ['why', 'Why they want to join'], ['understanding', 'Their understanding of the domain'],
  ['similarWork', 'Similar work before'], ['removedAt', 'Removed on'],
  ['removeReason', 'Removal reason'], ['removedBy', 'Removed by']
]
const STATUS = { JOINED: 'Joined', PERMITTED: 'May apply', REMOVED: 'Removed', NONE: 'Permission withdrawn' }

const day = (v) => (v ? new Date(v).toISOString().slice(0, 10) : '')

export default function ApplicantSheetButton({ role }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  const download = async () => {
    if (busy) return
    setBusy(true)
    try {
      const rows = await api.get(role === 'admin' ? '/admin/offerings/sheet' : '/mentor/offerings/sheet')
      if (!rows.length) { toast.push('Nobody has applied to any project yet.'); return }
      const XLSX = await import('xlsx')
      const data = rows.map((r) => Object.fromEntries(COLUMNS.map(([k, label]) => {
        let v = r[k]
        if (k === 'joinedAt' || k === 'removedAt') v = day(v)
        else if (k === 'joinedOnPermission') v = r.status === 'JOINED' ? (v ? 'Yes' : 'No') : ''
        else if (k === 'status') v = STATUS[v] || v
        else if (k === 'track') v = v === 'PREMIUM' ? 'Premium' : v === 'BATCH' ? 'Batch' : ''
        return [label, v ?? '']
      })))
      const ws = XLSX.utils.json_to_sheet(data, { header: COLUMNS.map(([, l]) => l) })
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'Applicants')
      XLSX.writeFile(wb, `project-applicants-${new Date().toISOString().slice(0, 10)}.xlsx`)
    } catch (e) {
      toast.push(e.message, 'bad')
    } finally { setBusy(false) }
  }

  return (
    <button className="btn btn-quiet" onClick={download} disabled={busy}>
      <Icon name="import" size={15} /> <span className="ms-1">{busy ? 'Preparing…' : 'Download all applicants'}</span>
    </button>
  )
}
