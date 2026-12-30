export function meter(context: AudioContext, stream: MediaStream): () => number {
  const analyser = context.createAnalyser()
  analyser.fftSize = 512
  context.createMediaStreamSource(stream).connect(analyser)
  const samples = new Float32Array(analyser.fftSize)
  return () => {
    analyser.getFloatTimeDomainData(samples)
    let sum = 0
    for (const sample of samples) {
      sum += sample * sample
    }
    // Speech sits around 0.02 to 0.2; the root makes quiet talking visible.
    return Math.min(1, Math.sqrt(Math.sqrt(sum / samples.length)) * 1.6)
  }
}

/** The microphone settings for a place: in a noisy place no automatic volume, and voice isolation where the browser offers it. */
