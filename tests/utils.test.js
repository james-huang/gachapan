import assert from "node:assert/strict";
import { test } from "node:test";
import { randomId } from "../js/utils.js";

function useCrypto(t, crypto) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: crypto });
  t.after(() => Object.defineProperty(globalThis, "crypto", original));
}

test("IDs use the native UUID method with its crypto receiver", (t) => {
  const crypto = {
    randomUUID() {
      assert.equal(this, crypto);
      return "native-uuid";
    },
  };
  useCrypto(t, crypto);
  assert.equal(randomId(), "native-uuid");
});

test("IDs fall back to random bytes and set UUID version and variant bits", (t) => {
  useCrypto(t, {
    getRandomValues(bytes) {
      assert.ok(bytes instanceof Uint8Array);
      assert.equal(bytes.length, 16);
      return bytes.fill(0xff);
    },
  });
  assert.equal(randomId(), "ffffffff-ffff-4fff-bfff-ffffffffffff");
});

test("IDs remain distinct when randomUUID is unavailable", (t) => {
  useCrypto(t, { getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto) });
  const ids = Array.from({ length: 1000 }, () => randomId());
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids)
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
