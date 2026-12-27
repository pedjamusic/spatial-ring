import express from 'express';
import prisma from '../lib/prisma.js';
import { overbookedAssetIds } from '../lib/availability.js';
import { GEAR_WINDOW_SELECT, gearWindow } from '../lib/gearWindow.js';
import { planPullSheet } from '../lib/pullSheet.js';
import { ASSET_SUMMARY_SELECT, OLDEST_FIRST } from '../lib/selects.js';

// Mounted at /events/:eventId/pull-sheet, so the event id arrives in req.params.
const router = express.Router({ mergeParams: true });

const HTTP_NOT_FOUND = 404;

const LINE_SELECT = {
  id: true,
  quantity: true,
  notes: true,
  category: { select: { id: true, name: true } },
  asset: { select: ASSET_SUMMARY_SELECT },
  reservations: {
    select: {
      quantity: true,
      asset: {
        select: {
          ...ASSET_SUMMARY_SELECT,
          shelf: true,
          categoryId: true,
          restingLocation: { select: { id: true, name: true, visitOrder: true } },
        },
      },
    },
    // Orders an item's substituteFor entries the same way on every print.
    orderBy: OLDEST_FIRST,
  },
};

// GET /api/events/:eventId/pull-sheet
// An event without dates still gets its sheet: only the over-booking check needs a window.
router.get('/', async (req, res) => {
  const { eventId } = req.params;
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { ...GEAR_WINDOW_SELECT, requirements: { select: LINE_SELECT, orderBy: OLDEST_FIRST } },
  });
  if (!event) return res.status(HTTP_NOT_FOUND).json({ error: 'Event not found' });

  const lines = event.requirements;
  const window = gearWindow(event);
  const assetIds = [...new Set(lines.flatMap((line) => line.reservations.map((r) => r.asset.id)))];
  const [categories, overbooked] = await Promise.all([
    prisma.assetCategory.findMany({ select: { id: true, name: true, parentId: true } }),
    overbookedAssetIds(prisma, eventId, window, assetIds),
  ]);

  res.json({ ...planPullSheet({ lines, categories, overbooked }), hasGearWindow: window !== null });
});

export default router;
