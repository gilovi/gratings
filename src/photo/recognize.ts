import { cleanPage, type Gray } from './clean'
import { parseRoster, type RosterRow } from './roster'

/** Wide enough for small print, small enough to stay quick. */
const WIDTH = 2500
const MAX_HEIGHT = 4000

async function load(file: File): Promise<Gray> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(WIDTH / image.width, MAX_HEIGHT / image.height)
  const width = Math.round(image.width * scale), height = Math.round(image.height * scale)
  const ctx = new OffscreenCanvas(width, height).getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, width, height)
  image.close()
  const rgba = ctx.getImageData(0, 0, width, height).data
  const data = new Uint8Array(width * height)
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4]! * 0.3 + rgba[i * 4 + 1]! * 0.59 + rgba[i * 4 + 2]! * 0.11
  return { data, width, height }
}

function toPng({ data, width, height }: Gray): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(width, height)
  for (let i = 0; i < data.length; i++) image.data.set([data[i]!, data[i]!, data[i]!, 255], i * 4)
  ctx.putImageData(image, 0, 0)
  return canvas.convertToBlob()
}

/** Reads a photographed class list. Everything runs in this browser; the photo is not uploaded. */
export async function readRoster(file: File): Promise<RosterRow[]> {
  const png = await toPng(cleanPage(await load(file)))
  const { createWorker, PSM } = await import('tesseract.js')
  const base = `${location.origin}/ocr`
  const worker = await createWorker('heb', 1, {
    workerPath: `${base}/worker.min.js`, workerBlobURL: false, corePath: `${base}/tesseract-core-simd-lstm.wasm.js`, langPath: base,
  })
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, user_defined_dpi: '300' })
    const { data } = await worker.recognize(png, {}, { blocks: true })
    const lines = (data.blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines))
    return parseRoster(lines.map(l => l.words.map(w => ({
      text: w.text, confidence: w.confidence, x0: w.bbox.x0, x1: w.bbox.x1, height: l.bbox.y1 - l.bbox.y0,
    }))))
  } finally {
    await worker.terminate()
  }
}
