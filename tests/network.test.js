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

function harness(t, { openError, roomOptions = {} } = {}) {
  const endpoints = new Map();
  const peers = [];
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
    constructor(id, options) {
      super();
      this.options = typeof id === "string" ? options : id;
      this.id = typeof id === "string" ? id : `guest-${++count}`;
      this.connections = new Set();
      peers.push(this);
      const error = openError?.(this) ??
        (endpoints.has(this.id) ? { type: "unavailable-id" } : null);
      if (!error) endpoints.set(this.id, this);
      queueMicrotask(() => {
        if (error) this.emit("error", error);
        else this.emit("open", this.id);
      });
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
      this.destroyed = true;
      if (endpoints.get(this.id) === this) endpoints.delete(this.id);
      for (const connection of this.connections) connection.close();
      this.emit("close");
    }
  }

  const makeRoom = () => {
    const room = new NetworkRoom({ getPeer: async () => Peer, ...roomOptions });
    t.after(() => room.close());
    return room;
  };
  const join = (code, name, storage = new Map()) => {
    tab = storage;
    const room = makeRoom();
    return room.join(code, name).then(() => room);
  };
  return { host: makeRoom(), makeRoom, join, wires, peers, endpoints };
}

test("normalizes room codes and cleans up player names", () => {
  assert.equal(normalizeRoomCode(" bg23 "), "BG23");
  assert.equal(normalizeRoomCode("0O1I"), "");
  assert.equal(normalizeRoomCode("2345"), "2345");
  assert.equal(normalizeRoomCode("ABCD"), "ABCD");
  assert.equal(normalizeRoomCode("ABC"), "");
  assert.equal(normalizeRoomCode("ABCDE"), "");
  assert.equal(normalizeRoomCode("BGCF2389"), "");
  assert.equal(normalizeRoomCode("AB-C"), "");
  assert.equal(sanitizePlayerName("  A\nB\u202e "), "AB");
  assert.equal(sanitizePlayerName("\u0000"), "Player");
  assert.equal(sanitizePlayerName("🐈".repeat(40)), "🐈".repeat(24));
});

test("loads TURN once per room attempt, including code collisions", async (t) => {
  let requests = 0, opens = 0;
  const iceServers = [{ urls: "turns:turn.cloudflare.com:443?transport=tcp", username: "temporary", credential: "temporary-password" }];
  const { host, peers } = harness(t, {
    openError: () => opens++ === 0 ? { type: "unavailable-id" } : null,
    roomOptions: { getIceServers: async () => { requests++; return iceServers; }, iceTransportPolicy: "relay" },
  });
  await host.host("Host");
  assert.equal(requests, 1);
  assert.equal(peers.length, 2);
  assert.deepEqual(peers[1].options.config, { iceServers, iceTransportPolicy: "relay" });
});

test("closing while TURN credentials load cannot create a stale peer", async (t) => {
  let resolve;
  const { host, peers } = harness(t, {
    roomOptions: { getIceServers: () => new Promise(done => { resolve = done; }) },
  });
  const pending = host.host("Host");
  host.close();
  resolve([{ urls: "stun:stun.l.google.com:19302" }]);
  await assert.rejects(pending, /canceled/);
  assert.equal(peers.length, 0);
});

test("forced relay fails clearly when no TURN service is available", async (t) => {
  const { host, peers } = harness(t, { roomOptions: { iceTransportPolicy: "relay" } });
  await assert.rejects(host.host("Host"), /requires a configured/);
  assert.equal(peers.length, 0);
});

test("a rejected move can refresh only its sender without broadcasting to the room", async (t) => {
  const { host, join, wires } = harness(t);
  const { code } = await host.host("Host");
  const first = await join(code, "First");
  await join(code, "Second");
  const received = once(first, "state");
  const requestedSeats = [];
  let hostUpdates = 0;
  host.addEventListener("state", () => hostUpdates++);
  host.broadcast(index => {
    requestedSeats.push(index);
    return { viewer: index, feedback: "Try again" };
  }, 1);
  assert.equal((await received)[0].detail.feedback, "Try again");
  assert.deepEqual(requestedSeats, [1]);
  assert.equal(hostUpdates, 0);
  assert.deepEqual(wires.map(packets => packets.map(JSON.parse).filter(p => p.type === "state").length), [0, 1, 0, 0]);
  host.broadcast(index => ({ viewer: index }), 0);
  assert.equal(hostUpdates, 1);
});

test("retries occupied codes without disturbing the existing room", async (t) => {
  const { host, makeRoom, join, peers, endpoints } = harness(t);
  let draw = 0;
  t.mock.method(crypto, "getRandomValues", (bytes) =>
    bytes.fill([0, 0, 0, 1][draw++] ?? 2),
  );
  const original = await host.host("Original");
  const replacement = makeRoom();
  const lobbies = [];
  replacement.addEventListener("lobby", (event) => lobbies.push(event.detail));
  const created = await replacement.host("New host");

  assert.equal(original.code, "AAAA");
  assert.equal(created.code, "BBBB");
  assert.equal(replacement.roomCode, "BBBB");
  assert.equal(created.isHost, true);
  assert.deepEqual(lobbies.map(({ code }) => code), ["BBBB"]);
  assert.deepEqual(peers.map(({ destroyed }) => Boolean(destroyed)),
    [false, true, true, false]);
  for (const peer of peers.slice(1, 3)) {
    assert.equal(peer.listenerCount("error"), 0);
    assert.equal(peer.listenerCount("open"), 0);
  }
  assert.equal(endpoints.get("gachapan-v1-AAAA"), peers[0]);
  assert.equal((await join(original.code, "Original guest")).roomCode, "AAAA");
  assert.equal((await join(created.code, "New guest")).roomCode, "BBBB");
  assert.equal(host.peers[1].name, "Original guest");
  assert.equal(replacement.peers[1].name, "New guest");
});

test("stops after ten occupied codes and cleans up failed peers", async (t) => {
  const { host, peers, endpoints } = harness(t, {
    openError: () => ({ type: "unavailable-id" }),
  });
  await assert.rejects(host.host("Host"), /available room code/);
  assert.equal(peers.length, 10);
  assert.ok(peers.every((peer) => peer.destroyed));
  assert.equal(endpoints.size, 0);
  assert.equal(host.roomCode, "");
  assert.equal(host.playerIndex, null);
});

test("does not retry signaling failures", async (t) => {
  const { host, peers } = harness(t, {
    openError: () => ({ type: "network" }),
  });
  await assert.rejects(host.host("Host"), /signaling service/);
  assert.equal(peers.length, 1);
  assert.equal(peers[0].destroyed, true);
  assert.equal(host.roomCode, "");
});

test("closing during a collision cancels retries", async (t) => {
  const { host, peers } = harness(t, {
    openError: (peer) => {
      peer.on("error", () => host.close());
      return { type: "unavailable-id" };
    },
  });
  await assert.rejects(host.host("Host"), /canceled/);
  assert.equal(peers.length, 1);
  assert.equal(peers[0].destroyed, true);
  assert.equal(host.roomCode, "");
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

test("native guests recover a locked seat after losing WebView session storage", async (t) => {
  const originals = new Map(['Capacitor', 'localStorage'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const persistent = new Map();
  const platform = {isNativePlatform: () => true};
  Object.defineProperty(globalThis, 'Capacitor', {configurable:true,value:platform});
  Object.defineProperty(globalThis, 'localStorage', {configurable:true,value:{
    getItem:key => persistent.get(key), setItem:(key,value) => persistent.set(key,value),
  }});
  t.after(() => {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  });
  const {host,join} = harness(t);
  const {code} = await host.host('Host');
  const native = await join(code,'Native',new Map());
  host.lock();
  native.close();
  const rejoined = await join(code,'Changed name',new Map());
  assert.equal(rejoined.playerIndex,1);
  assert.deepEqual(host.peers[1],{name:'Native',index:1,connected:true});
  rejoined.close();
  // A fresh browser tab must never inherit the installed app's credential.
  platform.isNativePlatform = () => false;
  await assert.rejects(join(code,'Browser',new Map()),/already started/);
});

test("native guests preserve an existing browser-session credential when upgrading", async (t) => {
  const originals = new Map(['Capacitor', 'localStorage'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const platform = {isNativePlatform: () => false};
  const persistent = new Map();
  Object.defineProperty(globalThis,'Capacitor',{configurable:true,value:platform});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key => persistent.get(key), setItem:(key,value) => persistent.set(key,value),
  }});
  t.after(() => {
    for (const [key,descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  });
  const {host,join} = harness(t);
  const {code} = await host.host('Host');
  const existing = new Map();
  const first = await join(code,'Native',existing);
  host.lock(); first.close();
  platform.isNativePlatform = () => true;
  const migrated = await join(code,'Native',existing);
  assert.equal(migrated.playerIndex,1);
  migrated.close();
  const cold = await join(code,'Native',new Map());
  assert.equal(cold.playerIndex,1);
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
  await assert.rejects(join("BC23", "Lost"), /Room not found/);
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
