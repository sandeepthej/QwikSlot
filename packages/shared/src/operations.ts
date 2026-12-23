import { z } from 'zod';

export const BLOCK_KINDS = ['manual', 'maintenance'] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

export const QUEUE_STATES = ['waiting', 'called', 'in_service', 'completed', 'no_show'] as const;
export type QueueState = (typeof QUEUE_STATES)[number];

export const resourceBlockCreateSchema = z
  .object({
    resourceId: z.string().min(1),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    kind: z.enum(BLOCK_KINDS).default('manual'),
    reason: z.string().trim().min(2, 'Please provide a reason for blocking').max(200),
  })
  .refine((val) => Date.parse(val.startsAt) < Date.parse(val.endsAt), {
    message: 'Block start time must be earlier than end time',
    path: ['endsAt'],
  });

export const walkinCreateSchema = z.object({
  customerName: z.string().trim().min(1, 'Enter walk-in customer name').max(120),
  customerPhone: z.string().trim().max(20).optional().default(''),
  serviceIds: z.array(z.string().min(1)).min(1, 'Select at least one service'),
  preferredStaffId: z.string().min(1).default('any'),
  preferredResourceId: z.string().nullable().optional(),
  notes: z.string().trim().max(200).optional().default(''),
});

export const bookingExtendSchema = z.object({
  minutes: z.union([z.literal(5), z.literal(10), z.literal(15)]),
});

export type ResourceBlockCreateInput = z.infer<typeof resourceBlockCreateSchema>;
export type WalkinCreateInput = z.infer<typeof walkinCreateSchema>;
export type BookingExtendInput = z.infer<typeof bookingExtendSchema>;

