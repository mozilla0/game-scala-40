import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';

test('Tisch: beitreten, geheim halten, Abwesende, verlassen', async t => {
  const srv = spawn(process.execPath, ['src/server.js'], { env: { ...process.env, PORT: '0', DATA_DIR: mkdtempSync(join(tmpdir(), 's40-')), OFFLINE_MS: '150', BOT_MS: '10' } });
  t.after(() => srv.kill());
  const port = await new Promise(r => srv.stdout.on('data', d => { const m = /Port (\d+)/.exec(d); if (m) r(m[1]); }));
  const client = async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`), c = { ws, log: [], tx: m => ws.send(JSON.stringify(m)) };
    ws.on('message', d => { const m = JSON.parse(d); c.log.push(m); c[m.t] = m; });
    await new Promise(r => ws.on('open', r));
    return c;
  };
  const until = async (f, what) => { for (let i = 0; i < 300; i++) { if (f()) return; await new Promise(r => setTimeout(r, 10)); } assert.fail('Zeit abgelaufen: ' + what); };

  const a = await client(), b = await client();
  a.tx({ t: 'create', name: 'Anna' }); await until(() => a.state, 'Tisch');
  b.tx({ t: 'join', code: 'ZZZZZ', name: 'Beat' }); await until(() => b.err, 'falscher Code');
  b.tx({ t: 'join', code: a.seat.code.toLowerCase(), name: 'Beat' }); await until(() => a.state.players.length === 2, 'Beitritt');
  b.tx({ t: 'start' }); await until(() => /eröffnet/.test(b.err.m), 'nur Gastgeber');
  a.tx({ t: 'start' }); await until(() => a.state.game && b.state.game, 'Start');
  assert.equal(a.state.game.hand.length, 13);
  assert.ok(!JSON.stringify(b.log).includes(a.seat.token));
  assert.ok(!JSON.stringify(b.state).includes(JSON.stringify(a.state.game.hand)));

  // Kaputte Eingaben bringen den Server nicht zu Fall
  for (const m of [{ t: 'constructor' }, { t: 'act' }, { t: 'act', a: { type: 'meld', cards: 'x' } }, { t: 'act', a: { type: 'lay', meld: {}, cards: [null] } }, null, 7]) b.tx(m);

  // Beat verschwindet: nach der Frist spielt der Server für ihn
  const seatB = b.seat; b.ws.close();
  await until(() => !a.state.players[1].online, 'offline');
  if (a.state.game.cur === 0) { a.tx({ t: 'act', a: { type: 'draw', from: 'stock' } }); await until(() => a.state.game.phase === 'play', 'ziehen'); a.tx({ t: 'act', a: { type: 'discard', card: a.state.game.hand[0] } }); }
  await until(() => a.state.game.cur === 0 && a.state.game.last.seat === 1, 'Zug für Abwesende');

  const b2 = await client(); b2.tx({ t: 'resume', code: seatB.code, token: 'falsch' }); await until(() => b2.gone, 'falsches Token');
  b2.tx({ t: 'resume', code: seatB.code, token: seatB.token }); await until(() => b2.state, 'zurück am Tisch');
  assert.equal(b2.state.game.hand.length, 13);

  a.tx({ t: 'leave' }); await until(() => b2.state.host === b2.state.players[1].pid && b2.state.players[0].bot, 'Computer übernimmt');
  await until(() => b2.state.game.cur === 1, 'Computer hat gespielt');
});
