package com.proitbridge.lms.service;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.util.Locale;

/**
 * The rules about what a phone number and a link are, in one place.
 *
 * Both fields took anything at all. A mentor could be saved with a name typed into the
 * phone box, and a batch could be saved with a WhatsApp link that was three letters, which
 * the browser then resolved against our own origin and dropped the learner back on the LMS
 * home page wondering where the group had gone.
 *
 * The frontend checks the same things, but a check that only exists in the browser is a
 * hint rather than a rule: the import, the API and anything written later all arrive here
 * instead. Neither field is made mandatory by this class. It only says that a value which
 * is present has to be the kind of thing it claims to be.
 */
public final class Validate {

    private Validate() {}

    /**
     * The country codes a mobile number may have, and what a number looks like in each.
     *
     * Only India for now. A country is one entry here (and the same entry in
     * validators.js): its code, how many national digits, and which first digits a mobile
     * starts with. Indian numbers are stored as the ten national digits, as they always
     * have been, so every number already on file still matches.
     */
    private record CountryRule(String code, int digits, String firstDigits, String name) {}

    private static final java.util.Map<String, CountryRule> COUNTRIES = java.util.Map.of(
            "91", new CountryRule("91", 10, "6789", "India"));

    public static final String DEFAULT_COUNTRY_CODE = "91";

    /** "+91", "91", " +91 " or null (meaning +91) to the bare code; refused if unsupported. */
    public static String countryCode(String raw, String field) {
        String code = raw == null || raw.isBlank() ? DEFAULT_COUNTRY_CODE : raw.replaceAll("[^0-9]", "");
        if (!COUNTRIES.containsKey(code)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    field + ": only +" + String.join(", +", COUNTRIES.keySet()) + " numbers are accepted for now.");
        }
        return code;
    }

    /**
     * Indian mobile numbers, with or without the country code, and tolerant of the
     * spaces, dashes and brackets people paste in from a contact card. Ten digits
     * starting six through nine is the whole rule; anything shorter is a landline
     * fragment and anything longer is two numbers in one box.
     */
    public static String phone(String raw, String field) {
        return phone(raw, DEFAULT_COUNTRY_CODE, field);
    }

    /**
     * A mobile number checked against the rule for its country code.
     *
     * A number typed with a different country prefix ("+44 …") is refused by name rather
     * than read as a strange local number. Returns the stored form (national digits).
     */
    public static String phone(String raw, String countryCodeRaw, String field) {
        if (raw == null || raw.isBlank()) return null;
        CountryRule rule = COUNTRIES.get(countryCode(countryCodeRaw, field));
        String trimmed = raw.trim();
        String digits = trimmed.replaceAll("[^0-9]", "");
        if (trimmed.startsWith("+") && !digits.startsWith(rule.code())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    field + ": only +" + String.join(", +", COUNTRIES.keySet()) + " numbers are accepted for now.");
        }
        if (digits.startsWith(rule.code()) && digits.length() == rule.code().length() + rule.digits()) {
            digits = digits.substring(rule.code().length());
        }
        if (digits.startsWith("0") && digits.length() == rule.digits() + 1) digits = digits.substring(1);
        if (digits.length() != rule.digits() || rule.firstDigits().indexOf(digits.charAt(0)) < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    field + " should be a " + rule.digits() + " digit " + rule.name()
                    + " mobile number starting with " + String.join(", ", rule.firstDigits().split(""))
                    + ", with or without +" + rule.code() + ".");
        }
        return digits;
    }

    /*
     * One address: a local part, an @, and a domain with at least one dot and a final
     * label of two or more letters. Deliberately plain rather than the full RFC grammar:
     * it refuses what people actually get wrong (a missing @, a space, "gmail,com", a
     * trailing dot) and accepts every address a mail provider really issues.
     */
    private static final java.util.regex.Pattern EMAIL = java.util.regex.Pattern.compile(
            "^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*"
            + "@[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*"
            + "\\.[A-Za-z]{2,}$");

    /** A valid email, trimmed and lower cased (how every account email is stored), or null when blank. */
    public static String email(String raw, String field) {
        if (raw == null || raw.isBlank()) return null;
        String value = raw.trim();
        if (value.length() > 254 || !EMAIL.matcher(value).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    field + " is not a valid email address. It needs a name, an @ and a domain, with no spaces.");
        }
        return value.toLowerCase(Locale.ROOT);
    }

    /*
     * Links of a particular kind.
     *
     * A batch's WhatsApp box took a YouTube link, a session's join box took a Google Meet
     * link, because each only asked "is this a web address". Each kind now has its own
     * rule, used by every form that takes that kind (and mirrored in validators.js), so
     * two forms can never disagree about what a WhatsApp group link is.
     */

    /** chat.whatsapp.com/<invite code>: the link WhatsApp's "Invite via link" gives. */
    private static final java.util.regex.Pattern WHATSAPP_GROUP_PATH =
            java.util.regex.Pattern.compile("^/(invite/)?[A-Za-z0-9]{20,24}/?$");

    public static String whatsappGroupLink(String raw, String field) {
        String value = link(raw, field);
        if (value == null) return null;
        URI uri = URI.create(value);
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        String path = uri.getPath() == null ? "" : uri.getPath();
        if (!host.equals("chat.whatsapp.com") || !WHATSAPP_GROUP_PATH.matcher(path).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    field + " must be a WhatsApp group invite link: https://chat.whatsapp.com/ followed by the "
                    + "invite code (WhatsApp group, then Invite via link, then Copy link).");
        }
        return value;
    }

    /* Zoom meeting links: /j/ meeting id, /s/ start, /w/ webinar, /my/ personal room,
       /wc/join/ web client, /meeting/register/ registration, on zoom.us or zoomgov.com */
    private static final java.util.regex.Pattern ZOOM_PATH = java.util.regex.Pattern.compile(
            "^/((j|s|w)/\\d{9,11}|my/[A-Za-z0-9._-]+|wc/(join/)?\\d{9,11}(/join)?|meeting/register/[A-Za-z0-9_-]+)/?$");

    public static String zoomLink(String raw, String field) {
        String value = link(raw, field);
        if (value == null) return null;
        URI uri = URI.create(value);
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        boolean zoomHost = host.equals("zoom.us") || host.endsWith(".zoom.us")
                || host.equals("zoomgov.com") || host.endsWith(".zoomgov.com");
        String path = uri.getPath() == null ? "" : uri.getPath();
        if (!zoomHost || !ZOOM_PATH.matcher(path).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    field + " must be a Zoom meeting link, such as https://zoom.us/j/ followed by the meeting "
                    + "number. Google Meet, WhatsApp and other links are not accepted.");
        }
        return value;
    }

    /*
     * An application link: any job site or careers page, but a real web address. On top
     * of link(): no spaces or user details, a host that is a name with a proper ending
     * (not "localhost" or "jobs.123"), and a sane length.
     */
    public static String applicationLink(String raw, String field) {
        String value = link(raw, field);
        if (value == null) return null;
        URI uri = URI.create(value);
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        String last = host.substring(host.lastIndexOf('.') + 1);
        if (value.length() > 2048 || uri.getUserInfo() != null || value.matches(".*\\s.*")
                || !last.matches("[a-z]{2,}") || host.startsWith(".") || host.contains("..")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    field + " is not a valid application link. Paste the full address of the job posting, "
                    + "starting with https://");
        }
        return value;
    }

    /**
     * A link has to be absolute and has to be http or https.
     *
     * A relative string is the case that caused the trouble: the browser happily resolves
     * it against wherever it is, so a typo becomes a link to us rather than a link that
     * visibly fails. Anything with a scheme we did not ask for is refused outright rather
     * than stored and clicked later.
     */
    public static String link(String raw, String field) {
        if (raw == null || raw.isBlank()) return null;
        String value = raw.trim();
        try {
            URI uri = new URI(value);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            if (!scheme.equals("http") && !scheme.equals("https")) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        field + " should start with https://");
            }
            if (uri.getHost() == null || uri.getHost().isBlank() || !uri.getHost().contains(".")) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        field + " does not look like a web address.");
            }
            return value;
        } catch (java.net.URISyntaxException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    field + " is not a link. Paste the full address, starting with https://");
        }
    }
}
