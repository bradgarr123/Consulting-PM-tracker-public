import { Notification, NotificationPriority, Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { ApiError } from '../../types/shared';
import { logger } from '../../utils/logger';

export interface CreateNotificationInput {
  userId: string;
  notificationType: string;
  priority: NotificationPriority;
  sendEmail: boolean;
  sendSms: boolean;
  sendInApp: boolean;
  title: string;
  message: string;
  actionUrl?: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
  scheduledFor?: Date;
}

export class NotificationsService {
  async create(input: CreateNotificationInput): Promise<Notification> {
    const notification = await prisma.notification.create({
      data: {
        userId: input.userId,
        notificationType: input.notificationType,
        priority: input.priority,
        sendEmail: input.sendEmail,
        sendSms: input.sendSms,
        sendInApp: input.sendInApp,
        title: input.title,
        message: input.message,
        actionUrl: input.actionUrl,
        relatedEntityType: input.relatedEntityType,
        relatedEntityId: input.relatedEntityId,
        status: 'pending',
        scheduledFor: input.scheduledFor || new Date(),
        isEscalation: false,
        escalationLevel: 0,
      },
    });

    logger.info(`Notification created: ${notification.id}`);
    return notification;
  }

  async getUserNotifications(userId: string, unreadOnly: boolean = false): Promise<Notification[]> {
    const where: Prisma.NotificationWhereInput = { userId, sendInApp: true };
    if (unreadOnly) where.readAt = null;

    return prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async markAsRead(notificationId: string, userId: string): Promise<void> {
    const notif = await prisma.notification.findUnique({ where: { id: notificationId } });
    if (!notif) throw new ApiError(404, 'NOT_FOUND', 'Notification not found');
    if (notif.userId !== userId) throw new ApiError(403, 'FORBIDDEN', 'Access denied');

    await prisma.notification.update({
      where: { id: notificationId },
      data: { readAt: new Date() },
    });
  }

  async getPendingNotifications(limit: number = 100): Promise<Notification[]> {
    return prisma.notification.findMany({
      where: { status: 'pending', scheduledFor: { lte: new Date() } },
      orderBy: { scheduledFor: 'asc' },
      take: limit,
    });
  }

  async updateAfterSend(id: string, success: boolean, error?: string): Promise<void> {
    await prisma.notification.update({
      where: { id },
      data: {
        status: success ? 'sent' : 'failed',
        errorMessage: error,
        emailSentAt: success ? new Date() : undefined,
      },
    });
  }
}

export const notificationsService = new NotificationsService();
