import type { FastifyRequest } from 'fastify';
import type { AppConfig } from '../config.js';
import type { DrealDb } from '../db.js';
import { AppError, forbidden } from '../lib/errors.js';
import type { AuthContext } from '../lib/models.js';

export interface RouteDeps {
  db: DrealDb;
  config: AppConfig;
  dummyHash: string;
}

export function getAuth(request: FastifyRequest): AuthContext {
  if (!request.auth) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Sign in to continue.');
  }
  return request.auth;
}

export function requireAdmin(request: FastifyRequest): AuthContext {
  const auth = getAuth(request);
  if (auth.user.role !== 'admin') {
    throw forbidden('Administrator access is required.');
  }
  return auth;
}
