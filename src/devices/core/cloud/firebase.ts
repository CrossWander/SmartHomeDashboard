// The one place that knows Firebase: Google sign-in and Firestore behind CloudBackend. Loaded by a dynamic import only
// on a device that signed in (config.ts), so the rest of the site neither fetches nor waits for it.
// users/{uid}/keys/{key} = { v, at } — a localStorage key; users/{uid}/days/{history:<station>:<day>} = { station, day,
// points } — a day of minutes, the same key as in IndexedDB; users/{uid}/live/{station} = Live — what the station reads now.
import { initializeApp } from 'firebase/app'
import { GoogleAuthProvider, getAuth, signInWithPopup, signOut } from 'firebase/auth'
import { arrayUnion, collection, doc, getDocsFromServer, initializeFirestore, onSnapshot, query, setDoc, where } from 'firebase/firestore'
import type { Point } from '../history'
import { Denied, type CloudBackend, type CloudUser, type Live } from './cloud'
import type { FirebaseKeys } from './config'
import { dayKeyParts } from './days'

const user = (u: { uid: string; email: string | null } | null): CloudUser | null => (u ? { uid: u.uid, email: u.email ?? '' } : null)
const code = (e: unknown) => (e as { code?: string })?.code

/** The project's refusal becomes Denied: cloud.ts tells the user the cloud is its owner's only. */
async function guarded<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f()
  } catch (e) {
    throw code(e) === 'permission-denied' ? new Denied() : e
  }
}

export function firebaseBackend(keys: FirebaseKeys): CloudBackend {
  const app = initializeApp(keys)
  const auth = getAuth(app)
  // Points saved before the grid was recorded have no `grid`: Firestore refuses undefined fields unless told to skip them.
  const db = initializeFirestore(app, { ignoreUndefinedProperties: true })
  return {
    async ready() {
      await auth.authStateReady()
      return user(auth.currentUser)
    },
    async signIn() {
      // A popup, not a redirect: browsers that partition third-party storage break the redirect when authDomain is
      // firebaseapp.com and the site lives elsewhere.
      try {
        return user((await signInWithPopup(auth, new GoogleAuthProvider())).user)
      } catch (e) {
        if (code(e) === 'auth/popup-closed-by-user' || code(e) === 'auth/cancelled-popup-request') return null
        throw e
      }
    },
    signOut: () => signOut(auth),
    api(uid) {
      const keysCol = collection(db, 'users', uid, 'keys')
      const daysCol = collection(db, 'users', uid, 'days')
      const liveCol = collection(db, 'users', uid, 'live')
      // From the server only: plain getDocs, offline, answers from the (empty) cache — a fresh device would take that
      // for an empty account and push its defaults over it. FromServer fails instead.
      return {
        readKeys: () =>
          guarded(async () => Object.fromEntries((await getDocsFromServer(keysCol)).docs.map((d) => [d.id, d.data() as { v: string; at: number }]))),
        writeKey: (key, v, at) => guarded(() => setDoc(doc(keysCol, key), { v, at })),
        readDays: (fromDay) =>
          guarded(async () =>
            (await getDocsFromServer(query(daysCol, where('day', '>=', fromDay)))).docs.map((d) => ({ key: d.id, points: (d.data().points ?? []) as Point[] })),
          ),
        addPoints: (key, points) => {
          const { station, day } = dayKeyParts(key)!
          return guarded(() => setDoc(doc(daysCol, key), { station, day, points: arrayUnion(...points) }, { merge: true }))
        },
        writeLive: (station, live) => guarded(() => setDoc(doc(liveCol, station), live)),
        watchLive: (cb) =>
          onSnapshot(liveCol, (snap) => {
            for (const ch of snap.docChanges()) if (ch.type !== 'removed') cb(ch.doc.id, ch.doc.data() as Live)
          }),
      }
    },
  }
}
