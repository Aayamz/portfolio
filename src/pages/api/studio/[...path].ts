import type { APIRoute } from 'astro';
import { handleStudioApi } from '../../../server/studio/api';

export const prerender = false;

export const ALL: APIRoute = ({ request }) => handleStudioApi(request);
