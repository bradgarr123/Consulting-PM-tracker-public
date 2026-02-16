import { Response } from 'express';
import { AuthRequest } from '../../types/shared';
import { projectsService } from './projects.service';
import { logger } from '../../utils/logger';

/**
 * Projects Controller
 * Handles HTTP requests for project management endpoints
 */
export class ProjectsController {
  /**
   * Create a new project
   * POST /api/v1/projects
   */
  async create(req: AuthRequest, res: Response): Promise<void> {
    const project = await projectsService.create(req.body, req.user!.userId);

    res.status(201).json({
      success: true,
      data: project,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * Get project by ID
   * GET /api/v1/projects/:id
   */
  async getById(req: AuthRequest, res: Response): Promise<void> {
    const { id } = req.params;
    const project = await projectsService.getById(
      id,
      req.user!.userId,
      req.user!.role,
      req.user!.clientId
    );

    res.json({
      success: true,
      data: project,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * List projects with filters
   * GET /api/v1/projects
   */
  async list(req: AuthRequest, res: Response): Promise<void> {
    const params = {
      clientId: req.query.clientId as string | undefined,
      status: req.query.status as any,
      healthStatus: req.query.healthStatus as any,
      ownerId: req.query.ownerId as string | undefined,
      search: req.query.search as string | undefined,
      page: req.query.page ? parseInt(req.query.page as string) : undefined,
      perPage: req.query.perPage ? parseInt(req.query.perPage as string) : undefined,
    };

    const result = await projectsService.list(
      params,
      req.user!.userId,
      req.user!.role,
      req.user!.clientId
    );

    res.json({
      success: true,
      data: result.projects,
      pagination: {
        total: result.total,
        page: result.page,
        perPage: result.perPage,
        totalPages: Math.ceil(result.total / result.perPage),
        hasNext: result.page * result.perPage < result.total,
        hasPrev: result.page > 1,
      },
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * Update project
   * PUT /api/v1/projects/:id
   */
  async update(req: AuthRequest, res: Response): Promise<void> {
    const { id } = req.params;
    const project = await projectsService.update(
      id,
      req.body,
      req.user!.userId,
      req.user!.role,
      req.user!.clientId
    );

    res.json({
      success: true,
      data: project,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * Delete project
   * DELETE /api/v1/projects/:id
   */
  async delete(req: AuthRequest, res: Response): Promise<void> {
    const { id } = req.params;
    await projectsService.delete(
      id,
      req.user!.userId,
      req.user!.role,
      req.user!.clientId
    );

    res.json({
      success: true,
      data: {
        message: 'Project deleted successfully',
      },
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * Duplicate project
   * POST /api/v1/projects/:id/duplicate
   */
  async duplicate(req: AuthRequest, res: Response): Promise<void> {
    const { id } = req.params;
    const { name } = req.body;

    const project = await projectsService.duplicate(
      id,
      name,
      req.user!.userId,
      req.user!.role,
      req.user!.clientId
    );

    res.status(201).json({
      success: true,
      data: project,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * Get project statistics
   * GET /api/v1/projects/:id/statistics
   */
  async getStatistics(req: AuthRequest, res: Response): Promise<void> {
    const { id } = req.params;
    const stats = await projectsService.getStatistics(
      id,
      req.user!.userId,
      req.user!.role,
      req.user!.clientId
    );

    res.json({
      success: true,
      data: stats,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }
}

export const projectsController = new ProjectsController();
