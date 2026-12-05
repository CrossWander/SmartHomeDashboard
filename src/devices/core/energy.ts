/** kWh in the battery at soc %, two decimals. */
export const storedKWh = (soc: number, capacityWh: number) => Math.round((soc / 100) * capacityWh / 10) / 100

/** Minutes from soc to the charge limit at w watts of charge; null when it will not charge. */
export function chargeEtaMin(soc: number, chargeLimit: number, w: number, capacityWh: number): number | null {
  if (w <= 0 || soc >= chargeLimit) return null
  return Math.round((((chargeLimit - soc) / 100) * capacityWh * 60) / w)
}
