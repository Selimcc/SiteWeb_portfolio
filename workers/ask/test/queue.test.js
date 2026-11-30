// Tests de la file d'attente : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { Gate } from "../src/queue.js";

const tick = () => new Promise((r) => setTimeout(r, 0));

test("laisse passer tant qu'il reste des places", async () => {
  const gate = new Gate({ slots: 2, size: 2, wait: 1000 });
  const a = await gate.enter();
  const b = await gate.enter();
  assert.equal(typeof a, "function");
  assert.equal(typeof b, "function");
  assert.equal(gate.active, 2);
  a();
  b();
  assert.equal(gate.active, 0);
});

test("sert la file dans l'ordre d'arrivée et annonce les positions", async () => {
  const gate = new Gate({ slots: 1, size: 3, wait: 1000 });
  const first = await gate.enter();
  const seen = { b: [], c: [] };
  const order = [];
  const b = gate.enter((p) => seen.b.push(p)).then((r) => (order.push("b"), r));
  const c = gate.enter((p) => seen.c.push(p)).then((r) => (order.push("c"), r));
  await tick();
  assert.deepEqual(seen, { b: [1], c: [2] });
  first();
  const releaseB = await b;
  await tick();
  assert.deepEqual(seen.c, [2, 1]);
  releaseB();
  (await c)();
  assert.deepEqual(order, ["b", "c"]);
  assert.equal(gate.active, 0);
  assert.equal(gate.waiting, 0);
});

test("refuse quand la file est pleine", async () => {
  const gate = new Gate({ slots: 1, size: 1, wait: 1000 });
  const first = await gate.enter();
  const queued = gate.enter();
  assert.equal(await gate.enter(), null);
  first();
  (await queued)();
});

test("sort de la file après l'attente maximale", async () => {
  const gate = new Gate({ slots: 1, size: 2, wait: 20 });
  const first = await gate.enter();
  assert.equal(await gate.enter(), null);
  assert.equal(gate.waiting, 0);
  first();
});

test("un visiteur parti quitte la file et ceux derrière avancent", async () => {
  const gate = new Gate({ slots: 1, size: 3, wait: 1000 });
  const first = await gate.enter();
  const left = new AbortController();
  const seen = [];
  const a = gate.enter(() => {}, left.signal);
  const b = gate.enter((p) => seen.push(p));
  await tick();
  left.abort();
  assert.equal(await a, null);
  await tick();
  assert.deepEqual(seen, [2, 1]);
  first();
  (await b)();
  assert.equal(gate.active, 0);
});

test("libérer deux fois ne rend qu'une place", async () => {
  const gate = new Gate({ slots: 1, size: 1, wait: 1000 });
  const release = await gate.enter();
  release();
  release();
  assert.equal(gate.active, 0);
  const again = await gate.enter();
  assert.equal(gate.active, 1);
  again();
});
