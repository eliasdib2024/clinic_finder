// review-author.js – how a review's author is named in public and in the doctor's notification

/** Title of the notification a doctor gets for a new review */
export const REVIEW_NOTIFICATION = 'New review';

/** "Maurice Yaacoub" → "Maurice Y." */
export function shortName(fullName = '') {
  const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] || 'Patient';
  return `${parts[0]} ${parts.at(-1)[0].toUpperCase()}.`;
}
