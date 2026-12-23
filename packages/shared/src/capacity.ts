import { z } from 'zod';

export const CAPACITY_MODES = ['fixed', 'auto_release'] as const;
export type CapacityMode = (typeof CAPACITY_MODES)[number];

export const QUICK_CAPACITY_DURATIONS = ['1h', '2h', '4h', 'rest_of_day'] as const;
export type QuickCapacityDuration = (typeof QUICK_CAPACITY_DURATIONS)[number];

export const capacityRuleCreateSchema = z.object({
  resourceTypeId: z.string().min(1),
  weekday: z.number().int().min(0).max(6).nullable().default(null),
  startsAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().default(null),
  endsAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().default(null),
  protectedUnits: z.number().int().min(0).max(50),
  releaseAfterMinutes: z.number().int().min(0).max(240).default(15),
  minNoticeForReleaseMinutes: z.number().int().min(0).max(240).default(30),
  mode: z.enum(CAPACITY_MODES).default('auto_release'),
});

export const quickCapacitySchema = z.object({
  resourceTypeId: z.string().min(1),
  onlineCapacity: z.number().int().min(0).max(50),
  duration: z.enum(QUICK_CAPACITY_DURATIONS).default('2h'),
  mode: z.enum(CAPACITY_MODES).default('auto_release'),
});

export type CapacityRuleCreateInput = z.infer<typeof capacityRuleCreateSchema>;
export type QuickCapacityInput = z.infer<typeof quickCapacitySchema>;

