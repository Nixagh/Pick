import { ZodError, ZodSchema } from 'zod';

/**
 * Validate input data against Zod schema
 * @throws ValidationError if validation fails
 */
export const validateDto = <T>(schema: ZodSchema<T>, data: unknown): T => {
  try {
    return schema.parse(data);
  } catch (error) {
    if (error instanceof ZodError) {
      const errors = error.issues.map(err => ({
        field: err.path.join('.'),
        message: err.message,
      }));
      const first = errors[0];
      throw new ValidationError(
        first?.field ? `Dữ liệu không hợp lệ: ${first.field}` : 'Dữ liệu không hợp lệ',
        errors
      );
    }
    throw error;
  }
};

export class ValidationError extends Error {
  constructor(
    message: string,
    public errors: Array<{ field: string; message: string }>
  ) {
    super(message);
    this.name = 'ValidationError';
  }
}