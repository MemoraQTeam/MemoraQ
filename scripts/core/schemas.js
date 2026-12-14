import { z } from '../../libs/zod.js';
import { DATE_KEY_RE, TIME_RE } from './dates.js';
import {
  DEFAULT_PRIORITY,
  DEFAULT_PROJECT_ICON,
  mapLegacyPriority,
  PRIORITIES,
  PROJECT_STATUSES,
  TAG_COLORS,
  TASK_STATUSES,
} from './model.js';

/** Input validation schemas (shared by the app and the API). */

/** One of PRIORITIES; old five-level values (none, low, medium, high) are still accepted and mapped. */
export const prioritySchema = z.preprocess(mapLegacyPriority, z.enum(PRIORITIES));

export const dateKeySchema = z.string().regex(DATE_KEY_RE, 'Invalid date, use YYYY-MM-DD');
export const timeSchema = z.string().regex(TIME_RE, 'Invalid time, use HH:mm');
export const idSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[^/]+$/, 'Invalid ID');

const pmDocSchema = z.object({ type: z.literal('doc'), content: z.array(z.any()) }).passthrough();

/** Markdown (string), a TipTap document, or `{ format, value }`. */
export const contentInputSchema = z.union([
  z.string().max(900_000),
  pmDocSchema,
  z.object({
    format: z.enum(['json', 'markdown', 'text']),
    value: z.union([z.string().max(900_000), pmDocSchema]),
  }),
]);

export const positionSchema = z.union([
  z.enum(['top', 'bottom']),
  z.number().int().min(0),
  z.object({ before: idSchema }).strict(),
  z.object({ after: idSchema }).strict(),
]);

const tagIdsSchema = z.array(idSchema).max(50);
/** Tags by name: matched case-insensitively and created when missing. */
const tagNamesSchema = z.array(z.string().trim().min(1).max(60)).max(50);

/* ───────────── Projects ───────────── */

export const projectCreateSchema = z.object({
  name: z.string().trim().min(1, 'A name is required').max(200),
  description: z.string().max(5000).default(''),
  icon: z.string().trim().min(1).max(16).default(DEFAULT_PROJECT_ICON),
  priority: prioritySchema.default(DEFAULT_PRIORITY),
  status: z.enum(PROJECT_STATUSES).default('active'),
  tagIds: tagIdsSchema.default([]),
  tagNames: tagNamesSchema.optional(),
  /** Initial page content. */
  content: contentInputSchema.optional(),
  position: positionSchema.optional(),
  /** Optional custom ID (idempotency). */
  id: idSchema.optional(),
});

export const projectUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().max(5000),
    icon: z.string().trim().min(1).max(16),
    priority: prioritySchema,
    status: z.enum(PROJECT_STATUSES),
    tagIds: tagIdsSchema,
    addTagIds: tagIdsSchema,
    removeTagIds: tagIdsSchema,
    tagNames: tagNamesSchema,
    order: z.number().finite(),
    position: positionSchema,
    content: contentInputSchema,
  })
  .partial()
  .strict();

/* ───────────── Tasks ───────────── */

export const scheduleInputSchema = z.union([
  dateKeySchema,
  z.object({
    date: dateKeySchema,
    time: timeSchema.nullish(),
    endTime: timeSchema.nullish(),
  }),
]);

export const taskCreateSchema = z.object({
  title: z.string().trim().min(1, 'A title is required').max(500),
  /** Rich description (Markdown, TipTap document or {format, value}). */
  description: contentInputSchema.optional(),
  projectId: idSchema.nullish(),
  status: z.enum(TASK_STATUSES).default('todo'),
  tagIds: tagIdsSchema.default([]),
  tagNames: tagNamesSchema.optional(),
  position: positionSchema.optional(),
  /** Schedules the task on one or more days when it is created. */
  schedule: z.union([scheduleInputSchema, z.array(scheduleInputSchema).max(366)]).optional(),
  id: idSchema.optional(),
});

export const taskUpdateSchema = z
  .object({
    title: z.string().trim().min(1).max(500),
    description: contentInputSchema,
    projectId: idSchema.nullable(),
    status: z.enum(TASK_STATUSES),
    tagIds: tagIdsSchema,
    addTagIds: tagIdsSchema,
    removeTagIds: tagIdsSchema,
    tagNames: tagNamesSchema,
    order: z.number().finite(),
    position: positionSchema,
  })
  .partial()
  .strict();

/* ───────────── Tags ───────────── */

export const tagCreateSchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.enum(TAG_COLORS).default('gray'),
  position: positionSchema.optional(),
  id: idSchema.optional(),
});

export const tagUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    color: z.enum(TAG_COLORS),
    order: z.number().finite(),
    position: positionSchema,
  })
  .partial()
  .strict();

/* ───────────── Agenda ───────────── */

export const agendaCreateSchema = z
  .object({
    date: dateKeySchema,
    time: timeSchema.nullish(),
    endTime: timeSchema.nullish(),
    /** Attach an existing task (project or standalone)… */
    taskId: idSchema.optional(),
    /** …or create a new standalone task on that day. */
    task: taskCreateSchema.omit({ schedule: true }).optional(),
    position: positionSchema.optional(),
  })
  .refine((v) => !!v.taskId !== !!v.task, { message: 'Provide exactly one of: taskId or task' });

export const agendaUpdateSchema = z
  .object({
    /** Move to another day (changes the item's ID). */
    date: dateKeySchema,
    time: timeSchema.nullable(),
    endTime: timeSchema.nullable(),
    order: z.number().finite(),
    position: positionSchema,
  })
  .partial()
  .strict();
