import type { APIRoute } from 'astro';
import { handleAgentApi } from '../../../server/agent/api';

export const prerender = false;

export const ALL: APIRoute = ({ request }) => handleAgentApi(request);
