// Shared handler context and small database helpers for studio routes.

import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { OwnerInfo } from '../../lib/studio/types';
import type { AuthClient } from '../auth';
import { HttpError, readJsonBody } from '../http';

import type { RouteHandler } from '../router';
export type Protect = (handler: StudioHandler) => RouteHandler;

export interface RawStudioContext {
  request: Request;
  url: URL;
  params: Record<string, string>;
  admin: SupabaseClient;
  auth: AuthClient;
}

export interface StudioContext extends RawStudioContext {
  owner: OwnerInfo;
}

export type StudioHandler = (ctx: StudioContext) => Promise<Response> | Response;
export type RawStudioHandler = (ctx: RawStudioContext) => Promise<Response> | Response;

export interface DbError {
  message?: string;
  code?: string;
}

/** Translate a Supabase error into a safe HttpError (and log server-side details). */
export function assertOk(result: { error: unknown }, what: string): void {
  const error = result.error as DbError | null;
  if (!error) return;
  if (error.code === '23505') {
    throw new HttpError(409, 'conflict', 'An item with that value already exists.');
  }
  if (error.code === '23503') {
    throw new HttpError(400, 'invalid_reference', 'A referenced item does not exist.');
  }
  if (error.code === '22P02' || error.code === '22007' || error.code === '22008') {
    throw new HttpError(400, 'invalid_value', 'One of the submitted values is not valid.');
  }
  console.error(`[studio] ${what} failed:`, error.message ?? error);
  throw new HttpError(500, 'database_error', 'The database rejected the request.');
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getRow(admin: SupabaseClient, table: string, id: string): Promise<any> {
  const { data, error } = await admin.from(table).select('*').eq('id', id).maybeSingle();
  if (error) assertOk({ error }, `load ${table}`);
  if (!data) throw new HttpError(404, 'not_found', 'That item no longer exists.');
  return data;
}

export function rowId(id: unknown): string {
  return typeof id === 'string' ? id : String(id);
}

export async function requireRow(admin: SupabaseClient, table: string, id: string, what: string, notFoundCode = 'not_found') {
  const { data, error } = await admin.from(table).select('*').eq('id', id).maybeSingle();
  if (error) assertOk({ error }, `load ${what}`);
  if (!data) throw new HttpError(404, notFoundCode, `That ${what} no longer exists.`);
  return data;
}

/** Parse a JSON body against a zod schema. */
export async function parseBody<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  const raw = await readJsonBody(request);
  return schema.parse(raw) as z.infer<T>;
}

export function hasKey<T extends object>(value: T, key: keyof T): boolean {
  return Object.prototype.hasOwnProperty.call(value, key) && value[key as keyof T] !== undefined;
}
