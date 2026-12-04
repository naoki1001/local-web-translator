import { Wllama } from '@wllama/wllama';
import wasmUrl from '@wllama/wllama/esm/wasm/wllama.wasm?url';
import compatWasmUrl from '@wllama/wllama-compat/wasm/wllama.wasm?url';
import { buildPrompt } from './translation.js';

export const MODEL_URL =
  'https://huggingface.co/pfnet/plamo-3-translate-0.8b-GGUF/resolve/7de4409f84a9d70e3a5e87b81e84883d49f77b58/plamo-3-translate-0.8b-Q4_K_M.gguf';
const CONTEXT_SIZE = 4096;
const MAX_OUTPUT_TOKENS = 1024;

export function createTranslator() {
  let runtime;
  let running = false;

  return {
    async translate({ text, source, target, style = 'auto', signal, onProgress, onToken }) {
      // Validate before any network or memory allocation.
      const prompt = buildPrompt(text, source, target, style);
      signal.throwIfAborted();
      if (running) throw new Error('前の翻訳が終わるまでお待ちください。');
      if (!window.isSecureContext || !navigator.storage?.getDirectory) {
        throw new Error(
          'HTTPSとブラウザーのストレージが必要です。最新版のブラウザーの通常ウィンドウでお試しください。',
        );
      }
      running = true;
      let instance;
      let onAbort;
      try {
        if (!runtime) {
          runtime = new Wllama(
            { default: wasmUrl },
            {
              allowOffline: true,
              suppressNativeLog: true,
              // Never write source text, prompts or generated text into console logs.
              logger: { debug() {}, log() {}, warn() {}, error() {} },
            },
          );
          // Bundle the matching compatibility binary; do not fetch runtime code from a CDN.
          runtime.setCompat({ wasm: compatWasmUrl });
        }
        instance = runtime;
        onAbort = () => {
          void instance.exit().catch(() => {});
        };
        signal.addEventListener('abort', onAbort, { once: true });

        if (!instance.isModelLoaded()) {
          await instance.loadModelFromUrl(MODEL_URL, {
            signal,
            retries: 2,
            n_ctx: CONTEXT_SIZE,
            n_parallel: 1,
            n_batch: 256,
            n_ubatch: 128,
            // GitHub Pages cannot supply COOP/COEP headers. Explicitly use the
            // single-threaded CPU path, which needs neither WebGPU nor isolation.
            n_threads: 1,
            n_gpu_layers: 0,
            progressCallback: ({ loaded, total }) => {
              if (signal.aborted) return;
              onProgress({
                phase: loaded >= total && total > 0 ? 'load' : 'download',
                loaded,
                total,
              });
            },
          });
        }
        signal.throwIfAborted();
        const tokens = await instance.tokenize(prompt, { addSpecial: true });
        if (tokens.length + MAX_OUTPUT_TOKENS + 8 > CONTEXT_SIZE) {
          throw new Error(
            'この文章はモデルで扱える長さを超えています。短く分けて翻訳してください。',
          );
        }
        signal.throwIfAborted();
        onProgress({ phase: 'translate' });
        const started = performance.now();
        let translated = '';
        let truncated = false;
        await instance.createCompletion({
          prompt,
          temperature: 0,
          max_tokens: MAX_OUTPUT_TOKENS,
          stop: ['<|plamo:tag|>', '<|plamo:bos|>'],
          abortSignal: signal,
          stream: true,
          onData: (chunk) => {
            if (signal.aborted) return;
            const choice = chunk.choices[0];
            if (!choice) return;
            translated += choice.text;
            truncated ||= choice.finish_reason === 'length';
            onToken(translated);
          },
        });
        signal.throwIfAborted();
        if (!translated.trim())
          throw new Error(
            '翻訳結果が空でした。文章を短くするか、言語の選択を確認してお試しください。',
          );
        return {
          text: translated.trim(),
          truncated,
          seconds: (performance.now() - started) / 1000,
        };
      } catch (error) {
        await instance?.exit().catch(() => {});
        runtime = undefined;
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
        throw error;
      } finally {
        if (onAbort) signal.removeEventListener('abort', onAbort);
        running = false;
      }
    },
  };
}
