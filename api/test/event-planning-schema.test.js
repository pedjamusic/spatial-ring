import { describe, it, expect, afterEach } from 'vitest';
import prisma from '../src/lib/prisma.js';

// Schema-level tests: the constraints must hold even for code that bypasses the routes.
// Rows are named per run and deleted by the ids this file created, because test files share one database.
const RUN = `ep-schema-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const TESTER_EMAIL = 'tester@example.com';
const QUANTITY = 2;
const INVALID_QUANTITY = 0;

let counter = 0;
const created = { reservations: [], requirements: [], events: [], assets: [], categories: [] };

const name = (label) => `${RUN}-${label}-${counter++}`;

async function makeEvent() {
  const e = await prisma.event.create({ data: { name: name('event') } });
  created.events.push(e.id);
  return e;
}
async function makeAsset() {
  const a = await prisma.asset.create({ data: { name: name('asset') } });
  created.assets.push(a.id);
  return a;
}
async function makeCategory(parentId) {
  const c = await prisma.assetCategory.create({ data: { name: name('category'), parentId } });
  created.categories.push(c.id);
  return c;
}
async function makeRequirement(eventId, target) {
  const r = await prisma.eventRequirement.create({ data: { eventId, quantity: QUANTITY, ...target } });
  created.requirements.push(r.id);
  return r;
}
async function makeReservation(requirementId, assetId) {
  const user = await prisma.user.findUniqueOrThrow({ where: { email: TESTER_EMAIL } });
  const r = await prisma.reservation.create({
    data: { requirementId, assetId, quantity: QUANTITY, createdById: user.id },
  });
  created.reservations.push(r.id);
  return r;
}

// Delete children first. Every filter is scoped to ids this file created; an empty list deletes nothing.
afterEach(async () => {
  const { reservations, requirements, events, assets, categories } = created;
  await prisma.reservation.deleteMany({ where: { id: { in: reservations } } });
  await prisma.eventRequirement.deleteMany({ where: { id: { in: requirements } } });
  await prisma.event.deleteMany({ where: { id: { in: events } } });
  await prisma.asset.deleteMany({ where: { id: { in: assets } } });
  // Children before parents: the parent relation is Restrict.
  await prisma.assetCategory.deleteMany({ where: { id: { in: categories }, parentId: { not: null } } });
  await prisma.assetCategory.deleteMany({ where: { id: { in: categories } } });
  for (const list of Object.values(created)) list.length = 0;
});

describe('EventRequirement target', () => {
  it('rejects a requirement with both a category and an asset', async () => {
    const event = await makeEvent();
    const asset = await makeAsset();
    const category = await makeCategory();
    await expect(
      makeRequirement(event.id, { categoryId: category.id, assetId: asset.id }),
    ).rejects.toThrow();
    expect(await prisma.eventRequirement.count({ where: { eventId: event.id } })).toBe(0);
  });

  it('rejects a requirement with neither a category nor an asset', async () => {
    const event = await makeEvent();
    await expect(makeRequirement(event.id, {})).rejects.toThrow();
    expect(await prisma.eventRequirement.count({ where: { eventId: event.id } })).toBe(0);
  });

  it('accepts a category-only and an asset-only requirement', async () => {
    const event = await makeEvent();
    const asset = await makeAsset();
    const category = await makeCategory();
    await makeRequirement(event.id, { categoryId: category.id });
    await makeRequirement(event.id, { assetId: asset.id });
    expect(await prisma.eventRequirement.count({ where: { eventId: event.id } })).toBe(2);
  });
});

describe('quantity', () => {
  it('rejects a requirement with quantity 0', async () => {
    const event = await makeEvent();
    const asset = await makeAsset();
    await expect(
      prisma.eventRequirement.create({ data: { eventId: event.id, assetId: asset.id, quantity: INVALID_QUANTITY } }),
    ).rejects.toThrow();
  });

  it('rejects a reservation with quantity 0', async () => {
    const event = await makeEvent();
    const asset = await makeAsset();
    const requirement = await makeRequirement(event.id, { assetId: asset.id });
    const user = await prisma.user.findUniqueOrThrow({ where: { email: TESTER_EMAIL } });
    await expect(
      prisma.reservation.create({
        data: { requirementId: requirement.id, assetId: asset.id, quantity: INVALID_QUANTITY, createdById: user.id },
      }),
    ).rejects.toThrow();
  });
});

describe('deletes', () => {
  it('deleting an event removes its requirements and their reservations', async () => {
    const event = await makeEvent();
    const asset = await makeAsset();
    const requirement = await makeRequirement(event.id, { assetId: asset.id });
    const reservation = await makeReservation(requirement.id, asset.id);

    await prisma.event.delete({ where: { id: event.id } });

    expect(await prisma.eventRequirement.findUnique({ where: { id: requirement.id } })).toBeNull();
    expect(await prisma.reservation.findUnique({ where: { id: reservation.id } })).toBeNull();
    expect(await prisma.asset.findUnique({ where: { id: asset.id } })).not.toBeNull();
  });

  it('rejects deleting an asset that has a reservation', async () => {
    const event = await makeEvent();
    const asset = await makeAsset();
    const requirement = await makeRequirement(event.id, { assetId: asset.id });
    await makeReservation(requirement.id, asset.id);

    await expect(prisma.asset.delete({ where: { id: asset.id } })).rejects.toThrow();
    expect(await prisma.asset.findUnique({ where: { id: asset.id } })).not.toBeNull();
  });

  it('rejects deleting a category that a requirement uses', async () => {
    const event = await makeEvent();
    const category = await makeCategory();
    await makeRequirement(event.id, { categoryId: category.id });

    await expect(prisma.assetCategory.delete({ where: { id: category.id } })).rejects.toThrow();
    expect(await prisma.assetCategory.findUnique({ where: { id: category.id } })).not.toBeNull();
  });

  it('rejects deleting a category that has a child', async () => {
    const parent = await makeCategory();
    await makeCategory(parent.id);

    await expect(prisma.assetCategory.delete({ where: { id: parent.id } })).rejects.toThrow();
    expect(await prisma.assetCategory.findUnique({ where: { id: parent.id } })).not.toBeNull();
  });
});

describe('Reservation uniqueness', () => {
  it('rejects a second reservation of the same asset for the same requirement', async () => {
    const event = await makeEvent();
    const asset = await makeAsset();
    const requirement = await makeRequirement(event.id, { assetId: asset.id });
    await makeReservation(requirement.id, asset.id);

    await expect(makeReservation(requirement.id, asset.id)).rejects.toThrow();
    expect(await prisma.reservation.count({ where: { requirementId: requirement.id } })).toBe(1);
  });
});
