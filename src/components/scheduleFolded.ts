// Whether «Світло і заряд по годинах» is folded to now and what comes next: folded until the user unfolds it (their
// wish), one for every page, kept in the browser.
import { ref, watch } from 'vue'

const KEY = 'smd-schedule-folded'
function read() {
  try {
    return localStorage.getItem(KEY) !== '0'
  } catch {
    return true
  }
}

export const scheduleFolded = ref(read())
watch(scheduleFolded, (v) => {
  try {
    localStorage.setItem(KEY, v ? '1' : '0')
  } catch {
    // not kept, but shown now
  }
})
