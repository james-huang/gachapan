import { loadIceServers } from "./ice-servers.js";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 4;
const MAX_CODE_ATTEMPTS = 10;
const MAX_PLAYERS = 8;
const MAX_PENDING = 8;
const CONNECT_MS = 15_000;
const HELLO_MS = 8_000;
const ACTION_BYTES = 4_096;
const PACKET_BYTES = 48 * 1_024;
const ACTION_BURST = 20;
const ACTIONS_PER_SECOND = 8;
const PEER_PREFIX = "gachapan-v1-";
const CHANNEL_LABEL = "gachapan-v1";
const SERIALIZATION = "raw";
const TOKEN_PATTERN = /^[0-9a-f]{32}$/;
const encoder = new TextEncoder();

let peerLibrary;

function loadPeer() {
  if (globalThis.peerjs?.Peer) return Promise.resolve(globalThis.peerjs.Peer);
  peerLibrary ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error("Could not load the multiplayer library."));
    };
    const timer = setTimeout(fail, CONNECT_MS);
    script.src = new URL("../vendor/peerjs.min.js", import.meta.url).href;
    script.onerror = fail;
    script.onload = () => {
      clearTimeout(timer);
      if (globalThis.peerjs?.Peer) resolve(globalThis.peerjs.Peer);
      else fail();
    };
    document.head.append(script);
  }).catch((error) => {
    peerLibrary = null;
    throw error;
  });
  return peerLibrary;
}

export function normalizeRoomCode(code) {
  const normalized = typeof code === "string" ? code.trim().toUpperCase() : "";
  return normalized.length === CODE_LENGTH &&
    [...normalized].every((char) => CODE_CHARS.includes(char))
    ? normalized
    : "";
}

export function sanitizePlayerName(name) {
  if (typeof name !== "string") return "Player";
  const clean = name.replace(/[\p{Cc}\p{Cf}]/gu, "").trim();
  return Array.from(clean).slice(0, 24).join("").trimEnd() || "Player";
}

function newRoomCode() {
  return Array.from(
    crypto.getRandomValues(new Uint8Array(CODE_LENGTH)),
    (byte) => CODE_CHARS[byte % CODE_CHARS.length],
  ).join("");
}

function sessionToken(code) {
  const key = `gachapan.room.${code}`;
  // A native app has one table window, but the OS may destroy its WebView.
  // Persist its seat credential across process restarts. Browser tabs keep
  // separate credentials so two tabs can still take different seats.
  const native = Boolean(globalThis.Capacitor?.isNativePlatform?.());
  const storages = native ? ["localStorage", "sessionStorage"] : ["sessionStorage"];
  let token;
  for (const storage of storages) {
    try { token = globalThis[storage]?.getItem(key); } catch {}
    if (TOKEN_PATTERN.test(token ?? "")) break;
  }
  if (!TOKEN_PATTERN.test(token ?? ""))
    token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  for (const storage of storages) {
    try { globalThis[storage]?.setItem(key, token); } catch {}
  }
  return token;
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function encodePacket(packet, limit = PACKET_BYTES) {
  const wire = JSON.stringify(packet);
  if (wire.length > limit || encoder.encode(wire).length > limit) {
    throw new Error("Multiplayer message is too large.");
  }
  return wire;
}

function decodePacket(wire, limit = PACKET_BYTES) {
  if (
    typeof wire !== "string" ||
    wire.length > limit ||
    encoder.encode(wire).length > limit
  )
    return null;
  try {
    const packet = JSON.parse(wire);
    return isRecord(packet) && typeof packet.type === "string" ? packet : null;
  } catch {
    return null;
  }
}

function isLobby(players, selfIndex) {
  return (
    Array.isArray(players) &&
    players.length >= 1 &&
    players.length <= MAX_PLAYERS &&
    players.every(
      (player, index) =>
        isRecord(player) &&
        player.index === index &&
        typeof player.name === "string" &&
        player.name === sanitizePlayerName(player.name) &&
        typeof player.connected === "boolean",
    ) &&
    players[0].connected &&
    Number.isInteger(selfIndex) &&
    selfIndex >= 0 &&
    players[selfIndex]?.connected
  );
}

function connectionError(error) {
  switch (error?.type) {
    case "peer-unavailable":
      return new Error(
        "Room not found. Check the code and ask the host to keep the room open.",
      );
    case "browser-incompatible":
      return new Error(
        "This browser does not support multiplayer WebRTC connections.",
      );
    case "network":
    case "server-error":
    case "socket-error":
    case "socket-closed":
      return new Error(
        "Could not reach the multiplayer signaling service. Try again.",
      );
    default:
      return new Error(
        "Could not establish a multiplayer connection. Try again.",
      );
  }
}

function waitFor(signal, message, subscribe) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error("Room connection canceled."));
      return;
    }
    let unsubscribe = () => {};
    const finish = (callback, result) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      unsubscribe();
      callback(result);
    };
    const succeed = (value) => finish(resolve, value);
    const fail = (error) => finish(reject, error);
    const onAbort = () => fail(new Error("Room connection canceled."));
    const timer = setTimeout(() => fail(new Error(message)), CONNECT_MS);
    signal.addEventListener("abort", onAbort, { once: true });
    unsubscribe = subscribe(succeed, fail);
  });
}

export class NetworkRoom extends EventTarget {
  #attempt;
  #peer;
  #connection;
  #slots = [];
  #pending = new Set();
  #players = [];
  #index = null;
  #code = "";
  #locked = false;

  constructor({
    getPeer = loadPeer, getIceServers = loadIceServers,
    iceTransportPolicy = new URLSearchParams(globalThis.location?.search ?? "").get("relay") === "1" ? "relay" : "all",
  } = {}) {
    super();
    this.getPeer = getPeer;
    this.getIceServers = getIceServers;
    this.iceTransportPolicy = iceTransportPolicy;
  }

  get isHost() {
    return this.#index === 0;
  }
  get playerIndex() {
    return this.#index;
  }
  get roomCode() {
    return this.#code;
  }
  get peers() {
    return this.#players.map((player) => ({ ...player }));
  }

  async host(name) {
    return this.#start("", async (attempt) => {
      let peer;
      for (let count = 0; count < MAX_CODE_ATTEMPTS; count += 1) {
        this.#code = newRoomCode();
        try {
          peer = await this.#openPeer(attempt, PEER_PREFIX + this.#code);
          break;
        } catch (error) {
          if (attempt.signal.aborted || error.cause?.type !== "unavailable-id")
            throw error;
        }
      }
      if (!peer)
        throw new Error("Could not find an available room code. Try again.");
      if (attempt.signal.aborted) throw new Error("Room connection canceled.");
      this.#index = 0;
      this.#slots = [{ name: sanitizePlayerName(name), index: 0 }];
      this.#watchPeer(peer, attempt);
      peer.on("connection", (connection) => this.#acceptConnection(connection));
      this.#publishLobby();
      return this.#lobby();
    });
  }

  async join(code, name) {
    code = normalizeRoomCode(code);
    if (!code) throw new Error("Enter a four-character room code.");
    return this.#start(code, async (attempt) => {
      const token = sessionToken(code);
      const peer = await this.#openPeer(attempt);
      if (attempt.signal.aborted) throw new Error("Room connection canceled.");
      const connection = peer.connect(PEER_PREFIX + code, {
        label: CHANNEL_LABEL,
        reliable: true,
        serialization: SERIALIZATION,
      });
      if (!connection) throw new Error("Could not connect to the host.");
      this.#connection = connection;
      return waitFor(
        attempt.signal,
        "Could not reach the host in time. Check the room code and your connection.",
        (succeed, fail) => {
          const onPeerError = (error) => fail(connectionError(error));
          const onOpen = () =>
            connection.send(
              encodePacket(
                {
                  type: "hello",
                  name: sanitizePlayerName(name),
                  token,
                },
                ACTION_BYTES,
              ),
            );
          const onDrop = () => {
            if (this.#attempt !== attempt || this.#connection !== connection)
              return;
            const message =
              "Connection to the host ended. Rejoin with the same room code.";
            if (this.#index === null) fail(new Error(message));
            else this.#disconnectFromHost(message);
          };
          const onData = (wire) => {
            if (this.#attempt !== attempt || this.#connection !== connection)
              return;
            const packet = decodePacket(wire);
            if (this.#index !== null) {
              this.#receiveHostPacket(packet);
              return;
            }
            if (
              packet?.type === "reject" &&
              typeof packet.message === "string"
            ) {
              fail(new Error(packet.message.slice(0, 200)));
              return;
            }
            if (
              packet?.type !== "welcome" ||
              packet.index === 0 ||
              !isLobby(packet.players, packet.index)
            ) {
              fail(new Error("The host sent an invalid room response."));
              return;
            }
            this.#index = packet.index;
            this.#players = packet.players;
            succeed(this.#lobby());
            this.#watchPeer(peer, attempt);
            this.#emit("lobby", this.#lobby());
          };
          peer.on("error", onPeerError);
          connection.on("open", onOpen);
          connection.on("close", onDrop);
          connection.on("error", onDrop);
          connection.on("data", onData);
          return () => peer.off("error", onPeerError);
        },
      );
    });
  }

  lock() {
    if (this.isHost) this.#locked = true;
  }

  sendAction(action) {
    if (!isRecord(action) || typeof action.type !== "string") {
      throw new Error("Invalid multiplayer action.");
    }
    if (this.isHost) {
      this.#emit("action", { action, playerIndex: this.#index });
      return true;
    }
    if (this.#index === null || !this.#connection?.open) return false;
    this.#connection.send(
      encodePacket({ type: "action", action }, ACTION_BYTES),
    );
    return true;
  }

  broadcast(viewFactory, playerIndex = null) {
    if (!this.isHost) return;
    for (const slot of this.#slots.slice(1)) {
      if (playerIndex !== null && slot.index !== playerIndex) continue;
      if (!slot.connection?.open) continue;
      const payload = viewFactory(slot.index);
      slot.connection.send(encodePacket({ type: "state", payload }));
    }
    if (playerIndex === null || playerIndex === 0)
      this.#emit("state", viewFactory(0));
  }

  close() {
    const attempt = this.#attempt;
    const peer = this.#peer;
    this.#attempt = undefined;
    this.#peer = undefined;
    this.#connection = undefined;
    this.#slots = [];
    for (const entry of this.#pending) clearTimeout(entry.timer);
    this.#pending.clear();
    this.#players = [];
    this.#index = null;
    this.#code = "";
    this.#locked = false;
    attempt?.abort();
    peer?.destroy();
  }

  async #start(code, connect) {
    this.close();
    const attempt = new AbortController();
    this.#attempt = attempt;
    this.#code = code;
    try {
      return await connect(attempt);
    } catch (error) {
      if (this.#attempt === attempt) this.close();
      throw error;
    }
  }

  async #openPeer(attempt, id) {
    const [Peer, iceServers] = await Promise.all([
      this.getPeer(),
      attempt.iceServers ??= this.getIceServers({
        signal: attempt.signal,
        onWarning: message => {
          if (this.#attempt === attempt) this.#emit("error", message);
        },
      }),
    ]);
    if (attempt.signal.aborted) throw new Error("Room connection canceled.");
    if (this.iceTransportPolicy === "relay" && !iceServers.some(server =>
      (Array.isArray(server.urls) ? server.urls : [server.urls]).some(url => /^turns?:/.test(url))))
      throw new Error("Relay testing requires a configured, available TURN service.");
    const options = {
      config: { iceServers, iceTransportPolicy: this.iceTransportPolicy },
    };
    const peer = id ? new Peer(id, options) : new Peer(options);
    this.#peer = peer;
    try {
      return await waitFor(
        attempt.signal,
        "The multiplayer signaling service did not respond. Try again.",
        (succeed, fail) => {
          const onOpen = () => succeed(peer);
          const onError = (error) =>
            fail(new Error(connectionError(error).message, { cause: error }));
          peer.on("open", onOpen);
          peer.on("error", onError);
          return () => {
            peer.off("open", onOpen);
            peer.off("error", onError);
          };
        },
      );
    } catch (error) {
      if (this.#peer === peer) this.#peer = undefined;
      if (!peer.destroyed) peer.destroy();
      throw error;
    }
  }

  #watchPeer(peer, attempt) {
    peer.on("error", (error) => {
      if (this.#attempt === attempt)
        this.#emit("error", connectionError(error).message);
    });
    peer.on("disconnected", () => {
      if (this.#attempt === attempt && !peer.destroyed && peer.disconnected)
        peer.reconnect();
    });
    peer.on("close", () => {
      if (this.#attempt !== attempt) return;
      const message = this.isHost
        ? "The room connection ended. Create a new room to play online."
        : "Connection to the host ended. Rejoin with the same room code.";
      this.#disconnectFromHost(message);
    });
  }

  #acceptConnection(connection) {
    if (
      !this.isHost ||
      connection.label !== CHANNEL_LABEL ||
      connection.serialization !== SERIALIZATION ||
      this.#pending.size >= MAX_PENDING
    ) {
      connection.close();
      return;
    }
    let slot;
    let rejected = false;
    const pending = {
      timer: setTimeout(() => {
        this.#pending.delete(pending);
        connection.close();
      }, HELLO_MS),
    };
    this.#pending.add(pending);
    const clearPending = () => {
      this.#pending.delete(pending);
      clearTimeout(pending.timer);
    };
    const onDrop = () => {
      clearPending();
      if (
        !this.isHost ||
        !slot ||
        this.#slots[slot.index] !== slot ||
        slot.connection !== connection
      )
        return;
      slot.connection = undefined;
      this.#publishLobby();
    };
    connection.on("close", onDrop);
    connection.on("error", () => connection.close());
    connection.on("data", (wire) => {
      if (!this.isHost || rejected) return;
      const packet = decodePacket(wire, ACTION_BYTES);
      if (slot) {
        if (slot.connection !== connection) return;
        if (
          packet?.type !== "action" ||
          !isRecord(packet.action) ||
          typeof packet.action.type !== "string"
        ) {
          connection.close();
          return;
        }
        const now = performance.now();
        slot.credits = Math.min(
          ACTION_BURST,
          slot.credits + ((now - slot.lastAction) / 1_000) * ACTIONS_PER_SECOND,
        );
        slot.lastAction = now;
        if (slot.credits < 1) {
          connection.close();
          return;
        }
        slot.credits -= 1;
        this.#emit("action", {
          action: packet.action,
          playerIndex: slot.index,
        });
        return;
      }
      if (
        packet?.type !== "hello" ||
        typeof packet.name !== "string" ||
        typeof packet.token !== "string" ||
        !TOKEN_PATTERN.test(packet.token)
      ) {
        connection.close();
        return;
      }
      slot = this.#slots.find((entry) => entry.token === packet.token);
      if (!slot && (this.#locked || this.#slots.length >= MAX_PLAYERS)) {
        rejected = true;
        const message = this.#locked
          ? "The game has already started."
          : "This room is full.";
        connection.send(encodePacket({ type: "reject", message }));
        return;
      }
      clearPending();
      if (!slot) {
        slot = {
          name: sanitizePlayerName(packet.name),
          index: this.#slots.length,
          token: packet.token,
          credits: ACTION_BURST,
          lastAction: performance.now(),
        };
        this.#slots.push(slot);
      }
      const previous = slot.connection;
      slot.connection = connection;
      previous?.close();
      connection.send(
        encodePacket({
          type: "welcome",
          index: slot.index,
          players: this.#roster(),
        }),
      );
      this.#publishLobby(connection);
    });
  }

  #receiveHostPacket(packet) {
    if (packet?.type === "lobby" && isLobby(packet.players, this.#index)) {
      this.#players = packet.players;
      this.#emit("lobby", this.#lobby());
    } else if (packet?.type === "state" && Object.hasOwn(packet, "payload")) {
      this.#emit("state", packet.payload);
    } else {
      this.#disconnectFromHost("The host sent an invalid multiplayer message.");
    }
  }

  #disconnectFromHost(message) {
    const code = this.#code;
    this.close();
    this.#emit("disconnect", { code, message });
  }

  #roster() {
    return this.#slots.map(({ name, index, connection }) => ({
      name,
      index,
      connected: index === 0 || Boolean(connection?.open),
    }));
  }

  #publishLobby(except) {
    this.#players = this.#roster();
    const wire = encodePacket({ type: "lobby", players: this.#players });
    for (const slot of this.#slots.slice(1)) {
      if (slot.connection?.open && slot.connection !== except)
        slot.connection.send(wire);
    }
    this.#emit("lobby", this.#lobby());
  }

  #lobby() {
    return {
      players: this.peers,
      code: this.#code,
      selfIndex: this.#index,
      isHost: this.isHost,
    };
  }

  #emit(name, detail) {
    this.dispatchEvent(new CustomEvent(name, { detail }));
  }
}
