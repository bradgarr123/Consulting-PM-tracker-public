import { Response } from 'express';
import { AuthRequest } from '../../types/shared';
import { tasksService } from './tasks.service';
import { decisionTreeService } from './decision-tree.service';
import { criticalPathService } from './critical-path.service';
import { dependenciesService } from './dependencies.service';

/**
 * Tasks Controller
 * Handles HTTP requests for task management endpoints
 */
export class TasksController {
  /**
   * Create a new task
   * POST /api/v1/tasks
   */
  async create(req: AuthRequest, res: Response): Promise<void> {
    const task = await tasksService.create(req.body, req.user!.userId);

    res.status(201).json({
      success: true,
      data: task,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * Get task by ID
   * GET /api/v1/tasks/:id
   */
  async getById(req: AuthRequest, res: Response): Promise<void> {
    const { id } = req.params;
    const task = await tasksService.getById(
      id,
      req.user!.userId,
      req.user!.role,
      req.user!.clientId
    );

    res.json({
      success: true,
      data: task,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * List tasks with filters
   * GET /api/v1/tasks
   */
  async list(req: AuthRequest, res: Response): Promise<void> {
    const params = {
      projectId: req.query.projectId as string | undefined,
      parentTaskId: req.query.parentTaskId as string | undefined,
      status: req.query.status as any,
      priority: req.query.priority as any,
      assignedTo: req.query.assignedTo as string | undefined,
      overdue: req.query.overdue === 'true',
      search: req.query.search as string | undefined,
      page: req.query.page ? parseInt(req.query.page as string) : undefined,
      perPage: req.query.perPage ? parseInt(req.query.perPage as string) : undefined,
    };

    const result = await tasksService.list(
      params,
      req.user!.userId,
      req.user!.role,
      req.user!.clientId
    );

    res.json({
      success: true,
      data: result.tasks,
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
   * Update task
   * PUT /api/v1/tasks/:id
   */
  async update(req: AuthRequest, res: Response): Promise<void> {
    const { id } = req.params;
    const task = await tasksService.update(
      id,
      req.body,
      req.user!.userId,
      req.user!.role,
      req.user!.clientId
    );

    res.json({
      success: true,
      data: task,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * Complete task
   * POST /api/v1/tasks/:id/complete
   */
  async complete(req: AuthRequest, res: Response): Promise<void> {
    const { id } = req.params;
    const { actualHours } = req.body;

    const task = await tasksService.complete(
      id,
      actualHours,
      req.user!.userId,
      req.user!.role,
      req.user!.clientId
    );

    res.json({
      success: true,
      data: task,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * Delete task
   * DELETE /api/v1/tasks/:id
   */
  async delete(req: AuthRequest, res: Response): Promise<void> {
    const { id } = req.params;
    await tasksService.delete(
      id,
      req.user!.userId,
      req.user!.role,
      req.user!.clientId
    );

    res.json({
      success: true,
      data: {
        message: 'Task deleted successfully',
      },
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * Select task outcome (decision tree)
   * POST /api/v1/tasks/:id/select-outcome
   */
  async selectOutcome(req: AuthRequest, res: Response): Promise<void> {
    const { id } = req.params;
    const { outcomeValue, notes } = req.body;

    const result = await decisionTreeService.selectTaskOutcome(
      id,
      outcomeValue,
      notes,
      req.user!.userId
    );

    res.json({
      success: true,
      data: result,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * Get decision tree visualization
   * GET /api/v1/projects/:projectId/decision-tree
   */
  async getDecisionTree(req: AuthRequest, res: Response): Promise<void> {
    const { projectId } = req.params;

    const tree = await decisionTreeService.getDecisionTreeVisualization(projectId);

    res.json({
      success: true,
      data: tree,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * Calculate critical path
   * GET /api/v1/projects/:projectId/critical-path
   */
  async getCriticalPath(req: AuthRequest, res: Response): Promise<void> {
    const { projectId } = req.params;

    const criticalPath = await criticalPathService.calculateCriticalPath(projectId);

    res.json({
      success: true,
      data: criticalPath,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * Create task dependency
   * POST /api/v1/tasks/:id/dependencies
   */
  async createDependency(req: AuthRequest, res: Response): Promise<void> {
    const { id } = req.params;

    const dependency = await dependenciesService.create({
      predecessorTaskId: id,
      ...req.body,
    });

    res.status(201).json({
      success: true,
      data: dependency,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * Get task dependencies
   * GET /api/v1/tasks/:id/dependencies
   */
  async getDependencies(req: AuthRequest, res: Response): Promise<void> {
    const { id } = req.params;

    const dependencies = await dependenciesService.getTaskDependencies(id);

    res.json({
      success: true,
      data: dependencies,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * Delete task dependency
   * DELETE /api/v1/tasks/dependencies/:dependencyId
   */
  async deleteDependency(req: AuthRequest, res: Response): Promise<void> {
    const { dependencyId } = req.params;

    await dependenciesService.delete(dependencyId);

    res.json({
      success: true,
      data: {
        message: 'Dependency deleted successfully',
      },
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }

  /**
   * Get dependency graph
   * GET /api/v1/projects/:projectId/dependency-graph
   */
  async getDependencyGraph(req: AuthRequest, res: Response): Promise<void> {
    const { projectId } = req.params;

    const graph = await dependenciesService.getDependencyGraph(projectId);

    res.json({
      success: true,
      data: graph,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      },
    });
  }
}

export const tasksController = new TasksController();
