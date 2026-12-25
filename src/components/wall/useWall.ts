// What the wall's blocks count from: every station's input, the banner, the charge and its time, a clock of its own.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { homeOverview, stationCard, stationLabels, useStationInputs } from '../../devices/core/overview'
import { headline, runwayOf } from '../../devices/core/runway'
import { useStation } from '../../devices/core/stations'

export function useWall() {
  const { status, settings, live: current } = useStation()
  const inputs = useStationInputs()
  const list = computed(() => inputs.value.map((x) => x.input))
  const stations = computed(() => inputs.value.map((x) => x.st))
  const input = computed(() => list.value[0]) // the time and the schedule are the same for every station
  const home = computed(() => homeOverview(list.value))
  const banner = computed(() => home.value.banner)
  // Several stations: a column each — its own charge and its own time, since each has its own load.
  const many = computed(() => list.value.length > 1)
  const columns = computed(() => {
    const names = stationLabels(list.value)
    return list.value.map((i, k) => ({ name: names[k], note: stationCard(i).note, soc: i.status ? Math.round(i.status.soc) : null, live: i.state === 'connected' }))
  })
  const live = computed(() => (current.value ? status.value : null))
  const big = computed(() => live.value && headline(runwayOf(live.value, input.value.now), input.value.now, settings.value?.chargeLimit))
  const soc = computed(() => (live.value ? Math.round(live.value.soc) : 0))

  // The clock of its own, every 10 s: the overview's time moves every 30 s, too slow for a clock on the wall.
  const now = ref(Date.now())
  let tick = 0
  onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 10_000)))
  onUnmounted(() => clearInterval(tick))

  return { list, stations, input, home, banner, many, columns, live, big, soc, now }
}
