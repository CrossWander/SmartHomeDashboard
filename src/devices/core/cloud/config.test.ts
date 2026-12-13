import { expect, test } from 'vitest'
import { firebaseConfig } from './config'

const ALL = {
  VITE_FIREBASE_API_KEY: 'k',
  VITE_FIREBASE_AUTH_DOMAIN: 'p.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'p',
  VITE_FIREBASE_APP_ID: '1:2:web:3',
}

test('the four Firebase keys from the build, or none at all (a copy of the site without them has no cloud)', () => {
  expect(firebaseConfig(ALL)).toEqual({ apiKey: 'k', authDomain: 'p.firebaseapp.com', projectId: 'p', appId: '1:2:web:3' })
  expect(firebaseConfig({ ...ALL, VITE_FIREBASE_APP_ID: undefined })).toBeNull()
  expect(firebaseConfig({ ...ALL, VITE_FIREBASE_API_KEY: '' })).toBeNull()
})
