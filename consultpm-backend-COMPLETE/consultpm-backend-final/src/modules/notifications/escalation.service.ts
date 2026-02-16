import { prisma } from '../../config/database';
import { logger } from '../../utils/logger';
import { differenceInDays, addDays, setHours, setMinutes } from 'date-fns';
import { notificationsService } from './notifications.service';

/**
 * Escalation Engine
 * 
 * Schedules and sends escalating notifications based on deadline proximity.
 * 
 * Schedule (Calendar Days, 24/7):
 * - 14 days before: Email daily at 8 AM
 * - 7 days before: Email + SMS daily at 8 AM
 * - 3 days before: Email + SMS twice daily (8 AM, 5 PM)
 * - Day of: Email + SMS every 4 hours (8 AM, 12 PM, 4 PM, 8 PM)
 * - Overdue: Email + SMS every 2 hours + admin escalation
 */

interface EscalationSchedule {
  daysBefore?: number; // null for overdue
  channels: { email: boolean; sms: boolean };
  frequency: 'daily' | 'twice_daily' | 'every_4_hours' | 'every_2_hours';
  times: string[]; // HH:mm format
  priority: 'normal' | 'high' | 'urgent';
  escalationLevel: number;
  notifyAdmin?: boolean;
}

export class EscalationEngine {
  private readonly schedule: EscalationSchedule[] = [
    {
      daysBefore: 14,
      channels: { email: true, sms: false },
      frequency: 'daily',
      times: ['08:00'],
      priority: 'normal',
      escalationLevel: 1,
    },
    {
      daysBefore: 7,
      channels: { email: true, sms: true },
      frequency: 'daily',
      times: ['08:00'],
      priority: 'high',
      escalationLevel: 2,
    },
    {
      daysBefore: 3,
      channels: { email: true, sms: true },
      frequency: 'twice_daily',
      times: ['08:00', '17:00'],
      priority: 'high',
      escalationLevel: 3,
    },
    {
      daysBefore: 0, // Day of deadline
      channels: { email: true, sms: true },
      frequency: 'every_4_hours',
      times: ['08:00', '12:00', '16:00', '20:00'],
      priority: 'urgent',
      escalationLevel: 4,
    },
    {
      daysBefore: -1, // Overdue (any negative number)
      channels: { email: true, sms: true },
      frequency: 'every_2_hours',
      times: ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00'],
      priority: 'urgent',
      escalationLevel: 5,
      notifyAdmin: true,
    },
  ];

  /**
   * Schedule notifications for all active tasks with deadlines
   */
  async scheduleTaskDeadlineNotifications(): Promise<{
    tasksProcessed: number;
    notificationsScheduled: number;
  }> {
    const now = new Date();
    
    // Get all active tasks with deadlines
    const tasks = await prisma.task.findMany({
      where: {
        status: { in: ['active', 'pending', 'in_progress'] },
        deadlineDate: { not: null },
        deletedAt: null,
        assignedTo: { not: null },
      },
      include: {
        assignee: {
          select: {
            id: true,
            email: true,
            phoneNumber: true,
            firstName: true,
            lastName: true,
          },
        },
        project: {
          select: { id: true, name: true },
        },
      },
    });

    let notificationsScheduled = 0;

    for (const task of tasks) {
      if (!task.deadlineDate || !task.assignee) continue;

      const daysUntilDeadline = differenceInDays(task.deadlineDate, now);
      
      // Determine which escalation level applies
      const escalationConfig = this.getEscalationConfig(daysUntilDeadline);
      if (!escalationConfig) continue;

      // Check if we've already sent notifications for this escalation level today
      const alreadySent = await this.hasNotificationBeenSentToday(
        task.id,
        task.assignee.id,
        escalationConfig.escalationLevel
      );

      if (alreadySent) continue;

      // Schedule notifications for each time slot
      for (const time of escalationConfig.times) {
        const [hours, minutes] = time.split(':').map(Number);
        let scheduledFor = setMinutes(setHours(now, hours), minutes);

        // If time has passed today, schedule for tomorrow
        if (scheduledFor < now) {
          scheduledFor = addDays(scheduledFor, 1);
        }

        await this.createTaskDeadlineNotification(
          task,
          escalationConfig,
          scheduledFor,
          daysUntilDeadline
        );

        notificationsScheduled++;
      }

      // If admin escalation needed
      if (escalationConfig.notifyAdmin && daysUntilDeadline < 0) {
        await this.notifyAdminOfOverdueTask(task, Math.abs(daysUntilDeadline));
      }
    }

    logger.info(
      `Scheduled ${notificationsScheduled} notifications for ${tasks.length} tasks`
    );

    return {
      tasksProcessed: tasks.length,
      notificationsScheduled,
    };
  }

  /**
   * Get escalation configuration for days until deadline
   */
  private getEscalationConfig(daysUntilDeadline: number): EscalationSchedule | null {
    // For overdue tasks (negative days)
    if (daysUntilDeadline < 0) {
      return this.schedule.find(s => s.daysBefore === -1) || null;
    }

    // Find exact match or closest lower bound
    const sorted = this.schedule
      .filter(s => s.daysBefore !== null && s.daysBefore !== -1)
      .sort((a, b) => (b.daysBefore || 0) - (a.daysBefore || 0));

    for (const config of sorted) {
      if (daysUntilDeadline >= (config.daysBefore || 0)) {
        return config;
      }
    }

    return null;
  }

  /**
   * Check if notification already sent today
   */
  private async hasNotificationBeenSentToday(
    taskId: string,
    userId: string,
    escalationLevel: number
  ): Promise<boolean> {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const count = await prisma.notification.count({
      where: {
        userId,
        relatedEntityType: 'task',
        relatedEntityId: taskId,
        escalationLevel,
        createdAt: { gte: startOfDay },
      },
    });

    return count > 0;
  }

  /**
   * Create task deadline notification
   */
  private async createTaskDeadlineNotification(
    task: any,
    config: EscalationSchedule,
    scheduledFor: Date,
    daysUntilDeadline: number
  ): Promise<void> {
    const isOverdue = daysUntilDeadline < 0;
    const daysAbs = Math.abs(daysUntilDeadline);

    let title: string;
    let message: string;

    if (isOverdue) {
      title = `OVERDUE: ${task.title}`;
      message = `Task "${task.title}" is ${daysAbs} day${daysAbs !== 1 ? 's' : ''} overdue. Immediate action required.`;
    } else if (daysUntilDeadline === 0) {
      title = `DUE TODAY: ${task.title}`;
      message = `Task "${task.title}" is due today. Please complete as soon as possible.`;
    } else {
      title = `Deadline Reminder: ${task.title}`;
      message = `Task "${task.title}" is due in ${daysAbs} day${daysAbs !== 1 ? 's' : ''}. Project: ${task.project.name}`;
    }

    await notificationsService.create({
      userId: task.assignee.id,
      notificationType: 'task_deadline',
      priority: config.priority as any,
      sendEmail: config.channels.email,
      sendSms: config.channels.sms,
      sendInApp: true,
      title,
      message,
      actionUrl: `/projects/${task.projectId}/tasks/${task.id}`,
      relatedEntityType: 'task',
      relatedEntityId: task.id,
      scheduledFor,
    });
  }

  /**
   * Notify admin of overdue task
   */
  private async notifyAdminOfOverdueTask(task: any, daysOverdue: number): Promise<void> {
    // Get admin users
    const admins = await prisma.user.findMany({
      where: {
        role: 'admin',
        isActive: true,
      },
      select: { id: true },
    });

    for (const admin of admins) {
      await notificationsService.create({
        userId: admin.id,
        notificationType: 'admin_escalation',
        priority: 'urgent',
        sendEmail: true,
        sendSms: false,
        sendInApp: true,
        title: `Task Overdue: ${task.title}`,
        message: `Task "${task.title}" assigned to ${task.assignee.firstName} ${task.assignee.lastName} is ${daysOverdue} days overdue. Intervention may be required.`,
        actionUrl: `/projects/${task.projectId}/tasks/${task.id}`,
        relatedEntityType: 'task',
        relatedEntityId: task.id,
        scheduledFor: new Date(),
      });
    }
  }

  /**
   * Schedule document approval reminders
   */
  async scheduleDocumentApprovalReminders(): Promise<number> {
    const now = new Date();
    const threeDaysAgo = addDays(now, -3);

    // Get pending approvals older than 3 days
    const pendingApprovals = await prisma.documentApproval.findMany({
      where: {
        approvalStatus: 'pending',
        createdAt: { lt: threeDaysAgo },
      },
      include: {
        document: {
          include: {
            project: {
              include: {
                client: {
                  include: {
                    users: {
                      where: {
                        role: 'client',
                        isActive: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    let count = 0;

    for (const approval of pendingApprovals) {
      const daysPending = differenceInDays(now, approval.createdAt);
      
      // Send reminders to all client users
      for (const clientUser of approval.document.project.client.users) {
        await notificationsService.create({
          userId: clientUser.id,
          notificationType: 'approval_reminder',
          priority: daysPending > 7 ? 'urgent' : 'high',
          sendEmail: true,
          sendSms: daysPending > 7,
          sendInApp: true,
          title: 'Document Approval Pending',
          message: `Document "${approval.document.name}" has been pending approval for ${daysPending} days. Please review and approve or reject.`,
          actionUrl: `/documents/${approval.documentId}/approval/${approval.id}`,
          relatedEntityType: 'document',
          relatedEntityId: approval.documentId,
          scheduledFor: now,
        });

        count++;
      }
    }

    logger.info(`Scheduled ${count} document approval reminders`);
    return count;
  }

  /**
   * Get escalation statistics
   */
  async getEscalationStats(): Promise<{
    activeEscalations: number;
    byLevel: Record<number, number>;
    overdueTasksCount: number;
    pendingApprovalsCount: number;
  }> {
    const [escalations, overdueTasks, pendingApprovals] = await Promise.all([
      prisma.notification.groupBy({
        by: ['escalationLevel'],
        where: {
          isEscalation: true,
          status: 'pending',
        },
        _count: true,
      }),
      prisma.task.count({
        where: {
          deadlineDate: { lt: new Date() },
          status: { in: ['active', 'pending', 'in_progress'] },
          deletedAt: null,
        },
      }),
      prisma.documentApproval.count({
        where: { approvalStatus: 'pending' },
      }),
    ]);

    const byLevel: Record<number, number> = {};
    let activeEscalations = 0;

    for (const group of escalations) {
      byLevel[group.escalationLevel] = group._count;
      activeEscalations += group._count;
    }

    return {
      activeEscalations,
      byLevel,
      overdueTasksCount: overdueTasks,
      pendingApprovalsCount: pendingApprovals,
    };
  }
}

export const escalationEngine = new EscalationEngine();
