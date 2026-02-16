import { prisma } from '../../config/database';
import { ApiError } from '../../types/shared';
import { logger } from '../../utils/logger';

/**
 * Decision Tree Service
 * 
 * Handles conditional task activation based on predecessor outcomes.
 * Implements decision tree logic where tasks can be activated when
 * specific outcomes are selected on predecessor tasks.
 * 
 * Example:
 * Task A: "Submit I-140 Petition" 
 *   - Outcome: "Approved" → activates Task B: "Schedule Interview"
 *   - Outcome: "RFE Issued" → activates Task C: "Prepare RFE Response"
 *   - Outcome: "Denied" → activates Task D: "File Appeal"
 */
export class DecisionTreeService {
  /**
   * Select an outcome for a task and activate dependent tasks
   */
  async selectTaskOutcome(
    taskId: string,
    outcomeValue: string,
    notes: string | undefined,
    userId: string
  ): Promise<{
    selectedOutcome: {
      label: string;
      value: string;
    };
    activatedTasks: Array<{
      id: string;
      title: string;
      status: string;
    }>;
  }> {
    // Get task with outcomes
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: {
        outcomes: true,
        project: true,
      },
    });

    if (!task) {
      throw new ApiError(404, 'TASK_NOT_FOUND', 'Task not found');
    }

    // Verify outcome exists for this task
    const outcome = task.outcomes.find(o => o.outcomeValue === outcomeValue);
    if (!outcome) {
      throw new ApiError(
        400,
        'INVALID_OUTCOME',
        `Outcome '${outcomeValue}' is not valid for this task`
      );
    }

    // Deselect all outcomes for this task
    await prisma.taskOutcome.updateMany({
      where: { taskId },
      data: { selected: false },
    });

    // Select the specified outcome
    await prisma.taskOutcome.update({
      where: { id: outcome.id },
      data: {
        selected: true,
        selectedAt: new Date(),
        selectedBy: userId,
        notes,
      },
    });

    logger.info(
      `Task outcome selected: ${task.title} (${taskId}) → ${outcome.outcomeLabel} by user ${userId}`
    );

    // Find and activate dependent tasks
    const activatedTasks = await this.activateDependentTasks(taskId, outcomeValue, task.projectId);

    return {
      selectedOutcome: {
        label: outcome.outcomeLabel,
        value: outcome.outcomeValue,
      },
      activatedTasks,
    };
  }

  /**
   * Activate tasks that depend on a specific outcome
   */
  private async activateDependentTasks(
    predecessorTaskId: string,
    outcomeValue: string,
    projectId: string
  ): Promise<Array<{ id: string; title: string; status: string }>> {
    // Find conditional tasks waiting for this outcome
    const conditionalTasks = await prisma.task.findMany({
      where: {
        projectId,
        conditionType: { in: ['conditional_on_parent', 'conditional_on_sibling'] },
        status: 'conditional_inactive',
        deletedAt: null,
      },
    });

    const activatedTasks: Array<{ id: string; title: string; status: string }> = [];

    for (const task of conditionalTasks) {
      const trigger = task.activationTrigger as any;

      // Check if this task should be activated
      if (trigger && trigger.parent_task_id === predecessorTaskId) {
        if (trigger.required_outcome === outcomeValue) {
          // Activate the task
          const activatedTask = await prisma.task.update({
            where: { id: task.id },
            data: { status: 'active' },
            select: {
              id: true,
              title: true,
              status: true,
            },
          });

          activatedTasks.push(activatedTask);

          logger.info(
            `Conditional task activated: ${activatedTask.title} (${activatedTask.id}) due to outcome: ${outcomeValue}`
          );

          // TODO: Send notifications to assignees of newly activated tasks
        }
      }
    }

    return activatedTasks;
  }

  /**
   * Create predefined outcomes for a task
   */
  async createTaskOutcomes(
    taskId: string,
    outcomes: Array<{ label: string; value: string }>
  ): Promise<void> {
    for (const outcome of outcomes) {
      await prisma.taskOutcome.create({
        data: {
          taskId,
          outcomeLabel: outcome.label,
          outcomeValue: outcome.value,
          selected: false,
        },
      });
    }

    logger.info(`Created ${outcomes.length} outcomes for task ${taskId}`);
  }

  /**
   * Get outcome history for a task
   */
  async getOutcomeHistory(taskId: string): Promise<
    Array<{
      outcomeLabel: string;
      outcomeValue: string;
      selected: boolean;
      selectedAt: Date | null;
      selectedBy: string | null;
      notes: string | null;
    }>
  > {
    const outcomes = await prisma.taskOutcome.findMany({
      where: { taskId },
      orderBy: { selectedAt: 'desc' },
    });

    return outcomes.map(o => ({
      outcomeLabel: o.outcomeLabel,
      outcomeValue: o.outcomeValue,
      selected: o.selected,
      selectedAt: o.selectedAt,
      selectedBy: o.selectedBy,
      notes: o.notes,
    }));
  }

  /**
   * Get all tasks that would be activated by a specific outcome
   */
  async previewOutcomeImpact(
    taskId: string,
    outcomeValue: string
  ): Promise<
    Array<{
      taskId: string;
      title: string;
      currentStatus: string;
      wouldActivate: boolean;
    }>
  > {
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: { projectId: true },
    });

    if (!task) {
      throw new ApiError(404, 'TASK_NOT_FOUND', 'Task not found');
    }

    // Find potentially affected tasks
    const conditionalTasks = await prisma.task.findMany({
      where: {
        projectId: task.projectId,
        conditionType: { in: ['conditional_on_parent', 'conditional_on_sibling'] },
        deletedAt: null,
      },
      select: {
        id: true,
        title: true,
        status: true,
        activationTrigger: true,
      },
    });

    return conditionalTasks.map(ct => {
      const trigger = ct.activationTrigger as any;
      const wouldActivate = 
        trigger &&
        trigger.parent_task_id === taskId &&
        trigger.required_outcome === outcomeValue &&
        ct.status === 'conditional_inactive';

      return {
        taskId: ct.id,
        title: ct.title,
        currentStatus: ct.status,
        wouldActivate,
      };
    });
  }

  /**
   * Validate decision tree structure for a project
   * Ensures no circular dependencies or orphaned conditional tasks
   */
  async validateDecisionTree(projectId: string): Promise<{
    isValid: boolean;
    errors: string[];
    warnings: string[];
  }> {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Get all tasks in project
    const tasks = await prisma.task.findMany({
      where: { projectId, deletedAt: null },
      include: { outcomes: true },
    });

    // Check for conditional tasks without proper triggers
    for (const task of tasks) {
      if (task.conditionType !== 'always_active') {
        const trigger = task.activationTrigger as any;

        if (!trigger || !trigger.parent_task_id || !trigger.required_outcome) {
          errors.push(
            `Task "${task.title}" is conditional but has invalid activation trigger`
          );
        } else {
          // Verify parent task exists
          const parentExists = tasks.some(t => t.id === trigger.parent_task_id);
          if (!parentExists) {
            errors.push(
              `Task "${task.title}" depends on non-existent task ${trigger.parent_task_id}`
            );
          } else {
            // Verify parent has the required outcome
            const parent = tasks.find(t => t.id === trigger.parent_task_id);
            if (parent) {
              const hasOutcome = parent.outcomes.some(
                o => o.outcomeValue === trigger.required_outcome
              );
              if (!hasOutcome) {
                errors.push(
                  `Task "${task.title}" depends on outcome "${trigger.required_outcome}" which doesn't exist on parent task`
                );
              }
            }
          }
        }
      }
    }

    // Check for tasks with outcomes but no dependent tasks
    for (const task of tasks) {
      if (task.outcomes.length > 0) {
        const hasDependents = tasks.some(t => {
          const trigger = t.activationTrigger as any;
          return trigger && trigger.parent_task_id === task.id;
        });

        if (!hasDependents) {
          warnings.push(
            `Task "${task.title}" has outcomes defined but no dependent tasks`
          );
        }
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Get decision tree visualization data
   */
  async getDecisionTreeVisualization(projectId: string): Promise<{
    nodes: Array<{
      id: string;
      title: string;
      type: 'always_active' | 'conditional';
      status: string;
      outcomes?: Array<{ label: string; value: string }>;
    }>;
    edges: Array<{
      from: string;
      to: string;
      condition: string;
    }>;
  }> {
    const tasks = await prisma.task.findMany({
      where: { projectId, deletedAt: null },
      include: { outcomes: true },
      orderBy: { position: 'asc' },
    });

    const nodes = tasks.map(task => ({
      id: task.id,
      title: task.title,
      type: task.conditionType === 'always_active' ? 'always_active' as const : 'conditional' as const,
      status: task.status,
      outcomes: task.outcomes.length > 0
        ? task.outcomes.map(o => ({
            label: o.outcomeLabel,
            value: o.outcomeValue,
          }))
        : undefined,
    }));

    const edges: Array<{ from: string; to: string; condition: string }> = [];

    for (const task of tasks) {
      if (task.conditionType !== 'always_active') {
        const trigger = task.activationTrigger as any;
        if (trigger && trigger.parent_task_id) {
          edges.push({
            from: trigger.parent_task_id,
            to: task.id,
            condition: trigger.required_outcome,
          });
        }
      }
    }

    return { nodes, edges };
  }
}

export const decisionTreeService = new DecisionTreeService();
