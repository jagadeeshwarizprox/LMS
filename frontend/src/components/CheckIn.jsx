import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { useToast } from '../context/ToastContext'

/**
 * Check in, and an honest clock.
 *
 * Heartbeats only go out while the learner is actually doing something: a tab left
 * open in the background stops sending, and the server closes that session at its
 * last heartbeat. That is the whole reason the number is worth showing.
 */
export function useStudyClock(enabled) {
  const [state, setState] = useState(null)
  const timer = useRef(null)
  const active = useRef(true)

  const load = useCallback(async () => {
    if (!enabled) return
    try { setState(await api.get('/learner/study')) } catch { /* not a learner */ }
  }, [enabled])

  useEffect(() => { load() }, [load])

  /* only count time the learner is present for */
  useEffect(() => {
    const seen = () => { active.current = true }
    const gone = () => { active.current = document.visibilityState === 'visible' }
    document.addEventListener('visibilitychange', gone)
    window.addEventListener('mousemove', seen, { passive: true })
    window.addEventListener('keydown', seen)
    return () => {
      document.removeEventListener('visibilitychange', gone)
      window.removeEventListener('mousemove', seen)
      window.removeEventListener('keydown', seen)
    }
  }, [])

  useEffect(() => {
    if (!state?.checkedIn) { clearInterval(timer.current); return }
    timer.current = setInterval(async () => {
      if (!active.current || document.visibilityState !== 'visible') return
      active.current = false                       // must move again to count the next beat
      try {
        /* the chapter page carries it in the address; the module page, which plays any
           chapter's videos, marks the one playing on the body */
        const chapterId = window.location.pathname.startsWith('/learn/chapter/')
          ? window.location.pathname.split('/').pop()
          : document.body.dataset.studyChapter || null
        const r = await api.post('/learner/study/heartbeat', { chapterId })
        setState((s) => (s ? { ...s, liveMinutes: r.minutes } : s))
      } catch { /* offline, the sweep will settle it */ }
    }, 120000)
    return () => clearInterval(timer.current)
  }, [state?.checkedIn])

  /* each returns the new state, so a caller can read today's total off it */
  const checkIn = async (note) => {
    const r = await api.post('/learner/study/check-in', { note })
    setState(r)
    return r
  }
  const checkOut = async () => {
    const r = await api.post('/learner/study/check-out', {})
    setState(r)
    return r
  }

  return { state, checkIn, checkOut, reload: load }
}

export function hhmm(minutes = 0) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h ? `${h}h ${m}m` : `${m}m`
}

/** The topbar control. Small, always visible, never in the way. */
export default function CheckIn() {
  const { state, checkIn, checkOut } = useStudyClock(true)
  const toast = useToast()
  /* a double click used to fire two check ins; the server now hands back the open
     one, and the button waits for the answer either way */
  const [busy, setBusy] = useState(false)
  if (!state) return null

  const live = state.checkedIn ? state.todayMinutes : state.todayMinutes

  const start = async () => {
    if (busy) return
    setBusy(true)
    try {
      await checkIn(null)
      toast.push('Checked in. Your time is counting.')
    } catch (e) { toast.push(e.message, 'bad') }
    finally { setBusy(false) }
  }
  const stop = async () => {
    if (busy) return
    setBusy(true)
    try {
      const r = await checkOut()
      toast.push(`Checked out. ${hhmm(r?.todayMinutes ?? state.todayMinutes)} today.`)
    } catch (e) { toast.push(e.message, 'bad') }
    finally { setBusy(false) }
  }

  return (
    <div className="checkin">
      <button
        className={`checkin-btn ${state.checkedIn ? 'on' : ''}`}
        onClick={state.checkedIn ? stop : start}
        disabled={busy}
        title={state.checkedIn ? 'Check out and settle your time' : 'Start counting your study time'}
      >
        <span className="checkin-dot" />
        {state.checkedIn ? 'Checked in' : 'Check in'}
      </button>
      <span className="checkin-time mono">{hhmm(live)}</span>
      {state.streakDays > 1 && (
        <span className="checkin-streak" title="Days in a row with study time">
          {state.streakDays} day streak
        </span>
      )}
    </div>
  )
}
