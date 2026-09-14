# wwatch-cli

`wwatch` polls a JSON-RPC endpoint for a single address and prints the balance
whenever it changes. It was built to tail an nginx access log on a local devnet
where the chain only exposes `eth_getBalance`, so the watcher sticks to one
JSON-RPC call and never needs an indexer.

## What it does

- Polls `eth_getBalance` on a fixed interval (default 4s) for one address.
- Keeps the previous sample in memory and only prints when the wei value moves.
- Prints the change as `0xabc 1.5 -> 1.75 (+0.25)` using 18 decimals.
- `--once` does a single poll, which is handy in scripts and cron.
- `--json` switches to one JSON object per line for log shippers.
- Hex quantities are parsed with `BigInt`, so large balances stay exact.

## Usage

```sh
node --experimental-strip-types src/cli.ts 0xabc --rpc http://localhost:8545
node --experimental-strip-types src/cli.ts 0xabc --once --json
```

Exit codes: `0` on a clean stop (Ctrl-C or `--once`), `1` when the RPC call
fails, `2` for bad arguments.

## Caveats

- State is in memory only; restarting the watcher loses the previous sample.
- The interval is a floor, not a schedule: a slow RPC pushes the next poll out.
- A reorg is invisible here. The watcher compares numbers, not block hashes.
- The RPC URL is trusted as given; there is no retry or backoff yet.

## Tests

```sh
npm test
```
