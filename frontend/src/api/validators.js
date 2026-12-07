/*
 * The same rules the server keeps, said early enough to be useful.
 *
 * Phone and link boxes took anything at all. A mentor could be saved with a name typed
 * into the phone field, and a batch could be saved with a WhatsApp link that was three
 * letters, which the browser then resolved against our own origin and dropped the learner
 * back on the LMS home page wondering where the group had gone.
 *
 * These are a courtesy, not the rule. Validate.java refuses the same values on the way in,
 * because a check that only exists in a browser is a check anything else can walk past.
 * The point of having it here as well is that somebody typing gets told before they press
 * a button, rather than after a round trip.
 */

/*
 * The country codes a mobile number may have, and what a number looks like in each. Only
 * India for now. Same table as Validate.java on the server: adding a country means adding
 * it in both places.
 */
export const COUNTRY_CODES = [
  { code: '+91', digits: 10, firstDigits: '6789', label: 'India (+91)' }
]
export const DEFAULT_COUNTRY_CODE = '+91'

/**
 * A mobile number checked against the rule for its country code (India: ten digits
 * starting six through nine), with or without the code, however it was pasted.
 */
export function phoneError(raw, countryCode = DEFAULT_COUNTRY_CODE) {
  if (!raw || !String(raw).trim()) return null
  const rule = COUNTRY_CODES.find((c) => c.code === countryCode)
  if (!rule) return `Only ${COUNTRY_CODES.map((c) => c.code).join(', ')} numbers are accepted for now.`
  const code = rule.code.slice(1)
  const trimmed = String(raw).trim()
  let digits = trimmed.replace(/[^0-9]/g, '')
  if (trimmed.startsWith('+') && !digits.startsWith(code)) {
    return `Only ${COUNTRY_CODES.map((c) => c.code).join(', ')} numbers are accepted for now.`
  }
  if (digits.length === code.length + rule.digits && digits.startsWith(code)) digits = digits.slice(code.length)
  if (digits.length === rule.digits + 1 && digits.startsWith('0')) digits = digits.slice(1)
  if (digits.length !== rule.digits || !rule.firstDigits.includes(digits[0])) {
    return `${rule.digits} digit mobile number starting with ${rule.firstDigits.split('').join(', ')}.`
  }
  return null
}

/*
 * One address: a local part, an @, and a domain with a dot and a final label of two or
 * more letters. The same pattern as Validate.email on the server.
 */
const EMAIL_RE = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/

export function emailError(raw) {
  if (!raw || !String(raw).trim()) return null
  const value = String(raw).trim()
  if (value.length > 254 || !EMAIL_RE.test(value)) return 'Not a valid email address. It needs a name, an @ and a domain, with no spaces.'
  return null
}

/**
 * Absolute, http or https, and a host with a dot in it.
 *
 * The relative string is the case worth catching: the browser resolves it happily, so a
 * typo becomes a link back to us instead of a link that visibly fails.
 */
export function linkError(raw) {
  if (!raw || !String(raw).trim()) return null
  const value = String(raw).trim()
  let url
  try {
    url = new URL(value)
  } catch {
    return 'Paste the full address, starting with https://'
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return 'Links have to start with https://'
  }
  if (!url.hostname || !url.hostname.includes('.')) {
    return 'That does not look like a web address.'
  }
  return null
}

/** For an input: the message, or empty string, so it can go straight into the DOM. */
export const phoneHint = (v) => phoneError(v) || ''
export const linkHint = (v) => linkError(v) || ''
