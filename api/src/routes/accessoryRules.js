import express from 'express';
import prisma from '../lib/prisma.js';
import { requiredQuantity } from '../lib/coverage.js';
import { optionalBoolean, parseOrReject, requiredText } from '../lib/fields.js';
import { paginateQuery, paginateResponse } from '../lib/pagination.js';

const router = express.Router();

const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

const PRISMA_UNIQUE_VIOLATION = 'P2002';
const PRISMA_FOREIGN_KEY_VIOLATION = 'P2003';
const PRISMA_RECORD_NOT_FOUND = 'P2025';

const RULE_NOT_FOUND = 'Accessory rule not found';
const PAIR_TAKEN = 'This item already has a rule for that accessory';
const UNKNOWN_ASSET = 'Item or accessory not found';
const SAME_ASSET = 'An item cannot be its own accessory';

const RULE_INCLUDE = {
  asset: { select: { id: true, name: true } },
  accessory: { select: { id: true, name: true } },
};
// id last, so rows with equal names keep their place across pages.
const BY_NAMES = [{ asset: { name: 'asc' } }, { accessory: { name: 'asc' } }, { id: 'asc' }];

// Picks the known fields only: the generic form sends the whole record back.
// An omitted field keeps the stored value on an update; a new rule needs all but oncePerEvent.
function parseRuleBody(body, { creating }) {
  const input = body ?? {};
  const parse = (value, parser, label) => (!creating && value === undefined ? undefined : parser(value, label));
  return {
    assetId: parse(input.assetId, requiredText, 'Item'),
    accessoryId: parse(input.accessoryId, requiredText, 'Accessory'),
    quantity: parse(input.quantity, requiredQuantity),
    oncePerEvent: optionalBoolean(input.oncePerEvent, 'Once per event'),
  };
}

// Answers the write errors a client can cause; anything else is a bug and is rethrown.
function rejectWriteError(res, error) {
  if (error.code === PRISMA_UNIQUE_VIOLATION) return res.status(HTTP_CONFLICT).json({ error: PAIR_TAKEN });
  if (error.code === PRISMA_FOREIGN_KEY_VIOLATION) return res.status(HTTP_BAD_REQUEST).json({ error: UNKNOWN_ASSET });
  if (error.code === PRISMA_RECORD_NOT_FOUND) return res.status(HTTP_NOT_FOUND).json({ error: RULE_NOT_FOUND });
  throw error;
}

// GET /api/accessoryRules
router.get('/', async (req, res) => {
  const { skip, take, page, limit, search } = paginateQuery(req);
  const nameMatches = { name: { contains: search, mode: 'insensitive' } };
  const where = search ? { OR: [{ asset: nameMatches }, { accessory: nameMatches }] } : {};

  const [data, total] = await Promise.all([
    prisma.accessoryRule.findMany({ where, skip, take, orderBy: BY_NAMES, include: RULE_INCLUDE }),
    prisma.accessoryRule.count({ where }),
  ]);
  res.json(paginateResponse(data, total, { page, limit }));
});

// GET /api/accessoryRules/:id
router.get('/:id', async (req, res) => {
  const rule = await prisma.accessoryRule.findUnique({ where: { id: req.params.id }, include: RULE_INCLUDE });
  if (!rule) return res.status(HTTP_NOT_FOUND).json({ error: RULE_NOT_FOUND });
  res.json(rule);
});

// POST /api/accessoryRules
router.post('/', async (req, res) => {
  const data = parseOrReject(res, () => parseRuleBody(req.body, { creating: true }));
  if (!data) return;
  if (data.assetId === data.accessoryId) return res.status(HTTP_BAD_REQUEST).json({ error: SAME_ASSET });

  try {
    res.status(HTTP_CREATED).json(await prisma.accessoryRule.create({ data, include: RULE_INCLUDE }));
  } catch (error) {
    rejectWriteError(res, error);
  }
});

// PUT /api/accessoryRules/:id
router.put('/:id', async (req, res) => {
  const changes = parseOrReject(res, () => parseRuleBody(req.body, { creating: false }));
  if (!changes) return;
  const where = { id: req.params.id };

  const stored = await prisma.accessoryRule.findUnique({ where, select: { assetId: true, accessoryId: true } });
  if (!stored) return res.status(HTTP_NOT_FOUND).json({ error: RULE_NOT_FOUND });
  const assetId = changes.assetId ?? stored.assetId;
  const accessoryId = changes.accessoryId ?? stored.accessoryId;
  if (assetId === accessoryId) return res.status(HTTP_BAD_REQUEST).json({ error: SAME_ASSET });

  try {
    // Both ids are written, so the pair checked above is the pair stored even if another edit lands in between.
    const data = { ...changes, assetId, accessoryId };
    res.json(await prisma.accessoryRule.update({ where, data, include: RULE_INCLUDE }));
  } catch (error) {
    rejectWriteError(res, error);
  }
});

// DELETE /api/accessoryRules/:id
router.delete('/:id', async (req, res) => {
  try {
    await prisma.accessoryRule.delete({ where: { id: req.params.id } });
    res.status(HTTP_NO_CONTENT).send();
  } catch (error) {
    rejectWriteError(res, error);
  }
});

export default router;
