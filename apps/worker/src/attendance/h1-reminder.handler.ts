import type { Logger } from '@recap/config';
import type { ReminderStore } from '@recap/core';

/** Job harian: antrekan pengingat H-1 (idempoten di repository). */
export function h1ReminderHandler(deps: { reminders: ReminderStore; log: Logger }) {
  return async () => {
    const queued = await deps.reminders.runH1();
    deps.log.info({ queued }, 'pengingat H-1 dijadwalkan');
  };
}
