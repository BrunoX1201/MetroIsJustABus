/** Request validation helpers shared by the modules (REQ-NOT-04). */
import type { z } from 'zod';
import { badRequest } from './problem.js';

/** Any 8-4-4-4-12 hex UUID (network and contract example IDs are not all v7). */
export const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/** Parses with `schema` or throws `400` with the first issue. */
export function parseOrBadRequest<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const where = issue?.path.length ? `${issue.path.join('.')}: ` : '';
  throw badRequest(`${where}${issue?.message ?? 'invalid request'}`);
}
