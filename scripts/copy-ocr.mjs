// The text recognition files are served from our own site, so class lists never leave the browser.
import { copyFileSync, mkdirSync } from 'node:fs'

mkdirSync('public/ocr', { recursive: true })
for (const file of [
  'tesseract.js/dist/worker.min.js',
  'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  '@tesseract.js-data/heb/4.0.0_best_int/heb.traineddata.gz',
]) copyFileSync(`node_modules/${file}`, `public/ocr/${file.split('/').at(-1)}`)
