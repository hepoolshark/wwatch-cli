import test from "node:test";
import assert from "node:assert/strict";

import { formatWei, isAddress, parseQuantity } from "../src/rpc.ts";
import { diffSamples, watchBalances } from "../src/watcher.ts";
import { formatDelta, parseArgs } from "../src/cli.ts";

test("parseQuantity handles hex quantities", () => {
  assert.equal(parseQuantity("0x0"), 0n);
  assert.equal(parseQuantity("0xde0b6b3a7640000"), 10n ** 18n);
  assert.throws(() => parseQuantity("12"));
  assert.throws(() => parseQuantity("0xzz"));
});

test("formatWei trims trailing zeros", () => {
  assert.equal(formatWei(0n), "0");
  assert.equal(formatWei(1500000000000000000n), "1.5");
  assert.equal(formatWei(1n), "0.000000000000000001");
  assert.equal(formatWei(-2500000000000000000n), "-2.5");
});

test("isAddress rejects short input", () => {
  assert.equal(isAddress("0x" + "a".repeat(40)), true);
  assert.equal(isAddress("0xabc"), false);
  assert.equal(isAddress("abc"), false);
});

test("diffSamples ignores the first sample and unchanged balances", () => {
  const first = { address: "0xabc", balance: 10n, observedAt: 1 };
  const same = { address: "0xabc", balance: 10n, observedAt: 2 };
  const moved = { address: "0xabc", balance: 14n, observedAt: 3 };
  assert.equal(diffSamples(null, first), null);
  assert.equal(diffSamples(first, same), null);
  const delta = diffSamples(first, moved);
  assert.equal(delta?.delta, 4n);
  assert.equal(delta?.previous, 10n);
});

test("watchBalances reports only real changes", async () => {
  const balances = [100n, 100n, 90n];
  let index = 0;
  const reader = {
    balanceOf: async () => balances[index++],
  };
  const deltas = await watchBalances({
    address: "0xabc",
    reader,
    maxPolls: 3,
    sleep: async () => {},
    now: () => 7,
  });
  assert.equal(deltas.length, 1);
  assert.equal(deltas[0].previous, 100n);
  assert.equal(deltas[0].current, 90n);
  assert.equal(deltas[0].delta, -10n);
  assert.equal(deltas[0].observedAt, 7);
});

test("watchBalances stops before polling when aborted", async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  const reader = {
    balanceOf: async () => {
      calls += 1;
      return 1n;
    },
  };
  const deltas = await watchBalances({
    address: "0xabc",
    reader,
    signal: controller.signal,
  });
  assert.equal(calls, 0);
  assert.equal(deltas.length, 0);
});

test("parseArgs applies defaults", () => {
  const options = parseArgs(["0x" + "b".repeat(40)]);
  assert.equal(options.rpc, "http://localhost:8545");
  assert.equal(options.intervalMs, 4000);
  assert.equal(options.json, false);
  assert.equal(options.maxPolls, undefined);
});

test("parseArgs rejects bad input", () => {
  assert.throws(() => parseArgs([]));
  assert.throws(() => parseArgs(["0xabc"]));
  assert.throws(() => parseArgs(["0x" + "b".repeat(40), "--nope"]));
  assert.throws(() => parseArgs(["0x" + "b".repeat(40), "--interval", "0"]));
  assert.throws(() => parseArgs(["0x" + "b".repeat(40), "--rpc"]));
});

test("formatDelta keeps the sign", () => {
  const line = formatDelta({
    address: "0xabc",
    previous: 10n ** 18n,
    current: 15n * 10n ** 17n,
    delta: 5n * 10n ** 17n,
    observedAt: 0,
  });
  assert.match(line, /\+0\.5/);
  assert.match(line, /0xabc 1 -> 1\.5/);
});
