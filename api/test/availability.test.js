import { describe, it, expect, afterEach } from 'vitest';
import prisma from '../src/lib/prisma.js';
import { freeQuantities } from '../src/lib/availability.js';
import { gearWindow } from '../src/lib/gearWindow.js';

// Rows are named per run and deleted by the ids this file created, because test files share one database.
const RUN = `avail-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const TESTER_EMAIL = 'tester@example.com';
const ASSET_QUANTITY = 5;
const OWN_RESERVED = 2;
const OTHER_RESERVED = 3;
const SECOND_RESERVED = 4;
const NONE_FREE = 0;
const HOUR_MS = 60 * 60 * 1000;

const day = (n) => new Date(Date.UTC(2027, 5, n)); // June 2027, whole days at 00:00 UTC

let counter = 0;
const created = { reservations: [], requirements: [], events: [], assets: [] };
const name = (label) => `${RUN}-${label}-${counter++}`;

async function makeEvent(dates = {}) {
  const e = await prisma.event.create({ data: { name: name('event'), ...dates } });
  created.events.push(e.id);
  return e;
}
async function makeAsset(data = {}) {
  const a = await prisma.asset.create({ data: { name: name('asset'), quantity: ASSET_QUANTITY, ...data } });
  created.assets.push(a.id);
  return a;
}
async function reserve(event, asset, quantity) {
  const user = await prisma.user.findUniqueOrThrow({ where: { email: TESTER_EMAIL } });
  const req = await prisma.eventRequirement.create({ data: { eventId: event.id, assetId: asset.id, quantity } });
  created.requirements.push(req.id);
  const r = await prisma.reservation.create({
    data: { requirementId: req.id, assetId: asset.id, quantity, createdById: user.id },
  });
  created.reservations.push(r.id);
}
const oneDayShow = (n) => ({ startsAt: day(n), endsAt: day(n) });

async function freeOf(asset, event, excludeEventId) {
  const map = await freeQuantities(prisma, [asset.id], gearWindow(event), excludeEventId);
  return map.get(asset.id);
}

afterEach(async () => {
  const { reservations, requirements, events, assets } = created;
  await prisma.reservation.deleteMany({ where: { id: { in: reservations } } });
  await prisma.eventRequirement.deleteMany({ where: { id: { in: requirements } } });
  await prisma.event.deleteMany({ where: { id: { in: events } } });
  await prisma.asset.deleteMany({ where: { id: { in: assets } } });
  for (const list of Object.values(created)) list.length = 0;
});

describe('freeQuantities', () => {
  it('excludes the given event: its own reservation does not reduce free', async () => {
    const asset = await makeAsset();
    const own = await makeEvent(oneDayShow(10));
    await reserve(own, asset, OWN_RESERVED);
    expect(await freeOf(asset, own, own.id)).toBe(ASSET_QUANTITY);
  });

  it('counts every event when excludeEventId is undefined', async () => {
    const asset = await makeAsset();
    const own = await makeEvent(oneDayShow(10));
    await reserve(own, asset, OWN_RESERVED);
    expect(await freeOf(asset, own, undefined)).toBe(ASSET_QUANTITY - OWN_RESERVED);
  });

  it('subtracts an overlapping other event but not a back-to-back one', async () => {
    const asset = await makeAsset();
    const ours = await makeEvent({ gearOutAt: day(10), gearBackAt: day(12) });
    const overlapping = await makeEvent({ gearOutAt: day(11), gearBackAt: day(13) });
    const before = await makeEvent({ gearOutAt: day(8), gearBackAt: day(10) }); // ends exactly where ours starts
    const after = await makeEvent({ gearOutAt: day(12), gearBackAt: day(14) }); // starts exactly where ours ends
    await reserve(overlapping, asset, OTHER_RESERVED);
    await reserve(before, asset, SECOND_RESERVED);
    await reserve(after, asset, SECOND_RESERVED);
    expect(await freeOf(asset, ours, ours.id)).toBe(ASSET_QUANTITY - OTHER_RESERVED);
  });

  it('lets date-only one-day shows on consecutive days coexist, but not on the same day', async () => {
    const asset = await makeAsset();
    const ours = await makeEvent(oneDayShow(10));
    const nextDay = await makeEvent(oneDayShow(11));
    await reserve(nextDay, asset, OTHER_RESERVED);
    expect(await freeOf(asset, ours, ours.id)).toBe(ASSET_QUANTITY);

    const sameDay = await makeEvent(oneDayShow(10));
    await reserve(sameDay, asset, SECOND_RESERVED);
    expect(await freeOf(asset, ours, ours.id)).toBe(ASSET_QUANTITY - SECOND_RESERVED);
  });

  it('extends the window with explicit gear times', async () => {
    const asset = await makeAsset();
    const dayBeforeShow = await makeEvent(oneDayShow(9));
    await reserve(dayBeforeShow, asset, OTHER_RESERVED);
    const plain = await makeEvent(oneDayShow(10));
    expect(await freeOf(asset, plain, plain.id)).toBe(ASSET_QUANTITY);

    // Gear for the day-10 show goes out late on day 9, while the day-9 show still has it.
    const gearOutEarly = await makeEvent({ ...oneDayShow(10), gearOutAt: new Date(day(9).getTime() + HOUR_MS) });
    expect(await freeOf(asset, gearOutEarly, gearOutEarly.id)).toBe(ASSET_QUANTITY - OTHER_RESERVED);
  });

  it('reports no free quantity for an asset in Maintenance', async () => {
    const asset = await makeAsset({ status: 'Maintenance' });
    const ours = await makeEvent(oneDayShow(10));
    expect(await freeOf(asset, ours, ours.id)).toBe(NONE_FREE);
  });

  it('lets a reservation on an event with no dates block every window', async () => {
    const asset = await makeAsset();
    const undated = await makeEvent();
    await reserve(undated, asset, OTHER_RESERVED);
    const ours = await makeEvent(oneDayShow(10));
    expect(await freeOf(asset, ours, ours.id)).toBe(ASSET_QUANTITY - OTHER_RESERVED);
  });

  it('clamps an over-booked asset to 0', async () => {
    const asset = await makeAsset();
    const ours = await makeEvent(oneDayShow(10));
    const a = await makeEvent(oneDayShow(10));
    const b = await makeEvent(oneDayShow(10));
    await reserve(a, asset, SECOND_RESERVED);
    await reserve(b, asset, SECOND_RESERVED); // 4 + 4 > 5
    expect(await freeOf(asset, ours, ours.id)).toBe(NONE_FREE);
  });

  it('returns an empty map for no asset ids, and omits unknown ids', async () => {
    const ours = await makeEvent(oneDayShow(10));
    expect((await freeQuantities(prisma, [], gearWindow(ours), undefined)).size).toBe(0);
    const missing = await freeQuantities(prisma, [`${RUN}-missing`], gearWindow(ours), undefined);
    expect(missing.size).toBe(0);
  });
});
