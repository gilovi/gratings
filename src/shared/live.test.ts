import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connectLive } from './live'

class FakeSocket {
  static OPEN = 1
  static all: FakeSocket[] = []
  readyState = 0
  sent: string[] = []
  onopen?: () => void
  onmessage?: (e: { data: string }) => void
  onclose?: (e: { code: number }) => void
  constructor() { FakeSocket.all.push(this) }
  send(data: string) { this.sent.push(data) }
  close() { this.readyState = 3 }
  open() { this.readyState = 1; this.onopen?.() }
  state(version: number) { this.onmessage?.({ data: JSON.stringify({ version }) }) }
  drop(code = 1006) { this.readyState = 3; this.onclose?.({ code }) }
}

let versions: number[]
let denied: number
let stop: () => void
const poll = vi.fn<() => Promise<Response>>()

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('WebSocket', FakeSocket)
  FakeSocket.all = []
  versions = []
  denied = 0
  poll.mockReset().mockImplementation(async () => Response.json({ version: 7 }))
  stop = connectLive<{ version: number }>({
    wsUrl: 'ws://x', hello: 'CODE', poll, onState: s => versions.push(s.version), onStatus: () => undefined, onDenied: () => { denied++ },
  })
})
afterEach(() => { stop(); vi.useRealTimers(); vi.unstubAllGlobals() })

describe('connectLive', () => {
  it('uses the socket and does not poll while it works', async () => {
    FakeSocket.all[0]!.open()
    FakeSocket.all[0]!.state(1)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(FakeSocket.all[0]!.sent[0]).toBe('CODE')
    expect(versions).toEqual([1])
    expect(poll).not.toHaveBeenCalled()
  })
  it('polls when the network blocks sockets', async () => {
    FakeSocket.all[0]!.drop()
    await vi.advanceTimersByTimeAsync(3100)
    expect(versions).toEqual([7])
  })
  it('reconnects after a drop and ignores an older state', async () => {
    FakeSocket.all[0]!.open()
    FakeSocket.all[0]!.state(5)
    FakeSocket.all[0]!.drop()
    await vi.advanceTimersByTimeAsync(1100)
    expect(FakeSocket.all).toHaveLength(2)
    FakeSocket.all[1]!.open()
    FakeSocket.all[1]!.state(4)
    expect(versions).toEqual([5])
  })
  it('stops for good when the code is refused', async () => {
    FakeSocket.all[0]!.drop(4001)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(denied).toBe(1)
    expect(FakeSocket.all).toHaveLength(1)
    expect(poll).not.toHaveBeenCalled()
  })
})
