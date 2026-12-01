import { z } from 'zod';
import { financeSchema } from '../server/validation';
import type { FinanceData } from './finance';

export const FINTRACK_BACKUP_FORMAT = 'fintrack-web-backup' as const;
export const FINTRACK_BACKUP_VERSION = 1 as const;

export const financeBackupSchema = z.object({
  format: z.literal(FINTRACK_BACKUP_FORMAT),
  version: z.literal(FINTRACK_BACKUP_VERSION),
  exportedAt: z.string().datetime(),
  theme: z.enum(['light', 'dark']),
  data: financeSchema,
});

export type FinanceBackup = z.infer<typeof financeBackupSchema>;

export function createFinanceBackup(
  data: FinanceData,
  theme: 'light' | 'dark',
  exportedAt = new Date().toISOString(),
): FinanceBackup {
  return {
    format: FINTRACK_BACKUP_FORMAT,
    version: FINTRACK_BACKUP_VERSION,
    exportedAt,
    theme,
    data,
  };
}

export function parseFinanceBackup(input: unknown) {
  return financeBackupSchema.safeParse(input);
}
