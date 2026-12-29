export interface Box { x: number; y: number; width: number; height: number }

const STEP = 28

/** A place for a new window that leaves an edge of the last one in sight: a little further down and to the right.
 *  Without room for that it goes back to the start of the screen, or gets smaller if the last one is there already. */
export function beside(before: Box, area: Box, least: { width: number; height: number }): Box {
  const [x, width] = next(before.x, before.width, area.x, area.width, least.width)
  const [y, height] = next(before.y, before.height, area.y, area.height, least.height)
  return { x, y, width, height }
}

function next(from: number, size: number, start: number, room: number, least: number): [number, number] {
  const to = Math.max(from, start) + STEP
  const left = start + room - to
  if (size <= left) return [to, size]
  if (from - start >= STEP || left < least) return [start, Math.max(least, Math.min(size, room))]
  return [to, left]
}
