// Another station: picked in the browser's device list (it opens only on a tap), then opened. For every card that offers it.
import { ref } from 'vue'
import { useStations } from '../devices/core/stations'

export function useAddStation() {
  const adding = ref(false)
  const error = ref('')
  async function add() {
    adding.value = true
    const why = await useStations().add()
    adding.value = false
    error.value = why ?? ''
    if (why === null) location.hash = '#station'
  }
  return { adding, error, add }
}
