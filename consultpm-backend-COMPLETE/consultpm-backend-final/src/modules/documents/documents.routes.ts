import { Router } from 'express';
import { documentsController } from './documents.controller';
import { requireAuth, requireRole } from '../../middleware/auth';
import { asyncHandler } from '../../middleware/errorHandler';

const router = Router();
router.use(requireAuth);

// Document CRUD
router.post('/', requireRole('admin', 'consultant'), asyncHandler(documentsController.create.bind(documentsController)));
router.get('/:id', asyncHandler(documentsController.getById.bind(documentsController)));

// Check-in/Check-out
router.post('/:id/check-out', asyncHandler(documentsController.checkOut.bind(documentsController)));
router.post('/:id/check-in', asyncHandler(documentsController.checkIn.bind(documentsController)));
router.post('/:id/extend-lock', asyncHandler(documentsController.extendLock.bind(documentsController)));
router.get('/:id/lock-status', asyncHandler(documentsController.getLockStatus.bind(documentsController)));

// Versions
router.get('/:id/versions', asyncHandler(documentsController.getVersions.bind(documentsController)));
router.get('/versions/:versionId/download', asyncHandler(documentsController.getVersionDownload.bind(documentsController)));
router.post('/:id/restore-version', requireRole('admin', 'consultant'), asyncHandler(documentsController.restoreVersion.bind(documentsController)));

// Approval workflow
router.post('/:id/submit-approval', requireRole('admin', 'consultant'), asyncHandler(documentsController.submitForApproval.bind(documentsController)));
router.post('/approvals/:approvalId/approve', requireRole('client'), asyncHandler(documentsController.approve.bind(documentsController)));
router.post('/approvals/:approvalId/reject', requireRole('client'), asyncHandler(documentsController.reject.bind(documentsController)));
router.get('/:id/approval-history', asyncHandler(documentsController.getApprovalHistory.bind(documentsController)));
router.get('/approvals/pending', requireRole('client'), asyncHandler(documentsController.getPendingApprovals.bind(documentsController)));

export default router;
