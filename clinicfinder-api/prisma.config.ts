import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node prisma/seed.js",
  },
  // The Prisma CLI (migrate, studio) has its own SSL options: on AWS RDS it is given MIGRATE_DATABASE_URL
  // (…?sslmode=require&sslcert=<CA bundle>&sslaccept=strict), while the API itself uses DATABASE_URL
  // (…?sslmode=verify-full&sslrootcert=<CA bundle>). Locally both are the same: leave MIGRATE_DATABASE_URL unset.
  datasource: { url: process.env.MIGRATE_DATABASE_URL || env("DATABASE_URL") },
});
