import { createApp } from './app.js'
import { prisma } from './prisma.js'
import { config, assertProductionSecrets } from './config.js'
import { startScheduler, stopScheduler } from './jobs/scheduler.js'

assertProductionSecrets()

const app = createApp()

const server = app.listen(config.port, async () => {
  await prisma.$connect()
  console.log(`Speed Credit API listening on :${config.port} (${config.env})`)
  if (config.jobs.enabled) startScheduler()
})

async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}, shutting down.`)
  stopScheduler()
  server.close()
  await prisma.$disconnect()
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
