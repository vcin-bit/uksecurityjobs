// Turns a Clerk sign-up, sign-in or password-reset error into plain words that
// say what to do next. Anything not listed keeps Clerk's own message.
const UNSAFE = 'That password is on a public list of stolen passwords, so it is not safe to use. It does not mean your account was hacked. Please choose a different one, such as three random words and a number.';
const RESET = 'For your safety, this password needs changing before you can sign in. Please tap "Forgot password?" and choose a new one.';

const MESSAGES = {
  form_password_pwned: UNSAFE,
  form_password_not_strong_enough: 'That password is too easy to guess. Please try three random words and a number.',
  form_password_matches_identifier: 'Your password cannot be the same as your email address. Please choose a different one.',
  form_identifier_exists: 'You already have an account with this email address. Please sign in. If you have forgotten your password, tap "Forgot password?" on the sign-in page.',
};

export const PASSWORD_HINT = 'At least 8 characters. Common passwords may be refused. Three random words and a number works well.';
export const SIGN_IN_RESET_MESSAGE = RESET;

export function authErrorText(err, fallback, { signingIn = false } = {}) {
  const first = err?.errors?.[0];
  if (!first) return fallback;
  if (signingIn && ['form_password_pwned', 'form_password_compromised'].includes(first.code)) return RESET;
  return MESSAGES[first.code] || first.longMessage || first.message || fallback;
}
