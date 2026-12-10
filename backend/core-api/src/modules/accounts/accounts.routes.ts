import { createRouter, publicRoute, requireRole, unauthenticated } from '@metro/shared/auth';
import { sendProblem } from '@metro/shared/problem';
import express, { type Request, type Response } from 'express';
import type pg from 'pg';
import type { z } from 'zod';
import { DomainError } from '../../domain-error.js';
import { accountsRepository } from './accounts.repository.js';
import { createAccountsService } from './accounts.service.js';
import { loginSchema, registerSchema } from './accounts.schemas.js';

const PROBLEMS = 'https://metroisjustabus.example/problems';

export function sendInvalidBody(request: Request, response: Response): void {
  sendProblem(request, response, {
    type: 'about:blank',
    title: 'Bad Request',
    status: 400,
    detail: 'The request body is not valid.',
  });
}

/** null after answering 400; the body is never echoed (REQ-ACC-10). */
function parse<T>(schema: z.ZodType<T>, request: Request, response: Response): T | null {
  const parsed = schema.safeParse(request.body);
  if (parsed.success) return parsed.data;
  sendInvalidBody(request, response);
  return null;
}

function isCode(error: unknown, code: string): boolean {
  return error instanceof DomainError && error.code === code;
}

/** Routes of `accounts-access` (design §4), mounted under `/v1`; the proxy adds `/api`. Other errors go to app.ts. */
export function accountsRouter(pool: pg.Pool) {
  const service = createAccountsService(accountsRepository(pool));
  const router = createRouter();

  router.post('/v1/auth/register', publicRoute(), express.json(), async (request, response) => {
    const input = parse(registerSchema, request, response);
    if (!input) return;
    try {
      response.status(201).json(await service.register(input));
    } catch (error) {
      if (!isCode(error, 'email-already-registered')) throw error;
      sendProblem(request, response, {
        type: `${PROBLEMS}/email-already-registered`,
        title: 'Email already registered',
        status: 409,
        detail: 'An account with this email already exists.',
      });
    }
  });

  router.post('/v1/auth/login', publicRoute(), express.json(), async (request, response) => {
    const input = parse(loginSchema, request, response);
    if (!input) return;
    try {
      response.json(await service.login(input));
    } catch (error) {
      if (!isCode(error, 'invalid-credentials')) throw error;
      sendProblem(request, response, {
        type: `${PROBLEMS}/invalid-credentials`,
        title: 'Invalid credentials',
        status: 401,
        detail: 'The email or the password is wrong.',
      });
    }
  });

  router.get('/v1/me', requireRole('passenger', 'staff'), async (request, response) => {
    try {
      response.json(await service.me(request.auth!.accountId));
    } catch (error) {
      if (!isCode(error, 'unauthenticated')) throw error;
      unauthenticated(request, response); // FD-12: the contract §4 body
    }
  });

  return router;
}
