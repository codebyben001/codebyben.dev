const $ = id => document.getElementById(id);
const member = $('member');
let members = [];
let equipment = [];
let reservations = [];

async function api(path, options = {}) {
  const headers = { 'X-Demo-Member': member.value, ...options.headers };
  const res = await fetch(path, { ...options, headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Request failed.');
  return data;
}
function option(value, label) { return new Option(label, value); }
function timeLabel(minutes) { return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`; }
function status(message, error = false) { $('status').textContent = message; $('status').classList.toggle('error', error); }
function text(node, value) { node.textContent = value; return node; }

function render() {
  const list = $('reservations');
  list.replaceChildren();
  for (const reservation of reservations) {
    const item = document.createElement('li');
    item.className = 'reservation';
    item.dataset.id = reservation.id;
    const info = document.createElement('div');
    info.append(text(document.createElement('strong'), equipment.find(item => item.id === reservation.equipmentId)?.name ?? reservation.equipmentId));
    info.append(text(document.createElement('p'), `${reservation.day} · ${timeLabel(reservation.start)}–${timeLabel(reservation.end)} · ${members.find(item => item.id === reservation.memberId)?.name ?? reservation.memberId}`));
    item.append(info);
    if (reservation.memberId === member.value) {
      const actions = document.createElement('div'); actions.className = 'actions';
      const badge = text(document.createElement('span'), 'Yours'); badge.className = 'badge';
      const cancel = text(document.createElement('button'), 'Cancel reservation'); cancel.className = 'secondary';
      cancel.addEventListener('click', async () => {
        if (!window.confirm('Cancel this reservation?')) return;
        try { await api(`/api/reservations/${reservation.id}`, { method: 'DELETE' }); await refresh(); status('Reservation cancelled.'); }
        catch (error) { status(error.message, true); }
      });
      actions.append(badge, cancel); item.append(actions);
    }
    list.append(item);
  }
  if (!reservations.length) list.append(text(document.createElement('li'), 'No reservations yet.'));
}
async function refresh() { reservations = await api('/api/reservations'); render(); }

$('reserve-form').addEventListener('submit', async event => {
  event.preventDefault();
  const payload = { equipmentId: $('equipment').value, day: $('day').value, start: Number($('start').value), end: Number($('end').value) };
  try {
    await api('/api/reservations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    await refresh(); status('Reservation created.');
  } catch (error) { status(error.message, true); }
});
member.addEventListener('change', () => { status(''); render(); });

try {
  [members, equipment] = await Promise.all([api('/api/members'), api('/api/equipment')]);
  member.replaceChildren(...members.map(item => option(item.id, item.name)));
  $('equipment').replaceChildren(...equipment.map(item => option(item.id, item.name)));
  for (let minutes = 480; minutes <= 1080; minutes += 30) {
    $('start').add(option(String(minutes), timeLabel(minutes)));
    $('end').add(option(String(minutes), timeLabel(minutes)));
  }
  $('start').value = '600'; $('end').value = '630';
  await refresh();
} catch (error) { status(error.message, true); }
