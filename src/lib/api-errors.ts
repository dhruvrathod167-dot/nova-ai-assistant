/** Classify backend failures into user-safe messages. */
export function publicApiErrorDetail(error: unknown, fallback = 'Internal server error') {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const lower = message.toLowerCase();

  if (
    lower.includes('database') ||
    lower.includes('prisma') ||
    lower.includes('sqlite') ||
    lower.includes('unable to open') ||
    lower.includes('no such table') ||
    lower.includes('does not exist')
  ) {
    return 'Database unavailable. Please retry shortly.';
  }

  return fallback;
}
