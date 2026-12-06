import express from 'express'
import prisma from '../lib/prisma.js'
import { paginateQuery, paginateResponse } from '../lib/pagination.js'
import { FieldError, optionalId, optionalText } from '../lib/fields.js'
import { createsCycle } from '../lib/categoryTree.js'

const router = express.Router()
const BAD_REQUEST = 400;

// GET /api/assetCategories
router.get('/', async (req, res) => {
  try {
    const { skip, take, page, limit, search } = paginateQuery(req);
    const where = search
      ? { name: { contains: search, mode: 'insensitive' } }
      : {};

    const [data, total] = await Promise.all([
      prisma.assetCategory.findMany({
        where,
        skip,
        take,
        orderBy: { name: 'asc' },
        include: {
          parent: { select: { id: true, name: true } },
          _count: {
            select: { assets: true }
          }
        }
      }),
      prisma.assetCategory.count({ where }),
    ]);
    res.json(paginateResponse(data, total, { page, limit }))
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch categories' })
  }
})

// GET /api/assetCategories/:id
router.get('/:id', async (req, res) => {
  try {
    const category = await prisma.assetCategory.findUnique({
      where: { id: req.params.id },
      include: {
        parent: { select: { id: true, name: true } },
        _count: {
          select: { assets: true }
        }
      }
    });
    if (!category) return res.status(404).json({ error: 'Category not found' });
    res.json(category)
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch category' })
  }
})

// POST /api/assetCategories
router.post('/', async (req, res) => {
  try {
    const { name } = req.body
    const notes = optionalText(req.body.notes, 'Notes')
    const parentId = optionalId(req.body.parentId, 'Parent')
    if (parentId && !(await prisma.assetCategory.findUnique({ where: { id: parentId }, select: { id: true } }))) {
      return res.status(BAD_REQUEST).json({ error: 'Parent category not found' })
    }
    const category = await prisma.assetCategory.create({
      data: { name, notes, parentId }
    })
    res.status(201).json(category)
  } catch (error) {
    if (error instanceof FieldError) return res.status(BAD_REQUEST).json({ error: error.message })
    res.status(400).json({ error: 'Failed to create category' })
  }
})

// PUT /api/assetCategories/:id
router.put('/:id', async (req, res) => {
  try {
    const { name } = req.body
    const notes = optionalText(req.body.notes, 'Notes')
    const parentId = optionalId(req.body.parentId, 'Parent')
    if (parentId) {
      const parentOf = async (id) => {
        const row = await prisma.assetCategory.findUnique({ where: { id }, select: { parentId: true } })
        return row ? row.parentId : null
      }
      if (await createsCycle(req.params.id, parentId, parentOf)) {
        return res.status(BAD_REQUEST).json({ error: "A category can't be inside itself" })
      }
      if (!(await prisma.assetCategory.findUnique({ where: { id: parentId }, select: { id: true } }))) {
        return res.status(BAD_REQUEST).json({ error: 'Parent category not found' })
      }
    }
    const category = await prisma.assetCategory.update({
      where: { id: req.params.id },
      data: { name, notes, parentId }
    })
    res.json(category)
  } catch (error) {
    if (error instanceof FieldError) return res.status(BAD_REQUEST).json({ error: error.message })
    res.status(400).json({ error: 'Failed to update category' })
  }
})

// DELETE /api/assetCategories/:id
router.delete('/:id', async (req, res) => {
  try {
    await prisma.assetCategory.delete({
      where: { id: req.params.id }
    })
    res.status(204).send()
  } catch (error) {
    res.status(400).json({ error: 'Failed to delete category' })
  }
})

export default router
