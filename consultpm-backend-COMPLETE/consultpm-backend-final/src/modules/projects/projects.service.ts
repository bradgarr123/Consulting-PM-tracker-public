import { Project, ProjectStatus, HealthStatus, Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { ApiError } from '../../types/shared';
import { logger } from '../../utils/logger';

export interface CreateProjectInput {
  clientId: string;
  name: string;
  description?: string;
  projectType?: string;
  startDate?: Date;
  targetEndDate?: Date;
  ownerId?: string;
  metadata?: any;
}

export interface UpdateProjectInput {
  name?: string;
  description?: string;
  projectType?: string;
  status?: ProjectStatus;
  startDate?: Date;
  targetEndDate?: Date;
  ownerId?: string;
  metadata?: any;
}

export interface ProjectWithRelations extends Project {
  client: {
    id: string;
    name: string;
  };
  owner?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  };
  _count?: {
    tasks: number;
    documents: number;
  };
}

export interface ProjectListParams {
  clientId?: string;
  status?: ProjectStatus;
  healthStatus?: HealthStatus;
  ownerId?: string;
  search?: string;
  page?: number;
  perPage?: number;
}

export class ProjectsService {
  /**
   * Create a new project
   */
  async create(input: CreateProjectInput, createdBy: string): Promise<ProjectWithRelations> {
    // Validate client exists
    const client = await prisma.client.findUnique({
      where: { id: input.clientId },
    });

    if (!client || !client.isActive) {
      throw new ApiError(404, 'CLIENT_NOT_FOUND', 'Client not found or inactive');
    }

    // Validate owner if provided
    if (input.ownerId) {
      const owner = await prisma.user.findUnique({
        where: { id: input.ownerId },
      });

      if (!owner || !owner.isActive) {
        throw new ApiError(404, 'OWNER_NOT_FOUND', 'Project owner not found or inactive');
      }

      // Verify owner is consultant or admin
      if (!['consultant', 'admin'].includes(owner.role)) {
        throw new ApiError(400, 'INVALID_OWNER', 'Project owner must be a consultant or admin');
      }
    }

    // Create project
    const project = await prisma.project.create({
      data: {
        clientId: input.clientId,
        name: input.name,
        description: input.description,
        projectType: input.projectType,
        startDate: input.startDate,
        targetEndDate: input.targetEndDate,
        ownerId: input.ownerId,
        metadata: input.metadata,
        createdBy,
        status: 'active',
        healthStatus: 'green',
      },
      include: {
        client: {
          select: {
            id: true,
            name: true,
          },
        },
        owner: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        _count: {
          select: {
            tasks: true,
            documents: true,
          },
        },
      },
    });

    logger.info(`Project created: ${project.name} (${project.id}) by user ${createdBy}`);

    return project;
  }

  /**
   * Get project by ID
   */
  async getById(projectId: string, userId: string, userRole: string, userClientId?: string): Promise<ProjectWithRelations> {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        client: {
          select: {
            id: true,
            name: true,
          },
        },
        owner: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        _count: {
          select: {
            tasks: true,
            documents: true,
          },
        },
      },
    });

    if (!project) {
      throw new ApiError(404, 'PROJECT_NOT_FOUND', 'Project not found');
    }

    // Check access permissions
    this.verifyAccess(project, userId, userRole, userClientId);

    return project;
  }

  /**
   * List projects with filters and pagination
   */
  async list(
    params: ProjectListParams,
    userId: string,
    userRole: string,
    userClientId?: string
  ): Promise<{ projects: ProjectWithRelations[]; total: number; page: number; perPage: number }> {
    const page = params.page || 1;
    const perPage = params.perPage || 25;
    const skip = (page - 1) * perPage;

    // Build where clause
    const where: Prisma.ProjectWhereInput = {
      deletedAt: null,
    };

    // Client isolation - clients can only see their own projects
    if (userRole === 'client' && userClientId) {
      where.clientId = userClientId;
    } else if (params.clientId) {
      where.clientId = params.clientId;
    }

    // Filters
    if (params.status) {
      where.status = params.status;
    }

    if (params.healthStatus) {
      where.healthStatus = params.healthStatus;
    }

    if (params.ownerId) {
      where.ownerId = params.ownerId;
    }

    // Search by name or description
    if (params.search) {
      where.OR = [
        { name: { contains: params.search, mode: 'insensitive' } },
        { description: { contains: params.search, mode: 'insensitive' } },
      ];
    }

    // Get total count
    const total = await prisma.project.count({ where });

    // Get projects
    const projects = await prisma.project.findMany({
      where,
      include: {
        client: {
          select: {
            id: true,
            name: true,
          },
        },
        owner: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        _count: {
          select: {
            tasks: true,
            documents: true,
          },
        },
      },
      orderBy: [
        { healthStatus: 'desc' }, // Red first, then yellow, then green
        { updatedAt: 'desc' },
      ],
      skip,
      take: perPage,
    });

    return {
      projects,
      total,
      page,
      perPage,
    };
  }

  /**
   * Update project
   */
  async update(
    projectId: string,
    input: UpdateProjectInput,
    userId: string,
    userRole: string,
    userClientId?: string
  ): Promise<ProjectWithRelations> {
    // Get existing project
    const existingProject = await this.getById(projectId, userId, userRole, userClientId);

    // Validate owner if being changed
    if (input.ownerId && input.ownerId !== existingProject.ownerId) {
      const newOwner = await prisma.user.findUnique({
        where: { id: input.ownerId },
      });

      if (!newOwner || !newOwner.isActive) {
        throw new ApiError(404, 'OWNER_NOT_FOUND', 'New project owner not found or inactive');
      }

      if (!['consultant', 'admin'].includes(newOwner.role)) {
        throw new ApiError(400, 'INVALID_OWNER', 'Project owner must be a consultant or admin');
      }
    }

    // Update project
    const project = await prisma.project.update({
      where: { id: projectId },
      data: {
        name: input.name,
        description: input.description,
        projectType: input.projectType,
        status: input.status,
        startDate: input.startDate,
        targetEndDate: input.targetEndDate,
        ownerId: input.ownerId,
        metadata: input.metadata,
        updatedAt: new Date(),
      },
      include: {
        client: {
          select: {
            id: true,
            name: true,
          },
        },
        owner: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        _count: {
          select: {
            tasks: true,
            documents: true,
          },
        },
      },
    });

    logger.info(`Project updated: ${project.name} (${project.id}) by user ${userId}`);

    return project;
  }

  /**
   * Delete project (soft delete)
   */
  async delete(
    projectId: string,
    userId: string,
    userRole: string,
    userClientId?: string
  ): Promise<void> {
    // Verify access
    await this.getById(projectId, userId, userRole, userClientId);

    // Soft delete
    await prisma.project.update({
      where: { id: projectId },
      data: {
        deletedAt: new Date(),
        status: 'cancelled',
      },
    });

    logger.info(`Project deleted: ${projectId} by user ${userId}`);
  }

  /**
   * Duplicate project (create from existing)
   */
  async duplicate(
    projectId: string,
    newName: string,
    userId: string,
    userRole: string,
    userClientId?: string
  ): Promise<ProjectWithRelations> {
    // Get source project
    const sourceProject = await this.getById(projectId, userId, userRole, userClientId);

    // Create new project with same settings
    const newProject = await this.create(
      {
        clientId: sourceProject.clientId,
        name: newName,
        description: sourceProject.description || undefined,
        projectType: sourceProject.projectType || undefined,
        ownerId: sourceProject.ownerId || undefined,
        metadata: sourceProject.metadata,
      },
      userId
    );

    // TODO: Optionally copy tasks and folder structure
    // This could be implemented later as a separate feature

    logger.info(`Project duplicated: ${sourceProject.id} -> ${newProject.id} by user ${userId}`);

    return newProject;
  }

  /**
   * Get project statistics
   */
  async getStatistics(
    projectId: string,
    userId: string,
    userRole: string,
    userClientId?: string
  ): Promise<{
    totalTasks: number;
    completedTasks: number;
    overdueTasks: number;
    activeTasks: number;
    totalDocuments: number;
    documentsPendingApproval: number;
    nextDeadline: Date | null;
  }> {
    // Verify access
    await this.getById(projectId, userId, userRole, userClientId);

    // Get task statistics
    const totalTasks = await prisma.task.count({
      where: { projectId, deletedAt: null },
    });

    const completedTasks = await prisma.task.count({
      where: { projectId, status: 'completed', deletedAt: null },
    });

    const overdueTasks = await prisma.task.count({
      where: {
        projectId,
        deadlineDate: { lt: new Date() },
        status: { notIn: ['completed', 'cancelled'] },
        deletedAt: null,
      },
    });

    const activeTasks = await prisma.task.count({
      where: {
        projectId,
        status: { in: ['active', 'in_progress'] },
        deletedAt: null,
      },
    });

    // Get document statistics
    const totalDocuments = await prisma.document.count({
      where: { projectId, deletedAt: null },
    });

    const documentsPendingApproval = await prisma.document.count({
      where: {
        projectId,
        approvalStatus: 'pending_approval',
        deletedAt: null,
      },
    });

    // Get next deadline
    const nextTask = await prisma.task.findFirst({
      where: {
        projectId,
        deadlineDate: { gte: new Date() },
        status: { notIn: ['completed', 'cancelled'] },
        deletedAt: null,
      },
      orderBy: { deadlineDate: 'asc' },
      select: { deadlineDate: true },
    });

    return {
      totalTasks,
      completedTasks,
      overdueTasks,
      activeTasks,
      totalDocuments,
      documentsPendingApproval,
      nextDeadline: nextTask?.deadlineDate || null,
    };
  }

  /**
   * Verify user has access to project
   */
  private verifyAccess(
    project: Project,
    userId: string,
    userRole: string,
    userClientId?: string
  ): void {
    // Admin can access everything
    if (userRole === 'admin') {
      return;
    }

    // Consultant can access all projects
    if (userRole === 'consultant') {
      return;
    }

    // Client can only access their own projects
    if (userRole === 'client') {
      if (!userClientId || project.clientId !== userClientId) {
        throw new ApiError(403, 'FORBIDDEN', 'You do not have access to this project');
      }
      return;
    }

    // Guest users should not have project access
    throw new ApiError(403, 'FORBIDDEN', 'Insufficient permissions');
  }
}

export const projectsService = new ProjectsService();
