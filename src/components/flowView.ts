// Which drawing of the energy flows the station page shows; chosen in the station's settings, one for all stations.
import { computed, ref } from 'vue'
import { look } from '../skins/look'

export const FLOW_VIEWS = [
  { id: 'dial', label: 'Циферблат' },
  { id: 'ring', label: 'Кільце' },
  { id: 'strip', label: 'Стрічка' },
  { id: 'arcs', label: 'Дуги' },
  { id: 'text', label: 'Текст' }, // no drawing: the charge and power tiles instead
] as const
export type FlowView = (typeof FLOW_VIEWS)[number]['id']

const KEY = 'smd-flow-view'
function read(): FlowView | null {
  try {
    const v = localStorage.getItem(KEY)
    return FLOW_VIEWS.some((f) => f.id === v) ? (v as FlowView) : null
  } catch {
    return null
  }
}

/** null: nothing chosen yet, the skin's own drawing shows. */
const chosen = ref(read())
export const flowView = computed<FlowView>({
  get: () => chosen.value ?? (look.value.skin === 'halcyon' ? 'dial' : 'ring'),
  set(v) {
    chosen.value = v
    try {
      localStorage.setItem(KEY, v)
    } catch {
      // not kept, but shown now
    }
  },
})
