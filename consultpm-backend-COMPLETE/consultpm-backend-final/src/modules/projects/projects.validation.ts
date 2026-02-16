import { z } from 'zod';
import { ProjectStatus } from '@prisma/client';

/**
 * Validation schemas for project endpoints using Zod
 */

export const createProjectSchema = z.object({
  body: z.object({
    clientId: z
      .string()
      .uuid('Invalid client ID'),
    name: z
      .string()
      .min(1, 'Project name is required')
      .max(255, 'Project name must be less than 255 characters'),
    description: z
      .string()
      .max(5000, 'Description must be less than 5000 characters')
      .optional(),
    projectType: z
      .string()
      .max(100, 'Project type must be less than 100 characters')
      .optional(),
    startDate: z
      .string()
      .datetime('Invalid start date format')
      .transform(str => new Date(str))
      .optional(),
    targetEndDate: z
      .string()
      .datetime('Invalid target end date format')
      .transform(str => new Date(str))
      .optional(),
    ownerId: z
      .string()
      .uuid('Invalid owner ID')
      .optional(),
    metadata: z
      .record(z.any())
      .optional(),
  }),
});

export const updateProjectSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid project ID'),
  }),
  body: z.object({
    name: z
      .string()
      .min(1, 'Project name is required')
      .max(255, 'Project name must be less than 255 characters')
      .optional(),
    description: z
      .string()
      .max(5000, 'Description must be less than 5000 characters')
      .optional(),
    projectType: z
      .string()
      .max(100, 'Project type must be less than 100 characters')
      .optional(),
    status: z
      .nativeEnum(ProjectStatus, {
        errorMap: () => ({ message: 'Invalid project status' }),
      })
      .optional(),
    startDate: z
      .string()
      .datetime('Invalid start date format')
      .transform(str => new Date(str))
      .optional(),
    targetEndDate: z
      .string()
      .datetime('Invalid target end date format')
      .transform(str => new Date(str))
      .optional(),
    ownerId: z
      .string()
      .uuid('Invalid owner ID')
      .optional(),
    metadata: z
      .record(z.any())
      .optional(),
  }),
});

export const getProjectSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid project ID'),
  }),
});

export const deleteProjectSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid project ID'),
  }),
});

export const duplicateProjectSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid project ID'),
  }),
  body: z.object({
    name: z
      .string()
      .min(1, 'New project name is required')
      .max(255, 'Project name must be less than 255 characters'),
  }),
});

export const listProjectsSchema = z.object({
  query: z.object({
    clientId: z
      .string()
      .uuid('Invalid client ID')
      .optional(),
    status: z
      .nativeEnum(ProjectStatus)
      .optional(),
    healthStatus: z
      .enum(['green', 'yellow', 'red'])
      .optional(),
    ownerId: z
      .string()
      .uuid('Invalid owner ID')
      .optional(),
    search: z
      .string()
      .max(100, 'Search query must be less than 100 characters')
      .optional(),
    page: z
      .string()
      .regex(/^\d+$/, 'Page must be a number')
      .transform(Number)
      .optional(),
    perPage: z
      .string()
      .regex(/^\d+$/, 'Per page must be a number')
      .transform(Number)
      .refine(n => n >= 1 && n <= 100, 'Per page must be between 1 and 100')
      .optional(),
  }),
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>['body'];
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>['body'];
export type ListProjectsQuery = z.infer<typeof listProjectsSchema>['query'];
