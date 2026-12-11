// The site's data kept through a full disk. A Chromium browser short of space wipes the stored data of sites it may
// (2026-12-09: three times in one evening, with 0.5 GB free — the raw registers and the week of history went); a site
// it agrees to persist is left alone. Chromium decides by itself, without asking: notifications allowed is one reason.
import { ref } from 'vue'

/** Whether the browser keeps the site's data when the disk is full; null — it does not say. */
export const persisted = ref<boolean | null>(null)

/** Asks once a visit; a browser that already keeps it is not asked again. */
export async function keepData() {
  const s = globalThis.navigator?.storage
  if (!s?.persist || !s.persisted) return
  try {
    persisted.value = (await s.persisted()) || (await s.persist())
  } catch {
    // Not answered: as if it could not say.
  }
}
