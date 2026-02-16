import { Task, TaskStatus, TaskPriority, ConditionType, Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { ApiError } from '../../types/shared';
import { logger } from '../../utils/logger';

export interface CreateTaskInput {
  projectId: string;
  parentTaskId?: string;
  title: string;
  description?: string;
  priority?: TaskPriority;
  deadlineDate?: Date;
  deadlineType?: 'hard' | 'internal';
  internalDeadlineDate?: Date;
  assignedTo?: string;
  conditionType?: ConditionType;
  activationTrigger?: any;
  requiresDocumentApproval?: boolean;
  linkedDocumentIds?: string[];
  estimatedHours?: number;
  position?: number;
  metadata?: any;
}

export interface UpdateTaskInput {
  title?: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  deadlineDate?: Date;
  deadlineType?: 'hard' | 'internal';
  internalDeadlineDate?: Date;
  assignedTo?: string;
  estimatedHours?: number;
  actualHours?: number;
  position?: number;
  metadata?: any;
}

export interface TaskWithRelations extends Task {
  project: {
    id: string;
    name: string;
  };
  parentTask?: {
    id: string;
    title: string;
  };
  subtasks?: Array<{
    id: string;
    title: string;
    status: TaskStatus;
  }>;
  assignee?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  };
  outcomes?: Array<{
    id: string;
    outcomeLabel: string;
    outcomeValue: string;
    selected: boolean;
  }>;
}

export interface TaskListParams {
  projectId?: string;
  parentTaskId?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  assignedTo?: string;
  overdue?: boolean;
  search?: string;
  page?: number;
  perPage?: number;
}

export class TasksService {
  /**
   * Create a new task
   */
  async create(input: CreateTaskInput, createdBy: string): Promise<TaskWithRelations> {
    // Validate project exists
    const project = await prisma.project.findUnique({
      where: { id: input.projectId },
    });

    if (!project) {
      throw new ApiError(404, 'PROJECT_NOT_FOUND', 'Project not found');
    }

    // Validate parent task if provided (ensure 2-level max)
    if (input.parentTaskId) {
      const parentTask = await prisma.task.findUnique({
        where: { id: input.parentTaskId },
        include: { parentTask: true },
      });

      if (!parentTask) {
        throw new ApiError(404, 'PARENT_TASK_NOT_FOUND', 'Parent task not found');
      }

      // Enforce 2-level hierarchy
      if (parentTask.parentTask) {
        throw new ApiError(
          400,
          'MAX_HIERARCHY_EXCEEDED',
          'Cannot create subtask - maximum hierarchy depth is 2 levels'
        );
      }

      // Verify parent belongs to same project
      if (parentTask.projectId !== input.projectId) {
        throw new ApiError(400, 'INVALID_PARENT', 'Parent task must belong to the same project');
      }
    }

    // Validate assignee if provided
    if (input.assignedTo) {
      const assignee = await prisma.user.findUnique({
        where: { id: input.assignedTo },
      });

      if (!assignee || !assignee.isActive) {
        throw new ApiError(404, 'ASSIGNEE_NOT_FOUND', 'Assignee not found or inactive');
      }
    }

    // Determine initial status based on condition type
    const status = input.conditionType === 'always_active' ? 'pending' : 'conditional_inactive';

    // Create task
    const task = await prisma.task.create({
      data: {
        projectId: input.projectId,
        parentTaskId: input.parentTaskId,
        title: input.title,
        description: input.description,
        status,
        priority: input.priority || 'medium',
        deadlineDate: input.deadlineDate,
        deadlineType: input.deadlineType,
        internalDeadlineDate: input.internalDeadlineDate,
        assignedTo: input.assignedTo,
        conditionType: input.conditionType || 'always_active',
        activationTrigger: input.activationTrigger,
        requiresDocumentApproval: input.requiresDocumentApproval || false,
        linkedDocumentIds: input.linkedDocumentIds || [],
        estimatedHours: input.estimatedHours,
        position: input.position,
        metadata: input.metadata,
        createdBy,
      },
      include: {
        project: {
          select: {
            id: true,
            name: true,
          },
        },
        parentTask: {
          select: {
            id: true,
            title: true,
          },
        },
        assignee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
    });

    logger.info(`Task created: ${task.title} (${task.id}) in project ${task.projectId}`);

    return task;
  }

  /**
   * Get task by ID
   */
  async getById(taskId: string, userId: string, userRole: string, userClientId?: string): Promise<TaskWithRelations> {
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: {
        project: {
          select: {
            id: true,
            name: true,
            clientId: true,
          },
        },
        parentTask: {
          select: {
            id: true,
            title: true,
          },
        },
        subtasks: {
          where: { deletedAt: null },
          select: {
            id: true,
            title: true,
            status: true,
          },
        },
        assignee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        outcomes: {
          select: {
            id: true,
            outcomeLabel: true,
            outcomeValue: true,
            selected: true,
          },
        },
      },
    });

    if (!task) {
      throw new ApiError(404, 'TASK_NOT_FOUND', 'Task not found');
    }

    // Check access permissions
    this.verifyAccess(task, userId, userRole, userClientId);

    return task;
  }

  /**
   * List tasks with filters and pagination
   */
  async list(
    params: TaskListParams,
    userId: string,
    userRole: string,
    userClientId?: string
  ): Promise<{ tasks: TaskWithRelations[]; total: number; page: number; perPage: number }> {
    const page = params.page || 1;
    const perPage = params.perPage || 50;
    const skip = (page - 1) * perPage;

    // Build where clause
    const where: Prisma.TaskWhereInput = {
      deletedAt: null,
    };

    // Client isolation
    if (userRole === 'client' && userClientId) {
      where.project = {
        clientId: userClientId,
      };
    }

    // Filters
    if (params.projectId) {
      where.projectId = params.projectId;
    }

    if (params.parentTaskId !== undefined) {
      // If null, get only parent tasks; if uuid, get subtasks of that parent
      where.parentTaskId = params.parentTaskId || null;
    }

    if (params.status) {
      where.status = params.status;
    }

    if (params.priority) {
      where.priority = params.priority;
    }

    if (params.assignedTo) {
      where.assignedTo = params.assignedTo;
    }

    if (params.overdue) {
      where.deadlineDate = { lt: new Date() };
      where.status = { notIn: ['completed', 'cancelled'] };
    }

    if (params.search) {
      where.OR = [
        { title: { contains: params.search, mode: 'insensitive' } },
        { description: { contains: params.search, mode: 'insensitive' } },
      ];
    }

    // Get total count
    const total = await prisma.task.count({ where });

    // Get tasks
    const tasks = await prisma.task.findMany({
      where,
      include: {
        project: {
          select: {
            id: true,
            name: true,
          },
        },
        parentTask: {
          select: {
            id: true,
            title: true,
          },
        },
        subtasks: {
          where: { deletedAt: null },
          select: {
            id: true,
            title: true,
            status: true,
          },
        },
        assignee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        outcomes: {
          select: {
            id: true,
            outcomeLabel: true,
            outcomeValue: true,
            selected: true,
          },
        },
      },
      orderBy: [
        { deadlineDate: 'asc' },
        { priority: 'desc' },
        { position: 'asc' },
      ],
      skip,
      take: perPage,
    });

    return {
      tasks,
      total,
      page,
      perPage,
    };
  }

  /**
   * Update task
   */
  async update(
    taskId: string,
    input: UpdateTaskInput,
    userId: string,
    userRole: string,
    userClientId?: string
  ): Promise<TaskWithRelations> {
    // Get existing task
    const existingTask = await this.getById(taskId, userId, userRole, userClientId);

    // Validate assignee if being changed
    if (input.assignedTo && input.assignedTo !== existingTask.assignedTo) {
      const newAssignee = await prisma.user.findUnique({
        where: { id: input.assignedTo },
      });

      if (!newAssignee || !newAssignee.isActive) {
        throw new ApiError(404, 'ASSIGNEE_NOT_FOUND', 'New assignee not found or inactive');
      }
    }

    // Update task
    const task = await prisma.task.update({
      where: { id: taskId },
      data: {
        title: input.title,
        description: input.description,
        status: input.status,
        priority: input.priority,
        deadlineDate: input.deadlineDate,
        deadlineType: input.deadlineType,
        internalDeadlineDate: input.internalDeadlineDate,
        assignedTo: input.assignedTo,
        estimatedHours: input.estimatedHours,
        actualHours: input.actualHours,
        position: input.position,
        metadata: input.metadata,
        updatedAt: new Date(),
      },
      include: {
        project: {
          select: {
            id: true,
            name: true,
          },
        },
        parentTask: {
          select: {
            id: true,
            title: true,
          },
        },
        subtasks: {
          where: { deletedAt: null },
          select: {
            id: true,
            title: true,
            status: true,
          },
        },
        assignee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        outcomes: {
          select: {
            id: true,
            outcomeLabel: true,
            outcomeValue: true,
            selected: true,
          },
        },
      },
    });

    logger.info(`Task updated: ${task.title} (${task.id}) by user ${userId}`);

    return task;
  }

  /**
   * Complete task
   */
  async complete(
    taskId: string,
    actualHours: number | undefined,
    userId: string,
    userRole: string,
    userClientId?: string
  ): Promise<TaskWithRelations> {
    const task = await this.getById(taskId, userId, userRole, userClientId);

    // Check if task requires document approval
    if (task.requiresDocumentApproval && task.linkedDocumentIds.length > 0) {
      const allDocsApproved = await this.checkAllLinkedDocsApproved(task.linkedDocumentIds);
      
      if (!allDocsApproved) {
        throw new ApiError(
          400,
          'DOCUMENTS_NOT_APPROVED',
          'Cannot complete task - all linked documents must be approved first'
        );
      }
    }

    // Check if all subtasks are completed (for parent tasks)
    if (task.subtasks && task.subtasks.length > 0) {
      const incompleteSubtasks = task.subtasks.filter(st => st.status !== 'completed');
      
      if (incompleteSubtasks.length > 0) {
        throw new ApiError(
          400,
          'SUBTASKS_NOT_COMPLETED',
          `Cannot complete task - ${incompleteSubtasks.length} subtask(s) are not yet completed`
        );
      }
    }

    // Mark task as completed
    const updatedTask = await prisma.task.update({
      where: { id: taskId },
      data: {
        status: 'completed',
        completedAt: new Date(),
        completedBy: userId,
        actualHours,
      },
      include: {
        project: {
          select: {
            id: true,
            name: true,
          },
        },
        parentTask: {
          select: {
            id: true,
            title: true,
          },
        },
        subtasks: {
          where: { deletedAt: null },
          select: {
            id: true,
            title: true,
            status: true,
          },
        },
        assignee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
    });

    logger.info(`Task completed: ${updatedTask.title} (${updatedTask.id}) by user ${userId}`);

    return updatedTask;
  }

  /**
   * Delete task (soft delete)
   */
  async delete(
    taskId: string,
    userId: string,
    userRole: string,
    userClientId?: string
  ): Promise<void> {
    const task = await this.getById(taskId, userId, userRole, userClientId);

    // If deleting a parent task, also soft delete all subtasks
    if (!task.parentTaskId) {
      await prisma.task.updateMany({
        where: { parentTaskId: taskId },
        data: { deletedAt: new Date() },
      });
    }

    // Soft delete the task
    await prisma.task.update({
      where: { id: taskId },
      data: { deletedAt: new Date() },
    });

    logger.info(`Task deleted: ${taskId} by user ${userId}`);
  }

  /**
   * Check if all linked documents are approved
   */
  private async checkAllLinkedDocsApproved(documentIds: string[]): Promise<boolean> {
    const documents = await prisma.document.findMany({
      where: { id: { in: documentIds } },
      select: { approvalStatus: true },
    });

    return documents.every(doc => doc.approvalStatus === 'approved');
  }

  /**
   * Verify user has access to task
   */
  private verifyAccess(
    task: any,
    userId: string,
    userRole: string,
    userClientId?: string
  ): void {
    // Admin can access everything
    if (userRole === 'admin') {
      return;
    }

    // Consultant can access all tasks
    if (userRole === 'consultant') {
      return;
    }

    // Client can only access tasks in their projects
    if (userRole === 'client') {
      if (!userClientId || task.project.clientId !== userClientId) {
        throw new ApiError(403, 'FORBIDDEN', 'You do not have access to this task');
      }
      return;
    }

    throw new ApiError(403, 'FORBIDDEN', 'Insufficient permissions');
  }
}

export const tasksService = new TasksService();
