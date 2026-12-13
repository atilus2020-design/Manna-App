// The welcome screen is shown once per app launch (browser session) before the scanner opens.
// sessionStorage: a fresh launch of the installed app or a new tab shows it again; navigating within
// the app or reloading the tab does not. Falls back to in-memory when storage is unavailable.

export const INTRO_SESSION_KEY = "manna.introSeen";
let seenInMemory = false;

export function introSeen(): boolean {
  if (seenInMemory) return true;
  try {
    return sessionStorage.getItem(INTRO_SESSION_KEY) !== null;
  } catch {
    return false;
  }
}

export function markIntroSeen(): void {
  seenInMemory = true;
  try {
    sessionStorage.setItem(INTRO_SESSION_KEY, "1");
  } catch {
    /* private mode / storage disabled: the in-memory flag covers this launch */
  }
}

export function __resetIntroForTests(): void {
  seenInMemory = false;
}
