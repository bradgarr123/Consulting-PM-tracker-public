import { prisma } from '../../config/database';
import { HealthStatus } from '@prisma/client';
import { HealthCalculation, HealthFactors } from '../../types/shared';
import { logger } from '../../utils/logger';
import { differenceInDays } from 'date-fns';

/**
 * Health Scoring Service
 * 
 * Calculates project health based on multiple factors:
 * - Overdue tasks
 * - Tasks due soon
 * - Proximity to hearing dates
 * - Documents pending approval
 * - Document rejection rate
 */
export class HealthService {
  /**
   * Calculate health for a single project
   */
  async calculateProjectHealth(projectId: string): Promise<HealthCalculation> {
    const now = new Date();

    // Initialize score at 100 (perfect health)
    let score = 100;

    // Gather factors
    const factors: HealthFactors = {
      overdueTasksCount: 0,
      tasksDueSoonCount: 0,
      hearingProximityDays: null,
      documentsPendingApprovalCount: 0,
      rejectionCount: 0,
    };

    // Factor 1: Overdue tasks (critical impact)
    const overdueTasks = await prisma.task.findMany({
      where: {
        projectId,
        deadlineDate: { lt: now },
        status: { notIn: ['completed', 'cancelled'] },
        deletedAt: null,
      },
    });

    factors.overdueTasksCount = overdueTasks.length;
    score -= overdueTasks.length * 15; // -15 points per overdue task

    // Factor 2: Tasks due within 3 days
    const threeDaysFromNow = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    const tasksDueSoon = await prisma.task.findMany({
      where: {
        projectId,
        deadlineDate: {
          gte: now,
          lte: threeDaysFromNow,
        },
        status: { notIn: ['completed', 'cancelled'] },
        deletedAt: null,
      },
    });

    factors.tasksDueSoonCount = tasksDueSoon.length;
    score -= tasksDueSoon.length * 5; // -5 points per upcoming task

    // Factor 3: Hearing date proximity
    const nextHearing = await prisma.task.findFirst({
      where: {
        projectId,
        deadlineType: 'hard',
        deadlineDate: { gte: now },
        status: { notIn: ['completed', 'cancelled'] },
        deletedAt: null,
      },
      orderBy: { deadlineDate: 'asc' },
      select: { deadlineDate: true },
    });

    if (nextHearing?.deadlineDate) {
      const daysUntilHearing = differenceInDays(nextHearing.deadlineDate, now);
      factors.hearingProximityDays = daysUntilHearing;

      if (daysUntilHearing <= 7) {
        // Critical: hearing within a week
        score -= 20;
      } else if (daysUntilHearing <= 14) {
        // Warning: hearing within 2 weeks
        score -= 10;
      }
    }

    // Factor 4: Documents pending approval on critical path
    // Get critical path task IDs (simplified - actual implementation in critical-path service)
    const criticalPathTasks = await this.getCriticalPathTaskIds(projectId);

    const pendingDocsOnCriticalPath = await prisma.document.count({
      where: {
        projectId,
        approvalStatus: 'pending_approval',
        deletedAt: null,
      },
    });

    factors.documentsPendingApprovalCount = pendingDocsOnCriticalPath;
    score -= pendingDocsOnCriticalPath * 10; // -10 points per pending doc

    // Factor 5: Document rejection rate (last 30 days)
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const recentRejections = await prisma.documentApproval.count({
      where: {
        document: { projectId },
        approvalStatus: 'rejected',
        approvedAt: { gte: thirtyDaysAgo },
      },
    });

    factors.rejectionCount = recentRejections;
    score -= recentRejections * 5; // -5 points per rejection

    // Normalize score to 0-100 range
    const normalizedScore = Math.max(0, Math.min(100, score));

    // Determine health status based on score
    let healthStatus: HealthStatus;
    if (normalizedScore >= 70) {
      healthStatus = 'green';
    } else if (normalizedScore >= 40) {
      healthStatus = 'yellow';
    } else {
      healthStatus = 'red';
    }

    // Generate recommendations
    const recommendations = this.generateRecommendations(factors, normalizedScore);

    const result: HealthCalculation = {
      healthStatus,
      healthScore: normalizedScore,
      factors,
      recommendations,
      calculatedAt: now,
    };

    // Update project with new health status
    await prisma.project.update({
      where: { id: projectId },
      data: {
        healthStatus,
        healthLastCalculatedAt: now,
      },
    });

    logger.info(
      `Health calculated for project ${projectId}: ${healthStatus} (score: ${normalizedScore})`
    );

    return result;
  }

  /**
   * Calculate health for all active projects
   */
  async calculateAllProjectHealth(): Promise<Map<string, HealthCalculation>> {
    const projects = await prisma.project.findMany({
      where: {
        status: 'active',
        deletedAt: null,
      },
      select: { id: true },
    });

    const results = new Map<string, HealthCalculation>();

    for (const project of projects) {
      try {
        const health = await this.calculateProjectHealth(project.id);
        results.set(project.id, health);
      } catch (error) {
        logger.error(`Failed to calculate health for project ${project.id}:`, error);
      }
    }

    logger.info(`Health calculated for ${results.size} projects`);

    return results;
  }

  /**
   * Generate actionable recommendations based on health factors
   */
  private generateRecommendations(factors: HealthFactors, score: number): string[] {
    const recommendations: string[] = [];

    if (factors.overdueTasksCount > 0) {
      recommendations.push(
        `${factors.overdueTasksCount} task${factors.overdueTasksCount > 1 ? 's are' : ' is'} overdue - immediate attention required`
      );
    }

    if (factors.tasksDueSoonCount > 3) {
      recommendations.push(
        `${factors.tasksDueSoonCount} tasks due within 3 days - prioritize these tasks`
      );
    }

    if (factors.hearingProximityDays !== null) {
      if (factors.hearingProximityDays <= 7) {
        recommendations.push(
          `Critical: Hearing date in ${factors.hearingProximityDays} days - ensure all prep tasks are complete`
        );
      } else if (factors.hearingProximityDays <= 14) {
        recommendations.push(
          `Hearing date in ${factors.hearingProximityDays} days - ensure all prep tasks are on track`
        );
      }
    }

    if (factors.documentsPendingApprovalCount > 2) {
      recommendations.push(
        `${factors.documentsPendingApprovalCount} documents awaiting approval - follow up with client`
      );
    }

    if (factors.rejectionCount > 3) {
      recommendations.push(
        `High document rejection rate (${factors.rejectionCount} in last 30 days) - review quality standards with team`
      );
    }

    if (score < 40) {
      recommendations.push(
        'Project health is critical - schedule immediate review with team and client'
      );
    } else if (score < 70) {
      recommendations.push(
        'Project needs attention - review timeline and resource allocation'
      );
    }

    if (recommendations.length === 0) {
      recommendations.push('Project is on track - maintain current momentum');
    }

    return recommendations;
  }

  /**
   * Get critical path task IDs (simplified version)
   * Full implementation will be in critical-path service
   */
  private async getCriticalPathTaskIds(projectId: string): Promise<string[]> {
    // Simplified: Return tasks that are on the path to hard deadlines
    const hardDeadlineTasks = await prisma.task.findMany({
      where: {
        projectId,
        deadlineType: 'hard',
        status: { notIn: ['completed', 'cancelled'] },
        deletedAt: null,
      },
      select: { id: true },
    });

    return hardDeadlineTasks.map(t => t.id);
  }

  /**
   * Get health trends for a project over time
   */
  async getHealthTrends(
    projectId: string,
    days: number = 30
  ): Promise<Array<{ date: Date; healthStatus: HealthStatus; score: number }>> {
    // This would require storing historical health calculations
    // For now, return current health only
    const current = await this.calculateProjectHealth(projectId);

    return [
      {
        date: current.calculatedAt,
        healthStatus: current.healthStatus,
        score: current.healthScore,
      },
    ];
  }
}

export const healthService = new HealthService();
