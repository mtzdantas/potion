import { AutoModel, env, pipeline, Tensor, type ProgressInfo } from '@huggingface/transformers';
import type { WorkerEvent, WorkerRequest } from './protocol';
import { SAMPLE_RATE, Segmenter } from './segmenter';
import { cleanTranscript } from './transcriptFilter';

const VAD_MODEL = 'onnx-community/silero-vad';
/** Amostras do quadro anterior que o Silero espera no início de cada entrada. */
const VAD_CONTEXT_SAMPLES = 64;

const MAX_COMMAND_SECONDS = 8;
const MAX_PROMPT_TOKENS = 180;
const COMMAND_EXAMPLES = [
  'próximo terminal',
  'terminal anterior',
  'terminal 3',
  'abrir o terminal',
  'ir para o projeto',
  'novo terminal',
  'pare',
];

const [modelsDirectory, speechModel] = process.argv.slice(2);
if (!modelsDirectory || !speechModel) throw new Error('Uso: speechWorker <pasta> <modelo>');
env.cacheDir = modelsDirectory;

const emit = (event: WorkerEvent) => process.parentPort.postMessage(event);

const fail = (error: unknown) =>
  emit({ type: 'error', message: error instanceof Error ? error.message : String(error) });

async function loadVoiceDetector() {
  const model = await AutoModel.from_pretrained(VAD_MODEL, {
    // O repositório não traz config.json; este valor faz a biblioteca carregar o ONNX direto.
    config: { model_type: 'custom' } as never,
    dtype: 'fp32',
  });
  const sampleRate = new Tensor('int64', [BigInt(SAMPLE_RATE)], []);
  let state = new Tensor('float32', new Float32Array(2 * 128), [2, 1, 128]);
  let context = new Float32Array(VAD_CONTEXT_SAMPLES);

  return async (frame: Float32Array): Promise<number> => {
    const samples = new Float32Array(context.length + frame.length);
    samples.set(context);
    samples.set(frame, context.length);
    context = frame.slice(-VAD_CONTEXT_SAMPLES);
    const input = new Tensor('float32', samples, [1, samples.length]);
    const result = (await model({ input, sr: sampleRate, state })) as {
      stateN: Tensor;
      output: Tensor;
    };
    state = result.stateN;
    return Number((result.output.data as Float32Array)[0]);
  };
}

async function loadTranscriber(model: string) {
  const transcriber = await pipeline('automatic-speech-recognition', model, {
    dtype: 'q8',
    device: 'cpu',
    progress_callback: (info: ProgressInfo) => {
      if (info.status === 'progress_total') {
        emit({ type: 'progress', percent: Math.round(info.progress) });
      }
    },
  });
  const options = { language: 'portuguese', task: 'transcribe' };
  const { tokenizer, processor } = transcriber;
  const encode = (text: string) => tokenizer.encode(text, { add_special_tokens: false });

  /** Contexto que o Whisper trata como fala anterior, inclinando-o para este vocabulário. */
  function commandPrompt(names: string[]): number[] {
    const vocabulary = [...COMMAND_EXAMPLES, ...names].join(', ');
    return [
      ...encode('<|startofprev|>'),
      ...encode(` Comandos: ${vocabulary}.`).slice(0, MAX_PROMPT_TOKENS),
      ...encode('<|startoftranscript|><|pt|><|transcribe|><|notimestamps|>'),
    ];
  }

  return async (audio: Float32Array, names: string[]): Promise<string> => {
    if (audio.length > MAX_COMMAND_SECONDS * SAMPLE_RATE) {
      const output = await transcriber(audio, { ...options, chunk_length_s: 30 });
      return (output as { text: string }).text;
    }
    // Frases curtas têm pouco contexto: sem a dica, "novo terminal" vira "não vou terminar".
    const prompt = commandPrompt(names);
    const inputs = (await processor(audio)) as Record<string, unknown>;
    const output = (await transcriber.model.generate({
      ...inputs,
      decoder_input_ids: prompt,
      max_new_tokens: 120,
    })) as Tensor;
    const tokens = (output.tolist() as bigint[][])[0]!.map(Number).slice(prompt.length);
    return tokenizer.decode(tokens, { skip_special_tokens: true });
  };
}

async function main(): Promise<void> {
  const [detect, transcribe] = await Promise.all([
    loadVoiceDetector(),
    loadTranscriber(speechModel!),
  ]);
  const segmenter = new Segmenter();
  let names: string[] = [];
  let detection = Promise.resolve();
  let transcription = Promise.resolve();

  async function transcribeSegment(audio: Float32Array): Promise<void> {
    emit({ type: 'transcribing' });
    const text = cleanTranscript(await transcribe(audio, names));
    emit(text ? { type: 'transcript', text } : { type: 'silence' });
  }

  async function processFrame(frame: Float32Array): Promise<void> {
    const event = segmenter.push(frame, await detect(frame));
    if (event?.type === 'start') emit({ type: 'speaking' });
    if (event?.type === 'discard') emit({ type: 'silence' });
    if (event?.type === 'end') {
      const { audio } = event;
      // Fila própria: uma transcrição lenta não atrasa a detecção da fala seguinte.
      transcription = transcription.then(() => transcribeSegment(audio)).catch(fail);
    }
  }

  process.parentPort.on('message', ({ data }: { data: WorkerRequest }) => {
    if (data.type === 'names') names = data.names;
    else detection = detection.then(() => processFrame(data.frame)).catch(fail);
  });
  emit({ type: 'ready' });
}

main().catch(fail);
