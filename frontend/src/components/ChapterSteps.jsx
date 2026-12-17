import { useState } from 'react'
import { api, downloadFile } from '../api/client'
import { useToast } from '../context/ToastContext'
import Icon from './Icon'
import SecurePlayer from './SecurePlayer'
import FileUpload from './FileUpload'
import { StatusTag, Tag, fmtDate } from './Ui'

/**
 * A chapter's test, teach back and task, and its live session recaps, as panels shown
 * under the video on the module page. Each takes the chapter detail
 * (GET /learner/chapters/{id}) and calls onChanged after anything is handed in, so the
 * page can load the chapter and the roadmap again.
 *
 * Mount them with key={chapterId}: switching chapters must start from empty answers.
 */

/** Bytes as something a person reads. */
function kb(n) {
  if (!n) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${Math.round((n / 1024 / 1024) * 10) / 10} MB`
}

export function ChapterTest({ data, onChanged }) {
  const toast = useToast()
  const { chapter, progress, questions = [] } = data
  const [answers, setAnswers] = useState({})
  const [result, setResult] = useState(null)
  /* one request at a time: a double click used to file two attempts against a limit of two */
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (busy) return
    setBusy(true)
    try {
      setResult(await api.post(`/learner/chapters/${chapter.id}/quiz`, answers))
      await onChanged?.()
    } catch (e) { toast.push(e.message, 'bad') }
    finally { setBusy(false) }
  }

  return (
    <div>
      <div className="small muted mb-3">
        {chapter.testPassed
          ? `Passed with ${progress?.quizScore}. Pass mark is ${chapter.passMark}.`
          : `Pass mark ${chapter.passMark}. ${chapter.attemptsLeft} of ${chapter.attemptsAllowed} `
            + 'attempts left, and your best one counts.'}
      </div>
      {questions.map((q, i) => (
        <div key={q.id} className="mb-3">
          <div className="mb-2" style={{ fontWeight: 600, fontSize: '.92rem' }}>
            <span className="mono me-2" style={{ color: 'var(--ink-30)' }}>Q{i + 1}</span>
            {q.prompt}
          </div>
          {q.options.map((opt, oi) => (
            <label key={oi} className="d-flex gap-2 align-items-start mb-1" style={{ fontSize: '.89rem' }}>
              <input
                type="radio"
                name={q.id}
                checked={answers[q.id] === oi}
                onChange={() => setAnswers((a) => ({ ...a, [q.id]: oi }))}
              />
              {opt}
            </label>
          ))}
          {result && (
            <div className="mt-1" style={{ fontSize: '.82rem', color: 'var(--ink-60)' }}>
              {result.review.find((r) => r.id === q.id)?.correct
                ? <Tag kind="ok">Correct</Tag>
                : <Tag kind="stop">Not this one</Tag>}
              {' '}{result.review.find((r) => r.id === q.id)?.explanation}
            </div>
          )}
        </div>
      ))}
      <div className="d-flex gap-2 align-items-center flex-wrap">
        <button
          className="btn btn-pib"
          disabled={busy || chapter.testPassed || chapter.attemptsLeft === 0}
          onClick={submit}
        >
          {busy ? 'Submitting' : 'Submit answers'}
        </button>
        {result && (
          <>
            <span className="mono">Scored {result.score}</span>
            {result.passed ? <Tag kind="ok">Passed</Tag> : <Tag kind="stop">Below {result.passMark}</Tag>}
            <span className="small muted">{result.note}</span>
          </>
        )}
        {!result && chapter.attemptsLeft === 0 && !chapter.testPassed && (
          <span className="small muted">No attempts left. Your mentor can reopen this test for you.</span>
        )}
      </div>
    </div>
  )
}

export function ChapterTeachBack({ data, onChanged }) {
  const toast = useToast()
  const { chapter } = data
  const [explanation, setExplanation] = useState('')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (busy) return
    setBusy(true)
    try {
      setResult(await api.post(`/learner/chapters/${chapter.id}/concept-check`, { explanation }))
      await onChanged?.()
    } catch (e) { toast.push(e.message, 'bad') }
    finally { setBusy(false) }
  }

  return (
    <div>
      <div className="small muted mb-2">
        Explain this chapter in your own words, as you would to a teammate.
      </div>
      <textarea
        className="form-control mb-3"
        rows={6}
        value={explanation}
        onChange={(e) => setExplanation(e.target.value)}
        placeholder="Start with what problem this solves, then how it works."
        aria-label="Your explanation"
      />
      <div className="d-flex gap-2 align-items-center">
        <button className="btn btn-pib" onClick={submit} disabled={busy || !explanation.trim()}>
          {busy ? 'Checking' : 'Check my explanation'}
        </button>
        {result && (
          <span style={{ fontSize: '.88rem' }}>
            {result.score != null && <strong className="mono me-2">{result.score}</strong>}
            {result.verdict}
            {result.gradedBy && result.gradedBy !== 'rubric' && (
              <span className="tag tag-batch ms-2">graded by {result.gradedBy}</span>
            )}
          </span>
        )}
      </div>
    </div>
  )
}

export function ChapterTask({ data, onChanged }) {
  const toast = useToast()
  const { chapter, assignment, assignmentBrief } = data
  const [url, setUrl] = useState('')
  const [files, setFiles] = useState([])
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (busy) return
    setBusy(true)
    try {
      await api.post(`/learner/chapters/${chapter.id}/task`,
        { submissionUrl: url, fileIds: files.map((f) => f.id), notes })
      toast.push('Task sent to your mentor.')
      /* cleared once it is in, so the next press is a new submission */
      setUrl('')
      setFiles([])
      setNotes('')
      await onChanged?.()
    } catch (e) { toast.push(e.message, 'bad') }
    finally { setBusy(false) }
  }

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
        <strong>{assignmentBrief?.title || 'Chapter assignment'}</strong>
        {assignment && <StatusTag status={assignment.status} />}
      </div>
      {assignmentBrief?.brief && <p className="mb-2" style={{ fontSize: '.9rem' }}>{assignmentBrief.brief}</p>}
      {assignmentBrief && (
        <div className="small muted mb-3">
          {assignmentBrief.marks} marks
          {assignmentBrief.dueAt && <> &middot; due {fmtDate(assignmentBrief.dueAt)}</>}
          &middot; accepts {assignmentBrief.allow}
        </div>
      )}
      {assignment?.mentorFeedback && (
        <div className="locked-note mb-3">
          <strong>From your mentor:</strong> {assignment.mentorFeedback}
        </div>
      )}

      {/* the brief, the dataset and the starter notebook attached on the chapter */}
      {assignmentBrief?.files?.length > 0 && (
        <div className="brief-files mb-3">
          <div className="eyebrow mb-2">What you need for this</div>
          <div className="brief-file-row">
            {assignmentBrief.files.map((f) => (
              <button
                key={f.id}
                className="brief-file"
                disabled={f.missing}
                title={f.missing ? 'This upload is no longer on the server' : f.filename}
                onClick={() => downloadFile(f.id).catch((e) => toast.push(e.message, 'bad'))}
              >
                <Icon name="import" size={14} />
                <span className="brief-file-name">{f.filename}</span>
                {!f.missing && <span className="brief-file-size">{kb(f.sizeBytes)}</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      <FileUpload
        purpose="TASK"
        label="Attach your notebook, dataset and anything else"
        onAllUploaded={(fs) => setFiles((prev) => [...prev, ...fs])}
        onRemoved={(f) => setFiles((prev) => prev.filter((x) => x.id !== f.id))}
      />
      <div className="my-3">
        <label className="form-label" htmlFor={`task-url-${chapter.id}`}>Or a link, if it lives somewhere else</label>
        <input id={`task-url-${chapter.id}`} className="form-control" value={url}
          onChange={(e) => setUrl(e.target.value)} placeholder="Notebook, repo or document link" />
      </div>
      <div className="mb-3">
        <label className="form-label" htmlFor={`task-notes-${chapter.id}`}>Notes for your mentor</label>
        <textarea id={`task-notes-${chapter.id}`} className="form-control" rows={3} value={notes}
          onChange={(e) => setNotes(e.target.value)} />
      </div>
      <button className="btn btn-pib" onClick={submit} disabled={busy || (!url && files.length === 0)}>
        {busy ? 'Sending' : assignment ? 'Resubmit' : 'Submit'}
      </button>
    </div>
  )
}

/** Live sessions that covered this chapter: recaps and doubt sessions, played in place. */
export function ChapterSessions({ sessions = [] }) {
  const [playing, setPlaying] = useState(null)
  return sessions.map((r) => (
    <div className="rec" key={r.id}>
      <button className="rec-head" onClick={() => setPlaying(playing === r.id ? null : r.id)}>
        <span className="rec-icon"><Icon name="recordings" size={16} /></span>
        <span className="rec-body">
          <strong>{r.title}</strong>
          <span className="small muted d-block">
            {fmtDate(r.heldOn)}{r.durationMin ? ` · ${r.durationMin} min` : ''}
          </span>
        </span>
        <span className="rec-action">{playing === r.id ? 'Close' : 'Watch'}</span>
      </button>
      {playing === r.id && (
        <div className="rec-open">
          <SecurePlayer videoRef={r.videoRef} poster={r.title} />
          {r.coveredSummary && <p className="small mt-3 mb-0">{r.coveredSummary}</p>}
        </div>
      )}
    </div>
  ))
}
