/** Emails are compared in lower case without surrounding spaces. */
export const normaliseEmail = (email: string) => email.trim().toLowerCase();

const GOOGLE_MAIL_DOMAINS = new Set(['gmail.com', 'googlemail.com']);

/** Gmail addresses sign in with Google instead of an email code. */
export function isGmail(email: string) {
  return GOOGLE_MAIL_DOMAINS.has(normaliseEmail(email).split('@').pop() ?? '');
}
