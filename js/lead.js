// Stanza condivisa tra le pagine: il "capogruppo" (chi entra per primo) sceglie il gioco dal telefono.
const qs = new URLSearchParams(location.search);
export const LEADER_NAME = qs.get('leader') || '';
export const PAGES = { hub: 'index.html', bowling: 'bowling.html', pingpong: 'pingpong.html' };

// il capogruppo è chi aveva questo ruolo nella pagina precedente, altrimenti il primo entrato
export function leaderOf(list) {
  return list.find(p => p.conn && p.name === LEADER_NAME) || list.find(p => p.conn) || null;
}
// tutti sanno chi è il capogruppo
export function sendRoles(list, send) {
  const L = leaderOf(list);
  list.forEach(p => send(p, { t: 'role', leader: p === L, leaderName: L ? L.name : '' }));
}
export function goTo(game, room, leader) {
  if (!PAGES[game]) return;
  location.href = PAGES[game] + '?room=' + room + (leader ? '&leader=' + encodeURIComponent(leader.name) : '');
}
