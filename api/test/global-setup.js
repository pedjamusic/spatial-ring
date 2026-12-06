import bcrypt from 'bcrypt';
import prisma from '../src/lib/prisma.js';
import { resetTestDatabase } from '../scripts/test-db.mjs';

export default async function globalSetup() {
  resetTestDatabase();

  const email = 'tester@example.com';
  const pass = 'Pass123!';
  const hash = await bcrypt.hash(pass, 10);

  await prisma.user.upsert({
    where: { email },
    update: {},
    create: { name: 'Tester', email, passwordHash: hash },
  });

  await prisma.$disconnect();
}
