import express from 'express';
import prisma from '../lib/prisma.js';
import { parseOrReject } from '../lib/fields.js';
import { missingTargetError, parseLineChanges, parseNewLine } from '../lib/lineBody.js';
import { LINE_FIELDS_SELECT, OLDEST_FIRST } from '../lib/selects.js';

// Mounted at /kits/:kitId/lines, so the kit id arrives in req.params.
const router = express.Router({ mergeParams: true });

const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;

const PRISMA_FOREIGN_KEY_VIOLATION = 'P2003';
const PRISMA_RECORD_NOT_FOUND = 'P2025';

const KIT_NOT_FOUND = 'Kit not found';
const LINE_NOT_FOUND = 'Line not found';
const DELETED_MEANWHILE = 'The kit or the item was just deleted';

const LINE_SELECT = { ...LINE_FIELDS_SELECT, kitId: true };

function findKit(kitId) {
  return prisma.kit.findUnique({ where: { id: kitId }, select: { id: true } });
}

// GET /api/kits/:kitId/lines
router.get('/', async (req, res) => {
  const { kitId } = req.params;
  if (!(await findKit(kitId))) return res.status(HTTP_NOT_FOUND).json({ error: KIT_NOT_FOUND });

  const data = await prisma.kitLine.findMany({ where: { kitId }, select: LINE_SELECT, orderBy: OLDEST_FIRST });
  res.json({ data });
});

// POST /api/kits/:kitId/lines
router.post('/', async (req, res) => {
  const { kitId } = req.params;
  if (!(await findKit(kitId))) return res.status(HTTP_NOT_FOUND).json({ error: KIT_NOT_FOUND });

  const parsed = parseOrReject(res, () => parseNewLine(req.body));
  if (!parsed) return;
  const targetError = await missingTargetError(parsed);
  if (targetError) return res.status(HTTP_BAD_REQUEST).json({ error: targetError });

  try {
    const line = await prisma.kitLine.create({ data: { kitId, ...parsed }, select: LINE_SELECT });
    res.status(HTTP_CREATED).json(line);
  } catch (error) {
    // Someone can delete the kit or the item between the checks above and this insert.
    if (error.code !== PRISMA_FOREIGN_KEY_VIOLATION) throw error;
    res.status(HTTP_NOT_FOUND).json({ error: DELETED_MEANWHILE });
  }
});

// PUT /api/kits/:kitId/lines/:id
router.put('/:id', async (req, res) => {
  const { kitId, id } = req.params;
  const data = parseOrReject(res, () => parseLineChanges(req.body));
  if (!data) return;

  try {
    // kitId in the filter, so a line can't be reached through another kit.
    res.json(await prisma.kitLine.update({ where: { id, kitId }, data, select: LINE_SELECT }));
  } catch (error) {
    if (error.code !== PRISMA_RECORD_NOT_FOUND) throw error;
    res.status(HTTP_NOT_FOUND).json({ error: LINE_NOT_FOUND });
  }
});

// DELETE /api/kits/:kitId/lines/:id
router.delete('/:id', async (req, res) => {
  const { kitId, id } = req.params;
  // deleteMany so the kit scope and the delete are one statement.
  const { count } = await prisma.kitLine.deleteMany({ where: { id, kitId } });
  if (count === 0) return res.status(HTTP_NOT_FOUND).json({ error: LINE_NOT_FOUND });
  res.status(HTTP_NO_CONTENT).send();
});

export default router;
