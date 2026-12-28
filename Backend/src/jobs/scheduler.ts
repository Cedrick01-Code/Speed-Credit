import cron from 'node-cron'
import type { ScheduledTask } from 'node-cron'
import { config } from '../config.js'
import {
  runCompletionSweep,
  runDefaultJob,
  runOverdueJob,
  runReminderJob,
  runSuspensionJob,
  runAuditRetentionJob,
} from './maintenance.js'

type Task = { name: string; schedule: string; run: () => Promise<unknown> }

// Overdue/penalty math is day-based, so the whole set runs hourly: an installment
// that turns overdue at midnight is caught within the hour and reminders that fire
// on the 5-day lead stay same-day.
const tasks: Task[] = [
  { name: 'overdue-and-penalties', schedule: '0 * * * *', run: runOverdueJob },
  { name: 'completion-sweep', schedule: '5 * * * *', run: runCompletionSweep },
  { name: 'reminders', schedule: '10 * * * *', run: runReminderJob },
  { name: 'dormancy-suspension', schedule: '15 * * * *', run: runSuspensionJob },
  { name: 'default-escalation', schedule: '20 * * * *', run: runDefaultJob },
  { name: 'audit-retention', schedule: '30 2 * * *', run: runAuditRetentionJob },
]

let started: ScheduledTask[] = []

export function startScheduler(): void {
  if (started.length > 0) return
  for (const task of tasks) {
    started.push(
      cron.schedule(task.schedule, () => void runSafely(task), { timezone: 'UTC' }),
    )
  }
  console.log(`Job scheduler started (${tasks.length} jobs, ${config.env}).`)
}

export function stopScheduler(): void {
  for (const handle of started) handle.stop()
  started = []
}

async function runSafely(task: Task): Promise<void> {
  try {
    const result = await task.run()
    console.log(`[job:${task.name}]`, result)
  } catch (error) {
    console.error(`[job:${task.name}] failed`, error)
  }
}
