const net = require('net');
const { EventEmitter } = require('events');
const { sanitizeField } = require('./protocol');

// Raw TCP client for Aurora's 3rd Party Integration protocol.
//
// The protocol has no request IDs - a response is just the echoed command code.
// We therefore serialize requests one at a time (queue depth 1 in flight) so a
// response can always be matched to the request that caused it.
//
// Rate-limited on top of that (minSendIntervalMs, default 250ms -> max 4/s):
// real IVAO traffic (e.g. AuroraSyncService's _syncPositions, one #TRPOS per
// known callsign every positionIntervalMs) can otherwise burst quite a few
// commands back-to-back with nothing slowing it down but Aurora's own
// response latency - on a fast local connection that's easily fast enough to
// look like spam/flooding to IVAO's own network, which is exactly the
// symptom this was built to prevent (see README known limitations for the
// bug report this responds to).
class AuroraClient extends EventEmitter {
  // requestTimeoutMs raised from 5000 -> 8000: the first real live-test
  // (see README) reported #TRTR (transfer) timeouts against real IVAO/
  // Aurora, where round-trip latency is inherently higher and more variable
  // than the local mock server this was originally tuned against. Queue
  // depth (1, see class comment), CRLF termination and arg validation were
  // all re-checked against this same report and are already correct - the
  // timeout window itself was the only concrete gap.
  constructor({ host, port, reconnectDelayMs = 3000, requestTimeoutMs = 8000, minSendIntervalMs = 250 }) {
    super();
    this.host = host;
    this.port = port;
    this.reconnectDelayMs = reconnectDelayMs;
    this.requestTimeoutMs = requestTimeoutMs;
    this.minSendIntervalMs = minSendIntervalMs;

    this.socket = null;
    this.buffer = '';
    this.connected = false;
    this.queue = [];
    this.sending = false;
    this._manuallyClosed = false;
    this._reconnectTimer = null;
    this._pumpTimer = null;
    this._lastSendAt = 0;
  }

  connect() {
    this._manuallyClosed = false;
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    this._openSocket();
  }

  disconnect() {
    this._manuallyClosed = true;
    if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
    if (this._pumpTimer) clearTimeout(this._pumpTimer);
    this._destroySocket();
  }

  // Never leaves two live sockets for this client - always tears down
  // whatever's currently held before opening a new one. Nothing in this
  // codebase currently calls connect()/_openSocket() while a socket already
  // exists (server.js calls connect() exactly once at startup; the natural
  // close -> reconnect path below only ever fires after the old socket has
  // already emitted its own 'close'), but a stray extra connection would be
  // a "zombie" still-authenticated session on the real Aurora/IVAO side -
  // exactly the kind of duplicate traffic that risks a flood-kick on its
  // own - so this guards the case structurally rather than relying on every
  // future caller getting it right.
  _destroySocket() {
    if (!this.socket) return;
    this.socket.removeAllListeners();
    this.socket.destroy();
    this.socket = null;
  }

  _openSocket() {
    this._destroySocket();
    this.socket = net.createConnection({ host: this.host, port: this.port });
    this.socket.setEncoding('ascii');

    this.socket.on('connect', () => {
      this.connected = true;
      this.emit('connected');
      this._pump();
    });

    this.socket.on('data', (chunk) => this._onData(chunk));

    this.socket.on('error', (err) => {
      this.emit('error', err);
    });

    this.socket.on('close', () => {
      const wasConnected = this.connected;
      this.connected = false;
      this._failAllPending(new Error('Aurora connection closed'));
      if (wasConnected) this.emit('disconnected');
      if (!this._manuallyClosed) {
        this._reconnectTimer = setTimeout(() => this._openSocket(), this.reconnectDelayMs);
      }
    });
  }

  // Re-checked against the second live-test round's "TCP Chunk Buffering"
  // report: this already does exactly what was asked for. `this.buffer`
  // accumulates every incoming chunk across calls rather than parsing each
  // one in isolation, so a message split across two TCP segments (a chunk
  // ending mid-line) just leaves its partial tail sitting in the buffer
  // until the rest arrives on a later 'data' event - nothing is ever parsed
  // or resolved from an incomplete line. `\n` is the real frame delimiter
  // (CR/LF per the protocol doc); the `\r$` strip handles Aurora sending
  // CRLF specifically, and a bare `\n`-only line would work here too. No
  // change was needed here - the actual cause of the reported #BAY/#ATCT
  // timeouts was queue backlog (see AuroraSyncService's _syncPositions), not
  // this framing logic.
  _onData(chunk) {
    this.buffer += chunk;
    let idx;
    while ((idx = this.buffer.indexOf('\n')) !== -1) {
      let line = this.buffer.slice(0, idx);
      this.buffer = this.buffer.slice(idx + 1);
      line = line.replace(/\r$/, '');
      if (line.length) this._handleLine(line);
    }
  }

  _handleLine(line) {
    this.emit('raw', line);
    const parts = line.split(';');
    const code = parts[0];

    if (code === '$' || line.includes('@ERR')) {
      this.emit('protocolError', line);
      const pending = this.queue.shift();
      if (pending) {
        clearTimeout(pending.timer);
        pending.reject(new Error(`Aurora error response: ${line}`));
        this.sending = false;
        this._pump();
      }
      return;
    }

    const pending = this.queue[0];
    if (pending && pending.acceptCodes.includes(code)) {
      this.queue.shift();
      clearTimeout(pending.timer);
      pending.resolve(parts);
      this.sending = false;
      this._pump();
      return;
    }

    // Unsolicited line (e.g. intercom status) or a response we're no longer waiting for.
    this.emit('unsolicited', parts);
  }

  // Sends `command;arg1;arg2...` and resolves with the parsed response parts
  // (parts[0] = command code, parts[1..] = echoed args + returned data).
  //
  // Validates every arg up front and rejects immediately - before the
  // command ever reaches the queue or the socket - if any of them is
  // undefined/null/NaN. Aurora's protocol has no field-type checking of its
  // own, so a JS bug that let one of those through wouldn't error, it would
  // silently serialize (String(undefined) -> the literal text "undefined")
  // and go out to the real Aurora/IVAO session as garbage - failing loud and
  // early here is safer than a value that's merely different-but-still-wrong
  // reaching a live ATC session.
  //
  // acceptCodes: the docs mirror the sent command back as the response code for
  // every command *except* a couple of rows (e.g. "Zoom traffic (SELECT)" lists
  // #ZTR as the success result even when the request sent was #ZSTR) that read
  // like a copy-paste slip rather than real protocol behavior. Pass alternates
  // here to accept any of them instead of guessing which one is right.
  send(command, args = [], { acceptCodes } = {}) {
    if (!this.connected) {
      return Promise.reject(new Error('Not connected to Aurora'));
    }
    if (!command) {
      return Promise.reject(new Error('Refusing to send: missing command code'));
    }
    const hasBadArg = args.some(
      (a) => a === undefined || a === null || (typeof a === 'number' && Number.isNaN(a))
    );
    if (hasBadArg) {
      // Deliberately NOT rejecting '' here - an empty string can be a
      // legitimate value (e.g. clearing a field), unlike undefined/null/NaN
      // which are never a real protocol value, only a JS-side bug artifact.
      return Promise.reject(
        new Error(`Refusing to send ${command}: invalid argument (${JSON.stringify(args)})`)
      );
    }
    return new Promise((resolve, reject) => {
      const entry = { command, args, resolve, reject, timer: null, acceptCodes: acceptCodes || [command] };
      entry.timer = setTimeout(() => {
        const i = this.queue.indexOf(entry);
        if (i !== -1) this.queue.splice(i, 1);
        this.sending = false;
        reject(new Error(`Aurora request timed out: ${command}`));
        this._pump();
      }, this.requestTimeoutMs);
      this.queue.push(entry);
      this._pump();
    });
  }

  // True while a BACKLOG exists: something already waits behind the request
  // in flight. Used by the background poll loops (AuroraSyncService/server.js)
  // to skip a tick entirely rather than queue up behind whatever's currently
  // backed up - see those call sites' own comments for why a skipped tick is
  // preferable to letting it wait its turn.
  //
  // One request in flight (or waiting for its 250ms slot) does NOT count: the
  // position sweep always has exactly one #TRPOS queued, so "any request
  // pending" was true for the whole length of every sweep - and every other
  // loop (#TR traffic sync, METAR, baylist, #ATC) skipped each tick that fell
  // into a sweep. Only the slack between two sweeps let them run: on a busy
  // evening (sweeps of 10s and more) new traffic was picked up every minute or
  // so. A loop that starts next to a single pending request is served right
  // after it (FIFO - the sweep's next command goes behind it), so waiting is
  // bounded by one round trip; the depth stays at 2-3 instead of growing.
  isBusy() {
    return this.queue.length > 1;
  }

  _pump() {
    if (this.sending || !this.connected || this.queue.length === 0) return;
    const elapsed = Date.now() - this._lastSendAt;
    if (elapsed < this.minSendIntervalMs) {
      if (this._pumpTimer) return; // already scheduled to retry
      this._pumpTimer = setTimeout(() => {
        this._pumpTimer = null;
        this._pump();
      }, this.minSendIntervalMs - elapsed);
      return;
    }
    const next = this.queue[0];
    this.sending = true;
    this._lastSendAt = Date.now();
    const safeArgs = next.args.map(sanitizeField);
    const packet = safeArgs.length ? `${next.command};${safeArgs.join(';')}\r\n` : `${next.command}\r\n`;
    this.socket.write(packet, 'ascii');
  }

  _failAllPending(err) {
    const pending = this.queue.splice(0, this.queue.length);
    pending.forEach((p) => {
      clearTimeout(p.timer);
      p.reject(err);
    });
    this.sending = false;
  }
}

module.exports = AuroraClient;
