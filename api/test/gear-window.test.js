import { describe, expect, it } from 'vitest';
import { gearWindow, overlaps } from '../src/lib/gearWindow.js';

const d = (iso) => new Date(iso);
const SHOW_START = d('2027-03-10T00:00:00.000Z');
const SHOW_END = d('2027-03-12T00:00:00.000Z');
const GEAR_OUT = d('2027-03-09T08:00:00.000Z');
const GEAR_BACK = d('2027-03-13T18:30:00.000Z');

describe('gearWindow', () => {
  it('uses explicit gear times exactly', () => {
    const window = gearWindow({
      startsAt: SHOW_START, endsAt: SHOW_END, gearOutAt: GEAR_OUT, gearBackAt: GEAR_BACK,
    });
    expect(window.start.toISOString()).toBe('2027-03-09T08:00:00.000Z');
    expect(window.end.toISOString()).toBe('2027-03-13T18:30:00.000Z');
  });

  it('falls back to the show dates, ending one day after endsAt', () => {
    const window = gearWindow({ startsAt: SHOW_START, endsAt: SHOW_END });
    expect(window.start.toISOString()).toBe('2027-03-10T00:00:00.000Z');
    expect(window.end.toISOString()).toBe('2027-03-13T00:00:00.000Z');
  });

  it('gives a one-day show a 24 hour window', () => {
    const window = gearWindow({ startsAt: SHOW_START, endsAt: SHOW_START });
    expect(window.start.toISOString()).toBe('2027-03-10T00:00:00.000Z');
    expect(window.end.toISOString()).toBe('2027-03-11T00:00:00.000Z');
  });

  it('lets gearBackAt win over endsAt', () => {
    const window = gearWindow({ startsAt: SHOW_START, endsAt: SHOW_END, gearBackAt: GEAR_BACK });
    expect(window.end.toISOString()).toBe('2027-03-13T18:30:00.000Z');
  });

  it('returns null when the start is missing', () => {
    expect(gearWindow({ endsAt: SHOW_END, gearBackAt: null })).toBeNull();
  });

  it('returns null when the end is missing', () => {
    expect(gearWindow({ startsAt: SHOW_START, gearOutAt: GEAR_OUT })).toBeNull();
    expect(gearWindow({})).toBeNull();
  });
});

describe('overlaps', () => {
  const w = (start, end) => ({ start: d(start), end: d(end) });
  const BASE = w('2027-03-10T00:00:00.000Z', '2027-03-12T00:00:00.000Z');

  it('is true for windows that share time, in both directions', () => {
    const other = w('2027-03-11T00:00:00.000Z', '2027-03-13T00:00:00.000Z');
    expect(overlaps(BASE, other)).toBe(true);
    expect(overlaps(other, BASE)).toBe(true);
  });

  it('is false for back-to-back windows', () => {
    const next = w('2027-03-12T00:00:00.000Z', '2027-03-14T00:00:00.000Z');
    expect(overlaps(BASE, next)).toBe(false);
    expect(overlaps(next, BASE)).toBe(false);
  });

  it('is false for disjoint windows', () => {
    expect(overlaps(BASE, w('2027-04-01T00:00:00.000Z', '2027-04-02T00:00:00.000Z'))).toBe(false);
  });
});
