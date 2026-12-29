import {
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  User
} from 'firebase/auth';
import { auth } from '../lib/firebase';

export const GOOGLE_CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events'
] as const;

// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedCalendarAccessToken: string | null = null;
let cachedTokenAcquiredAt = 0;

if (typeof window !== 'undefined') {
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedCalendarAccessToken = null;
      cachedTokenAcquiredAt = 0;
    }
  });
}

export function createGoogleCalendarProvider(forceConsent = false): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  GOOGLE_CALENDAR_SCOPES.forEach(scope => provider.addScope(scope));
  if (forceConsent) {
    provider.setCustomParameters({ prompt: 'consent select_account' });
  }
  return provider;
}

export function setInMemoryCalendarToken(token: string | null) {
  cachedCalendarAccessToken = token;
  cachedTokenAcquiredAt = token ? Date.now() : 0;
}

export function getInMemoryCalendarToken(): string | null {
  if (!cachedCalendarAccessToken) return null;
  // Google OAuth access tokens typically expire after ~55-60 mins
  if (Date.now() - cachedTokenAcquiredAt > 52 * 60 * 1000) {
    cachedCalendarAccessToken = null;
    cachedTokenAcquiredAt = 0;
    return null;
  }
  return cachedCalendarAccessToken;
}

export function clearInMemoryCalendarToken() {
  cachedCalendarAccessToken = null;
  cachedTokenAcquiredAt = 0;
}

export async function connectGoogleCalendarAuth(): Promise<{
  user: User;
  accessToken: string;
}> {
  const provider = createGoogleCalendarProvider(true);
  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Google Calendar permission was not granted. Please retry and accept Calendar access.');
  }
  setInMemoryCalendarToken(credential.accessToken);
  return { user: result.user, accessToken: credential.accessToken };
}
