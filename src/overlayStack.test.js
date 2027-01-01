import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeOverlaysForNavigation,
  closeTopOverlay,
  getOverlayDepth,
  handleOverlayPopState,
  hasOpenOverlay,
  pushOverlay,
  removeOverlay,
  resetOverlayStack
} from './overlayStack.js';

describe('overlayStack (Back button & popup lifecycle)', () => {
  beforeEach(() => {
    resetOverlayStack();
    const stateStack = [{ trackmeTab: 'home' }];
    let idx = 0;
    const mockHistory = {
      get state() {
        return stateStack[idx] ?? null;
      },
      pushState(nextState) {
        stateStack.splice(idx + 1);
        stateStack.push(nextState);
        idx = stateStack.length - 1;
      },
      replaceState(nextState) {
        stateStack[idx] = nextState;
      },
      back: vi.fn(() => {
        if (idx > 0) idx -= 1;
      })
    };
    vi.stubGlobal('window', { history: mockHistory });
  });

  it('closes overlays in LIFO order on Back button without navigating tabs', () => {
    const events = [];
    const id1 = pushOverlay({
      id: 'quick-sheet',
      close: () => events.push('close:quick')
    });
    const id2 = pushOverlay({
      id: 'add-task-modal',
      close: () => events.push('close:task')
    });

    expect(id1).toBe('quick-sheet');
    expect(id2).toBe('add-task-modal');
    expect(getOverlayDepth()).toBe(2);
    expect(window.history.state.trackmeOverlayId).toBe('add-task-modal');

    // First Back closes top modal only
    expect(handleOverlayPopState()).toBe(true);
    expect(events).toEqual(['close:task']);
    expect(getOverlayDepth()).toBe(1);

    // Second Back closes underlying sheet
    expect(handleOverlayPopState()).toBe(true);
    expect(events).toEqual(['close:task', 'close:quick']);
    expect(hasOpenOverlay()).toBe(false);

    // Third Back has no overlay left -> allow router to change tab
    expect(handleOverlayPopState()).toBe(false);
  });

  it('consumes synthetic popstate triggered when closing top overlay via UI', () => {
    const closeFn = vi.fn();
    const id = pushOverlay({ id: 'modal-1', close: closeFn });

    expect(window.history.state.trackmeOverlayId).toBe('modal-1');
    removeOverlay(id);

    expect(window.history.back).toHaveBeenCalledTimes(1);
    expect(hasOpenOverlay()).toBe(false);

    // The resulting popstate from history.back() must be swallowed
    expect(handleOverlayPopState()).toBe(true);
    expect(closeFn).not.toHaveBeenCalled();

    // Next real Back goes through to router
    expect(handleOverlayPopState()).toBe(false);
  });

  it('skips history.back() on navigation close and closes all overlays cleanly', () => {
    const closed = [];
    pushOverlay({ id: 'sheet-a', close: () => closed.push('a') });
    pushOverlay({ id: 'modal-b', close: () => closed.push('b') });

    const count = closeOverlaysForNavigation();
    expect(count).toBe(2);
    expect(closed).toEqual(['b', 'a']);
    expect(hasOpenOverlay()).toBe(false);
    expect(window.history.back).not.toHaveBeenCalled();
  });

  it('clears overlay marker via replaceState when removeOverlay runs with skipHistoryBack', () => {
    const id = pushOverlay({ id: 'quick-sheet', close: vi.fn() });
    expect(window.history.state.trackmeOverlayId).toBe('quick-sheet');

    removeOverlay(id, { skipHistoryBack: true });
    expect(window.history.back).not.toHaveBeenCalled();
    expect(window.history.state.trackmeOverlayId).toBeUndefined();
    expect(window.history.state.trackmeTab).toBe('home');
  });

  it('respects allowBackClose: false', () => {
    const closeFn = vi.fn();
    pushOverlay({ id: 'locked', close: closeFn, allowBackClose: false });

    expect(handleOverlayPopState()).toBe(false);
    expect(closeFn).not.toHaveBeenCalled();
    expect(getOverlayDepth()).toBe(1);
  });

  it('closeTopOverlay closes only the topmost entry', () => {
    const closed = [];
    pushOverlay({ id: 'first', close: () => closed.push('first') });
    pushOverlay({ id: 'second', close: () => closed.push('second') });

    expect(closeTopOverlay({ skipHistoryBack: true })).toBe(true);
    expect(closed).toEqual(['second']);
    expect(getOverlayDepth()).toBe(1);
  });
});
