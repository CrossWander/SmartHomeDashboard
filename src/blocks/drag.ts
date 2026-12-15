// Where a dragged block lands: before or after the block nearest the pointer. Side by side the halves are left and
// right; a block alone in its band of rows is split top and bottom.
export type Box = { left: number; top: number; width: number; height: number }

const outside = (b: Box, x: number, y: number) =>
  Math.hypot(Math.max(b.left - x, 0, x - b.left - b.width), Math.max(b.top - y, 0, y - b.top - b.height))
const centre = (b: Box, x: number, y: number) => Math.hypot(x - b.left - b.width / 2, y - b.top - b.height / 2)

/** The block nearest (x, y), which side of it the pointer is on, and whether that block has others beside it. */
export function dropPlace(boxes: Box[], x: number, y: number): { i: number; after: boolean; beside: boolean } {
  let i = 0
  for (let j = 1; j < boxes.length; j++) {
    const [dj, di] = [outside(boxes[j], x, y), outside(boxes[i], x, y)]
    if (dj < di || (dj === di && centre(boxes[j], x, y) < centre(boxes[i], x, y))) i = j
  }
  const b = boxes[i]
  const beside = boxes.some((o) => o !== b && o.top < b.top + b.height && b.top < o.top + o.height)
  return { i, after: beside ? x > b.left + b.width / 2 : y > b.top + b.height / 2, beside }
}

/** The index the block now at `from` gets when dropped at (x, y), in the list without it put back. */
export function dropIndex(boxes: Box[], x: number, y: number, from: number): number {
  const { i, after } = dropPlace(boxes, x, y)
  const at = i + (after ? 1 : 0)
  return Math.min(at > from ? at - 1 : at, boxes.length - 1)
}
