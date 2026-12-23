/** Where password-reset emails send people back to. Add this path to the
 * Supabase project's allowed redirect URLs. */
export const RESET_PASSWORD_PATH = "/reset-password";

export const MIN_PASSWORD_LENGTH = 8;

export function resetPasswordRedirect(origin: string): string {
  return `${origin}${RESET_PASSWORD_PATH}`;
}

export function isResetPasswordPath(pathname: string): boolean {
  return pathname.replace(/\/+$/, "") === RESET_PASSWORD_PATH;
}

/** Returns a message to show, or null when the new password can be saved. */
export function newPasswordProblem(password: string, confirmation: string, current?: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password !== confirmation) return "The two new passwords don't match.";
  if (current !== undefined && password === current) return "Choose a password that is different from your current one.";
  return null;
}
