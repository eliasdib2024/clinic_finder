// server.js – the only file that listens on a port
//
// The API runs as one main process plus several worker processes (WEB_CONCURRENCY, default one per CPU
// core). Every worker shares port 3000, and the main process hands each new connection to a worker, so
// all cores do work. The main process also:
//  • keeps the rate-limit counts for all workers (middleware/rate-limit.js);
//  • starts a new worker when one stops unexpectedly, so one crash never takes the site down;
//  • on stop (systemd, deploy), lets every worker finish its requests first.
// Nothing else is kept in a worker's memory: sessions, users and data live in PostgreSQL, so any
// worker can answer any request.
import cluster from 'node:cluster';
import os from 'node:os';
import { ClusterMemoryStorePrimary } from '@express-rate-limit/cluster-memory-store';
import { config } from './config/env.js';
import { logger } from './loggers/logger.js';

const workerCount = config.capacity.workers ?? os.availableParallelism();

if (cluster.isPrimary && workerCount > 1) startPrimary();
else await startWorker();

function startPrimary() {
  new ClusterMemoryStorePrimary().init();
  logger.info(`ClinicFinder API (${config.nodeEnv}) starting ${workerCount} workers on port ${config.port}`);

  let stopping = false;
  const recentCrashes = [];
  for (let i = 0; i < workerCount; i += 1) cluster.fork();

  cluster.on('exit', (worker, code, signal) => {
    if (stopping) return;
    logger.error({ pid: worker.process.pid, code, signal }, 'worker stopped unexpectedly, starting a new one');
    // A worker that crashes again and again (bad settings, database gone) is not restarted in a tight
    // loop: after 5 crashes in a minute the whole service stops, and systemd restarts it 5 s later.
    const now = Date.now();
    recentCrashes.push(now);
    while (recentCrashes[0] < now - 60_000) recentCrashes.shift();
    if (recentCrashes.length > 5) {
      logger.fatal('workers keep crashing, stopping the service');
      process.exit(1);
    }
    setTimeout(() => cluster.fork(), 1000);
  });

  const shutdown = (signal) => {
    if (stopping) return;
    stopping = true;
    logger.info(`${signal} received, stopping workers`);
    for (const worker of Object.values(cluster.workers)) worker?.process.kill('SIGTERM');
    const check = setInterval(() => {
      if (Object.keys(cluster.workers).length === 0) { clearInterval(check); process.exit(0); }
    }, 200);
    setTimeout(() => process.exit(1), 15_000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

async function startWorker() {
  // Each rate limiter talks to the main process through its own message listener (14 of them)
  cluster.worker?.setMaxListeners(30);
  const { app } = await import('./app.js');
  const { prisma } = await import('./config/prisma.js');

  const server = app.listen(config.port, () => {
    if (cluster.isWorker) logger.info(`worker ${process.pid} ready`);
    else logger.info(`ClinicFinder API (${config.nodeEnv}) listening on http://localhost:${config.port}`);
  });

  // Connections and slow clients:
  //  keepAliveTimeout above CloudFront's own keep-alive (5 s by default, up to 60 s), so the server never
  //    closes a connection CloudFront is about to reuse (that would give visitors random 502 errors);
  //  requestTimeout: a request that takes longer than 30 s in total is cut off, so slow or stuck clients
  //    cannot hold connections forever.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 30_000;

  // Stop cleanly (Ctrl+C locally, systemd, deploy): finish requests, close the database pool
  let stopping = false;
  async function shutdown(signal) {
    if (stopping) return;
    stopping = true;
    if (!cluster.isWorker) logger.info(`${signal} received, shutting down`);
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
    server.closeIdleConnections?.();
    setTimeout(() => process.exit(1), 10_000).unref();
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  process.on('unhandledRejection', (err) => {
    logger.fatal({ err }, 'unhandled promise rejection');
    process.exit(1);   // the main process starts a fresh worker
  });
}
