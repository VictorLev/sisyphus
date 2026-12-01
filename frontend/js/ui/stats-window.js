// Dual screen (Settings → Ride): as a ride starts, the stats screen
// (/stats, js/stats.js) opens in its own window, moved to another monitor
// when the browser can say where one is (the Window Management API, in
// Chrome and Edge, once the rider has allowed it: asked when they turn
// Dual screen on). An open window is kept from ride to ride.
//
// A browser may block a window that isn't opened straight from a click
// (say the trainer had to connect first); the ride screen's Stats screen
// button then opens it.

const NAME = 'sisyphus-stats';

// The first screen that isn't this one, as window features; null when
// there's none or the browser won't say.
async function otherScreen() {
  try {
    if (typeof window.getScreenDetails !== 'function') return null;
    const permission = await navigator.permissions.query({ name: 'window-management' });
    if (permission.state !== 'granted') return null;
    const details = await window.getScreenDetails();
    return details.screens.find((s) => s !== details.currentScreen) ?? null;
  } catch {
    return null;
  }
}

// Asks for the permission, from the click that turned Dual screen on.
export function askForScreens() {
  window.getScreenDetails?.().catch(() => {});
}

export function initStatsWindow({ buttonEl, onBlocked = () => {} }) {
  let win = null;

  async function moveToOtherScreen(target) {
    const screen = await otherScreen();
    if (!screen || target.closed) return;
    try {
      target.moveTo(screen.availLeft, screen.availTop);
      target.resizeTo(screen.availWidth, screen.availHeight);
    } catch { /* stays where it opened */ }
  }

  // Opened at once, so it still counts as part of the click; moved after.
  function open() {
    if (win && !win.closed) return true;
    win = window.open('/stats', NAME, 'popup,width=1280,height=800');
    if (!win) {
      buttonEl.hidden = false;
      onBlocked();
      return false;
    }
    buttonEl.hidden = true;
    moveToOtherScreen(win);
    return true;
  }

  buttonEl.addEventListener('click', open);

  return {
    open,
    // The button only offers what's missing: a ride with Dual screen on and
    // no stats screen connected (here or on another device).
    showButton(show) {
      buttonEl.hidden = !show;
    },
  };
}
