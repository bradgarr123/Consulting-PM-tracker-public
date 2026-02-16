import { Router } from 'express';
import { notificationsController } from './notifications.controller';
import { requireAuth, requireRole } from '../../middleware/auth';
import { asyncHandler } from '../../middleware/errorHandler';

const router = Router();
router.use(requireAuth);

router.get('/', asyncHandler(notificationsController.getNotifications.bind(notificationsController)));
router.patch('/:id/read', asyncHandler(notificationsController.markAsRead.bind(notificationsController)));
router.get('/escalation-stats', requireRole('admin'), asyncHandler(notificationsController.getEscalationStats.bind(notificationsController)));

export default router;
