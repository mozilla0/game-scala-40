// Winziger MQTT-3.1.1-Client über WebSocket: verbinden, abonnieren, senden (QoS 0), wieder verbinden.
const enc = new TextEncoder(), dec = new TextDecoder();
const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function packet(type, ...parts) {
  const n = parts.reduce((t, p) => t + p.length, 0), head = [type];
  let len = n;
  do { let b = len % 128; len = Math.floor(len / 128); if (len) b |= 128; head.push(b); } while (len);
  const out = new Uint8Array(head.length + n);
  out.set(head);
  let at = head.length;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export class Mqtt {
  constructor(url, topics, onmessage, onchange = () => {}) {
    Object.assign(this, { url, topics: new Set(topics), onmessage, onchange, up: false, tries: 0, ended: false });
    this.open();
  }
  open() {
    clearTimeout(this.timer);
    if (this.ended) return;
    let ws;
    try { ws = this.ws = new WebSocket(this.url, 'mqtt'); } catch { return; }
    ws.binaryType = 'arraybuffer';
    let buf = new Uint8Array(0);
    const guard = setTimeout(() => ws.close(), 10_000); // Broker antwortet nicht
    ws.onopen = () => ws.send(packet(0x10, str('MQTT'), [4, 2, 0, 60], str('s40' + Array.from(crypto.getRandomValues(new Uint8Array(9)), b => (b % 36).toString(36)).join(''))));
    ws.onmessage = e => {
      const add = new Uint8Array(e.data), all = new Uint8Array(buf.length + add.length);
      all.set(buf); all.set(add, buf.length); buf = all;
      for (;;) {
        let len = 0, mul = 1, i = 1, b;
        do { if (i >= buf.length) return; b = buf[i++]; len += (b & 127) * mul; mul *= 128; } while (b & 128 && i < 5);
        if (buf.length < i + len) return;
        const type = buf[0] >> 4, qos = (buf[0] >> 1) & 3, body = buf.slice(i, i + len);
        buf = buf.slice(i + len);
        if (type === 2) {
          if (body[1] !== 0) { ws.close(); return; }
          clearTimeout(guard);
          this.up = true; this.tries = 0;
          for (const t of this.topics) this.sub(t);
          this.beat = setInterval(() => ws.readyState === 1 && ws.send(packet(0xc0)), 30_000);
          this.onchange();
        } else if (type === 3) {
          const n = body[0] << 8 | body[1];
          this.onmessage(dec.decode(body.subarray(2, 2 + n)), body.slice(2 + n + (qos ? 2 : 0)));
        }
      }
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      clearTimeout(guard); clearInterval(this.beat);
      if (ws !== this.ws) return;
      this.up = false;
      if (this.ended) return;
      this.onchange();
      this.timer = setTimeout(() => this.open(), Math.min(15_000, 700 * 2 ** this.tries++));
    };
  }
  sub(topic) { this.topics.add(topic); if (this.up) this.ws.send(packet(0x82, [0, 1], str(topic), [0])); }
  publish(topic, bytes) { if (this.up && this.ws.readyState === 1) this.ws.send(packet(0x30, str(topic), bytes)); }
  /** Nach dem Aufwecken des Handys sofort neu verbinden. */
  wake() { if (!this.ended && (!this.ws || this.ws.readyState > 1)) { this.tries = 0; this.open(); } }
  end() { this.ended = true; this.up = false; clearTimeout(this.timer); clearInterval(this.beat); this.ws?.close(); }
}
