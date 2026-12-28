import express from 'express';
import prisma from '../lib/prisma.js';
import { optionalText, parseOrReject, requiredText } from '../lib/fields.js';
import { paginateQuery, paginateResponse } from '../lib/pagination.js';

const router = express.Router();

const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

const PRISMA_UNIQUE_VIOLATION = 'P2002';
const PRISMA_RECORD_NOT_FOUND = 'P2025';

const KIT_NOT_FOUND = 'Kit not found';
const NAME_TAKEN = 'A kit with this name already exists';

// An omitted name keeps the stored one on an update; a new kit needs one.
function parseKitBody(body, { creating }) {
  const input = body ?? {};
  const name = !creating && input.name === undefined ? undefined : requiredText(input.name, 'Name');
  return { name, notes: optionalText(input.notes, 'Notes') };
}

// Answers the two write errors a client can cause; anything else is a bug and is rethrown.
function rejectWriteError(res, error) {
  if (error.code === PRISMA_UNIQUE_VIOLATION) return res.status(HTTP_CONFLICT).json({ error: NAME_TAKEN });
  if (error.code === PRISMA_RECORD_NOT_FOUND) return res.status(HTTP_NOT_FOUND).json({ error: KIT_NOT_FOUND });
  throw error;
}

// GET /api/kits
router.get('/', async (req, res) => {
  const { skip, take, page, limit, search } = paginateQuery(req);
  const where = search ? { name: { contains: search, mode: 'insensitive' } } : {};

  const [data, total] = await Promise.all([
    prisma.kit.findMany({ where, skip, take, orderBy: { name: 'asc' } }),
    prisma.kit.count({ where }),
  ]);
  res.json(paginateResponse(data, total, { page, limit }));
});

// GET /api/kits/:id
router.get('/:id', async (req, res) => {
  const kit = await prisma.kit.findUnique({ where: { id: req.params.id } });
  if (!kit) return res.status(HTTP_NOT_FOUND).json({ error: KIT_NOT_FOUND });
  res.json(kit);
});

// POST /api/kits
router.post('/', async (req, res) => {
  const data = parseOrReject(res, () => parseKitBody(req.body, { creating: true }));
  if (!data) return;

  try {
    res.status(HTTP_CREATED).json(await prisma.kit.create({ data }));
  } catch (error) {
    rejectWriteError(res, error);
  }
});

// PUT /api/kits/:id
router.put('/:id', async (req, res) => {
  const data = parseOrReject(res, () => parseKitBody(req.body, { creating: false }));
  if (!data) return;

  try {
    res.json(await prisma.kit.update({ where: { id: req.params.id }, data }));
  } catch (error) {
    rejectWriteError(res, error);
  }
});

// DELETE /api/kits/:id
router.delete('/:id', async (req, res) => {
  try {
    // Its lines go with it (schema cascade).
    await prisma.kit.delete({ where: { id: req.params.id } });
    res.status(HTTP_NO_CONTENT).send();
  } catch (error) {
    rejectWriteError(res, error);
  }
});

export default router;
