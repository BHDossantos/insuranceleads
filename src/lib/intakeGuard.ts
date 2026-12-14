// Spam guards shared by the public quote form and POST /api/leads.

/**
 * Name of the hidden honeypot field on the quote form. People never see or fill
 * it; simple bots that fill every input do. The name is deliberately one that
 * browser autofill does not recognise.
 */
export const HONEYPOT_FIELD = "referralCode";

/** True when the request body filled in the hidden honeypot field. */
export function isHoneypotFilled(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const value = (body as Record<string, unknown>)[HONEYPOT_FIELD];
  if (value === undefined || value === null) return false;
  return typeof value !== "string" || value.trim().length > 0;
}

/** Public quote requests allowed per IP address per window (per server instance). */
export const PUBLIC_INTAKE_LIMIT = 10;
export const PUBLIC_INTAKE_WINDOW_MS = 10 * 60 * 1000;
