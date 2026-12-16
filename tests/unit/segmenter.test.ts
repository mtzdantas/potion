import { describe, expect, it } from 'vitest';
import { FRAME_SAMPLES, Segmenter, type SegmentEvent } from '../../src/main/speech/segmenter';

function feed(segmenter: Segmenter, probability: number, frames: number): SegmentEvent[] {
  return Array.from({ length: frames }, () =>
    segmenter.push(new Float32Array(FRAME_SAMPLES), probability),
  ).filter((event) => event !== null);
}

describe('Segmenter', () => {
  it('entrega a fala com o trecho que a antecede', () => {
    const segmenter = new Segmenter();
    feed(segmenter, 0, 50);
    expect(feed(segmenter, 0.9, 30)).toEqual([{ type: 'start' }]);
    const [end] = feed(segmenter, 0, 40);
    expect(end?.type).toBe('end');
    if (end?.type === 'end') expect(end.audio.length).toBeGreaterThan(40 * FRAME_SAMPLES);
  });

  it('ignora um estalo e descarta fala curta demais', () => {
    const segmenter = new Segmenter();
    feed(segmenter, 0.9, 1);
    expect(feed(segmenter, 0, 50)).toEqual([]);
    feed(segmenter, 0.9, 4);
    expect(feed(segmenter, 0, 50)).toEqual([{ type: 'discard' }]);
  });

  it('uma pausa curta não divide a fala', () => {
    const segmenter = new Segmenter();
    feed(segmenter, 0.9, 20);
    expect(feed(segmenter, 0, 15)).toEqual([]);
    expect(feed(segmenter, 0.9, 20)).toEqual([]);
  });
});
