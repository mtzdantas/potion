export const SAMPLE_RATE = 16_000;
export const FRAME_SAMPLES = 512;

const FRAME_MS = (FRAME_SAMPLES / SAMPLE_RATE) * 1000;
const START_PROBABILITY = 0.5;
const STOP_PROBABILITY = 0.35;
const PRE_ROLL_FRAMES = Math.ceil(400 / FRAME_MS);
const START_FRAMES = Math.ceil(90 / FRAME_MS);
const END_SILENCE_FRAMES = Math.ceil(1000 / FRAME_MS);
const MIN_SPEECH_FRAMES = Math.ceil(250 / FRAME_MS);
const MAX_FRAMES = Math.ceil(120_000 / FRAME_MS);

export type SegmentEvent =
  { type: 'start' } | { type: 'discard' } | { type: 'end'; audio: Float32Array };

/** Agrupa quadros de áudio em falas, a partir da probabilidade de voz de cada quadro. */
export class Segmenter {
  #frames: Float32Array[] = [];
  #speaking = false;
  #speechFrames = 0;
  #silentFrames = 0;

  push(frame: Float32Array, probability: number): SegmentEvent | null {
    this.#frames.push(frame);
    return this.#speaking ? this.#whileSpeaking(probability) : this.#whileSilent(probability);
  }

  #whileSilent(probability: number): SegmentEvent | null {
    this.#speechFrames = probability >= START_PROBABILITY ? this.#speechFrames + 1 : 0;
    if (this.#speechFrames >= START_FRAMES) {
      this.#speaking = true;
      return { type: 'start' };
    }
    // Guarda um trecho anterior à fala para não cortar a primeira sílaba.
    if (this.#frames.length > PRE_ROLL_FRAMES) this.#frames.shift();
    return null;
  }

  #whileSpeaking(probability: number): SegmentEvent | null {
    if (probability >= STOP_PROBABILITY) {
      this.#speechFrames += 1;
      this.#silentFrames = 0;
    } else {
      this.#silentFrames += 1;
    }
    if (this.#silentFrames < END_SILENCE_FRAMES && this.#frames.length < MAX_FRAMES) return null;

    const frames = this.#frames;
    const valid = this.#speechFrames >= MIN_SPEECH_FRAMES;
    this.#frames = [];
    this.#speaking = false;
    this.#speechFrames = 0;
    this.#silentFrames = 0;
    if (!valid) return { type: 'discard' };

    const audio = new Float32Array(frames.reduce((total, frame) => total + frame.length, 0));
    let offset = 0;
    for (const frame of frames) {
      audio.set(frame, offset);
      offset += frame.length;
    }
    return { type: 'end', audio };
  }
}
