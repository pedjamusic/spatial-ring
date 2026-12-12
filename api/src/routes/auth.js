import express from 'express'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import prisma from '../lib/prisma.js'
import { authenticateToken } from '../middleware/auth.js'

if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET environment variable is required')
}

const JWT_SECRET = process.env.JWT_SECRET
const router = express.Router()

// Pre-computed dummy hash for timing attack prevention
const DUMMY_HASH = bcrypt.hashSync('dummy', 12)

function validateAuthInput(email, password) {
  if (!email || typeof email !== 'string' || email.length > 255) {
    return 'Invalid input'
  }
  if (!password || typeof password !== 'string' || password.length < 4 || password.length > 128) {
    return 'Invalid input'
  }
  return null
}

// People type their email with stray spaces and capitals. New emails are stored trimmed
// and lowercased; lookups ignore case because older rows may still hold capitals.
function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : email
}

function findUserByEmail(email) {
  return prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } })
}

// New accounts only: login keeps the old 4-character floor so existing short passwords still work.
const MIN_NEW_PASSWORD_LENGTH = 8
const MAX_NAME_LENGTH = 255

function validateNewAccount(name, password) {
  if (typeof name !== 'string' || !name.trim() || name.length > MAX_NAME_LENGTH) {
    return 'Invalid name'
  }
  if (password.length < MIN_NEW_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_NEW_PASSWORD_LENGTH} characters`
  }
  return null
}

// Only a logged-in user can add an account: every account has full access, so open
// registration let anyone in (audit 4.1). The first user of an empty database comes
// from the planned setup wizard (TODO.md "First-run setup wizard").
router.post('/register', authenticateToken, async (req, res) => {
  try {
    const { name, password } = req.body
    const email = normalizeEmail(req.body.email)

    const validationError = validateAuthInput(email, password) || validateNewAccount(name, password)
    if (validationError) {
      return res.status(400).json({ error: validationError })
    }

    const existingUser = await findUserByEmail(email)
    if (existingUser) {
      return res.status(400).json({ error: 'Registration failed' })
    }

    const saltRounds = parseInt(process.env.BCRYPT_COST || '12')
    const passwordHash = await bcrypt.hash(password, saltRounds)
    const user = await prisma.user.create({
      data: { name: name.trim(), email, passwordHash }
    })

    res.status(201).json({
      id: user.id,
      name: user.name,
      email: user.email
    })
  } catch (error) {
    console.error('Registration error:', error.message)
    res.status(400).json({ error: 'Registration failed' })
  }
})

router.post('/login', async (req, res) => {
  try {
    const { password } = req.body
    const email = normalizeEmail(req.body.email)

    const validationError = validateAuthInput(email, password)
    if (validationError) {
      return res.status(400).json({ error: validationError })
    }

    const user = await findUserByEmail(email)

    if (!user) {
      // Run dummy bcrypt compare to prevent timing attacks
      await bcrypt.compare(password, DUMMY_HASH)
      return res.status(401).json({ error: 'Invalid credentials' })
    }

    const valid = await bcrypt.compare(password, user.passwordHash)
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials' })
    }

    const token = jwt.sign(
      { userId: user.id, email: user.email },
      JWT_SECRET,
      { expiresIn: '60m' }
    )

    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email
      },
      token
    })
  } catch (error) {
    console.error('Login error:', error.message)
    res.status(500).json({ error: 'Login failed' })
  }
})

router.post('/logout', async (req, res) => {
  res.json({ message: 'Logged out successfully' })
})

export default router
