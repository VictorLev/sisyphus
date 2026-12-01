// The ride page's side of the phone remote (see js/remote.js and
// backend/src/routes/remote.js): shifts, pause and resume from the rider's
// phone arrive here,
// and while a phone or the stats screen (/stats) is connected the ride's
// state (riding, mode, gear, numbers) is sent to them: at once when
// something changes on a shift, and otherwise checked once a second and
// sent only if it changed. The stats screen's share (getState's `stats`)
// is only built while one is open.

const CHECK_MS = 1000;

export function initRemoteLink({ onShift, onControl = () => {}, getState, onPhones = () => {}, onScreens = () => {} }) {
  if (typeof EventSource === 'undefined') return { update() {} };
  let phones = 0;
  let screens = 0;
  let lastSent = null;

  async function send(force = false) {
    if (phones === 0 && screens === 0) return;
    const state = getState({ stats: screens > 0 });
    const json = JSON.stringify(state);
    if (!force && json === lastSent) return;
    lastSent = json;
    try {
      await fetch('/api/remote/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: json });
    } catch { /* the phone catches up on the next change */ }
  }

  const events = new EventSource('/api/remote/events?role=ride');
  events.addEventListener('shift', (event) => onShift(JSON.parse(event.data).direction));
  events.addEventListener('control', (event) => onControl(JSON.parse(event.data).action));
  events.addEventListener('remotes', (event) => {
    const before = phones + screens;
    const data = JSON.parse(event.data);
    phones = data.count;
    screens = data.screens ?? 0;
    onPhones(phones);
    onScreens(screens);
    if (phones + screens > before) send(true); // one just arrived: give it the state now
  });
  setInterval(() => send(), CHECK_MS);

  return { update: () => send() };
}
