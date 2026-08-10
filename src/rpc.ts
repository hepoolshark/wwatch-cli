export interface BalanceReader {
  balanceOf(address: string): Promise<bigint>;
}

export interface RpcClientOptions {
  url: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface RpcErrorBody {
  code: number;
  message: string;
}

interface RpcResponse {
  result?: string;
  error?: RpcErrorBody;
}

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const QUANTITY_RE = /^0x[0-9a-fA-F]+$/;

export function isAddress(value: string): boolean {
  return ADDRESS_RE.test(value);
}

export function parseQuantity(hex: string): bigint {
  if (typeof hex !== "string" || !QUANTITY_RE.test(hex)) {
    throw new Error(`invalid quantity: ${String(hex)}`);
  }
  return BigInt(hex);
}

export function formatWei(value: bigint, decimals = 18): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const frac = abs % base;
  const fracText = frac.toString().padStart(decimals, "0").replace(/0+$/, "");
  const sign = negative ? "-" : "";
  return fracText.length > 0 ? `${sign}${whole}.${fracText}` : `${sign}${whole}`;
}

export class HttpBalanceReader implements BalanceReader {
  url: string;
  timeoutMs: number;
  fetchImpl: typeof fetch;
  nextId: number;

  constructor(options: RpcClientOptions) {
    this.url = options.url;
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.nextId = 1;
  }

  async balanceOf(address: string): Promise<bigint> {
    if (!isAddress(address)) {
      throw new Error(`invalid address: ${address}`);
    }
    const id = this.nextId;
    this.nextId += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(this.url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id,
          method: "eth_getBalance",
          params: [address, "latest"],
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`rpc http ${response.status}`);
      }
      const payload = (await response.json()) as RpcResponse;
      if (payload.error) {
        throw new Error(`rpc error ${payload.error.code}: ${payload.error.message}`);
      }
      if (typeof payload.result !== "string") {
        throw new Error("rpc response missing result");
      }
      return parseQuantity(payload.result);
    } finally {
      clearTimeout(timer);
    }
  }
}
