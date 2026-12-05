// Which drawing of the energy flows the station page shows; chosen in the station's settings, one for all stations.
import { ref, watch } from 'vue'

export const FLOW_VIEWS = [
  { id: 'ring', label: 'Кільце' },
  { id: 'strip', label: 'Стрічка' },
  { id: 'arcs', label: 'Дуги' },
  { id: 'text', label: 'Текст' }, // no drawing: the charge and power tiles instead
] as const
export type FlowView = (typeof FLOW_VIEWS)[number]['id']

const KEY = 'smd-flow-view'
function read(): FlowView {
  try {
    const v = localStorage.getItem(KEY)
    return FLOW_VIEWS.some((f) => f.id === v) ? (v as FlowView) : 'ring'
  } catch {
    return 'ring'
  }
}

export const flowView = ref<FlowView>(read())
watch(flowView, (v) => {
  try {
    localStorage.setItem(KEY, v)
  } catch {
    // not kept, but shown now
  }
})
