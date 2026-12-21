/**
 * Race networking for the Twingo racer. The default transport is `WsNet`,
 * a thin client for the WS room relay embedded in the app's own server
 * (`/race-relay`, root server.js + server/race-relay-core.cjs) — one
 * ~5-20 ms hop instead of a mesh. The fallback below is
 * backend-less P2P (Trystero over public Nostr relays — signaling only;
 * race traffic flows browser to browser over WebRTC DataChannels).
 *
 * The track is identical for everyone (the daily seed), so the wire only
 * carries car state, pickup/hole consumption and lobby messages. There is
 * no host: the peer with the oldest `joinedAt` is the deterministic lobby
 * leader (starts races, owns the track seed) and the next-oldest takes
 * over if it drops.
 *
 * `LoopbackNet` implements the same interface in-page (a static hub per
 * room code) so e2e tests can run a full two-player race in ONE browser
 * context with zero network.
 */

import type { joinRoom } from "trystero"; // type-only — the mesh itself is dynamic-imported in the fallback path (TrysteroNet.create)

export const NET_APP_ID = "yusuf-twingo-racer";
export const MAX_RACERS = 5;
/** countdown from receiving the start message to GO — receipt-relative
    (clock-skew-proof), everyone counts their own */
export const START_COUNTDOWN_MS = 3500;

export interface RaceHello {
  name: string; // display name, up to 10 chars (A-Z 0-9 space)
  seed: number; // the player's turkeyDay() at join time
  joinedAt: number; // Date.now() — oldest peer is the lobby leader
  ready: boolean;
  /** the CURRENT race's track seed while this peer is racing — a mid-race
      joiner reads it off the roster and drops straight into spectate on
      the same layout; absent in the lobby / on the results screen */
  racing?: number;
  /** game build: "3d" for the 3D variant, absent for retro (older clients
      never send it). The variant is part of the room's identity — 3D and
      retro players never land in the same room (no cross-play) */
  v?: "3d";
}

export type RaceVariant = "retro" | "3d";
export const helloVariant = (h: { v?: string }): RaceVariant =>
  h.v === "3d" ? "3d" : "retro";

export interface NetCarState {
  pos: number; // world position (units along the track)
  x: number; // lateral, road half-widths
  speed: number;
  score: number;
  dead: boolean;
  /** current steering, -1 (full left) .. 1 (full right) — the remote
      renderer picks the matching sprite frame so friends see you turn */
  steer?: number;
  /** fuel gauge in dots (float) + crashes used — lets the spectate HUD
      mirror the followed player's cluster (fuel bars + hearts) */
  fuel?: number;
  crashes?: number;
  /** fuel-chain streak (the jerrycan counter) — the spectate HUD mirrors
      it and flashes on each can the followed player bags */
  streak?: number;
  /** the sender's crossing cat while it is alive and walking: absolute
      segment, lateral x, walk direction. Peers render it world-anchored —
      in a VS race the cat is lethal to EVERYONE, not just its owner.
      Absent while the cat is dormant (never revealed early) or gone */
  cat?: { s: number; x: number; d: 1 | -1 };
  /** sender's performance.now() at send time. Receivers interpolate
      BETWEEN THESE stamps: arrival jitter then never modulates the lerp
      bracket spans (the spectate-camera judder bug). Absent from
      pre-stamp peers — they fall back to arrival stamping */
  t?: number;
}

/** race-start message from the lobby leader. `ms` is a countdown FROM
    RECEIPT (never an absolute timestamp — device clocks can be minutes
    apart, one-way relay latency is tens of ms); `seed` is the per-race
    track seed: every race in the room gets its own random layout, the
    daily track is never used for VS races */
export interface RaceStart {
  ms: number;
  seed: number;
}

export interface RacePeer extends RaceHello {
  id: string;
}

/** a CPU ghost bot in the lobby roster (see bots.ts — leader-simulated,
    collision-free, immortal). Broadcast by the leader via the `bots`
    action whenever the roster changes */
export interface RaceBot {
  id: string; // "cpu-N"
  name: string; // "CPU N"
}

/** bot state on the wire (`bst` action): the bot's identity plus a full
    car state — same shape the peers stream, so receivers render bots
    through the same interpolation buffer as human remotes */
export interface NetBotState extends NetCarState {
  id: string;
  name: string;
}

export interface RaceNetHandlers {
  onPeersChanged?: (peers: RacePeer[]) => void;
  onStart?: (s: RaceStart) => void;
  onState?: (id: string, s: NetCarState) => void;
  /** a peer grabbed the can on this absolute segment — hide it locally
      for a few seconds, then it respawns for everyone else */
  onTake?: (id: string, segIdx: number) => void;
  /** a peer fell into the pothole on this absolute segment — consumed
      for everyone (hazards don't respawn) */
  onHole?: (id: string, segIdx: number) => void;
  /** the cat on this absolute segment was run over (by anyone — in a VS
      race every cat is lethal to everyone): consumed for the whole room,
      including its owner who may not have triggered it yet */
  onCatGone?: (id: string, segIdx: number) => void;
  onDead?: (id: string, score: number) => void;
  /** leader triggered a rematch — carries the fresh per-race track seed */
  onRematch?: (seed: number) => void;
  /** the leader changed the CPU bot roster (ADD/REMOVE BOT, or a
      re-announce for a newcomer) — replace the local mirror wholesale */
  onBotsChanged?: (bots: RaceBot[]) => void;
  /** a bot's 20 Hz state from the leader's simulation (bots never send
      take/hole/dead — they are immortal ghosts) */
  onBotState?: (id: string, name: string, s: NetCarState) => void;
  /** server-side rejection (WsNet only): "ROOM_FULL" | "BAD_CODE" */
  onError?: (message: string) => void;
  /** transport drop with recovery underway (WsNet only): "reconnecting"
      while the backoff loop runs, "lost" when it gives up — the roster
      stays as-is in between, a fresh roster ends the state. Never fired
      by TrysteroNet/LoopbackNet (the mesh heals itself) */
  onConnectionChange?: (state: "reconnecting" | "lost") => void;
  /** the server ended the connection ON PURPOSE ({a:"closed"} — idle TTL,
      max age, rate limit, capacity): no auto-reconnect, surface the
      reason ("IDLE" | "EXPIRED" | "RATE_LIMITED" | "SERVER_FULL") */
  onClosed?: (reason: string) => void;
}

export interface RaceNet {
  readonly selfId: string;
  readonly code: string;
  readonly me: RaceHello;
  setReady(ready: boolean): void;
  /** lobby display name change: updates `me` and re-announces the hello
      (peers keep the ORIGINAL joinedAt/seed, so a rename never moves the
      lobby lead or the track seed) */
  setName(name: string): void;
  /** announce that we are racing on this track seed (null = race over) —
      re-announces the hello so a mid-race joiner can drop straight into
      spectate on the same layout */
  setRacing(seed: number | null): void;
  /** lobby leader only: everyone starts `START_COUNTDOWN_MS` after they
      receive this, on a fresh random track seed (per-race layout) */
  startRace(seed: number): void;
  /** lobby leader only: rematch with a fresh per-race track seed */
  rematch(seed: number): void;
  sendState(s: NetCarState): void;
  sendTake(segIdx: number): void;
  sendHole(segIdx: number): void;
  /** broadcast that the cat on this absolute segment was run over (own
      cat or a peer's) — consumed for everyone */
  sendCatGone(segIdx: number): void;
  sendDead(score: number): void;
  /** lobby leader only: broadcast the full CPU bot roster (replaces the
      receivers' mirror — no local echo, the leader already has it) */
  setBots(bots: RaceBot[]): void;
  /** lobby leader only: stream one bot's simulated state at 20 Hz */
  sendBotState(id: string, name: string, s: NetCarState): void;
  leave(): void;
}

/* ── message validation — anything malformed is dropped silently ── */

const isStr = (v: unknown): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= 12;
const isNum = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

function validHello(v: unknown): v is RaceHello {
  const h = v as RaceHello;
  return (
    !!h &&
    isStr(h.name) &&
    isNum(h.seed, 0, 1e9) &&
    isNum(h.joinedAt, 0, 1e13) &&
    typeof h.ready === "boolean" &&
    (h.racing === undefined || isNum(h.racing, 0, 1e9)) &&
    (h.v === undefined || h.v === "3d")
  );
}
function validState(v: unknown): v is NetCarState {
  const s = v as NetCarState;
  return (
    !!s &&
    isNum(s.pos, -24000, 1e9) && // negative is legal: back-row grid slot
    isNum(s.x, -4, 4) &&
    isNum(s.speed, 0, 1e6) &&
    isNum(s.score, 0, 1e9) &&
    typeof s.dead === "boolean" &&
    (s.steer === undefined || isNum(s.steer, -1, 1)) &&
    (s.fuel === undefined || isNum(s.fuel, 0, 12)) &&
    (s.crashes === undefined || isNum(s.crashes, 0, 99)) &&
    (s.cat === undefined ||
      (!!s.cat &&
        isNum(s.cat.s, 0, 1e9) &&
        isNum(s.cat.x, -4, 4) &&
        (s.cat.d === 1 || s.cat.d === -1)))
  );
}
const validSeg = (v: unknown): v is number => isNum(v, 0, 1e9);
const validScore = (v: unknown): v is number => isNum(v, 0, 1e9);
const validSeed = (v: unknown): v is number => isNum(v, 0, 1e9);
function validStart(v: unknown): v is RaceStart {
  const s = v as RaceStart;
  return !!s && isNum(s.ms, 500, 10000) && isNum(s.seed, 0, 1e9);
}
function validBots(v: unknown): v is RaceBot[] {
  return (
    Array.isArray(v) &&
    v.length <= MAX_RACERS &&
    v.every(
      (b) => !!b && isStr((b as RaceBot).id) && isStr((b as RaceBot).name),
    )
  );
}
function validBotState(v: unknown): v is NetBotState {
  const s = v as NetBotState;
  return !!s && isStr(s.id) && isStr(s.name) && validState(s);
}

/* ── Trystero (real network) ── */

export class TrysteroNet implements RaceNet {
  readonly selfId: string;
  readonly code: string;
  readonly me: RaceHello;
  private room: ReturnType<typeof joinRoom>;
  private peers = new Map<string, RaceHello>();
  private h: RaceNetHandlers;
  private senders: {
    hello: (v: RaceHello, to?: string) => void;
    start: (v: RaceStart) => void;
    state: (v: NetCarState) => void;
    take: (v: number) => void;
    hole: (v: number) => void;
    chit: (v: number) => void;
    dead: (v: number) => void;
    rematch: (v: number) => void;
    bots: (v: RaceBot[]) => void;
    bst: (v: NetBotState) => void;
  };

  /** the Nostr/WebRTC mesh is only the FALLBACK transport — its chunk is
      pulled off the wire only when the WS relay is unreachable */
  static async create(
    code: string,
    hello: RaceHello,
    handlers: RaceNetHandlers,
  ): Promise<TrysteroNet> {
    const t = await import("trystero");
    return new TrysteroNet(code, hello, handlers, t);
  }

  private constructor(
    code: string,
    hello: RaceHello,
    handlers: RaceNetHandlers,
    t: { joinRoom: typeof joinRoom; selfId: string },
  ) {
    this.selfId = t.selfId;
    this.code = code;
    this.me = hello;
    this.h = handlers;
    this.room = t.joinRoom(
      { appId: NET_APP_ID },
      // the 3D build meets in its own namespace — never cross-play
      `${helloVariant(hello) === "3d" ? "twingo-race-3d-v1" : "twingo-race-v1"}:${code.toUpperCase()}`,
    );
    // trystero 0.25: makeAction returns {send, onMessage} (no tuple), and
    // its DataPayload constraint wants an index signature — payloads are
    // validated on receipt anyway, so keep the actions loosely typed and
    // cast at the boundary
    const helloAct = this.room.makeAction("hello");
    const startAct = this.room.makeAction("start");
    const stateAct = this.room.makeAction("st");
    const takeAct = this.room.makeAction("take");
    const holeAct = this.room.makeAction("hole");
    const chitAct = this.room.makeAction("chit");
    const deadAct = this.room.makeAction("dead");
    const rematchAct = this.room.makeAction("rematch");
    const botsAct = this.room.makeAction("bots");
    const bstAct = this.room.makeAction("bst");
    // trystero 0.25: makeAction returns {send, onMessage} (no tuple), and
    // its DataPayload constraint wants a JsonValue-mapped object — payloads
    // are validated on receipt anyway, so cast at the boundary
    type Wire = { [key: string]: string | number | boolean };
    this.senders = {
      hello: (v, to) =>
        void helloAct.send(v as unknown as Wire, { target: to ?? null }),
      start: (v) => void startAct.send(v as unknown as Wire),
      state: (v) => void stateAct.send(v as unknown as Wire),
      take: (v) => void takeAct.send(v),
      hole: (v) => void holeAct.send(v),
      chit: (v) => void chitAct.send(v),
      dead: (v) => void deadAct.send(v),
      rematch: (v) => void rematchAct.send(v),
      bots: (v) => void botsAct.send(v as unknown as Wire[]),
      bst: (v) => void bstAct.send(v as unknown as Wire),
    };

    helloAct.onMessage = (data, ctx) => {
      // other-variant peer (can't share the room id, but never trust it)
      if (!validHello(data) || helloVariant(data) !== helloVariant(this.me))
        return;
      const existing = this.peers.get(ctx.peerId);
      // keep the ORIGINAL joinedAt/seed — a peer re-announcing with a
      // fresher clock must not steal the lobby lead or move the track
      const keep = existing && existing.joinedAt <= data.joinedAt;
      this.peers.set(ctx.peerId, {
        name: data.name,
        seed: keep ? existing.seed : data.seed,
        joinedAt: keep ? existing.joinedAt : data.joinedAt,
        ready: data.ready,
        racing: data.racing,
      });
      this.emitPeers();
    };
    startAct.onMessage = (data) => {
      if (validStart(data)) this.h.onStart?.(data);
    };
    stateAct.onMessage = (data, ctx) => {
      if (validState(data)) this.h.onState?.(ctx.peerId, data);
    };
    takeAct.onMessage = (data, ctx) => {
      if (validSeg(data)) this.h.onTake?.(ctx.peerId, data);
    };
    holeAct.onMessage = (data, ctx) => {
      if (validSeg(data)) this.h.onHole?.(ctx.peerId, data);
    };
    chitAct.onMessage = (data, ctx) => {
      if (validSeg(data)) this.h.onCatGone?.(ctx.peerId, data);
    };
    deadAct.onMessage = (data, ctx) => {
      if (validScore(data)) this.h.onDead?.(ctx.peerId, data);
    };
    rematchAct.onMessage = (data) => {
      if (validSeed(data)) this.h.onRematch?.(data);
    };
    botsAct.onMessage = (data) => {
      if (validBots(data)) this.h.onBotsChanged?.(data);
    };
    bstAct.onMessage = (data) => {
      if (!validBotState(data)) return;
      const { id, name, ...s } = data as NetBotState;
      this.h.onBotState?.(id, name, s);
    };

    this.room.onPeerJoin = (id) => {
      // answer the newcomer with our hello (they broadcast theirs on join)
      this.senders.hello(this.me, id);
    };
    this.room.onPeerLeave = (id) => {
      this.peers.delete(id);
      this.emitPeers();
    };
    // announce ourselves to anyone already in the room
    this.senders.hello(this.me);
  }

  private emitPeers() {
    const peers: RacePeer[] = [
      { id: this.selfId, ...this.me },
      ...[...this.peers.entries()].map(([id, p]) => ({ id, ...p })),
    ];
    peers.sort((a, b) => a.joinedAt - b.joinedAt);
    this.h.onPeersChanged?.(peers);
  }

  setReady(ready: boolean) {
    this.me.ready = ready;
    this.senders.hello(this.me);
    this.emitPeers();
  }
  setName(name: string) {
    this.me.name = name;
    this.senders.hello(this.me);
    this.emitPeers();
  }
  setRacing(seed: number | null) {
    if (seed === null) delete this.me.racing;
    else this.me.racing = seed;
    this.senders.hello(this.me);
    this.emitPeers();
  }
  startRace(seed: number) {
    const msg: RaceStart = { ms: START_COUNTDOWN_MS, seed };
    this.senders.start(msg);
    this.h.onStart?.(msg); // the leader's own countdown too
  }
  rematch(seed: number) {
    this.senders.rematch(seed);
    this.h.onRematch?.(seed);
  }
  sendState(s: NetCarState) {
    this.senders.state(s);
  }
  sendTake(segIdx: number) {
    this.senders.take(segIdx);
  }
  sendHole(segIdx: number) {
    this.senders.hole(segIdx);
  }
  sendCatGone(segIdx: number) {
    this.senders.chit(segIdx);
  }
  sendDead(score: number) {
    this.senders.dead(score);
  }
  setBots(bots: RaceBot[]) {
    this.senders.bots(bots);
  }
  sendBotState(id: string, name: string, s: NetCarState) {
    this.senders.bst({ ...s, id, name });
  }
  leave() {
    void this.room.leave();
    this.peers.clear();
  }
}

/* ── WebSocket room relay (server/race-relay-core.cjs) — a single direct
     server hop instead of the Nostr/WebRTC mesh. Same RaceNet surface as
     TrysteroNet: the server owns membership (roster messages) and relays
     every other action verbatim, tagged with the sender's server id ── */

function raceServerUrl(code: string, variant: RaceVariant): string {
  const env = process.env.NEXT_PUBLIC_RACE_SERVER?.trim();
  // default: the app's own server embeds the relay at /race-relay (root
  // server.js) — same origin, no separate service to deploy
  const base = env
    ? env.replace(/^http(s)?:\/\//, "ws$1://") // tolerate http(s) forms too
    : `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/race-relay`;
  // the relay keys rooms by code + variant: a 3D room and a retro room
  // with the same code are two different rooms (no cross-play)
  return `${base.replace(/\/+$/, "")}/?room=${code}${variant === "3d" ? "&v=3d" : ""}`;
}

export class WsNet implements RaceNet {
  private static readonly OPEN_TIMEOUT = 5000;
  /** total recovery window from the first drop before giving up ("lost") */
  private static readonly GIVE_UP_MS = 90000;
  private _selfId = ""; // server-assigned, arrives with the first roster
  readonly code: string;
  readonly me: RaceHello;
  private h: RaceNetHandlers;
  private ws: WebSocket;
  private peers = new Map<string, RaceHello>();
  /** the {a:"session"} credential — reconnects pass it as ?resume/id/token
      so the server restores our id AND the original hello (lobby lead and
      a live race survive the drop) */
  private sessionToken = "";
  private intentional = false; // leave() ran — never reconnect
  private serverClosed = false; // {a:"closed"} arrived — policy, no reconnect
  private rejected = false; // {a:"error"} (ROOM_FULL/BAD_CODE) preceded the close
  private reconnecting = false;
  private reconnectStart = 0;
  private attempts = 0;
  private reconnectTimer: number | null = null;

  /** resolves with a connected WsNet on open, null on error/timeout —
      the caller falls back to another transport */
  static create(
    code: string,
    hello: RaceHello,
    handlers: RaceNetHandlers,
  ): Promise<WsNet | null> {
    return new Promise((resolve) => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(raceServerUrl(code, helloVariant(hello)));
      } catch {
        resolve(null);
        return;
      }
      const timer = window.setTimeout(() => {
        ws.close();
        resolve(null);
      }, WsNet.OPEN_TIMEOUT);
      ws.onopen = () => {
        window.clearTimeout(timer);
        resolve(new WsNet(code, hello, handlers, ws));
      };
      ws.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
    });
  }

  get selfId() {
    return this._selfId;
  }

  private constructor(
    code: string,
    hello: RaceHello,
    handlers: RaceNetHandlers,
    ws: WebSocket,
  ) {
    this.code = code;
    this.me = hello;
    this.h = handlers;
    this.ws = ws;
    this.wire(ws);
    // announce ourselves: the server stores it and rosters it to the room
    this.send("hello", this.me);
  }

  /** the relay URL; reconnects append the resume credential so the room
      gives us our old seat back instead of a fresh one */
  private url(resume: boolean): string {
    let u = raceServerUrl(this.code, helloVariant(this.me));
    if (resume && this._selfId && this.sessionToken)
      u += `&resume=${encodeURIComponent(this._selfId)}&token=${encodeURIComponent(this.sessionToken)}`;
    return u;
  }

  /** (re)bind a live socket: message dispatch + drop handling. Shared by
      the constructor and every successful reconnect attempt */
  private wire(ws: WebSocket) {
    this.ws = ws;
    // post-open errors just mean the pipe died — onclose owns that path
    ws.onerror = null;
    ws.onclose = () => {
      // an intentional leave, a policy close or a rejection never recover
      if (this.intentional || this.serverClosed || this.rejected) return;
      this.startReconnect();
    };
    ws.onmessage = (ev) => {
      let msg: {
        a?: unknown;
        d?: unknown;
        from?: unknown;
        you?: unknown;
      };
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (!msg || typeof msg.a !== "string") return;
      if (msg.a === "session") {
        const t = (msg.d as { token?: unknown } | null)?.token;
        if (typeof t === "string") this.sessionToken = t;
        return;
      }
      if (msg.a === "closed") {
        // the server ended this on purpose (idle/max-age/rate/capacity) —
        // surface the reason and let the socket die without a reconnect
        this.serverClosed = true;
        if (typeof msg.d === "string") this.h.onClosed?.(msg.d);
        return;
      }
      if (msg.a === "peers" && Array.isArray(msg.d)) {
        // membership: the server's roster wholesale (like trystero sync)
        if (typeof msg.you === "string") this._selfId = msg.you;
        const seen = new Set<string>();
        for (const p of msg.d as unknown[]) {
          const e = p as { id?: unknown } & RaceHello;
          if (typeof e?.id !== "string" || !validHello(e)) continue;
          // belt and braces: an older relay that ignores ?v= would mix
          // the variants in one room — other-build peers stay invisible
          if (helloVariant(e) !== helloVariant(this.me)) continue;
          // our own row — `me` is authoritative (we never receive our own
          // hello back over Trystero either; including it would duplicate
          // self in the roster and skew the grid/over-capacity counts)
          if (e.id === this._selfId) continue;
          seen.add(e.id);
          const existing = this.peers.get(e.id);
          // keep the ORIGINAL joinedAt/seed — same rule as TrysteroNet
          const keep = existing && existing.joinedAt <= e.joinedAt;
          this.peers.set(e.id, {
            name: e.name,
            seed: keep ? existing.seed : e.seed,
            joinedAt: keep ? existing.joinedAt : e.joinedAt,
            ready: e.ready,
            racing: e.racing,
          });
        }
        for (const id of [...this.peers.keys()])
          if (!seen.has(id)) this.peers.delete(id);
        this.emitPeers();
        return;
      }
      if (msg.a === "error") {
        this.rejected = true; // a rejection's close is not reconnectable
        if (typeof msg.d === "string") this.h.onError?.(msg.d);
        return;
      }
      if (typeof msg.from !== "string") return;
      // relayed room traffic — same validators + dispatch as TrysteroNet
      const data = msg.d;
      const id = msg.from;
      switch (msg.a) {
        case "start":
          if (validStart(data)) this.h.onStart?.(data);
          break;
        case "st":
          if (validState(data)) this.h.onState?.(id, data);
          break;
        case "take":
          if (validSeg(data)) this.h.onTake?.(id, data);
          break;
        case "hole":
          if (validSeg(data)) this.h.onHole?.(id, data);
          break;
        case "chit":
          if (validSeg(data)) this.h.onCatGone?.(id, data);
          break;
        case "dead":
          if (validScore(data)) this.h.onDead?.(id, data);
          break;
        case "rematch":
          if (validSeed(data)) this.h.onRematch?.(data);
          break;
        case "bots":
          if (validBots(data)) this.h.onBotsChanged?.(data);
          break;
        case "bst":
          if (validBotState(data)) {
            const { id: botId, name, ...s } = data as NetBotState;
            this.h.onBotState?.(botId, name, s);
          }
          break;
      }
    };
  }

  /* ── reconnect engine: a bare transport drop (deploy, network blip)
     starts an exponential-backoff loop that re-enters the SAME room with
     the resume credential; a policy close/rejection never triggers it ── */

  private startReconnect() {
    if (!this.reconnecting) {
      this.reconnecting = true;
      this.reconnectStart = Date.now();
      this.attempts = 0;
      this.h.onConnectionChange?.("reconnecting");
    }
    this.deferAttempt();
  }

  private deferAttempt() {
    if (this.reconnectTimer !== null) return;
    const backoff = Math.min(15000, 1000 * 2 ** this.attempts);
    this.attempts++;
    const jitter = 0.8 + Math.random() * 0.4;
    this.reconnectTimer = window.setTimeout(
      () => this.attemptReconnect(),
      backoff * jitter,
    );
  }

  private attemptReconnect() {
    this.reconnectTimer = null;
    if (this.intentional || this.serverClosed || this.rejected) return;
    if (Date.now() - this.reconnectStart > WsNet.GIVE_UP_MS) {
      this.reconnecting = false;
      this.h.onConnectionChange?.("lost");
      return;
    }
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url(true));
    } catch {
      this.deferAttempt();
      return;
    }
    const timer = window.setTimeout(() => ws.close(), WsNet.OPEN_TIMEOUT);
    ws.onopen = () => {
      window.clearTimeout(timer);
      if (this.intentional) {
        ws.close(); // left the room while this attempt was in flight
        return;
      }
      this.reconnecting = false;
      this.wire(ws);
      // re-announce with the ORIGINAL hello (joinedAt/racing preserved) —
      // the roster that follows clears the "reconnecting" UI upstream
      this.send("hello", this.me);
    };
    const retry = () => {
      window.clearTimeout(timer);
      if (this.ws === ws) return; // already wired — onclose owns retries now
      this.deferAttempt();
    };
    ws.onerror = retry;
    ws.onclose = retry;
  }

  private send(a: string, d: unknown) {
    if (this.ws.readyState === WebSocket.OPEN)
      this.ws.send(JSON.stringify({ a, d }));
  }

  private emitPeers() {
    const peers: RacePeer[] = [
      { id: this.selfId, ...this.me },
      ...[...this.peers.entries()].map(([id, p]) => ({ id, ...p })),
    ];
    peers.sort((a, b) => a.joinedAt - b.joinedAt);
    this.h.onPeersChanged?.(peers);
  }

  setReady(ready: boolean) {
    this.me.ready = ready;
    this.send("hello", this.me);
    this.emitPeers();
  }
  setName(name: string) {
    this.me.name = name;
    this.send("hello", this.me);
    this.emitPeers();
  }
  setRacing(seed: number | null) {
    if (seed === null) delete this.me.racing;
    else this.me.racing = seed;
    this.send("hello", this.me);
    this.emitPeers();
  }
  startRace(seed: number) {
    const msg: RaceStart = { ms: START_COUNTDOWN_MS, seed };
    this.send("start", msg);
    this.h.onStart?.(msg); // the leader's own countdown too
  }
  rematch(seed: number) {
    this.send("rematch", seed);
    this.h.onRematch?.(seed);
  }
  sendState(s: NetCarState) {
    this.send("st", s);
  }
  sendTake(segIdx: number) {
    this.send("take", segIdx);
  }
  sendHole(segIdx: number) {
    this.send("hole", segIdx);
  }
  sendCatGone(segIdx: number) {
    this.send("chit", segIdx);
  }
  sendDead(score: number) {
    this.send("dead", score);
  }
  setBots(bots: RaceBot[]) {
    this.send("bots", bots);
  }
  sendBotState(id: string, name: string, s: NetCarState) {
    this.send("bst", { ...s, id, name });
  }
  leave() {
    this.intentional = true; // never reconnect after an explicit leave
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.peers.clear();
    this.ws.close();
  }
}

/* ── Loopback (in-page, for tests) ── */

export class LoopbackNet implements RaceNet {
  private static hubs = new Map<string, Set<LoopbackNet>>();
  readonly selfId: string;
  readonly code: string;
  readonly me: RaceHello;
  private h: RaceNetHandlers;
  private peers = new Map<string, RaceHello>();

  constructor(code: string, hello: RaceHello, handlers: RaceNetHandlers) {
    this.code = code.toUpperCase();
    this.me = hello;
    this.h = handlers;
    this.selfId = `loop-${Math.random().toString(36).slice(2, 10)}`;
    const hub = LoopbackNet.hubs.get(this.hubKey) ?? new Set();
    LoopbackNet.hubs.set(this.hubKey, hub);
    // learn about everyone already here, then announce ourselves
    for (const other of hub) {
      this.peers.set(other.selfId, { ...other.me });
      other.peers.set(this.selfId, { ...this.me });
      other.emitPeers();
    }
    hub.add(this);
    this.emitPeers();
  }

  /** hubs are per code AND variant — mirrors the relay's room key */
  private get hubKey() {
    return `${helloVariant(this.me)}:${this.code}`;
  }
  private each(fn: (other: LoopbackNet) => void) {
    const hub = LoopbackNet.hubs.get(this.hubKey);
    if (!hub) return;
    for (const other of hub) if (other !== this) fn(other);
  }
  private emitPeers() {
    const peers: RacePeer[] = [
      { id: this.selfId, ...this.me },
      ...[...this.peers.entries()].map(([id, p]) => ({ id, ...p })),
    ];
    peers.sort((a, b) => a.joinedAt - b.joinedAt);
    this.h.onPeersChanged?.(peers);
  }

  setReady(ready: boolean) {
    this.me.ready = ready;
    this.each((o) => {
      o.peers.set(this.selfId, { ...this.me });
      o.emitPeers();
    });
    this.emitPeers();
  }
  setName(name: string) {
    this.me.name = name;
    this.each((o) => {
      o.peers.set(this.selfId, { ...this.me });
      o.emitPeers();
    });
    this.emitPeers();
  }
  setRacing(seed: number | null) {
    if (seed === null) delete this.me.racing;
    else this.me.racing = seed;
    this.each((o) => {
      o.peers.set(this.selfId, { ...this.me });
      o.emitPeers();
    });
    this.emitPeers();
  }
  startRace(seed: number) {
    const msg: RaceStart = { ms: START_COUNTDOWN_MS, seed };
    this.each((o) => o.h.onStart?.(msg));
    this.h.onStart?.(msg);
  }
  rematch(seed: number) {
    this.each((o) => o.h.onRematch?.(seed));
    this.h.onRematch?.(seed);
  }
  sendState(s: NetCarState) {
    this.each((o) => o.h.onState?.(this.selfId, s));
  }
  sendTake(segIdx: number) {
    this.each((o) => o.h.onTake?.(this.selfId, segIdx));
  }
  sendHole(segIdx: number) {
    this.each((o) => o.h.onHole?.(this.selfId, segIdx));
  }
  sendCatGone(segIdx: number) {
    this.each((o) => o.h.onCatGone?.(this.selfId, segIdx));
  }
  sendDead(score: number) {
    this.each((o) => o.h.onDead?.(this.selfId, score));
  }
  setBots(bots: RaceBot[]) {
    this.each((o) => o.h.onBotsChanged?.(bots));
  }
  sendBotState(id: string, name: string, s: NetCarState) {
    this.each((o) => o.h.onBotState?.(id, name, s));
  }
  leave() {
    const hub = LoopbackNet.hubs.get(this.hubKey);
    hub?.delete(this);
    this.each((o) => {
      o.peers.delete(this.selfId);
      o.emitPeers();
    });
  }
}
