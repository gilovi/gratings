/** Greyscale image, one byte per pixel. */
export interface Gray { data: Uint8Array; width: number; height: number }

/** Black ink (1) on white (0), judged against the local brightness so shadows do not matter. */
function binarize({ data, width, height }: Gray): Uint8Array {
  const sums = new Float64Array((width + 1) * (height + 1))
  for (let y = 0; y < height; y++) {
    let row = 0
    for (let x = 0; x < width; x++) {
      row += data[y * width + x]!
      sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1]! + row
    }
  }
  const r = Math.max(12, Math.round(width / 80))
  const ink = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(height, y + r + 1)
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(width, x + r + 1)
      const sum = sums[y1 * (width + 1) + x1]! - sums[y0 * (width + 1) + x1]! - sums[y1 * (width + 1) + x0]! + sums[y0 * (width + 1) + x0]!
      if (data[y * width + x]! < (sum / ((x1 - x0) * (y1 - y0))) * 0.84) ink[y * width + x] = 1
    }
  }
  return ink
}

/** Slope of the text lines: the one that packs ink into the fewest, fullest rows. */
function slope(ink: Uint8Array, width: number, height: number): number {
  const xs: number[] = [], ys: number[] = []
  for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 3) if (ink[y * width + x]) { xs.push(x); ys.push(y) }
  const score = (s: number) => {
    const rows = new Float64Array(height * 2)
    for (let i = 0; i < xs.length; i++) {
      const row = Math.round(ys[i]! - s * (xs[i]! - width / 2) + height / 2)
      if (row >= 0 && row < rows.length) rows[row]!++
    }
    return rows.reduce((a, v) => a + v * v, 0)
  }
  const search = (from: number, to: number, step: number) => {
    let best = 0, top = -1
    for (let s = from; s <= to + 1e-9; s += step) {
      const value = score(s)
      if (value > top) { top = value; best = s }
    }
    return best
  }
  const rough = search(-0.14, 0.14, 0.01)
  return search(rough - 0.01, rough + 0.01, 0.001)
}

function rotate({ data, width, height }: Gray, s: number): Gray {
  const angle = Math.atan(s), cos = Math.cos(angle), sin = Math.sin(angle)
  const out = new Uint8Array(width * height).fill(255)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const dx = x - width / 2, dy = y - height / 2
    const sx = cos * dx - sin * dy + width / 2, sy = sin * dx + cos * dy + height / 2
    const ix = Math.floor(sx), iy = Math.floor(sy)
    if (ix < 0 || iy < 0 || ix >= width - 1 || iy >= height - 1) continue
    const fx = sx - ix, fy = sy - iy, i = iy * width + ix
    out[y * width + x] = (data[i]! * (1 - fx) + data[i + 1]! * fx) * (1 - fy) + (data[i + width]! * (1 - fx) + data[i + width + 1]! * fx) * fy
  }
  return { data: out, width, height }
}

/** Erases table grids, page edges and specks: every connected shape that cannot be a letter. */
function eraseNonText(ink: Uint8Array, width: number, height: number): void {
  const seen = new Uint8Array(ink.length)
  const stack: number[] = []
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start] || seen[start]) continue
    const shape: number[] = []
    let minX = width, maxX = 0, minY = height, maxY = 0
    stack.push(start)
    seen[start] = 1
    while (stack.length) {
      const i = stack.pop()!
      shape.push(i)
      const x = i % width, y = (i - x) / width
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y)
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, n = ny * width + nx
        if (nx >= 0 && ny >= 0 && nx < width && ny < height && ink[n] && !seen[n]) { seen[n] = 1; stack.push(n) }
      }
    }
    const w = maxX - minX + 1, h = maxY - minY + 1
    const line = (w > 8 * h && w > width * 0.02) || (h > 8 * w && h > width * 0.03)
    if (shape.length < 6 || w > width * 0.12 || h > width * 0.06 || line) for (const i of shape) ink[i] = 0
  }
}

/** Straight, evenly lit, black on white, with table lines removed. */
export function cleanPage(page: Gray): Gray {
  const straight = rotate(page, slope(binarize(page), page.width, page.height))
  const ink = binarize(straight)
  eraseNonText(ink, page.width, page.height)
  return { data: ink.map(v => (v ? 0 : 255)), width: page.width, height: page.height }
}
