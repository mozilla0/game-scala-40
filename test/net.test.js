import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocketServer } from 'ws';
import { Host, Guest } from '../docs/net.js';

// Kleinster MQTT-Broker für den Test: verbinden, abonnieren, verteilen.
function broker() {
  const wss = new WebSocketServer({ port: 0, handleProtocols: () => 'mqtt' }), seen = [];
  wss.on('connection', ws => {
    ws.subs = new Set();
    ws.on('message', d => {
      let i = 1; while (d[i++] & 128);
      const kind = d[0] >> 4, body = d.subarray(i), str = at => body.subarray(at + 2, at + 2 + body.readUInt16BE(at)).toString();
      if (kind === 1) ws.send(Buffer.from([0x20, 2, 0, 0]));
      if (kind === 8) { ws.subs.add(str(2)); ws.send(Buffer.from([0x90, 3, body[0], body[1], 0])); }
      if (kind === 3) { seen.push(d.toString('latin1')); for (const c of wss.clients) if (c.subs.has(str(0))) c.send(d); }
    });
  });
  return { wss, seen, url: () => `ws://127.0.0.1:${wss.address().port}` };
}
const until = async (f, what) => { for (let i = 0; i < 1200; i++) { if (f()) return; await new Promise(r => setTimeout(r, 10)); } assert.fail('Zeit abgelaufen: ' + what); };

test('Spiel ohne Server: verschlüsselt über zwei Broker, Neustart beim Gastgeber', async t => {
  const a = broker(), b = broker(), brokers = [a.url(), b.url()], got = {}, gast = {};
  let saved;
  const open = s => new Host({ brokers, saved: s, save: d => { saved = JSON.parse(JSON.stringify(d)); }, onmessage: m => { got[m.t] = m; } });
  let host = open();
  let guest;
  t.after(() => { host.end(); guest?.end(); for (const x of [a, b]) { x.wss.clients.forEach(c => c.terminate()); x.wss.close(); } });

  host.send({ t: 'create', name: 'Anna', opts: { away: 'wait' } });
  await until(() => got.state && host.online, 'Tisch');
  const code = got.seat.code; assert.match(code, /^[A-Z]{10}$/);
  let opens = 0;
  guest = new Guest({ code, brokers, onopen: () => { opens++; guest.send(gast.seat ? { ...gast.seat, t: 'resume' } : { t: 'join', code, name: 'Beat' }); }, onclose: () => { gast.closed = true; }, onmessage: m => { gast[m.t] = m; } });
  await until(() => got.state.players.length === 2 && gast.state, 'Beitritt');
  host.send({ t: 'start' });
  await until(() => gast.state.game && got.state.game, 'Start');
  assert.equal(gast.state.game.hand.length, 13);
  assert.ok(!JSON.stringify(gast.state).includes(JSON.stringify(got.state.game.hand)), 'Karten geheim');
  for (const s of [...a.seen, ...b.seen]) assert.ok(!s.includes('hand') && !s.includes(code) && !s.includes('Beat'), 'unverschlüsselt');

  // Ein Zug des Gastes
  if (got.state.game.cur === 0) { host.send({ t: 'act', a: { type: 'draw' } }); await until(() => got.state.game.phase === 'play', 'z'); host.send({ t: 'act', a: { type: 'discard', card: got.state.game.hand[0] } }); }
  await until(() => gast.state.game.cur === 1, 'Gast am Zug');
  guest.send({ t: 'act', a: { type: 'draw' } });
  await until(() => gast.state.game.phase === 'play' && gast.state.game.hand.length === 14, 'Gast zieht genau eine Karte');

  // Ein Broker fällt aus, der andere trägt weiter
  a.wss.clients.forEach(c => c.terminate()); a.wss.close();
  guest.send({ t: 'act', a: { type: 'discard', card: gast.state.game.hand[0] } });
  await until(() => got.state.game.cur === 0 && got.state.game.phase === 'draw', 'über den zweiten Broker');

  // Gastgeber lädt neu: Partie und Platz bleiben
  const hand = gast.state.game.hand, seat = got.seat;
  host.flush(); host.end(); gast.state = null;
  host = open(saved); host.listen(code); host.send({ t: 'resume', ...{ code: seat.code, token: seat.token } });
  await until(() => gast.state?.game && opens === 2, 'Gast wieder da');
  assert.deepEqual(gast.state.game.hand, hand);
  assert.ok(gast.closed);

  guest.send({ t: 'leave' });
  await until(() => got.state.game.phase === 'gameEnd' && got.state.game.winner === 0, 'allein übrig');
});
