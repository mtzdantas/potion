import { AutoModel, env, pipeline, Tensor, type ProgressInfo } from '@huggingface/transformers';
import type { WorkerEvent, WorkerRequest } from './protocol';
import { SAMPLE_RATE, Segmenter } from './segmenter';
import { afterWakeWord } from '../../shared/wakeWord';
import { cleanTranscript } from './transcriptFilter';

const VAD_MODEL = 'onnx-community/silero-vad';
/** Amostras do quadro anterior que o Silero espera no início de cada entrada. */
const VAD_CONTEXT_SAMPLES = 64;

const MAX_COMMAND_SECONDS = 8;
const MAX_PROMPT_TOKENS = 180;
const WAKE_CHECK_SECONDS = 4;
const WAKE_PROMPT =
  ' Ei, assistente, próximo terminal. Ei, assistente, abra a pasta Loja. Ei, assistente, rode os testes, câmbio.';
const COMMAND_EXAMPLES = [
  'próximo terminal',
  'terminal anterior',
  'terminal 3',
  'abrir o terminal',
  'abrir a pasta',
  'ir para o projeto',
  'novo terminal',
  'pare',
  'câmbio',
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

  /** O Whisper trata `context` como fala anterior e se inclina para o vocabulário dela. */
  async function transcribeShort(audio: Float32Array, context: string): Promise<string> {
    const prompt = [
      ...(context ? encode('<|startofprev|>') : []),
      ...encode(context).slice(0, MAX_PROMPT_TOKENS),
      ...encode('<|startoftranscript|><|pt|><|transcribe|><|notimestamps|>'),
    ];
    const inputs = (await processor(audio)) as Record<string, unknown>;
    const output = (await transcriber.model.generate({
      ...inputs,
      decoder_input_ids: prompt,
      max_new_tokens: 120,
    })) as Tensor;
    const tokens = (output.tolist() as [bigint[]])[0].map(Number).slice(prompt.length);
    return tokenizer.decode(tokens, { skip_special_tokens: true });
  }

  async function transcribe(audio: Float32Array, context: string): Promise<string> {
    // Frases curtas têm pouco contexto: sem a dica, "novo terminal" vira "não vou terminar".
    if (audio.length <= MAX_COMMAND_SECONDS * SAMPLE_RATE) return transcribeShort(audio, context);
    const output = await transcriber(audio, { ...options, chunk_length_s: 30 });
    return (output as { text: string }).text;
  }

  return {
    transcribe: (audio: Float32Array, names: string[]) =>
      transcribe(audio, ` Comandos: ${[...COMMAND_EXAMPLES, ...names].join(', ')}.`),

    /** Transcreve só se a fala começar com "Ei, assistente"; senão, devolve null. */
    async transcribeIfCalled(audio: Float32Array): Promise<string | null> {
      const start = audio.subarray(0, WAKE_CHECK_SECONDS * SAMPLE_RATE);
      if (afterWakeWord(await transcribeShort(start, WAKE_PROMPT)) === null) return null;
      // A dica pode fazer um ruído virar a própria dica; sem ela, a palavra precisa persistir.
      if (!/assist/i.test(await transcribeShort(start, ''))) return null;
      return transcribe(audio, WAKE_PROMPT);
    },
  };
}

async function main(): Promise<void> {
  const [detect, speech] = await Promise.all([loadVoiceDetector(), loadTranscriber(speechModel!)]);
  const segmenter = new Segmenter();
  let names: string[] = [];
  let standby = true;
  let detection = Promise.resolve();
  let transcription = Promise.resolve();

  async function transcribeSegment(audio: Float32Array): Promise<void> {
    emit({ type: 'transcribing' });
    const raw = standby
      ? await speech.transcribeIfCalled(audio)
      : await speech.transcribe(audio, names);
    const text = cleanTranscript(raw ?? '');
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
    else if (data.type === 'standby') standby = data.standby;
    else detection = detection.then(() => processFrame(data.frame)).catch(fail);
  });
  emit({ type: 'ready' });
}

main().catch(fail);
