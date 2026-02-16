import { Response } from 'express';
import { AuthRequest } from '../../types/shared';
import { notificationsService } from './notifications.service';
import { escalationEngine } from './escalation.service';

export class NotificationsController {
  async getNotifications(req: AuthRequest, res: Response): Promise<void> {
    const unreadOnly = req.query.unreadOnly === 'true';
    const notifications = await notificationsService.getUserNotifications(req.user!.userId, unreadOnly);
    res.json({ success: true, data: notifications });
  }

  async markAsRead(req: AuthRequest, res: Response): Promise<void> {
    await notificationsService.markAsRead(req.params.id, req.user!.userId);
    res.json({ success: true, data: { message: 'Marked as read' } });
  }

  async getEscalationStats(req: AuthRequest, res: Response): Promise<void> {
    const stats = await escalationEngine.getEscalationStats();
    res.json({ success: true, data: stats });
  }
}

export const notificationsController = new NotificationsController();
