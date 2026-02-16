import dotenv from 'dotenv';
import path from 'path';

// Load environment variables
dotenv.config();

interface EnvironmentConfig {
  nodeEnv: string;
  port: number;
  apiVersion: string;
  databaseUrl: string;
  redisUrl: string;
  jwt: {
    secret: string;
    refreshSecret: string;
    expiresIn: string;
    refreshExpiresIn: string;
  };
  google: {
    projectId: string;
    serviceAccountEmail: string;
    privateKey: string;
    gcsBucketName: string;
  };
  aws: {
    region: string;
    accessKeyId: string;
    secretAccessKey: string;
  };
  email: {
    service: string;
    sendgridApiKey?: string;
    from: string;
    fromName: string;
  };
  frontendUrl: string;
  rateLimit: {
    windowMs: number;
    maxRequests: number;
  };
  maxFileSizeMb: number;
  logLevel: string;
}

function getEnvVar(key: string, defaultValue?: string): string {
  const value = process.env[key];
  if (!value && !defaultValue) {
    throw new Error(`Environment variable ${key} is required but not set`);
  }
  return value || defaultValue!;
}

function getEnvVarNumber(key: string, defaultValue?: number): number {
  const value = process.env[key];
  if (!value && defaultValue === undefined) {
    throw new Error(`Environment variable ${key} is required but not set`);
  }
  return value ? parseInt(value, 10) : defaultValue!;
}

export const env: EnvironmentConfig = {
  nodeEnv: getEnvVar('NODE_ENV', 'development'),
  port: getEnvVarNumber('PORT', 8080),
  apiVersion: getEnvVar('API_VERSION', 'v1'),
  databaseUrl: getEnvVar('DATABASE_URL'),
  redisUrl: getEnvVar('REDIS_URL'),
  jwt: {
    secret: getEnvVar('JWT_SECRET'),
    refreshSecret: getEnvVar('JWT_REFRESH_SECRET'),
    expiresIn: getEnvVar('JWT_EXPIRES_IN', '1h'),
    refreshExpiresIn: getEnvVar('JWT_REFRESH_EXPIRES_IN', '30d'),
  },
  google: {
    projectId: getEnvVar('GOOGLE_PROJECT_ID'),
    serviceAccountEmail: getEnvVar('GOOGLE_SERVICE_ACCOUNT_EMAIL'),
    privateKey: getEnvVar('GOOGLE_PRIVATE_KEY').replace(/\\n/g, '\n'),
    gcsBucketName: getEnvVar('GCS_BUCKET_NAME'),
  },
  aws: {
    region: getEnvVar('AWS_REGION'),
    accessKeyId: getEnvVar('AWS_ACCESS_KEY_ID'),
    secretAccessKey: getEnvVar('AWS_SECRET_ACCESS_KEY'),
  },
  email: {
    service: getEnvVar('EMAIL_SERVICE', 'sendgrid'),
    sendgridApiKey: process.env.SENDGRID_API_KEY,
    from: getEnvVar('EMAIL_FROM'),
    fromName: getEnvVar('EMAIL_FROM_NAME'),
  },
  frontendUrl: getEnvVar('FRONTEND_URL'),
  rateLimit: {
    windowMs: getEnvVarNumber('RATE_LIMIT_WINDOW_MS', 900000),
    maxRequests: getEnvVarNumber('RATE_LIMIT_MAX_REQUESTS', 100),
  },
  maxFileSizeMb: getEnvVarNumber('MAX_FILE_SIZE_MB', 100),
  logLevel: getEnvVar('LOG_LEVEL', 'info'),
};

export const isDevelopment = env.nodeEnv === 'development';
export const isProduction = env.nodeEnv === 'production';
export const isTest = env.nodeEnv === 'test';
