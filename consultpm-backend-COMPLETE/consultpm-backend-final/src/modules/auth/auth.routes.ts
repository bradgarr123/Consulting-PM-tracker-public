import { Router } from 'express';
import { authController } from './auth.controller';
import { validate } from '../../middleware/validation';
import { registerSchema, loginSchema } from './auth.validation';
import { requireAuth } from '../../middleware/auth';
import { asyncHandler } from '../../middleware/errorHandler';

const router = Router();

/**
 * Auth Routes
 * Base path: /api/v1/auth
 */

// Public routes (no authentication required)
router.post(
  '/register',
  validate(registerSchema),
  asyncHandler(authController.register.bind(authController))
);

router.post(
  '/login',
  validate(loginSchema),
  asyncHandler(authController.login.bind(authController))
);

router.post(
  '/refresh-token',
  asyncHandler(authController.refreshToken.bind(authController))
);

// Protected routes (authentication required)
router.post(
  '/logout',
  requireAuth,
  asyncHandler(authController.logout.bind(authController))
);

router.post(
  '/logout-all',
  requireAuth,
  asyncHandler(authController.logoutAll.bind(authController))
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(authController.getCurrentUser.bind(authController))
);

router.put(
  '/me',
  requireAuth,
  asyncHandler(authController.updateCurrentUser.bind(authController))
);

export default router;
