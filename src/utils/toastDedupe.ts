export const TOAST_DEDUPE_WINDOW_MS = 3000;

export function normalizeToastMessage(message: string): string {
  return message.trim().replace(/\s+/g, ' ');
}

/**
 * Pure deduplication check for toast notifications.
 * Returns `true` if the toast should be shown (and updates the history map),
 * or `false` if an identical message was already shown within `windowMs`.
 */
export function shouldShowToast(
  history: Map<string, number>,
  message: string,
  now: number,
  windowMs: number = TOAST_DEDUPE_WINDOW_MS,
): boolean {
  const key = normalizeToastMessage(message);
  if (!key) return false;

  // Prune expired entries to keep memory bounded
  for (const [existingKey, shownAt] of history.entries()) {
    if (now - shownAt >= windowMs) {
      history.delete(existingKey);
    }
  }

  const lastShownAt = history.get(key);
  if (lastShownAt !== undefined && now - lastShownAt < windowMs) {
    return false;
  }

  history.set(key, now);
  return true;
}
