import { Document, Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { ApiError } from '../../types/shared';
import { logger } from '../../utils/logger';

export interface CreateDocumentInput {
  projectId: string;
  name: string;
  folderPath?: string;
  description?: string;
  metadata?: any;
}

export interface UpdateDocumentInput {
  name?: string;
  folderPath?: string;
  description?: string;
  metadata?: any;
}

export interface DocumentWithRelations extends Document {
  project: {
    id: string;
    name: string;
    clientId: string;
  };
  lockedByUser?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  };
  currentVersion?: {
    id: string;
    versionNumber: number;
    createdAt: Date;
  };
}

export class DocumentsService {
  async create(input: CreateDocumentInput, createdBy: string): Promise<DocumentWithRelations> {
    const project = await prisma.project.findUnique({
      where: { id: input.projectId },
      select: { id: true, clientId: true },
    });

    if (!project) {
      throw new ApiError(404, 'PROJECT_NOT_FOUND', 'Project not found');
    }

    const folderPath = this.normalizeFolderPath(input.folderPath || '/');

    const document = await prisma.document.create({
      data: {
        projectId: input.projectId,
        name: input.name,
        folderPath,
        description: input.description,
        approvalStatus: 'draft',
        metadata: input.metadata,
        createdBy,
      },
      include: {
        project: {
          select: { id: true, name: true, clientId: true },
        },
      },
    });

    logger.info(`Document created: ${document.name} (${document.id})`);
    return document;
  }

  async getById(documentId: string, userId: string, userRole: string, userClientId?: string): Promise<DocumentWithRelations> {
    const document = await prisma.document.findUnique({
      where: { id: documentId },
      include: {
        project: { select: { id: true, name: true, clientId: true } },
        lockedByUser: { select: { id: true, firstName: true, lastName: true, email: true } },
        currentVersion: { select: { id: true, versionNumber: true, createdAt: true } },
      },
    });

    if (!document) {
      throw new ApiError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
    }

    this.verifyAccess(document, userId, userRole, userClientId);
    return document;
  }

  private normalizeFolderPath(path: string): string {
    const normalized = '/' + path.replace(/^\/+|\/+$/g, '').replace(/\/+/g, '/');
    return normalized === '/' ? '/' : normalized;
  }

  private verifyAccess(document: any, userId: string, userRole: string, userClientId?: string): void {
    if (userRole === 'admin' || userRole === 'consultant') return;
    if (userRole === 'client' && userClientId && document.project.clientId === userClientId) return;
    throw new ApiError(403, 'FORBIDDEN', 'You do not have access to this document');
  }
}

export const documentsService = new DocumentsService();
