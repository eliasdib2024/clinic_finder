// prisma.js – one shared Prisma client for the whole app (PostgreSQL through the pg driver adapter)
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.ts';
import { config } from './env.js';

const adapter = new PrismaPg({ connectionString: config.databaseUrl });

export const prisma = new PrismaClient({ adapter });

// One rule keeps pg from warning "Calling client.query() when the client is already executing a query"
// (deprecated, an error in pg 9): a transaction holds ONE connection, which runs one query at a time.
//  • Read-only lists (a page + its total) are NOT wrapped in $transaction([...]): Promise.all runs them on
//    separate pooled connections. (In PostgreSQL's default READ COMMITTED level a batch transaction gives
//    each statement its own snapshot anyway, so the transaction added nothing.)
//  • A create/update never returns its related records with `include` (Prisma would load them in parallel
//    inside the write's own transaction): the row is written, then read with its relations.
//  • No Promise.all on `tx` inside an interactive transaction: await each query in turn.
