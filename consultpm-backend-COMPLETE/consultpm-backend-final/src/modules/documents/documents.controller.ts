import { Response } from 'express';
import { AuthRequest } from '../../types/shared';
import { documentsService } from './documents.service';
import { googleDriveService } from './google-drive.service';
import { versionService } from './version.service';
import { approvalService } from './approval.service';

export class DocumentsController {
  async create(req: AuthRequest, res: Response): Promise<void> {
    const doc = await documentsService.create(req.body, req.user!.userId);
    res.status(201).json({ success: true, data: doc, meta: { timestamp: new Date().toISOString() } });
  }

  async getById(req: AuthRequest, res: Response): Promise<void> {
    const doc = await documentsService.getById(req.params.id, req.user!.userId, req.user!.role, req.user!.clientId);
    res.json({ success: true, data: doc, meta: { timestamp: new Date().toISOString() } });
  }

  async checkOut(req: AuthRequest, res: Response): Promise<void> {
    const result = await googleDriveService.checkOut(req.params.id, req.user!.userId);
    res.json({ success: true, data: result, meta: { timestamp: new Date().toISOString() } });
  }

  async checkIn(req: AuthRequest, res: Response): Promise<void> {
    const result = await googleDriveService.checkIn(req.params.id, req.user!.userId);
    res.json({ success: true, data: result, meta: { timestamp: new Date().toISOString() } });
  }

  async extendLock(req: AuthRequest, res: Response): Promise<void> {
    const result = await googleDriveService.extendLock(req.params.id, req.user!.userId);
    res.json({ success: true, data: result, meta: { timestamp: new Date().toISOString() } });
  }

  async getLockStatus(req: AuthRequest, res: Response): Promise<void> {
    const status = await googleDriveService.getLockStatus(req.params.id);
    res.json({ success: true, data: status, meta: { timestamp: new Date().toISOString() } });
  }

  async getVersions(req: AuthRequest, res: Response): Promise<void> {
    const versions = await versionService.getVersions(req.params.id);
    res.json({ success: true, data: versions, meta: { timestamp: new Date().toISOString() } });
  }

  async getVersionDownload(req: AuthRequest, res: Response): Promise<void> {
    const { url, expiresAt } = await versionService.getVersionDownloadUrl(req.params.versionId);
    res.json({ success: true, data: { url, expiresAt }, meta: { timestamp: new Date().toISOString() } });
  }

  async restoreVersion(req: AuthRequest, res: Response): Promise<void> {
    const result = await versionService.restoreVersion(req.params.id, req.body.versionId, req.user!.userId);
    res.json({ success: true, data: result, meta: { timestamp: new Date().toISOString() } });
  }

  async submitForApproval(req: AuthRequest, res: Response): Promise<void> {
    const result = await approvalService.submitForApproval(req.params.id, req.body.versionId, req.user!.userId, req.body.notes);
    res.json({ success: true, data: result, meta: { timestamp: new Date().toISOString() } });
  }

  async approve(req: AuthRequest, res: Response): Promise<void> {
    const result = await approvalService.approve(req.params.approvalId, req.user!.userId, req.body.comments);
    res.json({ success: true, data: result, meta: { timestamp: new Date().toISOString() } });
  }

  async reject(req: AuthRequest, res: Response): Promise<void> {
    const result = await approvalService.reject(req.params.approvalId, req.user!.userId, req.body.comments);
    res.json({ success: true, data: result, meta: { timestamp: new Date().toISOString() } });
  }

  async getApprovalHistory(req: AuthRequest, res: Response): Promise<void> {
    const history = await approvalService.getApprovalHistory(req.params.id);
    res.json({ success: true, data: history, meta: { timestamp: new Date().toISOString() } });
  }

  async getPendingApprovals(req: AuthRequest, res: Response): Promise<void> {
    const pending = await approvalService.getPendingApprovals(req.user!.userId, req.user!.clientId!);
    res.json({ success: true, data: pending, meta: { timestamp: new Date().toISOString() } });
  }
}

export const documentsController = new DocumentsController();
