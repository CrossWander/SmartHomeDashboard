// What the head of a station's page says, in any skin: its name, how it is and why, and when it was last heard.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { healthOf } from '../devices/core/health'
import { useStationName } from '../devices/core/name'
import { returnMoment } from '../devices/core/powerReturn'
import { clock } from '../devices/core/runway'
import { useStation } from '../devices/core/stations'
import { tr } from '../i18n/tr'

export function useStationHead() {
  const { driver, state, deviceName, status, settings, lastUpdate, source, live } = useStation()
  const name = useStationName(deviceName, driver.model)

  // Ticks so that "оновлено N с тому" and "Дані N хв тому" keep counting.
  const now = ref(Date.now())
  let tick = 0
  onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 1000)))
  onUnmounted(() => clearInterval(tick))

  // Live from the cloud reads as connected (another device of the account holds the station's Bluetooth).
  const shown = computed(() => (live.value ? 'connected' : state.value))
  const health = computed(() => healthOf(shown.value, status.value, settings.value, now.value, lastUpdate.value, returnMoment(now.value)))
  /** Seconds since the last reading; null off line, and from the cloud, which brings one a minute. */
  const ago = computed(() =>
    live.value && lastUpdate.value !== null && source.value !== 'cloud' ? Math.max(0, Math.round((now.value - lastUpdate.value) / 1000)) : null,
  )
  const updated = computed(() => {
    if (!live.value || lastUpdate.value === null) return ''
    if (ago.value === null) return tr`з хмари · оновлено о ${clock(new Date(lastUpdate.value))}`
    return ago.value < 60 ? tr`оновлено ${ago.value} с тому` : tr`оновлено ${Math.floor(ago.value / 60)} хв тому`
  })
  return { name, health, ago, updated }
}
