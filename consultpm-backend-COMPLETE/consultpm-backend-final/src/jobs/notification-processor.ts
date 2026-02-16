import Queue from 'bull';
import { notificationsService } from '../modules/notifications/notifications.service';
import { emailService } from '../modules/notifications/email.service';
import { smsService } from '../modules/notifications/sms.service';
import { escalationEngine } from '../modules/notifications/escalation.service';
import { logger } from '../utils/logger';
import { prisma } from '../config/database';

const notificationQueue = new Queue('notifications', process.env.REDIS_URL || 'redis://localhost:6379');

notificationQueue.process(async (job) => {
  const pending = await notificationsService.getPendingNotifications(50);
  
  for (const notif of pending) {
    const user = await prisma.user.findUnique({
      where: { id: notif.userId },
      select: { email: true, phoneNumber: true },
    });

    if (!user) continue;

    if (notif.sendEmail && user.email) {
      await emailService.send({
        to: user.email,
        subject: notif.title,
        text: notif.message,
      });
    }

    if (notif.sendSms && user.phoneNumber) {
      await smsService.send({
        to: user.phoneNumber,
        message: `${notif.title}: ${notif.message}`.substring(0, 160),
      });
    }

    await notificationsService.updateAfterSend(notif.id, true);
  }

  return { processed: pending.length };
});

const escalationQueue = new Queue('escalations', process.env.REDIS_URL || 'redis://localhost:6379');

escalationQueue.process(async () => {
  const taskResult = await escalationEngine.scheduleTaskDeadlineNotifications();
  const docResult = await escalationEngine.scheduleDocumentApprovalReminders();
  return { taskNotifications: taskResult.notificationsScheduled, documentReminders: docResult };
});

export function startNotificationJobs() {
  notificationQueue.add({}, { repeat: { cron: '*/2 * * * *' } });
  escalationQueue.add({}, { repeat: { cron: '0 * * * *' } });
  logger.info('Notification jobs started');
}

export { notificationQueue, escalationQueue };
