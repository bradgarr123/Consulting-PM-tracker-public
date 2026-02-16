import { prisma } from '../../config/database';
import { ApiError } from '../../types/shared';
import { logger } from '../../utils/logger';
import { differenceInDays } from 'date-fns';

/**
 * Critical Path Service
 * 
 * Calculates the critical path through a project's task network.
 * Uses forward pass (earliest start/finish) and backward pass (latest start/finish)
 * to determine which tasks have zero slack (float) and are therefore critical.
 * 
 * Algorithm:
 * 1. Build directed graph of task dependencies
 * 2. Forward pass: Calculate earliest start/finish times
 * 3. Backward pass: Calculate latest start/finish times
 * 4. Calculate slack: Latest start - earliest start
 * 5. Tasks with slack = 0 are on the critical path
 */

interface TaskNode {
  id: string;
  title: string;
  duration: number; // in days
  deadlineDate: Date | null;
  dependencies: string[]; // predecessor task IDs
}

interface TaskTimes {
  earliestStart: number;
  earliestFinish: number;
  latestStart: number;
  latestFinish: number;
  slack: number;
}

export class CriticalPathService {
  /**
   * Calculate critical path for a project
   */
  async calculateCriticalPath(projectId: string): Promise<{
    criticalTasks: Array<{
      id: string;
      title: string;
      earliestStart: Date;
      earliestFinish: Date;
      latestStart: Date;
      latestFinish: Date;
      slack: number;
    }>;
    projectDuration: number; // in days
    criticalPathLength: number; // in days
  }> {
    // Get all active tasks with dependencies
    const tasks = await prisma.task.findMany({
      where: {
        projectId,
        status: { notIn: ['completed', 'cancelled', 'conditional_inactive'] },
        deletedAt: null,
      },
      include: {
        predecessors: {
          include: {
            predecessorTask: true,
          },
        },
      },
    });

    if (tasks.length === 0) {
      return {
        criticalTasks: [],
        projectDuration: 0,
        criticalPathLength: 0,
      };
    }

    // Build task nodes
    const taskNodes = this.buildTaskNodes(tasks);

    // Detect cycles
    const hasCycle = this.detectCycles(taskNodes);
    if (hasCycle) {
      throw new ApiError(
        400,
        'CIRCULAR_DEPENDENCY',
        'Cannot calculate critical path - circular dependency detected'
      );
    }

    // Calculate times
    const taskTimes = this.calculateTaskTimes(taskNodes);

    // Find project end time
    const projectEndTime = Math.max(
      ...Object.values(taskTimes).map(t => t.earliestFinish)
    );

    // Identify critical tasks (slack = 0)
    const criticalTaskIds = Object.entries(taskTimes)
      .filter(([_, times]) => times.slack === 0)
      .map(([id, _]) => id);

    // Get project start date (earliest task deadline or today)
    const projectStartDate = this.getProjectStartDate(tasks);

    // Format critical tasks with actual dates
    const criticalTasks = criticalTaskIds.map(taskId => {
      const task = tasks.find(t => t.id === taskId)!;
      const times = taskTimes[taskId];

      return {
        id: task.id,
        title: task.title,
        earliestStart: this.addDays(projectStartDate, times.earliestStart),
        earliestFinish: this.addDays(projectStartDate, times.earliestFinish),
        latestStart: this.addDays(projectStartDate, times.latestStart),
        latestFinish: this.addDays(projectStartDate, times.latestFinish),
        slack: times.slack,
      };
    });

    logger.info(
      `Critical path calculated for project ${projectId}: ${criticalTasks.length} critical tasks, ${projectEndTime} days total`
    );

    return {
      criticalTasks,
      projectDuration: projectEndTime,
      criticalPathLength: projectEndTime,
    };
  }

  /**
   * Build task nodes from database tasks
   */
  private buildTaskNodes(tasks: any[]): Map<string, TaskNode> {
    const nodes = new Map<string, TaskNode>();

    for (const task of tasks) {
      // Estimate duration (default to 1 day if no deadline or estimated hours)
      let duration = 1;
      if (task.estimatedHours) {
        duration = Math.ceil(task.estimatedHours / 8); // Convert hours to days
      } else if (task.deadlineDate) {
        // Use time from now to deadline
        const daysUntilDeadline = differenceInDays(task.deadlineDate, new Date());
        duration = Math.max(1, daysUntilDeadline);
      }

      nodes.set(task.id, {
        id: task.id,
        title: task.title,
        duration,
        deadlineDate: task.deadlineDate,
        dependencies: task.predecessors.map((p: any) => p.predecessorTaskId),
      });
    }

    return nodes;
  }

  /**
   * Detect circular dependencies using DFS
   */
  private detectCycles(nodes: Map<string, TaskNode>): boolean {
    const visited = new Set<string>();
    const recursionStack = new Set<string>();

    const hasCycleDFS = (nodeId: string): boolean => {
      visited.add(nodeId);
      recursionStack.add(nodeId);

      const node = nodes.get(nodeId);
      if (!node) return false;

      for (const depId of node.dependencies) {
        if (!visited.has(depId)) {
          if (hasCycleDFS(depId)) {
            return true;
          }
        } else if (recursionStack.has(depId)) {
          return true; // Cycle detected
        }
      }

      recursionStack.delete(nodeId);
      return false;
    };

    for (const nodeId of nodes.keys()) {
      if (!visited.has(nodeId)) {
        if (hasCycleDFS(nodeId)) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Calculate earliest and latest times for all tasks
   */
  private calculateTaskTimes(nodes: Map<string, TaskNode>): Map<string, TaskTimes> {
    const times = new Map<string, TaskTimes>();

    // Initialize all tasks
    for (const [id, node] of nodes) {
      times.set(id, {
        earliestStart: 0,
        earliestFinish: 0,
        latestStart: 0,
        latestFinish: 0,
        slack: 0,
      });
    }

    // Forward pass: Calculate earliest start and finish times
    this.forwardPass(nodes, times);

    // Backward pass: Calculate latest start and finish times
    this.backwardPass(nodes, times);

    // Calculate slack
    for (const [id, taskTimes] of times) {
      taskTimes.slack = taskTimes.latestStart - taskTimes.earliestStart;
    }

    return times;
  }

  /**
   * Forward pass: Calculate earliest start/finish times
   */
  private forwardPass(
    nodes: Map<string, TaskNode>,
    times: Map<string, TaskTimes>
  ): void {
    // Topological sort
    const sorted = this.topologicalSort(nodes);

    for (const nodeId of sorted) {
      const node = nodes.get(nodeId)!;
      const taskTimes = times.get(nodeId)!;

      // Earliest start is the max of all predecessor earliest finishes
      if (node.dependencies.length === 0) {
        taskTimes.earliestStart = 0;
      } else {
        taskTimes.earliestStart = Math.max(
          ...node.dependencies.map(depId => {
            const depTimes = times.get(depId);
            return depTimes ? depTimes.earliestFinish : 0;
          })
        );
      }

      taskTimes.earliestFinish = taskTimes.earliestStart + node.duration;
    }
  }

  /**
   * Backward pass: Calculate latest start/finish times
   */
  private backwardPass(
    nodes: Map<string, TaskNode>,
    times: Map<string, TaskTimes>
  ): void {
    // Find project end time
    const projectEnd = Math.max(
      ...Array.from(times.values()).map(t => t.earliestFinish)
    );

    // Reverse topological sort
    const sorted = this.topologicalSort(nodes).reverse();

    // Find tasks with no successors (end tasks)
    const successors = this.buildSuccessorMap(nodes);

    for (const nodeId of sorted) {
      const node = nodes.get(nodeId)!;
      const taskTimes = times.get(nodeId)!;

      const nodeSuccessors = successors.get(nodeId) || [];

      if (nodeSuccessors.length === 0) {
        // End task: latest finish = project end
        taskTimes.latestFinish = projectEnd;
      } else {
        // Latest finish is the min of all successor latest starts
        taskTimes.latestFinish = Math.min(
          ...nodeSuccessors.map(succId => {
            const succTimes = times.get(succId);
            return succTimes ? succTimes.latestStart : projectEnd;
          })
        );
      }

      taskTimes.latestStart = taskTimes.latestFinish - node.duration;
    }
  }

  /**
   * Topological sort using DFS
   */
  private topologicalSort(nodes: Map<string, TaskNode>): string[] {
    const visited = new Set<string>();
    const stack: string[] = [];

    const dfs = (nodeId: string) => {
      visited.add(nodeId);

      const node = nodes.get(nodeId);
      if (node) {
        for (const depId of node.dependencies) {
          if (!visited.has(depId)) {
            dfs(depId);
          }
        }
      }

      stack.push(nodeId);
    };

    for (const nodeId of nodes.keys()) {
      if (!visited.has(nodeId)) {
        dfs(nodeId);
      }
    }

    return stack;
  }

  /**
   * Build successor map (reverse of dependencies)
   */
  private buildSuccessorMap(nodes: Map<string, TaskNode>): Map<string, string[]> {
    const successors = new Map<string, string[]>();

    for (const [nodeId, node] of nodes) {
      for (const depId of node.dependencies) {
        if (!successors.has(depId)) {
          successors.set(depId, []);
        }
        successors.get(depId)!.push(nodeId);
      }
    }

    return successors;
  }

  /**
   * Get project start date
   */
  private getProjectStartDate(tasks: any[]): Date {
    // Use earliest deadline or today
    const deadlines = tasks
      .map(t => t.deadlineDate)
      .filter(d => d !== null) as Date[];

    if (deadlines.length > 0) {
      return new Date(Math.min(...deadlines.map(d => d.getTime())));
    }

    return new Date();
  }

  /**
   * Add days to a date
   */
  private addDays(date: Date, days: number): Date {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
  }

  /**
   * Get all tasks on critical path (for highlighting in UI)
   */
  async getCriticalPathTaskIds(projectId: string): Promise<string[]> {
    const result = await this.calculateCriticalPath(projectId);
    return result.criticalTasks.map(t => t.id);
  }

  /**
   * Check if a specific task is on the critical path
   */
  async isTaskOnCriticalPath(taskId: string): Promise<boolean> {
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: { projectId: true },
    });

    if (!task) {
      throw new ApiError(404, 'TASK_NOT_FOUND', 'Task not found');
    }

    const criticalTaskIds = await this.getCriticalPathTaskIds(task.projectId);
    return criticalTaskIds.includes(taskId);
  }
}

export const criticalPathService = new CriticalPathService();
