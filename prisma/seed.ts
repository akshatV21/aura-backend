import 'dotenv/config'
import { PrismaPg } from '@prisma/adapter-pg'
import { hash } from 'bcrypt'
import { PrismaClient, Role } from '../generated/prisma/client'

const DEFAULT_GENRES = [
  { name: 'Pop', slug: 'pop' },
  { name: 'Hip-Hop', slug: 'hip-hop' },
  { name: 'Rock', slug: 'rock' },
  { name: 'Electronic', slug: 'electronic' },
  { name: 'Lo-Fi', slug: 'lo-fi' },
  { name: 'Jazz', slug: 'jazz' },
  { name: 'Classical', slug: 'classical' },
  { name: 'R&B', slug: 'r-and-b' },
  { name: 'Indie', slug: 'indie' },
  { name: 'Acoustic', slug: 'acoustic' },
  { name: 'Ambient', slug: 'ambient' },
  { name: 'Metal', slug: 'metal' },
]

async function main() {
  const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL
  if (!connectionString) {
    throw new Error('DIRECT_URL or DATABASE_URL is required to run seed.')
  }

  const adapter = new PrismaPg({ connectionString })
  const prisma = new PrismaClient({ adapter })

  try {
    for (const genre of DEFAULT_GENRES) {
      await prisma.genre.upsert({
        where: { slug: genre.slug },
        update: { name: genre.name },
        create: genre,
      })
    }
    console.log(`Seeded ${DEFAULT_GENRES.length} genres.`)

    const adminUsername = process.env.ADMIN_USERNAME?.trim()
    const adminPassword = process.env.ADMIN_PASSWORD

    if (adminUsername && adminPassword) {
      const existing = await prisma.user.findUnique({ where: { username: adminUsername } })
      if (!existing) {
        const hashedPassword = await hash(adminPassword, 12)
        await prisma.user.create({
          data: {
            username: adminUsername,
            password: hashedPassword,
            displayName: adminUsername,
            role: Role.admin,
          },
        })
        console.log(`Created initial admin user '${adminUsername}'.`)
      } else {
        console.log(`Admin user '${adminUsername}' already exists; skipping.`)
      }
    }
  } finally {
    await prisma.$disconnect()
  }
}

main().catch(error => {
  console.error('Seed failed:', error)
  process.exit(1)
})
