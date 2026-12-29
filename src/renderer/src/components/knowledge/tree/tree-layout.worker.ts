import { LayoutState, type LayoutPatch } from './layout-state'

const state = new LayoutState()

self.onmessage = (event: MessageEvent<LayoutPatch>): void => {
  const answer = state.apply(event.data)
  self.postMessage(answer, {
    transfer: [
      answer.x.buffer,
      answer.y.buffer,
      answer.parent.buffer,
      answer.order.buffer,
      answer.bands.buffer
    ]
  })
}
