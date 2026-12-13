// The Firebase project of this site, from the build: .env.local here, the repository's secrets on GitHub. Not secret
// once built (the browser has to know them) — the database's own rule keeps the data its owner's; they just stay out
// of the repository, so a copy of the site does not write into this project.
import type { CloudBackend } from './cloud'

export type FirebaseKeys = { apiKey: string; authDomain: string; projectId: string; appId: string }

export function firebaseConfig(env: Record<string, string | undefined> = import.meta.env): FirebaseKeys | null {
  const c = {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  }
  return Object.values(c).every(Boolean) ? (c as FirebaseKeys) : null
}

const keys = firebaseConfig()
/** null without keys: then the Firebase code is never even fetched. */
export const loadFirebase: (() => Promise<CloudBackend>) | null = keys ? () => import('./firebase').then((m) => m.firebaseBackend(keys)) : null
