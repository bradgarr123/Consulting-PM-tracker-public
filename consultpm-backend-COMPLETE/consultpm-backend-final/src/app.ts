import express, { Application } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import { logger, loggerStream } from './utils/logger';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { apiLimiter } from './middleware/rateLimiter';

/**
 * Create and configure Express application
 */
export function createApp(): Application {
  const app = express();

  // ============================================================================
  // SECURITY MIDDLEWARE
  // ============================================================================
  
  // Helmet for security headers
  app.use(helmet());

  // CORS configuration
  app.use(
    cors({
      origin: env.frontendUrl,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  // ============================================================================
  // LOGGING
  // ============================================================================
  
  // HTTP request logging with Morgan
  app.use(
    morgan('combined', {
      stream: loggerStream,
      skip: (req) => req.path === '/health', // Don't log health checks
    })
  );

  // ============================================================================
  // BODY PARSING
  // ============================================================================
  
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // ============================================================================
  // RATE LIMITING
  // ============================================================================
  
  // Apply rate limiting to all API routes
  app.use(`/api/${env.apiVersion}`, apiLimiter);

  // ============================================================================
  // HEALTH CHECK
  // ============================================================================
  
  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    });
  });

  // ============================================================================
  // API ROUTES
  // ============================================================================
  
  // Import routes
  import authRoutes from './modules/auth/auth.routes';
  import projectsRoutes from './modules/projects/projects.routes';
  import tasksRoutes from './modules/tasks/tasks.routes';
  import documentsRoutes from './modules/documents/documents.routes';
  import notificationsRoutes from './modules/notifications/notifications.routes';
  
  // Register routes
  app.use(`/api/${env.apiVersion}/auth`, authRoutes);
  app.use(`/api/${env.apiVersion}/projects`, projectsRoutes);
  app.use(`/api/${env.apiVersion}/tasks`, tasksRoutes);
  app.use(`/api/${env.apiVersion}/documents`, documentsRoutes);
  app.use(`/api/${env.apiVersion}/notifications`, notificationsRoutes);
  
  // Project-specific task routes
  app.get(`/api/${env.apiVersion}/projects/:projectId/decision-tree`, requireAuth, asyncHandler(async (req, res) => {
    const { tasksController } = await import('./modules/tasks/tasks.controller');
    return tasksController.getDecisionTree(req as any, res);
  }));
  
  app.get(`/api/${env.apiVersion}/projects/:projectId/critical-path`, requireAuth, asyncHandler(async (req, res) => {
    const { tasksController } = await import('./modules/tasks/tasks.controller');
    return tasksController.getCriticalPath(req as any, res);
  }));
  
  app.get(`/api/${env.apiVersion}/projects/:projectId/dependency-graph`, requireAuth, asyncHandler(async (req, res) => {
    const { tasksController } = await import('./modules/tasks/tasks.controller');
    return tasksController.getDependencyGraph(req as any, res);
  }));
  
  // TODO: Register additional route modules here
  // app.use(`/api/${env.apiVersion}/documents`, documentsRoutes);
  // etc.

  // ============================================================================
  // ERROR HANDLING
  // ============================================================================
  
  // 404 handler (must be after all routes)
  app.use(notFoundHandler);

  // Global error handler (must be last)
  app.use(errorHandler);

  return app;
}

// Export configured app instance
const app = createApp();
export default app;
