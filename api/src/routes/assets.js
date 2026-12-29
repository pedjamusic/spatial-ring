import express from 'express';
import prisma from '../lib/prisma.js';
import { uploadAssetPhoto, deletePhotoFile } from '../middleware/upload.js';
import { paginateQuery, paginateResponse } from '../lib/pagination.js';
import { freeQuantities } from '../lib/availability.js';

const router = express.Router();

// "Free right now", counted from reservations: movements are history until milestone 3, so they
// no longer feed availability. The window is this instant; with the half-open overlaps() rule it
// matches events whose gear window contains now.
async function addAvailability(assets) {
  const now = new Date();
  const free = await freeQuantities(prisma, assets.map((asset) => asset.id), { start: now, end: now });

  return assets.map((asset) => ({ ...asset, availableQuantity: free.get(asset.id) }));
}

// GET /api/assets
router.get('/', async (req, res) => {
  try {
    const { skip, take, page, limit, search } = paginateQuery(req);
    const where = search
      ? { OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { make: { contains: search, mode: 'insensitive' } },
          { model: { contains: search, mode: 'insensitive' } },
          { assetTag: { contains: search, mode: 'insensitive' } },
          { serial: { contains: search, mode: 'insensitive' } },
        ] }
      : {};

    const [rawData, total] = await Promise.all([
      prisma.asset.findMany({
        where,
        skip,
        take,
        include: { restingLocation: true, category: true },
        // id breaks ties: assets can share a name, and an unstable order could skip one between pages.
        orderBy: [{ name: 'asc' }, { id: 'asc' }]
      }),
      prisma.asset.count({ where }),
    ]);
    const data = await addAvailability(rawData);
    res.json(paginateResponse(data, total, { page, limit }))
  } catch (error) {
    console.error('Failed to fetch assets:', error.message);
    res.status(500).json({ error: 'Failed to fetch assets' })
  }
});

// GET /api/assets/:id
router.get('/:id', async (req, res) => {
  try {
    const asset = await prisma.asset.findUnique({
      where: { id: req.params.id },
      include: { restingLocation: true, category: true }
    });
    if (!asset) return res.status(404).json({ error: 'Asset not found' });
    const [assetWithAvailability] = await addAvailability([asset]);
    res.json(assetWithAvailability)
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch asset' })
  }
});

// POST /api/assets/:id/photo
router.post('/:id/photo', uploadAssetPhoto, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No photo file provided' });
    }

    const assetId = req.params.id;
    const currentAsset = await prisma.asset.findUnique({
      where: { id: assetId },
      select: { photoUrl: true }
    });

    const updatedAsset = await prisma.asset.update({
      where: { id: assetId },
      data: { photoUrl: req.file.filename }
    });

    // Only after the update: if it fails, the row still names the old file.
    if (currentAsset?.photoUrl) {
      deletePhotoFile(currentAsset.photoUrl);
    }

    res.json({
      success: true,
      filename: req.file.filename,
      asset: updatedAsset
    });
  } catch (error) {
    console.error('Photo upload failed:', error.message);
    if (req.file?.filename) {
      deletePhotoFile(req.file.filename);
    }
    res.status(400).json({ error: 'Failed to upload photo' });
  }
});

// DELETE /api/assets/:id/photo
router.delete('/:id/photo', async (req, res) => {
  try {
    const assetId = req.params.id;
    const currentAsset = await prisma.asset.findUnique({
      where: { id: assetId },
      select: { photoUrl: true }
    });
    if (!currentAsset?.photoUrl) {
      return res.status(404).json({ error: 'No photo to delete' });
    }

    const updatedAsset = await prisma.asset.update({
      where: { id: assetId },
      data: { photoUrl: null }
    });
    // Only after the update: if it fails, the row still names the old file.
    deletePhotoFile(currentAsset.photoUrl);
    res.json({ success: true, asset: updatedAsset });
  } catch (error) {
    console.error('Photo deletion failed:', error.message);
    res.status(400).json({ error: 'Failed to delete photo' });
  }
});

// POST /api/assets
router.post('/', async (req, res) => {
  try {
    const { name, make, model, dimensions, assetTag, serial, quantity, shelf, status, notes, categoryId, restingLocationId } = req.body
    const asset = await prisma.asset.create({
       data: {
        name, make, model, dimensions, assetTag, serial,
        quantity: parseInt(quantity) || 1,
        shelf, status, notes, categoryId, restingLocationId,
        photoUrl: null
      }
    });
    res.status(201).json(asset)
  } catch (error) {
    console.error('Failed to create asset:', error.message);
    res.status(400).json({ error: 'Failed to create asset' })
  }
});

// PUT /api/assets/:id
router.put('/:id', async (req, res) => {
  try {
    const assetId = req.params.id;
    const { name, make, model, dimensions, assetTag, serial, quantity, shelf, status, notes, categoryId, restingLocationId } = req.body
    const asset = await prisma.asset.update({
      where: { id: assetId },
      data: {
        name, make, model, dimensions, assetTag, serial,
        quantity: parseInt(quantity) || 1,
        shelf, status, notes, categoryId, restingLocationId
      }
    });
    res.json(asset)
  } catch (error) {
    console.error('Failed to update asset:', error.message);
    res.status(400).json({ error: 'Failed to update asset' })
  }
});

// DELETE /api/assets/:id
router.delete('/:id', async (req, res) => {
  try {
    // Delete the row first: the database refuses when movements, requirements, reservations,
    // kit lines or accessory rules naming it as the accessory exist, and the photo must survive that refusal.
    const deletedAsset = await prisma.asset.delete({
      where: { id: req.params.id }
    })
    deletePhotoFile(deletedAsset.photoUrl);
    res.status(204).send()
  } catch (error) {
    console.error('Failed to delete asset:', error.message);
    res.status(400).json({ error: 'Failed to delete asset' })
  }
})

export default router;
