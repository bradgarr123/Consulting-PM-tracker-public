import { google } from 'googleapis';
import { prisma } from '../../config/database';
import { storage, driveServiceAccount } from '../../config/google-cloud';
import { ApiError } from '../../types/shared';
import { logger } from '../../utils/logger';
import { addMinutes, addHours } from 'date-fns';

/**
 * Google Drive Service
 * Handles document editing with Google Drive integration and file locking
 */
export class GoogleDriveService {
  private drive: any;
  private readonly LOCK_DURATION_HOURS = 2;
  private readonly LOCK_WARNING_MINUTES = 105; // 1hr 45min (15min before expiry)

  constructor() {
    // Initialize Google Drive API client
    const auth = new google.auth.JWT({
      email: driveServiceAccount.client_email,
      key: driveServiceAccount.private_key,
      scopes: [
        'https://www.googleapis.com/auth/drive',
        'https://www.googleapis.com/auth/drive.file',
      ],
    });

    this.drive = google.drive({ version: 'v3', auth });
  }

  /**
   * Check out document for editing (acquire lock)
   */
  async checkOut(documentId: string, userId: string): Promise<{
    editUrl: string;
    lockExpiresAt: Date;
    warningAt: Date;
  }> {
    const document = await prisma.document.findUnique({
      where: { id: documentId },
      include: { lockedByUser: true },
    });

    if (!document) {
      throw new ApiError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
    }

    // Check if already locked
    if (document.lockedBy) {
      const now = new Date();
      
      // Check if lock has expired
      if (document.lockExpiresAt && document.lockExpiresAt > now) {
        // Lock is still valid
        if (document.lockedBy !== userId) {
          throw new ApiError(
            423,
            'DOCUMENT_LOCKED',
            `Document is locked by ${document.lockedByUser?.firstName} ${document.lockedByUser?.lastName} until ${document.lockExpiresAt.toISOString()}`
          );
        }
        // Same user - extend lock
        return this.extendLock(documentId, userId);
      }
      
      // Lock expired - release it first
      await this.releaseLock(documentId);
    }

    // Acquire lock
    const lockExpiresAt = addHours(new Date(), this.LOCK_DURATION_HOURS);
    const warningAt = addMinutes(new Date(), this.LOCK_WARNING_MINUTES);

    await prisma.document.update({
      where: { id: documentId },
      data: {
        lockedBy: userId,
        lockedAt: new Date(),
        lockExpiresAt,
      },
    });

    // Get or create Google Drive file
    const driveFileId = await this.getOrCreateDriveFile(document);

    // Generate edit URL
    const editUrl = `https://docs.google.com/document/d/${driveFileId}/edit`;

    logger.info(`Document checked out: ${documentId} by user ${userId}, lock expires at ${lockExpiresAt}`);

    // TODO: Schedule lock expiry warning notification
    // TODO: Schedule lock expiry job

    return {
      editUrl,
      lockExpiresAt,
      warningAt,
    };
  }

  /**
   * Check in document (save version and release lock)
   */
  async checkIn(documentId: string, userId: string): Promise<{
    versionNumber: number;
    versionId: string;
  }> {
    const document = await prisma.document.findUnique({
      where: { id: documentId },
    });

    if (!document) {
      throw new ApiError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
    }

    // Verify user has the lock
    if (!document.lockedBy || document.lockedBy !== userId) {
      throw new ApiError(403, 'NOT_LOCKED_BY_USER', 'You do not have this document checked out');
    }

    // Export from Google Drive to GCS
    const versionInfo = await this.saveVersion(document, userId);

    // Release lock
    await this.releaseLock(documentId);

    logger.info(`Document checked in: ${documentId} by user ${userId}, version ${versionInfo.versionNumber}`);

    return versionInfo;
  }

  /**
   * Extend lock duration
   */
  async extendLock(documentId: string, userId: string): Promise<{
    editUrl: string;
    lockExpiresAt: Date;
    warningAt: Date;
  }> {
    const document = await prisma.document.findUnique({
      where: { id: documentId },
    });

    if (!document) {
      throw new ApiError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
    }

    if (!document.lockedBy || document.lockedBy !== userId) {
      throw new ApiError(403, 'NOT_LOCKED_BY_USER', 'You do not have this document checked out');
    }

    const lockExpiresAt = addHours(new Date(), this.LOCK_DURATION_HOURS);
    const warningAt = addMinutes(new Date(), this.LOCK_WARNING_MINUTES);

    await prisma.document.update({
      where: { id: documentId },
      data: { lockExpiresAt },
    });

    const editUrl = `https://docs.google.com/document/d/${document.googleDriveFileId}/edit`;

    logger.info(`Document lock extended: ${documentId} by user ${userId}`);

    return {
      editUrl,
      lockExpiresAt,
      warningAt,
    };
  }

  /**
   * Force release lock (admin only)
   */
  async forceRelease(documentId: string, adminUserId: string): Promise<void> {
    await this.releaseLock(documentId);
    logger.warn(`Document lock force released: ${documentId} by admin ${adminUserId}`);
  }

  /**
   * Get lock status
   */
  async getLockStatus(documentId: string): Promise<{
    isLocked: boolean;
    lockedBy?: string;
    lockedByUser?: { firstName: string; lastName: string; email: string };
    lockedAt?: Date;
    lockExpiresAt?: Date;
    timeRemainingMinutes?: number;
  }> {
    const document = await prisma.document.findUnique({
      where: { id: documentId },
      include: {
        lockedByUser: {
          select: { firstName: true, lastName: true, email: true },
        },
      },
    });

    if (!document) {
      throw new ApiError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
    }

    if (!document.lockedBy || !document.lockExpiresAt) {
      return { isLocked: false };
    }

    const now = new Date();
    const isLocked = document.lockExpiresAt > now;

    if (!isLocked) {
      // Lock expired - clean it up
      await this.releaseLock(documentId);
      return { isLocked: false };
    }

    const timeRemainingMinutes = Math.floor(
      (document.lockExpiresAt.getTime() - now.getTime()) / (1000 * 60)
    );

    return {
      isLocked: true,
      lockedBy: document.lockedBy,
      lockedByUser: document.lockedByUser || undefined,
      lockedAt: document.lockedAt || undefined,
      lockExpiresAt: document.lockExpiresAt,
      timeRemainingMinutes,
    };
  }

  /**
   * Get or create Google Drive file for document
   */
  private async getOrCreateDriveFile(document: any): Promise<string> {
    if (document.googleDriveFileId) {
      // Verify file exists
      try {
        await this.drive.files.get({ fileId: document.googleDriveFileId });
        return document.googleDriveFileId;
      } catch (error) {
        logger.warn(`Google Drive file not found: ${document.googleDriveFileId}, creating new one`);
      }
    }

    // Create new Google Doc
    const fileMetadata = {
      name: document.name,
      mimeType: 'application/vnd.google-apps.document',
    };

    const file = await this.drive.files.create({
      requestBody: fileMetadata,
      fields: 'id',
    });

    const driveFileId = file.data.id;

    // Update document with Drive file ID
    await prisma.document.update({
      where: { id: document.id },
      data: { googleDriveFileId: driveFileId },
    });

    logger.info(`Created Google Drive file: ${driveFileId} for document ${document.id}`);

    return driveFileId;
  }

  /**
   * Save current version to GCS
   */
  private async saveVersion(document: any, userId: string): Promise<{
    versionNumber: number;
    versionId: string;
  }> {
    // Get latest version number
    const latestVersion = await prisma.documentVersion.findFirst({
      where: { documentId: document.id },
      orderBy: { versionNumber: 'desc' },
    });

    const versionNumber = (latestVersion?.versionNumber || 0) + 1;

    // Export from Google Drive
    if (!document.googleDriveFileId) {
      throw new ApiError(500, 'NO_DRIVE_FILE', 'Document has no Google Drive file');
    }

    const response = await this.drive.files.export({
      fileId: document.googleDriveFileId,
      mimeType: 'application/pdf', // Export as PDF for archival
    }, { responseType: 'arraybuffer' });

    const fileBuffer = Buffer.from(response.data);

    // Upload to GCS
    const gcsPath = `projects/${document.projectId}/documents/${document.id}/v${versionNumber}.pdf`;
    const bucket = storage.bucket(process.env.GCS_BUCKET_NAME!);
    const file = bucket.file(gcsPath);

    await file.save(fileBuffer, {
      metadata: {
        contentType: 'application/pdf',
        metadata: {
          documentId: document.id,
          versionNumber: versionNumber.toString(),
          createdBy: userId,
        },
      },
    });

    // Get GCS generation ID for version control
    const [metadata] = await file.getMetadata();
    const generationId = metadata.generation;

    // Create version record
    const version = await prisma.documentVersion.create({
      data: {
        documentId: document.id,
        versionNumber,
        gcsPath,
        gcsGenerationId: generationId,
        fileSizeBytes: fileBuffer.length,
        fileHash: this.calculateHash(fileBuffer),
        createdBy: userId,
      },
    });

    // Update document's current version
    await prisma.document.update({
      where: { id: document.id },
      data: { currentVersionId: version.id },
    });

    logger.info(`Saved version ${versionNumber} for document ${document.id} to GCS: ${gcsPath}`);

    return {
      versionNumber,
      versionId: version.id,
    };
  }

  /**
   * Release lock
   */
  private async releaseLock(documentId: string): Promise<void> {
    await prisma.document.update({
      where: { id: documentId },
      data: {
        lockedBy: null,
        lockedAt: null,
        lockExpiresAt: null,
      },
    });
  }

  /**
   * Calculate file hash for deduplication
   */
  private calculateHash(buffer: Buffer): string {
    const crypto = require('crypto');
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  /**
   * Clean up expired locks (called by background job)
   */
  async cleanupExpiredLocks(): Promise<number> {
    const now = new Date();
    
    const result = await prisma.document.updateMany({
      where: {
        lockedBy: { not: null },
        lockExpiresAt: { lt: now },
      },
      data: {
        lockedBy: null,
        lockedAt: null,
        lockExpiresAt: null,
      },
    });

    if (result.count > 0) {
      logger.info(`Cleaned up ${result.count} expired document locks`);
    }

    return result.count;
  }
}

export const googleDriveService = new GoogleDriveService();
