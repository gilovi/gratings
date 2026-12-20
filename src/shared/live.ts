/**
 * Keeps a page up to date: a WebSocket for instant updates, and plain HTTP polling
 * while the socket is down, because some school networks block WebSockets.
 */
export interface LiveOptions<T> {
  wsUrl: string
  hello?: string
  poll: () => Promise<Response>
  onState: (state: T) => void
  onStatus: (online: boolean) => void
  onDenied: () => void
}

const POLL_MS = 3000
const PING_MS = 20_000
const DENIED = 4001

export function connectLive<T extends { version: number }>(o: LiveOptions<T>): () => void {
  let stopped = false
  let open = false
  let ws: WebSocket | undefined
  let retry = 1000
  let version = -1
  let heard = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  const stop = () => {
    stopped = true
    clearTimeout(timer)
    clearInterval(polling)
    clearInterval(pinging)
    ws?.close()
  }
  const deny = () => { if (!stopped) { stop(); o.onDenied() } }
  const receive = (state: T) => {
    if (stopped || state.version < version) return
    version = state.version
    o.onStatus(true)
    o.onState(state)
  }

  const connect = () => {
    if (stopped) return
    const socket = ws = new WebSocket(o.wsUrl)
    socket.onopen = () => { heard = Date.now(); if (o.hello) socket.send(o.hello) }
    socket.onmessage = e => {
      heard = Date.now()
      if (e.data === 'pong') return
      open = true
      retry = 1000
      receive(JSON.parse(String(e.data)) as T)
    }
    socket.onclose = e => {
      if (socket !== ws) return
      open = false
      if (e.code === DENIED) return deny()
      timer = setTimeout(connect, retry)
      retry = Math.min(retry * 2, 30_000)
    }
  }

  let busy = false
  const polling = setInterval(async () => {
    if (open || busy) return
    busy = true
    try {
      const res = await o.poll()
      if (res.status === 401) deny()
      else if (res.ok) receive(await res.json() as T)
      else o.onStatus(false)
    } catch {
      o.onStatus(false)
    } finally {
      busy = false
    }
  }, POLL_MS)

  // A sleeping laptop can leave a dead socket that still looks open.
  const pinging = setInterval(() => {
    if (ws?.readyState !== WebSocket.OPEN) return
    if (Date.now() - heard > PING_MS * 2.5) { open = false; ws.close() } else ws.send('ping')
  }, PING_MS)

  connect()
  return stop
}

export const wsUrl = (role: string) => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ws?role=${role}`
