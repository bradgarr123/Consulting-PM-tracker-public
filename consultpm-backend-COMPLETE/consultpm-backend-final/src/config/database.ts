import { PrismaClient } from '@prisma/client';
import { env, isDevelopment } from './env';

// Create Prisma client instance with logging
export const prisma = new PrismaClient({
  log: isDevelopment ? ['query', 'error', 'warn'] : ['error'],
  errorFormat: isDevelopment ? 'pretty' : 'minimal',
});

// Middleware to enforce client data isolation
prisma.$use(async (params, next) => {
  // Tables that need client isolation
  const clientIsolatedModels = ['Project', 'Document', 'Task'];
  
  if (clientIsolatedModels.includes(params.model || '')) {
    // This will be enhanced with actual user context from request
    // For now, it's a placeholder for the pattern
    if (params.action === 'findMany' || params.action === 'findFirst') {
      // Client isolation will be handled at the service layer with user context
    }
  }
  
  return next(params);
});

// Handle graceful shutdown
process.on('beforeExit', async () => {
  await prisma.$disconnect();
});

export default prisma;
