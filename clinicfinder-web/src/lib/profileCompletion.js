// Profile completion after sign-up. The API decides what is missing (user.profileCompletion);
// this file only says where to go and lets pages announce that the profile changed.

const EVENT = 'clinicfinder:profile-changed';

/** Call after saving anything that can complete the profile (settings, practice profile, opening hours). */
export const announceProfileChange = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT)); };
export const onProfileChange = (fn) => { window.addEventListener(EVENT, fn); return () => window.removeEventListener(EVENT, fn); };

export const missingItems = (user) => user?.profileCompletion?.missing ?? [];
export const profileIncomplete = (user) => missingItems(user).length > 0;

/** The page where the first missing detail is filled in, marked as the end of sign-up (?welcome=1). */
export function completionStep(user) {
  const link = missingItems(user)[0]?.link;
  if (!link) return null;
  return `${link}${link.includes('?') ? '&' : '?'}welcome=1`;
}
