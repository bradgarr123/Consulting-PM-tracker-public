import { Request } from 'express';
import { UserRole } from '@prisma/client';

/**
 * Extended Express Request with authenticated user info
 */
export interface AuthRequest extends Request {
  user?: {
    userId: string;
    email: string;
    role: UserRole;
    clientId?: string;
  };
  requestId?: string;
}

/**
 * JWT Payload structure
 */
export interface JWTPayload {
  userId: string;
  email: string;
  role: UserRole;
  clientId?: string;
  type: 'access' | 'refresh';
}

/**
 * Standard API Response wrapper
 */
export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
  meta: {
    timestamp: string;
    requestId?: string;
  };
}

/**
 * Paginated response
 */
export interface PaginatedResponse<T = any> {
  success: boolean;
  data: T[];
  pagination: {
    total: number;
    page: number;
    perPage: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
    nextCursor?: string;
  };
  meta: {
    timestamp: string;
    requestId?: string;
  };
}

/**
 * Query pagination params
 */
export interface PaginationParams {
  page?: number;
  perPage?: number;
  cursor?: string;
}

/**
 * Custom error class for API errors
 */
export class ApiError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: any
  ) {
    super(message);
    this.name = 'ApiError';
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Common error codes
 */
export enum ErrorCode {
  // Authentication errors
  UNAUTHORIZED = 'UNAUTHORIZED',
  INVALID_TOKEN = 'INVALID_TOKEN',
  TOKEN_EXPIRED = 'TOKEN_EXPIRED',
  
  // Authorization errors
  FORBIDDEN = 'FORBIDDEN',
  INSUFFICIENT_PERMISSIONS = 'INSUFFICIENT_PERMISSIONS',
  
  // Validation errors
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  INVALID_INPUT = 'INVALID_INPUT',
  
  // Resource errors
  NOT_FOUND = 'NOT_FOUND',
  ALREADY_EXISTS = 'ALREADY_EXISTS',
  CONFLICT = 'CONFLICT',
  
  // Document errors
  DOCUMENT_LOCKED = 'DOCUMENT_LOCKED',
  DOCUMENT_NOT_APPROVED = 'DOCUMENT_NOT_APPROVED',
  
  // Task errors
  TASK_CANNOT_COMPLETE = 'TASK_CANNOT_COMPLETE',
  INVALID_OUTCOME = 'INVALID_OUTCOME',
  
  // Server errors
  INTERNAL_ERROR = 'INTERNAL_ERROR',
  DATABASE_ERROR = 'DATABASE_ERROR',
  EXTERNAL_SERVICE_ERROR = 'EXTERNAL_SERVICE_ERROR',
}

/**
 * Health scoring factors
 */
export interface HealthFactors {
  overdueTasksCount: number;
  tasksDueSoonCount: number;
  hearingProximityDays: number | null;
  documentsPendingApprovalCount: number;
  rejectionCount: number;
}

/**
 * Health calculation result
 */
export interface HealthCalculation {
  healthStatus: 'green' | 'yellow' | 'red';
  healthScore: number;
  factors: HealthFactors;
  recommendations: string[];
  calculatedAt: Date;
}

/**
 * Template structure for project instantiation
 */
export interface TemplateStructure {
  folders: Array<{
    path: string;
    description?: string;
  }>;
  tasks: Array<{
    tempId: string;
    title: string;
    description?: string;
    deadlineOffsetDays?: number;
    parentTempId?: string;
    conditionType: 'always_active' | 'conditional_on_parent' | 'conditional_on_sibling';
    activationTrigger?: {
      taskTempId: string;
      requiredOutcome: string;
    };
    outcomes?: Array<{
      label: string;
      value: string;
    }>;
  }>;
  dependencies?: Array<{
    predecessorTempId: string;
    successorTempId: string;
    conditionValue?: string;
  }>;
}

/**
 * Notification payload for queue
 */
export interface NotificationPayload {
  userId: string;
  notificationType: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  channels: {
    email: boolean;
    sms: boolean;
    inApp: boolean;
  };
  title: string;
  message: string;
  actionUrl?: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
  isEscalation?: boolean;
  escalationLevel?: number;
  scheduledFor?: Date;
}

/**
 * Escalation configuration
 */
export interface EscalationConfig {
  daysBefore?: number;
  daysAfter?: number;
  channels: {
    email: boolean;
    sms: boolean;
  };
  frequency: 'daily' | 'twice_daily' | 'every_4_hours' | 'every_2_hours';
  times?: string[]; // e.g., ['08:00', '17:00']
  priority: 'low' | 'normal' | 'high' | 'urgent';
  escalationLevel?: number;
  escalateToAdmin?: boolean;
}
