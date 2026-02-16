import { prisma } from '../../config/database';
import { ApiError } from '../../types/shared';
import { logger } from '../../utils/logger';

/**
 * Task Dependencies Service
 * 
 * Manages dependencies between tasks (finish-to-start, start-to-start, etc.)
 * and ensures no circular dependencies are created.
 */

export interface CreateDependencyInput {
  predecessorTaskId: string;
  successorTaskId: string;
  dependencyType?: 'finish_to_start' | 'start_to_start' | 'finish_to_finish' | 'start_to_finish';
  conditionValue?: string; // Required outcome from predecessor
  lagDays?: number; // Buffer days between tasks
}

export class DependenciesService {
  /**
   * Create a task dependency
   */
  async create(input: CreateDependencyInput): Promise<{
    id: string;
    predecessorTask: { id: string; title: string };
    successorTask: { id: string; title: string };
    dependencyType: string;
  }> {
    // Validate both tasks exist and belong to same project
    const [predecessorTask, successorTask] = await Promise.all([
      prisma.task.findUnique({
        where: { id: input.predecessorTaskId },
        select: { id: true, title: true, projectId: true },
      }),
      prisma.task.findUnique({
        where: { id: input.successorTaskId },
        select: { id: true, title: true, projectId: true },
      }),
    ]);

    if (!predecessorTask) {
      throw new ApiError(404, 'PREDECESSOR_NOT_FOUND', 'Predecessor task not found');
    }

    if (!successorTask) {
      throw new ApiError(404, 'SUCCESSOR_NOT_FOUND', 'Successor task not found');
    }

    if (predecessorTask.projectId !== successorTask.projectId) {
      throw new ApiError(
        400,
        'CROSS_PROJECT_DEPENDENCY',
        'Tasks must belong to the same project'
      );
    }

    // Check for self-dependency
    if (input.predecessorTaskId === input.successorTaskId) {
      throw new ApiError(
        400,
        'SELF_DEPENDENCY',
        'A task cannot depend on itself'
      );
    }

    // Check if dependency already exists
    const existingDep = await prisma.taskDependency.findFirst({
      where: {
        predecessorTaskId: input.predecessorTaskId,
        successorTaskId: input.successorTaskId,
      },
    });

    if (existingDep) {
      throw new ApiError(
        409,
        'DEPENDENCY_EXISTS',
        'This dependency already exists'
      );
    }

    // Check for circular dependencies BEFORE creating
    const wouldCreateCycle = await this.wouldCreateCycle(
      input.predecessorTaskId,
      input.successorTaskId,
      predecessorTask.projectId
    );

    if (wouldCreateCycle) {
      throw new ApiError(
        400,
        'CIRCULAR_DEPENDENCY',
        'Creating this dependency would create a circular dependency'
      );
    }

    // Create dependency
    const dependency = await prisma.taskDependency.create({
      data: {
        predecessorTaskId: input.predecessorTaskId,
        successorTaskId: input.successorTaskId,
        dependencyType: input.dependencyType || 'finish_to_start',
        conditionValue: input.conditionValue,
        lagDays: input.lagDays || 0,
      },
      include: {
        predecessorTask: {
          select: { id: true, title: true },
        },
        successorTask: {
          select: { id: true, title: true },
        },
      },
    });

    logger.info(
      `Dependency created: ${predecessorTask.title} → ${successorTask.title} (${dependency.dependencyType})`
    );

    return dependency;
  }

  /**
   * Delete a dependency
   */
  async delete(dependencyId: string): Promise<void> {
    const dependency = await prisma.taskDependency.findUnique({
      where: { id: dependencyId },
    });

    if (!dependency) {
      throw new ApiError(404, 'DEPENDENCY_NOT_FOUND', 'Dependency not found');
    }

    await prisma.taskDependency.delete({
      where: { id: dependencyId },
    });

    logger.info(`Dependency deleted: ${dependencyId}`);
  }

  /**
   * Get all dependencies for a task
   */
  async getTaskDependencies(taskId: string): Promise<{
    predecessors: Array<{
      id: string;
      task: { id: string; title: string; status: string };
      dependencyType: string;
      lagDays: number;
    }>;
    successors: Array<{
      id: string;
      task: { id: string; title: string; status: string };
      dependencyType: string;
      lagDays: number;
    }>;
  }> {
    const [predecessors, successors] = await Promise.all([
      prisma.taskDependency.findMany({
        where: { successorTaskId: taskId },
        include: {
          predecessorTask: {
            select: { id: true, title: true, status: true },
          },
        },
      }),
      prisma.taskDependency.findMany({
        where: { predecessorTaskId: taskId },
        include: {
          successorTask: {
            select: { id: true, title: true, status: true },
          },
        },
      }),
    ]);

    return {
      predecessors: predecessors.map(p => ({
        id: p.id,
        task: p.predecessorTask,
        dependencyType: p.dependencyType,
        lagDays: p.lagDays,
      })),
      successors: successors.map(s => ({
        id: s.id,
        task: s.successorTask,
        dependencyType: s.dependencyType,
        lagDays: s.lagDays,
      })),
    };
  }

  /**
   * Check if adding a dependency would create a cycle
   */
  private async wouldCreateCycle(
    fromTaskId: string,
    toTaskId: string,
    projectId: string
  ): Promise<boolean> {
    // Get all dependencies for the project
    const dependencies = await prisma.taskDependency.findMany({
      where: {
        OR: [
          { predecessorTask: { projectId } },
          { successorTask: { projectId } },
        ],
      },
      select: {
        predecessorTaskId: true,
        successorTaskId: true,
      },
    });

    // Build adjacency list
    const graph = new Map<string, Set<string>>();
    
    for (const dep of dependencies) {
      if (!graph.has(dep.predecessorTaskId)) {
        graph.set(dep.predecessorTaskId, new Set());
      }
      graph.get(dep.predecessorTaskId)!.add(dep.successorTaskId);
    }

    // Add the proposed new edge
    if (!graph.has(fromTaskId)) {
      graph.set(fromTaskId, new Set());
    }
    graph.get(fromTaskId)!.add(toTaskId);

    // Check for cycle using DFS
    return this.hasCycleDFS(graph, toTaskId, fromTaskId, new Set());
  }

  /**
   * DFS to detect cycles
   */
  private hasCycleDFS(
    graph: Map<string, Set<string>>,
    start: string,
    target: string,
    visited: Set<string>
  ): boolean {
    if (start === target && visited.size > 0) {
      return true; // Cycle found
    }

    if (visited.has(start)) {
      return false; // Already visited this node in this path
    }

    visited.add(start);

    const neighbors = graph.get(start);
    if (neighbors) {
      for (const neighbor of neighbors) {
        if (this.hasCycleDFS(graph, neighbor, target, new Set(visited))) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Get dependency graph for visualization
   */
  async getDependencyGraph(projectId: string): Promise<{
    nodes: Array<{ id: string; title: string; status: string }>;
    edges: Array<{
      from: string;
      to: string;
      type: string;
      lagDays: number;
    }>;
  }> {
    const tasks = await prisma.task.findMany({
      where: { projectId, deletedAt: null },
      select: { id: true, title: true, status: true },
    });

    const dependencies = await prisma.taskDependency.findMany({
      where: {
        predecessorTask: { projectId },
      },
      select: {
        predecessorTaskId: true,
        successorTaskId: true,
        dependencyType: true,
        lagDays: true,
      },
    });

    return {
      nodes: tasks.map(t => ({
        id: t.id,
        title: t.title,
        status: t.status,
      })),
      edges: dependencies.map(d => ({
        from: d.predecessorTaskId,
        to: d.successorTaskId,
        type: d.dependencyType,
        lagDays: d.lagDays,
      })),
    };
  }

  /**
   * Validate all dependencies in a project
   */
  async validateProjectDependencies(projectId: string): Promise<{
    isValid: boolean;
    errors: string[];
  }> {
    const errors: string[] = [];

    // Get all dependencies
    const dependencies = await prisma.taskDependency.findMany({
      where: {
        predecessorTask: { projectId },
      },
      include: {
        predecessorTask: { select: { id: true, title: true, deletedAt: true } },
        successorTask: { select: { id: true, title: true, deletedAt: true } },
      },
    });

    // Check for dependencies to deleted tasks
    for (const dep of dependencies) {
      if (dep.predecessorTask.deletedAt) {
        errors.push(
          `Dependency references deleted predecessor task: ${dep.predecessorTask.title}`
        );
      }
      if (dep.successorTask.deletedAt) {
        errors.push(
          `Dependency references deleted successor task: ${dep.successorTask.title}`
        );
      }
    }

    // Check for circular dependencies
    const graph = new Map<string, Set<string>>();
    for (const dep of dependencies) {
      if (!graph.has(dep.predecessorTaskId)) {
        graph.set(dep.predecessorTaskId, new Set());
      }
      graph.get(dep.predecessorTaskId)!.add(dep.successorTaskId);
    }

    const hasCycle = this.detectCycleInGraph(graph);
    if (hasCycle) {
      errors.push('Circular dependency detected in project');
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }

  /**
   * Detect if graph has any cycles
   */
  private detectCycleInGraph(graph: Map<string, Set<string>>): boolean {
    const visited = new Set<string>();
    const recursionStack = new Set<string>();

    const hasCycleDFS = (nodeId: string): boolean => {
      visited.add(nodeId);
      recursionStack.add(nodeId);

      const neighbors = graph.get(nodeId);
      if (neighbors) {
        for (const neighbor of neighbors) {
          if (!visited.has(neighbor)) {
            if (hasCycleDFS(neighbor)) {
              return true;
            }
          } else if (recursionStack.has(neighbor)) {
            return true;
          }
        }
      }

      recursionStack.delete(nodeId);
      return false;
    };

    for (const nodeId of graph.keys()) {
      if (!visited.has(nodeId)) {
        if (hasCycleDFS(nodeId)) {
          return true;
        }
      }
    }

    return false;
  }
}

export const dependenciesService = new DependenciesService();
