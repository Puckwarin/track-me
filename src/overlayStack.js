/**
 * Lightweight LIFO overlay stack that coordinates browser/Android Back button
 * dismissal for modals, bottom sheets, quick menus, and drawers without
 * leaving orphan history entries or changing the underlying tab prematurely.
 */

let overlayCounter = 0;
let ignoreNextPopCount = 0;
const stack = [];

function canUseHistory() {
  return typeof window !== 'undefined'
    && Boolean(window.history)
    && typeof window.history.pushState === 'function';
}

function getCurrentOverlayHistoryId() {
  if (typeof window === 'undefined' || !window.history) return null;
  try {
    return window.history.state?.trackmeOverlayId || null;
  } catch {
    return null;
  }
}

export function getOverlayDepth() {
  return stack.length;
}

export function hasOpenOverlay() {
  return stack.length > 0;
}

export function hasOverlayHistoryState() {
  return Boolean(getCurrentOverlayHistoryId());
}

/**
 * Registers an opened overlay onto the LIFO stack.
 * Returns a unique overlay id to pass back to `removeOverlay`.
 */
export function pushOverlay({ id = '', close, allowBackClose = true } = {}) {
  const overlayId = id || `ov-${++overlayCounter}`;
  const existingIdx = stack.findIndex(item => item.id === overlayId);
  if (existingIdx !== -1) {
    stack.splice(existingIdx, 1);
  }

  let pushedHistory = false;
  if (allowBackClose && canUseHistory()) {
    try {
      const nextState = {
        ...(window.history.state || {}),
        trackmeOverlayId: overlayId
      };
      window.history.pushState(nextState, '');
      pushedHistory = true;
    } catch {
      // Ignore History API restrictions in sandboxed environments
    }
  }

  stack.push({
    id: overlayId,
    close: typeof close === 'function' ? close : () => {},
    allowBackClose: Boolean(allowBackClose),
    pushedHistory
  });

  return overlayId;
}

/**
 * Unregisters an overlay when it closes.
 * - `fromPopState`: already popped by the browser Back button; do not call history.back()
 * - `skipHistoryBack`: closing immediately prior to tab navigation (let navigation replaceState)
 */
export function removeOverlay(overlayId, { fromPopState = false, skipHistoryBack = false } = {}) {
  if (!overlayId) return false;
  const idx = stack.findIndex(item => item.id === overlayId);
  if (idx === -1) return false;

  const isTop = idx === stack.length - 1;
  const [entry] = stack.splice(idx, 1);

  if (!fromPopState && !skipHistoryBack && isTop && entry.pushedHistory) {
    if (getCurrentOverlayHistoryId() === entry.id && typeof window.history?.back === 'function') {
      ignoreNextPopCount += 1;
      try {
        window.history.back();
      } catch {
        ignoreNextPopCount = Math.max(0, ignoreNextPopCount - 1);
      }
    }
  } else if (!fromPopState && skipHistoryBack && entry.pushedHistory && getCurrentOverlayHistoryId() === entry.id) {
    // Clear overlay marker in-place if the caller does not immediately overwrite it
    try {
      const nextState = { ...(window.history.state || {}) };
      delete nextState.trackmeOverlayId;
      window.history.replaceState?.(nextState, '');
    } catch {
      // Ignore History API restrictions
    }
  }

  return true;
}

/**
 * Intercepts a `popstate` event.
 * Returns `true` if the event was consumed by closing/cleaning up an overlay,
 * signaling the router NOT to change tabs.
 */
export function handleOverlayPopState() {
  if (ignoreNextPopCount > 0) {
    ignoreNextPopCount -= 1;
    return true;
  }

  if (stack.length === 0) return false;

  const top = stack[stack.length - 1];
  if (!top.allowBackClose) return false;

  stack.pop();
  try {
    top.close({ fromPopState: true });
  } catch {
    // Ensure stack stays clean even if close throws
  }
  return true;
}

/**
 * Closes the topmost overlay programmatically.
 */
export function closeTopOverlay({ skipHistoryBack = false } = {}) {
  if (stack.length === 0) return false;
  const top = stack.pop();
  if (!skipHistoryBack && top.pushedHistory && getCurrentOverlayHistoryId() === top.id && typeof window.history?.back === 'function') {
    ignoreNextPopCount += 1;
    try {
      window.history.back();
    } catch {
      ignoreNextPopCount = Math.max(0, ignoreNextPopCount - 1);
    }
  }
  try {
    top.close({ fromPopState: true, skipHistoryBack });
  } catch {
    // Ignore close callback errors
  }
  return true;
}

/**
 * Closes all open overlays cleanly before navigating to a new tab,
 * preventing overlays from staying stuck over the destination screen.
 */
export function closeOverlaysForNavigation() {
  if (stack.length === 0) return 0;
  const snapshot = stack.splice(0, stack.length).reverse();
  for (const entry of snapshot) {
    try {
      entry.close({ fromPopState: true, skipHistoryBack: true });
    } catch {
      // Continue closing remaining overlays
    }
  }
  return snapshot.length;
}

/**
 * Clears internal stack state (for account reset / tests).
 */
export function resetOverlayStack() {
  stack.length = 0;
  ignoreNextPopCount = 0;
}
