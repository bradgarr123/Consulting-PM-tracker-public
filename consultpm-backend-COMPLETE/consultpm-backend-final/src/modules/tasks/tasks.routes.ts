import { Router } from 'express';
import { tasksController } from './tasks.controller';
import { validate } from '../../middleware/validation';
import { createTaskSchema, updateTaskSchema, selectOutcomeSchema } from './tasks.validation';
import { requireAuth, requireRole } from '../../middleware/auth';
import { asyncHandler } from '../../middleware/errorHandler';

const router = Router();
router.use(requireAuth);

// Task CRUD
router.get('/', asyncHandler(tasksController.list.bind(tasksController)));
router.post('/', requireRole('admin', 'consultant'), validate(createTaskSchema), asyncHandler(tasksController.create.bind(tasksController)));
router.get('/:id', asyncHandler(tasksController.getById.bind(tasksController)));
router.put('/:id', requireRole('admin', 'consultant'), validate(updateTaskSchema), asyncHandler(tasksController.update.bind(tasksController)));
router.delete('/:id', requireRole('admin', 'consultant'), asyncHandler(tasksController.delete.bind(tasksController)));

// Task completion
router.post('/:id/complete', asyncHandler(tasksController.complete.bind(tasksController)));

// Decision tree
router.post('/:id/select-outcome', validate(selectOutcomeSchema), asyncHandler(tasksController.selectOutcome.bind(tasksController)));

// Dependencies
router.get('/:id/dependencies', asyncHandler(tasksController.getDependencies.bind(tasksController)));
router.post('/:id/dependencies', requireRole('admin', 'consultant'), asyncHandler(tasksController.createDependency.bind(tasksController)));
router.delete('/dependencies/:dependencyId', requireRole('admin', 'consultant'), asyncHandler(tasksController.deleteDependency.bind(tasksController)));

export default router;
