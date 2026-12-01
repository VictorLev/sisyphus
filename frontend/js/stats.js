// The stats screen (stats.html, served at /stats): a second screen for the
// ride running on the bike's screen, on any device logged in as the same
// rider. That screen keeps the view (scenery or the route's video) and
// sends its numbers here once a second, through the phone remote's relay
// (backend/src/routes/remote.js, role=stats).

import { getMe, login } from './api/client.js';
import { initLanguage, t, num, label as translateLabel } from './i18n.js';
import { ZONES, zoneForWatts } from './zones.js';

initLanguage();

const $ = (id) => document.getElementById(id);
let state = { riding: false };
let wakeLock = null;

function formatTime(totalSec) {
  const s = Math.max(0, Math.round(totalSec ?? 0));
  const h = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

const show = (el, on) => { el.hidden = !on; };
const watts = (w) => (w != null ? `${Math.round(w)}` : '--');
const stepName = (text, index) => (text ? translateLabel(text) : t('live.segmentN', { n: index + 1 }));

function render() {
  const s = state.stats ?? {};
  const riding = Boolean(state.riding);
  show($('stats-waiting'), !riding);
  show($('stats-ride'), riding);
  keepAwake(riding);
  if (!riding) {
    $('stats-title').textContent = '';
    return;
  }

  const title = s.title ?? state.workout ?? t('home.freeRide');
  $('stats-title').textContent = s.intensity && s.intensity !== 1
    ? `${title} · ${t('picker.intensityValue', { pct: Math.round(s.intensity * 100) })}`
    : title;
  show($('stats-paused'), Boolean(state.paused));

  // Power, coloured by its zone.
  $('stats-power').textContent = watts(state.power);
  const zone = state.power != null ? zoneForWatts(state.power, s.ftp) : null;
  const powerCard = document.querySelector('.stats-power');
  powerCard.style.setProperty('--zone-color', zone?.color ?? 'var(--color-stone-light)');
  $('stats-zone').textContent = zone ? `${zone.name} · ${t(`zone.${zone.id}`)}` : '--';

  $('stats-cadence').textContent = state.cadence != null ? Math.round(state.cadence) : '--';
  $('stats-speed').textContent = state.speed != null ? num(state.speed, 1) : '--';
  show($('stats-hr-card'), s.heartRate != null);
  $('stats-hr').textContent = s.heartRate ?? '--';

  const w = s.workout;
  show($('stats-step'), Boolean(w && !w.complete));
  if (w && !w.complete) {
    $('stats-step-label').textContent = stepName(w.label, w.index);
    $('stats-step-target').textContent = w.target != null ? `${w.target} W` : '--';
    $('stats-step-left').textContent = formatTime(w.left);
    $('stats-step-next').textContent = w.next
      ? t('stats.next', { step: stepName(w.next.label, w.index + 1), watts: w.next.target ?? '--' })
      : t('stats.lastStep');
  }
  renderGraph(w, s.ftp);

  const r = s.route;
  show($('stats-road'), Boolean(r));
  if (r) {
    $('stats-road-grade').textContent = `${r.grade > 0 ? '+' : ''}${num(r.grade, 1)}%`;
    $('stats-road-alt').textContent = `${num(r.altitude)} m`;
    $('stats-road-left').textContent = `${num(r.toGo / 1000, 2)} km`;
  }

  $('stats-elapsed').textContent = formatTime(s.elapsed);
  $('stats-distance').textContent = s.distance != null ? `${num(s.distance / 1000, 2)} km` : '--';
  $('stats-avg-power').textContent = s.avgPower != null ? `${Math.round(s.avgPower)} W` : '--';
  $('stats-avg-speed').textContent = s.avgSpeed != null ? `${num(s.avgSpeed, 1)} km/h` : '--';
}

// The workout as bars (width = duration, height = target, colour = zone),
// drawn again only when the workout changes; the part ridden is lit up.
let graphKey = null;
function renderGraph(w, ftp) {
  const graph = $('stats-graph');
  show(graph, Boolean(w));
  if (!w) return;
  const total = w.steps.reduce((sum, [sec]) => sum + sec, 0) || 1;
  const key = JSON.stringify([w.steps, ftp]);
  if (key !== graphKey) {
    graphKey = key;
    const top = Math.max(...w.steps.map(([, target]) => target ?? 0), 1);
    graph.innerHTML = '';
    for (const [sec, target] of w.steps) {
      const bar = document.createElement('span');
      bar.className = 'stats-bar';
      bar.style.flexGrow = String(sec);
      bar.style.height = `${Math.max(8, ((target ?? 0) / top) * 100)}%`;
      bar.style.background = target != null ? zoneForWatts(target, ftp).color : ZONES[0].color;
      graph.append(bar);
    }
    const done = document.createElement('div');
    done.className = 'stats-graph-done';
    graph.append(done);
  }
  // Inside the card's padding, as the bars are.
  graph.querySelector('.stats-graph-done').style.width = `calc((100% - 2.5rem) * ${Math.min(1, w.done / total)})`;
  graph.querySelectorAll('.stats-bar').forEach((bar, i) => bar.classList.toggle('is-current', i === w.index));
}

// A TV or tablet sleeps after a while; during a ride the screen must stay on.
async function keepAwake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      await wakeLock.release();
    }
  } catch { /* not allowed: the numbers still show */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') keepAwake(state.riding);
});

// Full screen needs a click on this screen; the button goes once it's on.
const fullscreenBtn = $('stats-fullscreen');
fullscreenBtn.hidden = !document.documentElement.requestFullscreen;
fullscreenBtn.addEventListener('click', () => document.documentElement.requestFullscreen?.().catch(() => {}));
document.addEventListener('fullscreenchange', () => {
  fullscreenBtn.hidden = Boolean(document.fullscreenElement);
});

function connect() {
  const events = new EventSource('/api/remote/events?role=stats');
  events.addEventListener('state', (event) => {
    state = JSON.parse(event.data);
    $('stats-status').textContent = '';
    render();
  });
  events.addEventListener('error', async () => {
    // Reconnects on its own; but a logged-out session never will.
    if ((await getMe().catch(() => undefined)) === null) {
      events.close();
      showLogin();
    } else {
      $('stats-status').textContent = t('remote.offline');
    }
  });
}

function showLogin() {
  $('stats').hidden = true;
  $('stats-login').hidden = false;
  $('stats-username').focus();
}

$('stats-login').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    await login($('stats-username').value.trim(), $('stats-password').value);
    window.location.reload();
  } catch (err) {
    $('stats-login-status').textContent = err.message;
  }
});

const me = await getMe().catch(() => undefined);
if (me === null) showLogin();
else {
  $('stats').hidden = false;
  render();
  connect();
}
