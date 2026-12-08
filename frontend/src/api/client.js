const BASE = import.meta.env.VITE_API_BASE || '/api'
/* the API's origin, for an address the server hands back as /api/... that a media
   element has to load on its own (it cannot go through request() and its headers) */
export const API_ORIGIN = BASE.replace(/\/api\/?$/, '')

/*
 * "Remember me" on the sign-in page decides where the token lives: localStorage keeps
 * it after the browser closes, sessionStorage forgets it then. Whichever one holds a
 * token at load is the choice made at sign in, and later token swaps (a password
 * change) stay in the same place.
 */
let token = localStorage.getItem('pib.token') || sessionStorage.getItem('pib.token') || null
let remember = !sessionStorage.getItem('pib.token')

/** A stable, meaningless id for this browser. It identifies a device, not a person. */
function deviceId() {
  let id = localStorage.getItem('pib.device')
  if (!id) {
    id = (crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now())
    localStorage.setItem('pib.device', id)
  }
  return id
}

export function deviceLabel() {
  const ua = navigator.userAgent
  const browser = /Edg/.test(ua) ? 'Edge' : /Chrome/.test(ua) ? 'Chrome'
    : /Safari/.test(ua) ? 'Safari' : /Firefox/.test(ua) ? 'Firefox' : 'Browser'
  const os = /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac'
    : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : 'Desktop'
  return `${browser} on ${os}`
}

export { deviceId }

export function setToken(t, keep) {
  if (keep !== undefined) remember = keep
  token = t
  localStorage.removeItem('pib.token')
  sessionStorage.removeItem('pib.token')
  if (t) (remember ? localStorage : sessionStorage).setItem('pib.token', t)
}

export function getToken() {
  return token
}

async function request(method, path, body, isForm = false) {
  const headers = { 'X-Device-Id': deviceId() }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body && !isForm) headers['Content-Type'] = 'application/json'

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: isForm ? body : body ? JSON.stringify(body) : undefined
  })

  /*
   * A failed sign in is also a 401, and treating it as an ended session told people
   * their session had expired when they had simply mistyped a password. The login
   * endpoint is the one place where 401 means "those credentials are wrong", so its
   * own message is what should reach the screen.
   */
  if (res.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/me')) {
    /*
     * A 401 used to sign the person out on the spot, from any request, including
     * background ones they never made. That is how a mentor opening a learner ended
     * up back at the sign-in screen: the record page also asks two admin-only
     * endpoints, and one refused answer tore down a session that was perfectly fine.
     *
     * The token is now checked before anything is thrown away. If the session still
     * answers, the 401 belonged to that one endpoint and the caller deals with it.
     * Only a session that has genuinely stopped working signs anybody out.
     */
    const replaced = res.headers.get('X-Session-Ended') === '1'

    if (!replaced && token) {
      const stillLive = await fetch(`${BASE}/auth/me`, {
        headers: { Authorization: `Bearer ${token}`, 'X-Device-Id': deviceId() }
      }).then((r) => r.ok).catch(() => false)

      if (stillLive) {
        const err = new Error('You do not have access to that.')
        err.status = 401
        window.dispatchEvent(new CustomEvent('pib:request-failed', {
          detail: { path, method, message: err.message, status: 401 }
        }))
        throw err
      }
    }

    setToken(null)
    window.dispatchEvent(new CustomEvent('pib:signed-out', { detail: { replaced } }))
    throw new Error(replaced
      ? 'You were signed out because this account signed in somewhere else.'
      : 'Your session ended. Sign in again.')
  }

  const text = await res.text()
  const data = text ? JSON.parse(text) : null
  if (!res.ok) {
    /*
     * The server's 500 reply carries the real cause in `detail`, and the client used to
     * read only `error`, so every unexpected failure reached the screen as the same
     * seven words with nothing to act on. The detail is now part of the message.
     */
    const err = new Error(
      data?.detail ? `${data.error || 'That request did not go through.'} (${data.detail})`
        : (data?.error || 'That request did not go through.')
    )
    err.status = res.status
    /*
     * A page that loads its own data with .then and no .catch leaves its state null
     * forever, so the skeleton never resolves and nothing on screen says why. Several
     * pages were built that way. Each one is being given a real error state, and until
     * they all have one this makes the failure audible rather than silent.
     */
    window.dispatchEvent(new CustomEvent('pib:request-failed', {
      detail: { path, method, message: err.message, status: res.status }
    }))
    throw err
  }
  return data
}

/**
 * Downloads have to go through fetch like everything else: authentication is a
 * bearer header, so a plain <a href> reaches the API with no credentials and comes
 * back 401. This pulls the bytes, then hands the browser a blob to save.
 */
export function downloadFile(id, filename) {
  return downloadPath(`/files/${id}`, filename)
}

/** The same, for any endpoint that answers with a file rather than JSON. */
export async function downloadPath(path, filename) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}`, 'X-Device-Id': deviceId() }
  })
  if (!res.ok) throw new Error('That file could not be downloaded.')
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename || 'download'
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

/**
 * An upload that reports progress.
 *
 * fetch cannot say how much of a request body has gone, and a 500 MB recording over a
 * home uplink takes minutes, during which the control said "Uploading" and nothing
 * else. XMLHttpRequest has had upload progress events since before fetch existed, so
 * this is the same request with those wired up. Everything else is kept the same as
 * request(): the headers, the error shape, and the signed-out signal on a 401.
 *
 * A proxy in front of the API answers a too-large body with its own page rather than
 * JSON, so the error is read from the status when the body does not parse.
 */
export function uploadWithProgress(path, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${BASE}${path}`)
    xhr.setRequestHeader('X-Device-Id', deviceId())
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100), e.loaded, e.total)
    }
    xhr.onerror = () => reject(new Error('The upload was interrupted. Check the connection and try again.'))
    xhr.onabort = () => reject(new Error('The upload was cancelled.'))
    xhr.onload = () => {
      let data = null
      try { data = xhr.responseText ? JSON.parse(xhr.responseText) : null } catch { data = null }
      if (xhr.status >= 200 && xhr.status < 300) { resolve(data); return }
      if (xhr.status === 401) {
        setToken(null)
        window.dispatchEvent(new CustomEvent('pib:signed-out', { detail: { replaced: false } }))
        reject(new Error('Your session ended. Sign in again.'))
        return
      }
      const fallback = xhr.status === 413
        ? 'That file is larger than the server accepts in one upload.'
        : 'That upload did not go through.'
      const err = new Error(data?.detail ? `${data.error || fallback} (${data.detail})` : (data?.error || fallback))
      err.status = xhr.status
      reject(err)
    }
    xhr.send(formData)
  })
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b) => request('POST', p, b),
  put: (p, b) => request('PUT', p, b),
  del: (p) => request('DELETE', p),
  upload: (p, formData) => request('POST', p, formData, true)
}
