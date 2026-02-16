import { Response, NextFunction } from 'express';
import { AnyZodObject, ZodError } from 'zod';
import { AuthRequest } from '../types/shared';

/**
 * Middleware to validate request data against a Zod schema
 */
export function validate(schema: AnyZodObject) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params,
      });
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid request data',
            details: error.errors.map((err) => ({
              field: err.path.join('.'),
              message: err.message,
            })),
          },
          meta: {
            timestamp: new Date().toISOString(),
          },
        });
        return;
      }
      next(error);
    }
  };
}
