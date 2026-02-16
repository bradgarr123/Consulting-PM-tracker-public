import { Router } from 'express';
import { projectsController } from './projects.controller';
import { validate } from '../../middleware/validation';
import {
  createProjectSchema,
  updateProjectSchema,
  getProjectSchema,
  deleteProjectSchema,
  duplicateProjectSchema,
  listProjectsSchema,
} from './projects.validation';
import { requireAuth, requireRole } from '../../middleware/auth';
import { asyncHandler } from '../../middleware/errorHandler';

const router = Router();

/**
 * Projects Routes
 * Base path: /api/v1/projects
 * 
 * All routes require authentication
 */

// Apply authentication to all routes
router.use(requireAuth);

/**
 * GET /api/v1/projects
 * List projects with filters
 * Access: All authenticated users (clients see only their projects)
 */
router.get(
  '/',
  validate(listProjectsSchema),
  asyncHandler(projectsController.list.bind(projectsController))
);

/**
 * POST /api/v1/projects
 * Create a new project
 * Access: Admin, Consultant
 */
router.post(
  '/',
  requireRole('admin', 'consultant'),
  validate(createProjectSchema),
  asyncHandler(projectsController.create.bind(projectsController))
);

/**
 * GET /api/v1/projects/:id
 * Get project by ID
 * Access: All authenticated users (with ownership check)
 */
router.get(
  '/:id',
  validate(getProjectSchema),
  asyncHandler(projectsController.getById.bind(projectsController))
);

/**
 * PUT /api/v1/projects/:id
 * Update project
 * Access: Admin, Consultant
 */
router.put(
  '/:id',
  requireRole('admin', 'consultant'),
  validate(updateProjectSchema),
  asyncHandler(projectsController.update.bind(projectsController))
);

/**
 * DELETE /api/v1/projects/:id
 * Delete project (soft delete)
 * Access: Admin, Consultant
 */
router.delete(
  '/:id',
  requireRole('admin', 'consultant'),
  validate(deleteProjectSchema),
  asyncHandler(projectsController.delete.bind(projectsController))
);

/**
 * POST /api/v1/projects/:id/duplicate
 * Duplicate an existing project
 * Access: Admin, Consultant
 */
router.post(
  '/:id/duplicate',
  requireRole('admin', 'consultant'),
  validate(duplicateProjectSchema),
  asyncHandler(projectsController.duplicate.bind(projectsController))
);

/**
 * GET /api/v1/projects/:id/statistics
 * Get project statistics
 * Access: All authenticated users (with ownership check)
 */
router.get(
  '/:id/statistics',
  validate(getProjectSchema),
  asyncHandler(projectsController.getStatistics.bind(projectsController))
);

export default router;
