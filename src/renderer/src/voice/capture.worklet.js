const FRAME_SAMPLES = 512;

/** Reagrupa os blocos de 128 amostras do navegador nos quadros que o detector de voz usa. */
class CaptureProcessor extends AudioWorkletProcessor {
  #frame = new Float32Array(FRAME_SAMPLES);
  #length = 0;

  process([channels]) {
    const samples = channels[0];
    if (!samples) return true;
    for (const sample of samples) {
      this.#frame[this.#length] = sample;
      this.#length += 1;
      if (this.#length === FRAME_SAMPLES) {
        this.port.postMessage(this.#frame);
        this.#frame = new Float32Array(FRAME_SAMPLES);
        this.#length = 0;
      }
    }
    return true;
  }
}

registerProcessor('capture', CaptureProcessor);
