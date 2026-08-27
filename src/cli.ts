import { pathToFileURL } from "node:url";

import { HttpBalanceReader, formatWei, isAddress } from "./rpc.ts";
import { watchBalances } from "./watcher.ts";
import type { BalanceDelta } from "./watcher.ts";

export interface CliOptions {
  address: string;
  rpc: string;
  intervalMs: number;
  maxPolls?: number;
  json: boolean;
  help: boolean;
}

export const USAGE = [
  "wwatch <address> [--rpc <url>] [--interval <ms>] [--once] [--json]",
  "",
  "  --rpc       json-rpc endpoint (default http://localhost:8545)",
  "  --interval  poll interval in milliseconds (default 4000)",
  "  --once      poll a single time and exit",
  "  --json      print one json object per line",
  "  --help      show this message",
].join("\n");

export function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    address: "",
    rpc: "http://localhost:8545",
    intervalMs: 4000,
    json: false,
    help: false,
  };
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--rpc") {
      const value = argv[i + 1];
      if (value === undefined) {
        throw new Error("--rpc needs a url");
      }
      options.rpc = value;
      i += 1;
    } else if (arg === "--interval") {
      const value = argv[i + 1];
      if (value === undefined) {
        throw new Error("--interval needs milliseconds");
      }
      const ms = Number(value);
      if (!Number.isFinite(ms) || ms <= 0) {
        throw new Error("--interval must be a positive number");
      }
      options.intervalMs = ms;
      i += 1;
    } else if (arg === "--once") {
      options.maxPolls = 1;
    } else if (arg === "--json") {
      options.json = true;
    } else if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg.startsWith("-")) {
      throw new Error(`unknown flag: ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  if (options.help) {
    return options;
  }
  if (positional.length === 0) {
    throw new Error("missing address argument");
  }
  if (positional.length > 1) {
    throw new Error(`unexpected argument: ${positional[1]}`);
  }
  const address = positional[0];
  if (!isAddress(address)) {
    throw new Error(`invalid address: ${address}`);
  }
  options.address = address;
  return options;
}

export function formatDelta(delta: BalanceDelta): string {
  const sign = delta.delta > 0n ? "+" : "-";
  const abs = delta.delta < 0n ? -delta.delta : delta.delta;
  return `${delta.address} ${formatWei(delta.previous)} -> ${formatWei(delta.current)} (${sign}${formatWei(abs)})`;
}

export async function main(argv: string[]): Promise<number> {
  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(USAGE);
    return 2;
  }
  if (options.help) {
    console.log(USAGE);
    return 0;
  }
  const reader = new HttpBalanceReader({ url: options.rpc });
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once("SIGINT", stop);
  try {
    await watchBalances({
      address: options.address,
      reader,
      intervalMs: options.intervalMs,
      maxPolls: options.maxPolls,
      signal: controller.signal,
      onSample: options.json
        ? undefined
        : (sample) => {
            console.log(`balance ${formatWei(sample.balance)} wei=${sample.balance.toString()}`);
          },
      onDelta: (delta) => {
        if (options.json) {
          console.log(
            JSON.stringify({
              address: delta.address,
              previous: delta.previous.toString(),
              current: delta.current.toString(),
              delta: delta.delta.toString(),
              observedAt: delta.observedAt,
            }),
          );
        } else {
          console.log(formatDelta(delta));
        }
      },
    });
  } catch (error) {
    if (!controller.signal.aborted) {
      console.error(error instanceof Error ? error.message : String(error));
      return 1;
    }
  } finally {
    process.removeListener("SIGINT", stop);
  }
  return 0;
}

const entry = process.argv[1];
const invokedDirectly =
  entry !== undefined && import.meta.url === pathToFileURL(entry).href;

if (invokedDirectly) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
