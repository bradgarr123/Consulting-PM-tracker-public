import { z } from 'zod';
import { TaskStatus, TaskPriority, ConditionType } from '@prisma/client';

export const createTaskSchema = z.object({
  body: z.object({
    projectId: z.string().uuid(),
    parentTaskId: z.string().uuid().optional(),
    title: z.string().min(1).max(255),
    description: z.string().max(5000).optional(),
    priority: z.nativeEnum(TaskPriority).optional(),
    deadlineDate: z.string().datetime().transform(str => new Date(str)).optional(),
    deadlineType: z.enum(['hard', 'internal']).optional(),
    internalDeadlineDate: z.string().datetime().transform(str => new Date(str)).optional(),
    assignedTo: z.string().uuid().optional(),
    conditionType: z.nativeEnum(ConditionType).optional(),
    activationTrigger: z.any().optional(),
    requiresDocumentApproval: z.boolean().optional(),
    linkedDocumentIds: z.array(z.string().uuid()).optional(),
    estimatedHours: z.number().positive().optional(),
    position: z.number().int().optional(),
    metadata: z.record(z.any()).optional(),
  }),
});

export const updateTaskSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    title: z.string().min(1).max(255).optional(),
    description: z.string().max(5000).optional(),
    status: z.nativeEnum(TaskStatus).optional(),
    priority: z.nativeEnum(TaskPriority).optional(),
    deadlineDate: z.string().datetime().transform(str => new Date(str)).optional(),
    assignedTo: z.string().uuid().optional(),
    estimatedHours: z.number().positive().optional(),
    actualHours: z.number().positive().optional(),
  }),
});

export const selectOutcomeSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    outcomeValue: z.string().min(1).max(50),
    notes: z.string().max(1000).optional(),
  }),
});
