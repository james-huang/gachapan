import { once, EventEmitter } from "node:events";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  NetworkRoom,
  normalizeRoomCode,
  sanitizePlayerName,
} from "../js/network.js";

const tick = () => new Promise((resolve) => setImmediate(resolve));

class Channel extends EventEmitter {
  open = false;

  send(wire) {
    this.wires.push(wire);
    queueMicrotask(() => {
      if (this.other.open) this.other.emit("data", wire);
    });
  }

  close() {
    for (const channel of [this, this.other]) {
      if (!channel.open) continue;
      channel.open = false;
      channel.emit("close");
    }
  }
}

function harness(t) {
  const endpoints = new Map();
  const wires = [];
  let count = 0;
  let tab;
  const originalStorage = Object.getOwnPropertyDescriptor(
    globalThis,
    "sessionStorage",
  );
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    get: () => ({
      getItem: (key) => tab.get(key),
      setItem: (key, value) => tab.set(key, value),
    }),
  });
  t.after(() => {
    if (originalStorage)
      Object.defineProperty(globalThis, "sessionStorage", originalStorage);
    else delete globalThis.sessionStorage;
  });

  class Peer extends EventEmitter {
    constructor(id) {
      super();
      this.id = typeof id === "string" ? id : `guest-${++count}`;
      this.connections = new Set();
      endpoints.set(this.id, this);
      queueMicrotask(() => this.emit("open", this.id));
    }

    connect(id, options) {
      const guest = new Channel();
      const host = new Channel();
      Object.assign(guest, options, { other: host, wires: [] });
      Object.assign(host, options, { other: guest, wires: [] });
      wires.push(guest.wires, host.wires);
      this.connections.add(guest);
      const endpoint = endpoints.get(id);
      queueMicrotask(() => {
        if (!endpoint) {
          this.emit("error", { type: "peer-unavailable" });
          return;
        }
        guest.open = true;
        host.open = true;
        endpoint.connections.add(host);
        endpoint.emit("connection", host);
        guest.emit("open");
      });
      return guest;
    }

    destroy() {
      endpoints.delete(this.id);
      for (const connection of this.connections) connection.close();
      this.emit("close");
    }
  }

  const makeRoom = () => {
    const room = new NetworkRoom({ getPeer: async () => Peer });
    t.after(() => room.close());
    return room;
  };
  const join = (code, name, storage = new Map()) => {
    tab = storage;
    const room = makeRoom();
    return room.join(code, name).then(() => room);
  };
  return { host: makeRoom(), join, wires };
}

test("normalizes room codes and cleans up player names", () => {
  assert.equal(normalizeRoomCode(" bgcf2389 "), "BGCF2389");
  assert.equal(normalizeRoomCode("0O1IABCD"), "");
  assert.equal(normalizeRoomCode("1234"), "");
  assert.equal(sanitizePlayerName("  A\nB\u202e "), "AB");
  assert.equal(sanitizePlayerName("\u0000"), "Player");
  assert.equal(sanitizePlayerName("🐈".repeat(40)), "🐈".repeat(24));
});

test("assigns stable player indices and sends only the view for each seat", async (t) => {
  const { host, join, wires } = harness(t);
  const { code } = await host.host("Host");
  const first = await join(code, "First");
  const second = await join(code, "Second");
  await tick();
  assert.deepEqual(host.peers, [
    { name: "Host", index: 0, connected: true },
    { name: "First", index: 1, connected: true },
    { name: "Second", index: 2, connected: true },
  ]);
  assert.deepEqual(first.peers, host.peers);
  assert.equal(second.playerIndex, 2);

  const actionReceived = once(host, "action");
  first.sendAction({ type: "play", index: 0 });
  const [action] = await actionReceived;
  assert.deepEqual(action.detail, {
    action: { type: "play", index: 0 },
    playerIndex: 1,
  });
  const hostAction = once(host, "action");
  host.sendAction({ type: "pass" });
  assert.equal((await hostAction)[0].detail.playerIndex, 0);

  const stateBySeat = [host, first, second].map((room) => once(room, "state"));
  host.broadcast((index) => ({
    privateCard: ["NORTH", "SOUTH", "WEST"][index],
  }));
  assert.deepEqual(
    (await Promise.all(stateBySeat)).map(([event]) => event.detail),
    [
      { privateCard: "NORTH" },
      { privateCard: "SOUTH" },
      { privateCard: "WEST" },
    ],
  );
  assert.deepEqual(
    wires.map((packets) =>
      packets.map(JSON.parse).filter(({ type }) => type === "state"),
    ),
    [
      [],
      [{ type: "state", payload: { privateCard: "SOUTH" } }],
      [],
      [{ type: "state", payload: { privateCard: "WEST" } }],
    ],
  );
});

test("reserves disconnected seats and accepts reconnects after the room locks", async (t) => {
  const { host, join } = harness(t);
  const { code } = await host.host("Host");
  const storage = new Map();
  const guest = await join(code, "First", storage);
  host.lock();
  guest.close();
  assert.equal(host.peers[1].connected, false);
  await assert.rejects(join(code, "Extra"), /already started/);
  const rejoined = await join(code, "Changed name", storage);
  assert.equal(rejoined.playerIndex, 1);
  assert.deepEqual(host.peers[1], { name: "First", index: 1, connected: true });

  const disconnect = once(rejoined, "disconnect");
  host.close();
  assert.equal((await disconnect)[0].detail.code, code);
  assert.equal(rejoined.playerIndex, null);
});

test("replacing an active connection preserves the seat and disables the old connection", async (t) => {
  const { host, join } = harness(t);
  const { code } = await host.host("Host");
  const storage = new Map();
  const original = await join(code, "Guest", storage);
  const disconnect = once(original, "disconnect");
  const replacement = await join(code, "Guest", storage);

  assert.equal((await disconnect)[0].detail.code, code);
  assert.equal(host.peers.length, 2);
  assert.equal(host.peers[1].connected, true);
  assert.equal(replacement.playerIndex, 1);
  assert.equal(original.sendAction({ type: "play" }), false);
  const action = once(host, "action");
  replacement.sendAction({ type: "play" });
  assert.equal((await action)[0].detail.playerIndex, 1);
});

test("enforces capacity and rejects invalid or oversized requests", async (t) => {
  const { host, join } = harness(t);
  await assert.rejects(join("BCDF2389", "Lost"), /Room not found/);
  const { code } = await host.host("Host");
  const guests = [];
  for (let index = 1; index < 8; index += 1)
    guests.push(await join(code, `Guest ${index}`));
  await assert.rejects(join(code, "Extra"), /room is full/);
  assert.equal(host.peers.length, 8);
  assert.throws(
    () => guests[0].sendAction({ event: "play" }),
    /Invalid multiplayer action/,
  );
  assert.throws(
    () => guests[0].sendAction({ type: "play", text: "🐈".repeat(2_000) }),
    /too large/,
  );
});

test("disconnects clients that flood the host with actions", async (t) => {
  const { host, join } = harness(t);
  const { code } = await host.host("Host");
  const guest = await join(code, "Guest");
  let received = 0;
  host.addEventListener("action", () => {
    received += 1;
  });
  const disconnect = once(guest, "disconnect");
  for (let count = 0; count < 25; count += 1)
    guest.sendAction({ type: "play" });
  await disconnect;
  assert.equal(received, 20);
  assert.equal(host.peers[1].connected, false);
});
