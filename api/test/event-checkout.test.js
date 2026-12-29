import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import prisma from '../src/lib/prisma.js';
import { login } from './_helpers.js';

const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const UNKNOWN_ID = 'does-not-exist';
const TESTER_EMAIL = 'tester@example.com';
const STOCK = 20;
const RESERVED = 5;
const PART = 3;
const OLDER = 3;
const NEWER = 4;
const GROWN = 5;
const RACE_ROUNDS = 5;
const CHECKLIST_OWNED = "This movement belongs to an event's checklist. Change it there.";
// June 2027, whole days at 00:00 UTC.
const day = (n) => new Date(Date.UTC(2027, 5, n));
const SHOW_DATES = { startsAt: day(10), endsAt: day(12) };
const NO_DATES = {};

describe('Event check-out and return API', () => {
  let auth;
  let testerId;
  // Ids this file created; cleanup deletes only these because test files share one database.
  const created = { events: [], assets: [] };

  beforeAll(async () => {
    auth = await login();
    ({ id: testerId } = await prisma.user.findUniqueOrThrow({ where: { email: TESTER_EMAIL } }));
  });

  // Movements first: they hold their reservation. Lines and reservations go with their event.
  afterEach(async () => {
    const { events, assets } = created;
    await prisma.movement.deleteMany({ where: { assetId: { in: assets } } });
    await prisma.event.deleteMany({ where: { id: { in: events } } });
    await prisma.asset.deleteMany({ where: { id: { in: assets } } });
    for (const list of Object.values(created)) list.length = 0;
  });

  const unique = (prefix) => `${prefix} ${randomUUID()}`;

  async function makeEvent(dates = SHOW_DATES) {
    const event = await prisma.event.create({ data: { name: unique('Checkout event'), ...dates } });
    created.events.push(event.id);
    return event;
  }

  async function makeAsset() {
    const asset = await prisma.asset.create({ data: { name: unique('Checkout asset'), quantity: STOCK } });
    created.assets.push(asset.id);
    return asset;
  }

  async function reserve(eventId, asset, quantity, createdAt = day(1)) {
    const line = await prisma.eventRequirement.create({
      data: {
        eventId,
        assetId: asset.id,
        quantity,
        reservations: { create: [{ assetId: asset.id, quantity, createdById: testerId, createdAt }] },
      },
      include: { reservations: true },
    });
    return line.reservations[0];
  }

  async function scene(quantity = RESERVED, dates = SHOW_DATES) {
    const event = await makeEvent(dates);
    const asset = await makeAsset();
    const reservation = await reserve(event.id, asset, quantity);
    return { event, asset, reservation };
  }

  const url = (eventId, assetId) => `/api/events/${eventId}/pull-sheet/${assetId}`;
  const put = ({ event, asset }, body) => request(app).put(url(event.id, asset.id)).set(auth).send(body);
  const tickOut = (s, quantity, seen) => put(s, { direction: 'out', quantity, seen });
  const tickBack = (s, quantity, seen) => put(s, { direction: 'back', quantity, seen });

  async function counts({ event, asset }) {
    const { body } = await request(app).get(`/api/events/${event.id}/pull-sheet`).set(auth);
    const item = body.storages.flatMap((storage) => storage.items).find((i) => i.id === asset.id);
    return { quantity: item.quantity, out: item.out, back: item.back };
  }

  const movementsOf = (asset) =>
    prisma.movement.findMany({ where: { assetId: asset.id }, orderBy: [{ type: 'asc' }, { quantity: 'asc' }] });

  // { InUse, Stored } held by one reservation.
  async function heldBy(reservation) {
    const rows = await prisma.movement.findMany({ where: { reservationId: reservation.id } });
    return { InUse: 0, Stored: 0, ...Object.fromEntries(rows.map((row) => [row.type, row.quantity])) };
  }

  it('shows out then back on the sheet and stores one linked movement for each', async () => {
    const s = await scene();
    expect(await counts(s)).toEqual({ quantity: RESERVED, out: 0, back: 0 });

    const out = await tickOut(s, RESERVED, 0);
    expect(out.status).toBe(HTTP_OK);
    expect(out.body).toEqual({ quantity: RESERVED, out: RESERVED, back: 0 });
    const back = await tickBack(s, PART, 0);
    expect(back.status).toBe(HTTP_OK);
    expect(back.body).toEqual({ quantity: RESERVED, out: RESERVED, back: PART });
    expect(await counts(s)).toEqual({ quantity: RESERVED, out: RESERVED, back: PART });

    const link = {
      assetId: s.asset.id,
      eventId: s.event.id,
      reservationId: s.reservation.id,
      performedById: testerId,
      expectedReturnAt: null,
      locationId: null,
    };
    const rows = await movementsOf(s.asset);
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ ...link, type: 'InUse', quantity: RESERVED }),
      expect.objectContaining({ ...link, type: 'Stored', quantity: PART }),
    ]));
    const asset = await prisma.asset.findUniqueOrThrow({ where: { id: s.asset.id } });
    expect(asset.status).toBe(s.asset.status);
  });

  it('lowers a partial count in place and removes the row on untick', async () => {
    const s = await scene();
    await tickOut(s, RESERVED, 0);
    const [before] = await movementsOf(s.asset);

    expect((await tickOut(s, PART, RESERVED)).body).toEqual({ quantity: RESERVED, out: PART, back: 0 });
    expect(await movementsOf(s.asset)).toEqual([expect.objectContaining({ id: before.id, quantity: PART })]);

    expect((await tickOut(s, 0, PART)).status).toBe(HTTP_OK);
    expect(await movementsOf(s.asset)).toEqual([]);
    expect(await counts(s)).toEqual({ quantity: RESERVED, out: 0, back: 0 });
  });

  it('answers a repeated PUT with 200 and writes nothing, whatever seen says', async () => {
    const s = await scene();
    await tickOut(s, PART, 0);
    const rows = await movementsOf(s.asset);

    for (const seen of [0, RESERVED]) {
      const retry = await tickOut(s, PART, seen);
      expect(retry.status).toBe(HTTP_OK);
      expect(retry.body).toEqual({ quantity: RESERVED, out: PART, back: 0 });
    }
    expect(await movementsOf(s.asset)).toEqual(rows);
  });

  it('409s an old seen and changes nothing', async () => {
    const s = await scene();
    await tickOut(s, PART, 0);
    const rows = await movementsOf(s.asset);

    const stale = await tickOut(s, RESERVED, 0);
    expect(stale.status).toBe(HTTP_CONFLICT);
    expect(stale.body.error).toBeTruthy();
    expect(await movementsOf(s.asset)).toEqual(rows);
  });

  it('409s out above reserved, out below back and back above out', async () => {
    const s = await scene();
    const refused = async (response, message) => {
      expect(response.status).toBe(HTTP_CONFLICT);
      expect(response.body).toEqual({ error: message });
    };

    await refused(await tickOut(s, RESERVED + 1, 0), `Only ${RESERVED} reserved for this event`);
    await refused(await tickBack(s, 1, 0), 'Only 0 out');
    await tickOut(s, PART, 0);
    await refused(await tickBack(s, PART + 1, 0), `Only ${PART} out`);
    await tickBack(s, PART, 0);
    await refused(await tickOut(s, PART - 1, PART), `${PART} already back, so no fewer can be out`);
    expect(await counts(s)).toEqual({ quantity: RESERVED, out: PART, back: PART });
  });

  it('409s a return instead of dropping units when the reservation shrank below what is out', async () => {
    const s = await scene();
    await tickOut(s, RESERVED, 0);
    await prisma.reservation.update({ where: { id: s.reservation.id }, data: { quantity: PART } });

    expect((await tickBack(s, 1, 0)).status).toBe(HTTP_CONFLICT);
    expect(await counts(s)).toEqual({ quantity: PART, out: RESERVED, back: 0 });
  });

  it.each([
    ['no body', undefined],
    ['no direction', { quantity: 1, seen: 0 }],
    ['an unknown direction', { direction: 'sideways', quantity: 1, seen: 0 }],
    ['an inherited key as direction', { direction: 'toString', quantity: 1, seen: 0 }],
    ['no quantity', { direction: 'out', seen: 0 }],
    ['a negative quantity', { direction: 'out', quantity: -1, seen: 0 }],
    ['a fractional quantity', { direction: 'out', quantity: 1.5, seen: 0 }],
    ['a text quantity', { direction: 'out', quantity: 'abc', seen: 0 }],
    ['a null quantity', { direction: 'out', quantity: null, seen: 0 }],
    ['no seen', { direction: 'out', quantity: 1 }],
    ['a negative seen', { direction: 'out', quantity: 1, seen: -1 }],
    ['a fractional seen', { direction: 'out', quantity: 1, seen: 0.5 }],
    ['a null seen', { direction: 'out', quantity: 1, seen: null }],
  ])('400s %s', async (_label, body) => {
    const s = await scene();
    const response = await put(s, body);
    expect(response.status).toBe(HTTP_BAD_REQUEST);
    expect(response.body.error).toBeTruthy();
    expect(await movementsOf(s.asset)).toEqual([]);
  });

  it('404s an unknown event and an asset the event does not reserve', async () => {
    const s = await scene();
    const noEvent = await tickOut({ event: { id: UNKNOWN_ID }, asset: s.asset }, 1, 0);
    expect(noEvent.status).toBe(HTTP_NOT_FOUND);
    expect(noEvent.body).toEqual({ error: 'Event not found' });

    // Reserved by another event only.
    const other = await scene();
    const notReserved = await tickOut({ event: s.event, asset: other.asset }, 1, 0);
    expect(notReserved.status).toBe(HTTP_NOT_FOUND);
    expect(notReserved.body).toEqual({ error: 'This event reserves none of that asset' });
    expect(await movementsOf(other.asset)).toEqual([]);
  });

  it('401s without a token', async () => {
    const s = await scene();
    const response = await request(app).put(url(s.event.id, s.asset.id)).send({ direction: 'out', quantity: 1, seen: 0 });
    expect(response.status).toBe(HTTP_UNAUTHORIZED);
    expect(await movementsOf(s.asset)).toEqual([]);
  });

  it('spreads over two lines oldest first, also after the older reservation grew', async () => {
    const event = await makeEvent();
    const asset = await makeAsset();
    // Inserted newest first, so insertion order is not the answer.
    const newer = await reserve(event.id, asset, NEWER, day(2));
    const older = await reserve(event.id, asset, OLDER, day(1));
    const s = { event, asset };
    const total = OLDER + NEWER;

    await tickOut(s, OLDER + 1, 0);
    expect(await heldBy(older)).toEqual({ InUse: OLDER, Stored: 0 });
    expect(await heldBy(newer)).toEqual({ InUse: 1, Stored: 0 });

    await tickOut(s, total, OLDER + 1);
    await tickBack(s, OLDER + 1, 0);
    expect(await heldBy(older)).toEqual({ InUse: OLDER, Stored: OLDER });
    expect(await heldBy(newer)).toEqual({ InUse: NEWER, Stored: 1 });
    expect(await counts(s)).toEqual({ quantity: total, out: total, back: OLDER + 1 });

    // The older one grows: both totals move towards it on the next tick, and stay the same in sum.
    await prisma.reservation.update({ where: { id: older.id }, data: { quantity: GROWN } });
    const response = await tickBack(s, OLDER + 2, OLDER + 1);
    expect(response.body).toEqual({ quantity: GROWN + NEWER, out: total, back: OLDER + 2 });
    expect(await heldBy(older)).toEqual({ InUse: GROWN, Stored: GROWN });
    expect(await heldBy(newer)).toEqual({ InUse: total - GROWN, Stored: 0 });
  });

  it('lets exactly one of two parallel PUTs with the same seen through', async () => {
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      const s = await scene();
      const responses = await Promise.all([tickOut(s, PART, 0), tickOut(s, RESERVED, 0)]);

      expect(responses.map((r) => r.status).sort()).toEqual([HTTP_OK, HTTP_CONFLICT]);
      const winner = responses.find((r) => r.status === HTTP_OK).body.out;
      expect((await movementsOf(s.asset)).map((row) => row.quantity)).toEqual([winner]);
    }
  });

  it('ticks an event without dates', async () => {
    const s = await scene(RESERVED, NO_DATES);
    const response = await tickOut(s, RESERVED, 0);
    expect(response.status).toBe(HTTP_OK);
    expect(await counts(s)).toEqual({ quantity: RESERVED, out: RESERVED, back: 0 });
  });

  const lineUrl = ({ event, reservation }) => `/api/events/${event.id}/requirements/${reservation.requirementId}`;
  const reservationUrl = (s) => `${lineUrl(s)}/reservations/${s.asset.id}`;
  const deleteReservation = (s) => request(app).delete(reservationUrl(s)).set(auth);
  const deleteRequirement = (s) => request(app).delete(lineUrl(s)).set(auth);
  const deleteEvent = (s) => request(app).delete(`/api/events/${s.event.id}`).set(auth);
  const DELETES = [
    ['reservation', deleteReservation],
    ['requirement', deleteRequirement],
    ['event', deleteEvent],
  ];
  const stillOut = (n) => ({ error: `Still out: ${n}. Return the gear first.` });
  const reservationsOf = (...ids) => prisma.reservation.findMany({ where: { id: { in: ids } } });

  // Everything a refused delete must leave alone.
  const stored = async ({ event, asset }) => ({
    event: await prisma.event.findUnique({ where: { id: event.id } }),
    lines: await prisma.eventRequirement.findMany({ where: { eventId: event.id } }),
    reservations: await prisma.reservation.findMany({ where: { assetId: asset.id } }),
    movements: await movementsOf(asset),
  });

  describe.each(DELETES)('deleting a %s', (_target, remove) => {
    it('409s while part is still out and changes nothing', async () => {
      const s = await scene();
      await tickOut(s, RESERVED, 0);
      await tickBack(s, PART, 0);
      const before = await stored(s);

      const response = await remove(s);
      expect(response.status).toBe(HTTP_CONFLICT);
      expect(response.body).toEqual(stillOut(RESERVED - PART));
      expect(await stored(s)).toEqual(before);
    });

    it('keeps both movements, unlinked, once everything is back', async () => {
      const s = await scene();
      await tickOut(s, PART, 0);
      await tickBack(s, PART, 0);

      expect((await remove(s)).status).toBe(HTTP_NO_CONTENT);
      expect(await reservationsOf(s.reservation.id)).toEqual([]);
      const rows = await movementsOf(s.asset);
      expect(rows.map(({ type, quantity, reservationId }) => ({ type, quantity, reservationId }))).toEqual(
        expect.arrayContaining([
          { type: 'InUse', quantity: PART, reservationId: null },
          { type: 'Stored', quantity: PART, reservationId: null },
        ]),
      );
      expect(rows).toHaveLength(2);
    });

    it('deletes a reservation that was never ticked', async () => {
      const s = await scene();
      expect((await remove(s)).status).toBe(HTTP_NO_CONTENT);
      expect(await reservationsOf(s.reservation.id)).toEqual([]);
    });
  });

  it.each([['requirement', deleteRequirement], ['event', deleteEvent]])(
    'refuses the %s delete while one of two assets on a line is out, keeping both links',
    async (_target, remove) => {
      const s = await scene();
      const second = await makeAsset();
      const other = await prisma.reservation.create({
        data: { requirementId: s.reservation.requirementId, assetId: second.id, quantity: PART, createdById: testerId },
      });
      const otherScene = { event: s.event, asset: second };
      await tickOut(s, PART, 0);
      await tickBack(s, PART, 0);
      await tickOut(otherScene, 1, 0);

      const response = await remove(s);
      expect(response.status).toBe(HTTP_CONFLICT);
      expect(response.body).toEqual(stillOut(1));
      expect(await reservationsOf(s.reservation.id, other.id)).toHaveLength(2);
      expect(await heldBy(s.reservation)).toEqual({ InUse: PART, Stored: PART });
      expect(await heldBy(other)).toEqual({ InUse: 1, Stored: 0 });
    },
  );

  it('counts the units out over all of an event\'s reservations', async () => {
    const s = await scene();
    const second = await makeAsset();
    await reserve(s.event.id, second, NEWER);
    await tickOut(s, PART, 0);
    await tickOut({ event: s.event, asset: second }, NEWER, 0);

    const response = await deleteEvent(s);
    expect(response.body).toEqual(stillOut(PART + NEWER));
  });

  it('deletes an event despite an old unlinked InUse movement', async () => {
    const s = await scene();
    const old = await prisma.movement.create({
      data: { assetId: s.asset.id, eventId: s.event.id, type: 'InUse', quantity: PART, performedById: testerId },
    });

    expect((await deleteEvent(s)).status).toBe(HTTP_NO_CONTENT);
    expect(await prisma.movement.findUnique({ where: { id: old.id } })).toMatchObject({ quantity: PART, type: 'InUse' });
  });

  it('409s reserving fewer than went out, also once it is all back', async () => {
    const s = await scene();
    const reserveOnly = (quantity) => request(app).put(reservationUrl(s)).set(auth).send({ quantity });
    const reserved = async () => (await reservationsOf(s.reservation.id))[0].quantity;
    const refused = async () => {
      const response = await reserveOnly(PART - 1);
      expect(response.status).toBe(HTTP_CONFLICT);
      expect(response.body).toEqual({ error: `${PART} went out, so no fewer can be reserved` });
    };
    await tickOut(s, PART, 0);

    await refused();
    expect(await reserved()).toBe(RESERVED);
    expect((await reserveOnly(PART)).status).toBe(HTTP_OK);
    expect(await reserved()).toBe(PART);
    expect((await reserveOnly(PART + 1)).status).toBe(HTTP_OK);
    expect(await reserved()).toBe(PART + 1);

    await tickBack(s, PART, 0);
    await refused();
    expect(await reserved()).toBe(PART + 1);
  });

  it('409s editing or deleting a linked movement until the link is cleared', async () => {
    const s = await scene();
    await tickOut(s, PART, 0);
    await tickBack(s, PART, 0);
    const before = await movementsOf(s.asset);
    const [{ id }] = before;
    const edit = () => request(app).put(`/api/movements/${id}`).set(auth).send({ quantity: 1 });
    const erase = () => request(app).delete(`/api/movements/${id}`).set(auth);

    for (const response of [await edit(), await erase()]) {
      expect(response.status).toBe(HTTP_CONFLICT);
      expect(response.body).toEqual({ error: CHECKLIST_OWNED });
    }
    expect(await movementsOf(s.asset)).toEqual(before);

    expect((await deleteReservation(s)).status).toBe(HTTP_NO_CONTENT);
    expect((await edit()).status).toBe(HTTP_OK);
    expect(await prisma.movement.findUnique({ where: { id } })).toMatchObject({ quantity: 1 });
    expect((await erase()).status).toBe(HTTP_NO_CONTENT);
    expect(await prisma.movement.findUnique({ where: { id } })).toBeNull();
  });

  it('edits and deletes a movement that was never linked', async () => {
    const asset = await makeAsset();
    const { id } = await prisma.movement.create({
      data: { assetId: asset.id, type: 'Stored', quantity: PART, performedById: testerId },
    });

    expect((await request(app).put(`/api/movements/${id}`).set(auth).send({ quantity: 1 })).status).toBe(HTTP_OK);
    expect((await request(app).delete(`/api/movements/${id}`).set(auth)).status).toBe(HTTP_NO_CONTENT);
    expect(await movementsOf(asset)).toEqual([]);
  });

  it.each(DELETES)('lets a tick or the %s delete win, never both', async (_target, remove) => {
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      const s = await scene();
      // Alternates which request is sent first, so both orders get a turn.
      const [tick, removal] = round % 2 === 0
        ? await Promise.all([tickOut(s, PART, 0), remove(s)])
        : (await Promise.all([remove(s), tickOut(s, PART, 0)])).reverse();

      const rows = await movementsOf(s.asset);
      expect([[HTTP_OK, HTTP_CONFLICT], [HTTP_NOT_FOUND, HTTP_NO_CONTENT]]).toContainEqual([tick.status, removal.status]);
      expect(rows.map((row) => row.reservationId)).toEqual(tick.status === HTTP_OK ? [s.reservation.id] : []);
    }
  });

  it('answers one 204 and one 400 to two parallel deletes of an event', async () => {
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      const s = await scene();
      await tickOut(s, PART, 0);
      await tickBack(s, PART, 0);

      const responses = await Promise.all([deleteEvent(s), deleteEvent(s)]);
      expect(responses.map((r) => r.status).sort()).toEqual([HTTP_NO_CONTENT, HTTP_BAD_REQUEST]);
      expect(responses.find((r) => r.status === HTTP_BAD_REQUEST).body).toEqual({ error: 'Failed to delete event' });
    }
  });
});
