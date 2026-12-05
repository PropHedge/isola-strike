// Pagina iniziale: QR, elenco giocatori; il capogruppo sceglie il gioco dal telefono.
import { leaderOf, sendRoles, goTo } from './lead.js';
const COLORS = ['#e53935', '#2f7bff', '#facc15', '#22c55e'];
const $ = id => document.getElementById(id);
const players = [];
const send = (p, o) => { try { if (p.conn && p.conn.open) p.conn.send(o); } catch (e) { } };
function render() {
  const L = leaderOf(players);
  $('plist').innerHTML = players.map(p => `<div class="pl" style="background:${p.color}">${p.name}${p === L ? ' <small>👑 capogruppo</small>' : ''}</div>`).join('')
    || '<div style="opacity:.6">Nessun giocatore ancora</div>';
  sendRoles(players, send);
}
let peer, room = '', tries = 0;
const want = (new URLSearchParams(location.search).get('room') || '').replace(/\D/g, '');
function open() {
  room = /^\d{4}$/.test(want) && tries < 6 ? want : String(Math.floor(1000 + Math.random() * 9000));
  peer = new Peer('isolastrike-' + room);
  peer.on('open', () => {
    $('code').textContent = room;
    const url = new URL('controller.html?room=' + room + '&v=' + Date.now().toString(36), location.href).href;
    const q = qrcode(0, 'M'); q.addData(url); q.make(); $('qr').src = q.createDataURL(6, 2);
    $('net').textContent = location.protocol === 'https:' ? 'Stanza pronta' : 'Attenzione: per gli iPhone serve HTTPS';
  });
  peer.on('error', e => {
    if (e.type === 'unavailable-id') { peer.destroy(); tries++; setTimeout(open, room === want ? 1500 : 0); }
    else $('net').textContent = 'Errore rete: ' + e.type;
  });
  peer.on('connection', conn => {
    let me = null;
    conn.on('data', m => {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'hello' && !me) {
        if (players.length >= 4) return conn.send({ t: 'full' });
        const used = players.map(p => p.color);
        me = { name: String(m.name || 'Giocatore').slice(0, 12), conn, color: COLORS.find(c => !used.includes(c)) };
        players.push(me);
        send(me, { t: 'welcome', color: me.color, name: me.name, game: 'hub' });
        send(me, { t: 'lobby' });
        render();
      } else if (m.t === 'pick' && me && me === leaderOf(players)) goTo(m.game, room, me);
    });
    conn.on('close', () => { const i = players.indexOf(me); if (i >= 0) players.splice(i, 1); render(); });
  });
}
open(); render();
