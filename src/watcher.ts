import type { BalanceReader } from "./rpc.ts";

export interface BalanceSample {
  address: string;
  balance: bigint;
  observedAt: number;
}

export interface BalanceDelta {
  address: string;
  previous: bigint;
  current: bigint;
  delta: bigint;
  observedAt: number;
}

export interface WatchOptions {
  address: string;
  reader: BalanceReader;
  intervalMs?: number;
  maxPolls?: number;
  signal?: AbortSignal;
  now?: () => number;
  onSample?: (sample: BalanceSample) => void;
  onDelta?: (delta: BalanceDelta) => void;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export function diffSamples(previous: BalanceSample | null, current: BalanceSample): BalanceDelta | null {
  if (previous === null) {
    return null;
  }
  if (previous.balance === current.balance) {
    return null;
  }
  return {
    address: current.address,
    previous: previous.balance,
    current: current.balance,
    delta: current.balance - previous.balance,
    observedAt: current.observedAt,
  };
}

export function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("aborted"));
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onAbort = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      reject(new Error("aborted"));
    };
    timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function watchBalances(options: WatchOptions): Promise<BalanceDelta[]> {
  const intervalMs = options.intervalMs ?? 4000;
  const now = options.now ?? (() => Date.now());
  const sleep = options.sleep ?? defaultSleep;
  const deltas: BalanceDelta[] = [];
  let previous: BalanceSample | null = null;
  let polls = 0;
  while (true) {
    if (options.signal?.aborted) {
      break;
    }
    const balance = await options.reader.balanceOf(options.address);
    const sample: BalanceSample = {
      address: options.address,
      balance,
      observedAt: now(),
    };
    if (options.onSample) {
      options.onSample(sample);
    }
    const delta = diffSamples(previous, sample);
    if (delta !== null) {
      deltas.push(delta);
      if (options.onDelta) {
        options.onDelta(delta);
      }
    }
    previous = sample;
    polls += 1;
    if (options.maxPolls !== undefined && polls >= options.maxPolls) {
      break;
    }
    await sleep(intervalMs, options.signal);
  }
  return deltas;
}
