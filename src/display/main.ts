import '@fontsource-variable/rubik'
import './display.css'
import { boardOfCode } from '../shared/boards'
import { connectLive, wsUrl } from '../shared/live'
import type { DisplayState } from '../shared/types'
import { Stage } from './stage'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const join = $<HTMLFormElement>('join')
const input = $<HTMLInputElement>('code')
const board = $('board')
let stage: Stage | undefined
let disconnect: (() => void) | undefined

function ask(error = ''): void {
  board.hidden = true
  join.hidden = false
  $('join-error').textContent = error
  input.focus()
}

function start(code: string): void {
  disconnect?.()
  disconnect = connectLive<DisplayState>({
    wsUrl: `${wsUrl('display')}&board=${boardOfCode(code)}`,
    hello: code,
    poll: () => fetch('/api/display', { headers: { 'X-Class-Code': code } }),
    onStatus: online => { $('offline').hidden = online },
    onDenied: () => {
      localStorage.removeItem('classCode')
      ask('הקוד לא נכון או הוחלף. בדוק את הקוד במסך המורה.')
    },
    onState: state => {
      localStorage.setItem('classCode', code)
      join.hidden = true
      board.hidden = false
      $('class-name').textContent = state.className
      $('empty').hidden = state.rows.length > 0
      stage ??= new Stage($('stage'), $<HTMLCanvasElement>('fx'), $('banner'))
      stage.update(state)
    },
  })
}

join.addEventListener('submit', e => {
  e.preventDefault()
  const code = input.value.trim().toUpperCase()
  if (code) start(code)
})

$('full').addEventListener('click', () => {
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen()
})

// Keep the projector awake. The browser drops the lock whenever the tab is hidden.
const stayAwake = () => {
  if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => undefined)
}
document.addEventListener('visibilitychange', stayAwake)
stayAwake()

let idle: ReturnType<typeof setTimeout> | undefined
addEventListener('pointermove', () => {
  document.body.classList.add('active')
  clearTimeout(idle)
  idle = setTimeout(() => document.body.classList.remove('active'), 2500)
})

const fromLink = /^#([A-Za-z0-9]{1,10})$/.exec(location.hash)?.[1]?.toUpperCase()
const saved = fromLink ?? localStorage.getItem('classCode')
// Measure names only once the font is in, so long ones are fitted correctly.
void Promise.all(['אב', '12'].map(text => document.fonts.load('800 40px "Rubik Variable"', text)))
  .catch(() => undefined)
  .then(() => (saved ? start(saved) : ask()))
