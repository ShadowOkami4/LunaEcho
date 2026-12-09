/** "4 min ago", "3 h ago", "2 days ago". */
export function since(date: Date, now: number): string {
  const minutes = Math.max(0, Math.round((now - date.getTime()) / 60_000));

  if (minutes < 1) {
    return "just now";
  }
  if (minutes < 60) {
    return `${minutes} min ago`;
  }
  if (minutes < 60 * 24) {
    return `${Math.round(minutes / 60)} h ago`;
  }
  const days = Math.round(minutes / (60 * 24));
  return days === 1 ? "yesterday" : `${days} days ago`;
}
