import { afterEach, describe, expect, it, vi } from 'vitest';
import { emit, on } from './state.js';

describe('state event subscriptions', () => {
  afterEach(() => {
    // Every test owns and disposes its listeners to avoid cross-test leakage.
  });

  it('returns an idempotent unsubscribe function', () => {
    const listener = vi.fn();
    const unsubscribe = on('v1:test:unsubscribe', listener);

    emit('v1:test:unsubscribe', { value: 1 });
    unsubscribe();
    unsubscribe();
    emit('v1:test:unsubscribe', { value: 2 });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({ value: 1 });
  });

  it('passes event detail to the subscriber', () => {
    const listener = vi.fn();
    const unsubscribe = on('v1:test:detail', listener);
    const detail = { collection: 'food_records', count: 2 };

    emit('v1:test:detail', detail);
    unsubscribe();

    expect(listener).toHaveBeenCalledExactlyOnceWith(detail);
  });

  it('returns a safe no-op disposer for invalid subscriptions', () => {
    expect(() => on('', vi.fn())()).not.toThrow();
    expect(() => on('v1:test:invalid', null)()).not.toThrow();
  });
});
