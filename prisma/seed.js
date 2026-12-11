const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const bcrypt = require("bcryptjs");

// Local development only. These credentials are public (they are in this repository), so
// they are never used when NODE_ENV is "production".
const DEV_DEFAULT_ADMIN_EMAIL = "admin@admin.com";
const DEV_DEFAULT_ADMIN_PASSWORD = "password";
const MIN_PRODUCTION_ADMIN_PASSWORD_LENGTH = 12;

function getSeedAdminCredentials() {
  const email = (process.env.SEED_ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD || "";
  const isProduction = process.env.NODE_ENV === "production";

  if (email || password) {
    if (!email || !password) {
      throw new Error("Set both SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD, or neither.");
    }

    if (isProduction && password.length < MIN_PRODUCTION_ADMIN_PASSWORD_LENGTH) {
      throw new Error(
        `SEED_ADMIN_PASSWORD must be at least ${MIN_PRODUCTION_ADMIN_PASSWORD_LENGTH} characters in production.`,
      );
    }

    return { email, password };
  }

  if (isProduction) {
    return null;
  }

  console.warn(
    `Seeding the local development admin (${DEV_DEFAULT_ADMIN_EMAIL} / ${DEV_DEFAULT_ADMIN_PASSWORD}). ` +
      "Never run the seed against a production database without SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD.",
  );
  return { email: DEV_DEFAULT_ADMIN_EMAIL, password: DEV_DEFAULT_ADMIN_PASSWORD };
}

// Creates the admin user if it does not exist. An existing user's password is never
// changed, so re-running the seed (e.g. RUN_PRISMA_SEED=true on every container start)
// cannot reset a password that was changed after the first seed.
async function seedAdminUser() {
  const credentials = getSeedAdminCredentials();

  if (!credentials) {
    console.warn(
      "Skipping the admin user: set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to create one in production.",
    );
    return;
  }

  const existing = await prisma.user.findUnique({
    where: { email: credentials.email },
    select: { id: true, role: true },
  });

  if (existing) {
    if (existing.role !== "admin") {
      await prisma.user.update({
        where: { id: existing.id },
        data: { role: "admin" },
      });
    }
    console.log(`Admin user ${credentials.email} already exists; its password was left unchanged.`);
    return;
  }

  await prisma.user.create({
    data: {
      name: "Admin",
      email: credentials.email,
      password: await bcrypt.hash(credentials.password, 12),
      role: "admin",
    },
  });
  console.log(`Created admin user ${credentials.email}.`);
}

async function main() {
  const categories = [
    {
      id: 1,
      title: "Atari",
      slug: "atari",
      image: "atari.jpg",
      core: "atari2600",
    },
    {
      id: 2,
      title: "MAME 2003",
      slug: "mame-2003",
      image: "mame.jpg",
      core: "mame2003",
    },
    {
      id: 3,
      title: "SNES",
      slug: "snes",
      image: "super-nintendo.jpg",
      core: "snes",
    },
    {
      id: 4,
      title: "Nintendo 64",
      slug: "nintendo-64",
      image: "n64.jpg",
      core: "n64",
    },
    {
      id: 5,
      title: "PlayStation",
      slug: "playstation",
      image: "playstation.jpg",
      core: "psx",
    },
    {
      id: 6,
      title: "Sega Mega Drive",
      slug: "sega-mega-drive",
      image: "sega.jpg",
      core: "segaMD",
    },
    {
      id: 7,
      title: "Nintendo (NES)",
      slug: "nes",
      image: "placeholder.jpg",
      core: "nes",
    },
    {
      id: 8,
      title: "Game Boy",
      slug: "gameboy",
      image: "placeholder.jpg",
      core: "gb",
    },
    {
      id: 9,
      title: "Game Boy Color",
      slug: "gameboy-color",
      image: "placeholder.jpg",
      core: "gb",
    },
    {
      id: 10,
      title: "Game Boy Advance",
      slug: "gameboy-advance",
      image: "placeholder.jpg",
      core: "gba",
    },
    {
      id: 11,
      title: "Nintendo DS",
      slug: "nintendo-ds",
      image: "placeholder.jpg",
      core: "desmume",
    },
    {
      id: 12,
      title: "PlayStation Portable (PSP)",
      slug: "psp",
      image: "placeholder.jpg",
      core: "psp",
    },
    {
      id: 13,
      title: "Sega Saturn",
      slug: "sega-saturn",
      image: "placeholder.jpg",
      core: "segaSaturn",
    },
    {
      id: 14,
      title: "SNK Neo Geo",
      slug: "neo-geo",
      image: "placeholder.jpg",
      core: "arcade",
    },
  ];

  const games = [];

  for (const category of categories) {
    const existingCategory = await prisma.category.findFirst({
      where: {
        slug: category.slug,
      },
    });

    if (existingCategory) {
      await prisma.category.update({
        where: {
          id: existingCategory.id,
        },
        data: {
          title: category.title,
          image: category.image,
          core: category.core,
          slug: category.slug,
        },
      });
      continue;
    }

    await prisma.category.create({
      data: {
        title: category.title,
        image: category.image,
        core: category.core,
        slug: category.slug,
      },
    });
  }

  for (const game of games) {
    await prisma.game.upsert({
      where: {
        id: game.id,
      },
      update: {
        title: game.title,
        slug: game.slug,
        image: game.image,
        description: game.description,
        game_url: game.game_url,
        published: game.published,
        categories: {
          set: game.categories.map((categoryId) => ({ id: categoryId })),
        },
      },
      create: {
        id: game.id,
        title: game.title,
        slug: game.slug,
        image: game.image,
        description: game.description,
        game_url: game.game_url,
        published: game.published,
        categories: {
          connect: game.categories.map((categoryId) => ({ id: categoryId })),
        },
      },
    });
  }


  await seedAdminUser();

  // Re-sync SERIAL sequences in case we inserted explicit IDs above.
  // Without this, Postgres may reuse an existing ID and fail with:
  // "Unique constraint failed on the fields: (`id`)".
  await prisma.$executeRaw`
    SELECT setval(
      pg_get_serial_sequence('"Game"', 'id'),
      COALESCE((SELECT MAX(id) FROM "Game"), 0) + 1,
      false
    );
  `;
  await prisma.$executeRaw`
    SELECT setval(
      pg_get_serial_sequence('"Category"', 'id'),
      COALESCE((SELECT MAX(id) FROM "Category"), 0) + 1,
      false
    );
  `;
  await prisma.$executeRaw`
    SELECT setval(
      pg_get_serial_sequence('"User"', 'id'),
      COALESCE((SELECT MAX(id) FROM "User"), 0) + 1,
      false
    );
  `;
}

main()
  .then(async () => {
    await prisma.$disconnect()
  })
  .catch(async (e) => {
    console.error(e)
    await prisma.$disconnect()
    process.exit(1)
  })