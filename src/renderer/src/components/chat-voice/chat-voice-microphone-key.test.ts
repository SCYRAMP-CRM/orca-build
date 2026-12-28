// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { microphoneKey, watchMicrophone } from './chat-voice-microphone-key'

type Device = { kind: string; deviceId: string; groupId: string; label: string }
const microphone = (deviceId: string, groupId: string, label: string): Device => ({
  kind: 'audioinput',
  deviceId,
  groupId,
  label
})
const laptop = microphone('1', 'g1', 'Laptop microphone')
const headset = microphone('2', 'g2', 'Headset')
let devices: Device[]
let plugged: () => void

const track = (deviceId: string, label = ''): MediaStreamTrack =>
  ({ label, getSettings: () => ({ deviceId }) }) as unknown as MediaStreamTrack

beforeEach(() => {
  localStorage.clear()
  devices = [microphone('default', 'g1', 'Default - Laptop microphone'), laptop, headset]
  vi.stubGlobal('navigator', {
    mediaDevices: {
      enumerateDevices: async () => devices,
      addEventListener: (_: string, run: () => void) => (plugged = run),
      removeEventListener: () => {}
    }
  })
})

afterEach(() => vi.unstubAllGlobals())

it('is a hash, the same each time, and another for another microphone', async () => {
  const key = await microphoneKey(track('1'))
  expect(key).toMatch(/^[0-9a-f]{32}$/)
  expect(await microphoneKey(track('1'))).toBe(key)
  expect(await microphoneKey(track('2'))).not.toBe(key)
})

it('"default" is the microphone it stands for', async () => {
  expect(await microphoneKey(track('default'))).toBe(await microphoneKey(track('1')))
})

it('the same name in another browser is another microphone', async () => {
  const key = await microphoneKey(track('2'))
  localStorage.clear()
  expect(await microphoneKey(track('2'))).not.toBe(key)
})

it('a browser that lists nothing still has the name of the track', async () => {
  devices = []
  expect(await microphoneKey(track('x', 'One'))).not.toBe(await microphoneKey(track('x', 'Two')))
})

it('tells once when "default" becomes another microphone during the call, and not after the call', async () => {
  const told: string[] = []
  const sound = track('default')
  const stop = watchMicrophone(sound, await microphoneKey(sound), (key) => told.push(key))
  plugged()
  await new Promise((done) => setTimeout(done, 20))
  expect(told).toEqual([])
  devices[0] = microphone('default', 'g2', 'Default - Headset')
  plugged()
  await vi.waitFor(() => expect(told).toEqual([expect.stringMatching(/^[0-9a-f]{32}$/)]))
  expect(told[0]).toBe(await microphoneKey(track('2')))
  stop()
  devices[0] = microphone('default', 'g1', 'Default - Laptop microphone')
  plugged()
  await new Promise((done) => setTimeout(done, 20))
  expect(told).toHaveLength(1)
})
