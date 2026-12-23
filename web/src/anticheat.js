// Anti-cheat deterrent (DESIGN-v5 §3). Runs only on a deployed build, never on localhost / dev.
// shortcut: client-side detection can always be bypassed; online the server stays authoritative.
// This exists to make casual DevTools / console cheating end in the Guardian crab, not to be security.

const LOCAL = /^(localhost|127\.|\[::1\]|.*\.localhost$|.*\.test$)/.test(location.hostname);
export const LIVE = import.meta.env.PROD && !LOCAL;
// shortcut: detection off; the console probe also fires for browser automation and keeps false-flagging. Re-enable with `= LIVE` once the probe is reliable.
export const ENABLED = false;

/** Native functions speed hacks and wrappers like to replace. */
const NATIVES = () => [window.requestAnimationFrame, performance.now, Date.now, window.setTimeout, window.setInterval, WebSocket.prototype.send];

/**
 * Watch for an open DevTools (warning, then onCheat after `grace` seconds) and for tampering (onCheat at once).
 * proto: the wasm Game prototype, whose methods must stay the ones we loaded.
 * active(): whether a run is on (detection only counts in a run).
 * ui: { warn(secondsLeft), clear() }
 */
export function watch({ proto, active, ui, onCheat, grace = 10 }) {
  if (!ENABLED) return { stop() {} };
  let fired = false, openFor = 0;
  const cheat = (why) => {
    if (fired) return;
    fired = true;
    ui.clear();
    onCheat(why);
  };

  // Every Game method, as loaded. Test-only cheat helpers become traps in production.
  const methods = Object.getOwnPropertyNames(proto).filter((k) => k !== 'constructor' && typeof Object.getOwnPropertyDescriptor(proto, k).value === 'function');
  for (const k of methods) if (k.startsWith('cheat_')) proto[k] = () => cheat(`call ${k}`);
  const original = new Map(methods.map((k) => [k, proto[k]]));
  const names0 = Object.getOwnPropertyNames(proto).join();
  const natives = NATIVES();

  // Scripts or frames added after load (console / extension injection).
  const mo = new MutationObserver((list) => {
    // Browser extensions load from their own scheme (and password managers add iframes): not counted.
    for (const m of list) for (const n of m.addedNodes) if (n.nodeName === 'SCRIPT' && !/^(chrome|moz|safari-web)-extension:/.test(n.src)) cheat('inject script');
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });

  // Console probe: Chrome stringifies a logged object only while the console is open.
  const probe = /./;
  let probed = false;
  probe.toString = () => { probed = true; return 'slamhop'; };

  const devtoolsOpen = () => {
    probed = false;
    console.debug(probe); // eslint-disable-line no-console
    // Docked DevTools steal one side only; browser zoom grows both gaps, so exactly one large gap counts.
    const wide = window.outerWidth - window.innerWidth > 200, tall = window.outerHeight - window.innerHeight > 260;
    const docked = !document.body.classList.contains('touch') && wide !== tall;
    return probed || docked;
  };

  const id = setInterval(() => {
    if (fired) return;
    if ('slamhop' in window) return cheat('debug handle');
    if (methods.some((k) => proto[k] !== original.get(k)) || Object.getOwnPropertyNames(proto).join() !== names0) return cheat('game patched');
    if (NATIVES().some((f, i) => f !== natives[i])) return cheat('native patched');
    if (!active()) { openFor = 0; ui.clear(); return; }
    if (devtoolsOpen()) {
      openFor += 1;
      if (openFor >= grace) return cheat('devtools');
      ui.warn(grace - openFor);
    } else if (openFor) {
      openFor = 0;
      ui.clear();
    }
  }, 1000);

  return { stop() { clearInterval(id); mo.disconnect(); } };
}
