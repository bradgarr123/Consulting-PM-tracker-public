import { prisma } from '../../config/database';
import { ApiError } from '../../types/shared';
import { logger } from '../../utils/logger';

/**
 * Approval Service
 * Manages document approval workflow (consultant → client)
 */
export class ApprovalService {
  /**
   * Submit document for approval
   */
  async submitForApproval(
    documentId: string,
    versionId: string,
    userId: string,
    notes?: string
  ): Promise<{
    approvalId: string;
    status: string;
  }> {
    const document = await prisma.document.findUnique({
      where: { id: documentId },
      include: { project: { select: { clientId: true } } },
    });

    if (!document) {
      throw new ApiError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
    }

    // Check if document is locked
    if (document.lockedBy) {
      throw new ApiError(423, 'DOCUMENT_LOCKED', 'Cannot submit a locked document for approval');
    }

    // Verify version belongs to document
    const version = await prisma.documentVersion.findUnique({
      where: { id: versionId },
    });

    if (!version || version.documentId !== documentId) {
      throw new ApiError(404, 'VERSION_NOT_FOUND', 'Version not found for this document');
    }

    // Update document status
    await prisma.document.update({
      where: { id: documentId },
      data: { approvalStatus: 'pending_approval' },
    });

    // Create approval record
    const approval = await prisma.documentApproval.create({
      data: {
        documentId,
        versionId,
        submittedBy: userId,
        approvalStatus: 'pending',
        notes,
      },
    });

    logger.info(`Document submitted for approval: ${documentId}, version ${version.versionNumber}`);

    // TODO: Send notification to client users

    return {
      approvalId: approval.id,
      status: approval.approvalStatus,
    };
  }

  /**
   * Approve document
   */
  async approve(
    approvalId: string,
    userId: string,
    comments?: string
  ): Promise<{
    documentId: string;
    approvedAt: Date;
  }> {
    const approval = await prisma.documentApproval.findUnique({
      where: { id: approvalId },
      include: { document: true },
    });

    if (!approval) {
      throw new ApiError(404, 'APPROVAL_NOT_FOUND', 'Approval request not found');
    }

    if (approval.approvalStatus !== 'pending') {
      throw new ApiError(
        400,
        'ALREADY_PROCESSED',
        `This approval has already been ${approval.approvalStatus}`
      );
    }

    // Update approval
    await prisma.documentApproval.update({
      where: { id: approvalId },
      data: {
        approvalStatus: 'approved',
        approvedBy: userId,
        approvedAt: new Date(),
        comments,
      },
    });

    // Update document status
    await prisma.document.update({
      where: { id: approval.documentId },
      data: { approvalStatus: 'approved' },
    });

    logger.info(`Document approved: ${approval.documentId} by user ${userId}`);

    // TODO: Send notification to consultant
    // TODO: Check if this unblocks any tasks

    return {
      documentId: approval.documentId,
      approvedAt: new Date(),
    };
  }

  /**
   * Reject document with feedback
   */
  async reject(
    approvalId: string,
    userId: string,
    comments: string
  ): Promise<{
    documentId: string;
    rejectedAt: Date;
  }> {
    if (!comments || comments.trim().length === 0) {
      throw new ApiError(400, 'COMMENTS_REQUIRED', 'Comments are required when rejecting a document');
    }

    const approval = await prisma.documentApproval.findUnique({
      where: { id: approvalId },
      include: { document: true },
    });

    if (!approval) {
      throw new ApiError(404, 'APPROVAL_NOT_FOUND', 'Approval request not found');
    }

    if (approval.approvalStatus !== 'pending') {
      throw new ApiError(
        400,
        'ALREADY_PROCESSED',
        `This approval has already been ${approval.approvalStatus}`
      );
    }

    // Update approval
    await prisma.documentApproval.update({
      where: { id: approvalId },
      data: {
        approvalStatus: 'rejected',
        approvedBy: userId,
        approvedAt: new Date(),
        comments,
      },
    });

    // Update document status back to draft
    await prisma.document.update({
      where: { id: approval.documentId },
      data: { approvalStatus: 'rejected' },
    });

    logger.info(`Document rejected: ${approval.documentId} by user ${userId}`);

    // TODO: Send notification to consultant with feedback

    return {
      documentId: approval.documentId,
      rejectedAt: new Date(),
    };
  }

  /**
   * Get approval history for a document
   */
  async getApprovalHistory(documentId: string): Promise<Array<{
    id: string;
    versionNumber: number;
    status: string;
    submittedBy: {
      firstName: string;
      lastName: string;
      email: string;
    };
    approvedBy?: {
      firstName: string;
      lastName: string;
      email: string;
    };
    submittedAt: Date;
    approvedAt?: Date;
    comments?: string;
    notes?: string;
  }>> {
    const approvals = await prisma.documentApproval.findMany({
      where: { documentId },
      include: {
        version: { select: { versionNumber: true } },
        submitter: {
          select: { firstName: true, lastName: true, email: true },
        },
        approver: {
          select: { firstName: true, lastName: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return approvals.map(a => ({
      id: a.id,
      versionNumber: a.version.versionNumber,
      status: a.approvalStatus,
      submittedBy: a.submitter,
      approvedBy: a.approver || undefined,
      submittedAt: a.createdAt,
      approvedAt: a.approvedAt || undefined,
      comments: a.comments || undefined,
      notes: a.notes || undefined,
    }));
  }

  /**
   * Get pending approvals for a user (client role)
   */
  async getPendingApprovals(userId: string, clientId: string): Promise<Array<{
    id: string;
    document: {
      id: string;
      name: string;
      folderPath: string;
    };
    project: {
      id: string;
      name: string;
    };
    versionNumber: number;
    submittedBy: {
      firstName: string;
      lastName: string;
      email: string;
    };
    submittedAt: Date;
    daysPending: number;
  }>> {
    const approvals = await prisma.documentApproval.findMany({
      where: {
        approvalStatus: 'pending',
        document: {
          project: {
            clientId,
          },
        },
      },
      include: {
        document: {
          select: {
            id: true,
            name: true,
            folderPath: true,
            project: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
        version: {
          select: { versionNumber: true },
        },
        submitter: {
          select: { firstName: true, lastName: true, email: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const now = new Date();

    return approvals.map(a => ({
      id: a.id,
      document: {
        id: a.document.id,
        name: a.document.name,
        folderPath: a.document.folderPath,
      },
      project: a.document.project,
      versionNumber: a.version.versionNumber,
      submittedBy: a.submitter,
      submittedAt: a.createdAt,
      daysPending: Math.floor((now.getTime() - a.createdAt.getTime()) / (1000 * 60 * 60 * 24)),
    }));
  }

  /**
   * Cancel pending approval (before decision)
   */
  async cancelApproval(approvalId: string, userId: string): Promise<void> {
    const approval = await prisma.documentApproval.findUnique({
      where: { id: approvalId },
      select: { approvalStatus: true, documentId: true, submittedBy: true },
    });

    if (!approval) {
      throw new ApiError(404, 'APPROVAL_NOT_FOUND', 'Approval request not found');
    }

    if (approval.approvalStatus !== 'pending') {
      throw new ApiError(
        400,
        'CANNOT_CANCEL',
        'Can only cancel pending approvals'
      );
    }

    // Only submitter can cancel
    if (approval.submittedBy !== userId) {
      throw new ApiError(403, 'FORBIDDEN', 'Only the submitter can cancel this approval');
    }

    // Update approval
    await prisma.documentApproval.update({
      where: { id: approvalId },
      data: {
        approvalStatus: 'cancelled',
        approvedAt: new Date(),
        comments: 'Cancelled by submitter',
      },
    });

    // Update document status back to draft
    await prisma.document.update({
      where: { id: approval.documentId },
      data: { approvalStatus: 'draft' },
    });

    logger.info(`Approval cancelled: ${approvalId} by user ${userId}`);
  }

  /**
   * Get approval statistics for a project
   */
  async getProjectApprovalStats(projectId: string): Promise<{
    totalApprovals: number;
    pending: number;
    approved: number;
    rejected: number;
    cancelled: number;
    averageDaysToApprove: number;
  }> {
    const approvals = await prisma.documentApproval.findMany({
      where: {
        document: { projectId },
      },
      select: {
        approvalStatus: true,
        createdAt: true,
        approvedAt: true,
      },
    });

    const stats = {
      totalApprovals: approvals.length,
      pending: 0,
      approved: 0,
      rejected: 0,
      cancelled: 0,
      averageDaysToApprove: 0,
    };

    let totalDays = 0;
    let completedCount = 0;

    for (const approval of approvals) {
      stats[approval.approvalStatus]++;

      if (approval.approvedAt && approval.approvalStatus !== 'pending') {
        const days = (approval.approvedAt.getTime() - approval.createdAt.getTime()) / (1000 * 60 * 60 * 24);
        totalDays += days;
        completedCount++;
      }
    }

    if (completedCount > 0) {
      stats.averageDaysToApprove = Math.round(totalDays / completedCount);
    }

    return stats;
  }
}

export const approvalService = new ApprovalService();
