import { computed, shallowReactive } from 'vue';

const pending = shallowReactive(new Set());
export const retryCount = computed(() => pending.size);

// Keep the original caller awaiting its result, but never block it indefinitely.
export function waitForRetry(signal) {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise(resolve => {
    function finish(retry) {
      pending.delete(finish);
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      resolve(retry);
    }
    const cancel = () => finish(false);
    const timer = setTimeout(cancel, 15000);
    signal?.addEventListener('abort', cancel);
    pending.add(finish);
  });
}

export function answerRetry(retry) {
  for (const finish of [...pending]) finish(retry);
}
