import { Router } from 'express';

// The phone remote: a rider's phone (remote.html) shifts the virtual gears
// of the ride running in their browser beside the bike, pauses and resumes
// it, and shows its gear and numbers. The stats screen (stats.html, at
// /stats) is a second screen showing the ride's numbers in full, on any
// device, while the ride page keeps the view. The server is only a relay,
// per rider, over Server-Sent Events (a GET that stays open; browsers
// reconnect on their own):
//
//   ride page  --GET  /events?role=ride--->  receives  shift, control, remotes
//   phone      --GET  /events?role=remote->  receives  state
//   stats      --GET  /events?role=stats-->  receives  state
//   phone      --POST /shift {direction}-->  sent to that rider's ride pages
//   phone      --POST /control {action}--->  pause or resume, to the same
//   ride page  --POST /state {...}-------->  kept, and sent to their phones
//
// Nothing is stored: a restart forgets the last state until the ride page
// sends the next one.

const HEARTBEAT_MS = 25_000; // proxies drop a silent connection (Cloudflare after 100 s)
// `stats` is the stats screen's share: sent only while one is open.
const STATE_FIELDS = ['riding', 'paused', 'mode', 'gear', 'gears', 'power', 'cadence', 'speed', 'workout', 'stats'];
const ROLES = ['ride', 'remote', 'stats'];

export function createRemoteRouter() {
  const router = Router();
  const riders = new Map(); // userId -> { ride: Set<res>, remote: Set<res>, stats: Set<res>, state }

  const rider = (userId) => {
    if (!riders.has(userId)) riders.set(userId, { ride: new Set(), remote: new Set(), stats: new Set(), state: null });
    return riders.get(userId);
  };
  const send = (res, event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  // Who is listening, so the ride page sends its state only when someone is.
  const listeners = (r) => ({ count: r.remote.size, screens: r.stats.size });
  // The phone doesn't need the stats screen's share.
  const forRole = (role, state) => {
    if (role === 'stats' || !state) return state;
    const { stats, ...rest } = state;
    return rest;
  };
  const tellRidesAboutRemotes = (r) => {
    for (const res of r.ride) send(res, 'remotes', listeners(r));
  };

  router.get('/events', (req, res) => {
    const role = ROLES.includes(req.query.role) ? req.query.role : 'ride';
    const r = rider(req.user.id);
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no', // no proxy buffering
    });
    res.flushHeaders();
    res.write('retry: 3000\n\n');
    r[role].add(res);
    if (role === 'ride') {
      send(res, 'remotes', listeners(r));
    } else {
      send(res, 'state', forRole(role, r.state) ?? { riding: false });
      tellRidesAboutRemotes(r);
    }
    const beat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
    req.on('close', () => {
      clearInterval(beat);
      r[role].delete(res);
      if (role !== 'ride') tellRidesAboutRemotes(r);
    });
  });

  router.post('/shift', (req, res) => {
    const direction = req.body?.direction;
    if (direction !== 'up' && direction !== 'down') return res.status(400).json({ error: "direction must be 'up' or 'down'" });
    const r = rider(req.user.id);
    for (const ride of r.ride) send(ride, 'shift', { direction });
    res.json({ delivered: r.ride.size });
  });

  router.post('/control', (req, res) => {
    const action = req.body?.action;
    if (action !== 'pause' && action !== 'resume') return res.status(400).json({ error: "action must be 'pause' or 'resume'" });
    const r = rider(req.user.id);
    for (const ride of r.ride) send(ride, 'control', { action });
    res.json({ delivered: r.ride.size });
  });

  router.post('/state', (req, res) => {
    const body = req.body ?? {};
    const state = Object.fromEntries(STATE_FIELDS.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));
    const r = rider(req.user.id);
    r.state = state;
    for (const remote of r.remote) send(remote, 'state', forRole('remote', state));
    for (const screen of r.stats) send(screen, 'state', state);
    res.json({ remotes: r.remote.size, screens: r.stats.size });
  });

  return router;
}
