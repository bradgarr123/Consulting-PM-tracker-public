import { prisma } from '../../config/database';
import { storage } from '../../config/google-cloud';
import { ApiError } from '../../types/shared';
import { logger } from '../../utils/logger';

/**
 * Version Service
 * Manages document version history with Google Cloud Storage
 */
export class VersionService {
  /**
   * Get all versions for a document
   */
  async getVersions(documentId: string): Promise<Array<{
    id: string;
    versionNumber: number;
    createdAt: Date;
    createdBy: string;
    createdByUser: {
      firstName: string;
      lastName: string;
      email: string;
    };
    fileSizeBytes: number;
    isCurrent: boolean;
  }>> {
    const document = await prisma.document.findUnique({
      where: { id: documentId },
      select: { currentVersionId: true },
    });

    if (!document) {
      throw new ApiError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
    }

    const versions = await prisma.documentVersion.findMany({
      where: { documentId },
      include: {
        creator: {
          select: {
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
      orderBy: { versionNumber: 'desc' },
    });

    return versions.map(v => ({
      id: v.id,
      versionNumber: v.versionNumber,
      createdAt: v.createdAt,
      createdBy: v.createdBy,
      createdByUser: v.creator,
      fileSizeBytes: v.fileSizeBytes,
      isCurrent: v.id === document.currentVersionId,
    }));
  }

  /**
   * Get download URL for a specific version
   */
  async getVersionDownloadUrl(versionId: string, expiresInMinutes: number = 60): Promise<{
    url: string;
    expiresAt: Date;
  }> {
    const version = await prisma.documentVersion.findUnique({
      where: { id: versionId },
    });

    if (!version) {
      throw new ApiError(404, 'VERSION_NOT_FOUND', 'Version not found');
    }

    // Generate signed URL for GCS file
    const bucket = storage.bucket(process.env.GCS_BUCKET_NAME!);
    const file = bucket.file(version.gcsPath);

    const [exists] = await file.exists();
    if (!exists) {
      throw new ApiError(404, 'FILE_NOT_FOUND', 'Version file not found in storage');
    }

    const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);

    const [url] = await file.getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: expiresAt,
    });

    logger.info(`Generated download URL for version ${versionId}, expires at ${expiresAt}`);

    return {
      url,
      expiresAt,
    };
  }

  /**
   * Restore document to a previous version
   */
  async restoreVersion(documentId: string, versionId: string, userId: string): Promise<{
    newVersionNumber: number;
    restoredFromVersion: number;
  }> {
    const document = await prisma.document.findUnique({
      where: { id: documentId },
    });

    if (!document) {
      throw new ApiError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
    }

    // Check if document is locked
    if (document.lockedBy) {
      throw new ApiError(423, 'DOCUMENT_LOCKED', 'Cannot restore a locked document');
    }

    const versionToRestore = await prisma.documentVersion.findUnique({
      where: { id: versionId },
    });

    if (!versionToRestore || versionToRestore.documentId !== documentId) {
      throw new ApiError(404, 'VERSION_NOT_FOUND', 'Version not found for this document');
    }

    // Get latest version number
    const latestVersion = await prisma.documentVersion.findFirst({
      where: { documentId },
      orderBy: { versionNumber: 'desc' },
    });

    const newVersionNumber = (latestVersion?.versionNumber || 0) + 1;

    // Copy the old version file to new version
    const bucket = storage.bucket(process.env.GCS_BUCKET_NAME!);
    const sourceFile = bucket.file(versionToRestore.gcsPath);
    const newGcsPath = `projects/${document.projectId}/documents/${documentId}/v${newVersionNumber}.pdf`;
    const destFile = bucket.file(newGcsPath);

    await sourceFile.copy(destFile);

    // Get metadata of new file
    const [metadata] = await destFile.getMetadata();

    // Create new version record
    const newVersion = await prisma.documentVersion.create({
      data: {
        documentId,
        versionNumber: newVersionNumber,
        gcsPath: newGcsPath,
        gcsGenerationId: metadata.generation,
        fileSizeBytes: versionToRestore.fileSizeBytes,
        fileHash: versionToRestore.fileHash,
        createdBy: userId,
      },
    });

    // Update document's current version
    await prisma.document.update({
      where: { id: documentId },
      data: { currentVersionId: newVersion.id },
    });

    logger.info(
      `Restored document ${documentId} to version ${versionToRestore.versionNumber}, created new version ${newVersionNumber}`
    );

    return {
      newVersionNumber,
      restoredFromVersion: versionToRestore.versionNumber,
    };
  }

  /**
   * Compare two versions
   */
  async compareVersions(versionId1: string, versionId2: string): Promise<{
    version1: {
      versionNumber: number;
      createdAt: Date;
      fileSizeBytes: number;
    };
    version2: {
      versionNumber: number;
      createdAt: Date;
      fileSizeBytes: number;
    };
    sizeDifference: number;
    isDifferent: boolean;
  }> {
    const [v1, v2] = await Promise.all([
      prisma.documentVersion.findUnique({ where: { id: versionId1 } }),
      prisma.documentVersion.findUnique({ where: { id: versionId2 } }),
    ]);

    if (!v1 || !v2) {
      throw new ApiError(404, 'VERSION_NOT_FOUND', 'One or both versions not found');
    }

    if (v1.documentId !== v2.documentId) {
      throw new ApiError(400, 'DIFFERENT_DOCUMENTS', 'Versions belong to different documents');
    }

    return {
      version1: {
        versionNumber: v1.versionNumber,
        createdAt: v1.createdAt,
        fileSizeBytes: v1.fileSizeBytes,
      },
      version2: {
        versionNumber: v2.versionNumber,
        createdAt: v2.createdAt,
        fileSizeBytes: v2.fileSizeBytes,
      },
      sizeDifference: Math.abs(v1.fileSizeBytes - v2.fileSizeBytes),
      isDifferent: v1.fileHash !== v2.fileHash,
    };
  }

  /**
   * Delete old versions (retention policy)
   */
  async deleteOldVersions(documentId: string, keepLatestN: number = 10): Promise<number> {
    // Get versions to delete (keep the latest N)
    const versions = await prisma.documentVersion.findMany({
      where: { documentId },
      orderBy: { versionNumber: 'desc' },
      skip: keepLatestN,
    });

    if (versions.length === 0) {
      return 0;
    }

    const bucket = storage.bucket(process.env.GCS_BUCKET_NAME!);

    // Delete from GCS and database
    for (const version of versions) {
      try {
        const file = bucket.file(version.gcsPath);
        await file.delete();
      } catch (error) {
        logger.warn(`Failed to delete GCS file for version ${version.id}: ${error}`);
      }
    }

    // Delete from database
    const result = await prisma.documentVersion.deleteMany({
      where: {
        id: { in: versions.map(v => v.id) },
      },
    });

    logger.info(`Deleted ${result.count} old versions for document ${documentId}`);

    return result.count;
  }

  /**
   * Get version statistics for a document
   */
  async getVersionStats(documentId: string): Promise<{
    totalVersions: number;
    totalSizeBytes: number;
    oldestVersion: { number: number; date: Date } | null;
    newestVersion: { number: number; date: Date } | null;
    averageSizeBytes: number;
  }> {
    const versions = await prisma.documentVersion.findMany({
      where: { documentId },
      select: {
        versionNumber: true,
        createdAt: true,
        fileSizeBytes: true,
      },
      orderBy: { versionNumber: 'asc' },
    });

    if (versions.length === 0) {
      return {
        totalVersions: 0,
        totalSizeBytes: 0,
        oldestVersion: null,
        newestVersion: null,
        averageSizeBytes: 0,
      };
    }

    const totalSizeBytes = versions.reduce((sum, v) => sum + v.fileSizeBytes, 0);

    return {
      totalVersions: versions.length,
      totalSizeBytes,
      oldestVersion: {
        number: versions[0].versionNumber,
        date: versions[0].createdAt,
      },
      newestVersion: {
        number: versions[versions.length - 1].versionNumber,
        date: versions[versions.length - 1].createdAt,
      },
      averageSizeBytes: Math.round(totalSizeBytes / versions.length),
    };
  }
}

export const versionService = new VersionService();
