import workletUrl from './capture.worklet.js?url';

const SAMPLE_RATE = 16_000;

/** Volume de 0 a 1 de um quadro, em escala próxima à que o ouvido percebe. */
export function volumeOf(frame: Float32Array): number {
  const energy = frame.reduce((sum, sample) => sum + sample * sample, 0) / frame.length;
  const decibels = 10 * Math.log10(energy + 1e-9);
  return Math.min(1, Math.max(0, (decibels + 50) / 35));
}

/** Abre o microfone e entrega quadros mono de 16 kHz. Devolve a função que o desliga. */
export async function startCapture(onFrame: (frame: Float32Array) => void): Promise<() => void> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  const stop = () => {
    stream.getTracks().forEach((track) => track.stop());
    void context.close();
  };
  try {
    await context.audioWorklet.addModule(workletUrl);
    const node = new AudioWorkletNode(context, 'capture', { numberOfOutputs: 0 });
    node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => onFrame(data);
    context.createMediaStreamSource(stream).connect(node);
    await context.resume();
    return stop;
  } catch (error) {
    stop();
    throw error;
  }
}
