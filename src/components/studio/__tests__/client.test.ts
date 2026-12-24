import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest, fetchBootstrap, isAbort } from '../client';

function mockFetch(response: Response | Promise<Response>) {
  const fn = vi.fn(async (..._args: unknown[]) => response);
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('studio api client', () => {
  it('sends a GET request by default and parses JSON', async () => {
    const fetchMock = mockFetch(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const data = await apiRequest<{ ok: boolean }>('/bootstrap');
    expect(data).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/studio/bootstrap');
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('same-origin');
    expect(init.cache).toBe('no-store');
    expect(init.headers).toBeUndefined();
    expect(init.body).toBeUndefined();
  });

  it('serializes JSON bodies and forwards abort signals', async () => {
    const fetchMock = mockFetch(new Response(JSON.stringify({ id: 't1' }), { status: 201 }));
    const controller = new AbortController();
    const data = await apiRequest('/tasks', { method: 'POST', body: { title: 'Hi' }, signal: controller.signal });
    expect(data).toEqual({ id: 't1' });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'content-type': 'application/json' });
    expect(init.body).toBe('{"title":"Hi"}');
    expect(init.signal).toBe(controller.signal);
  });

  it('returns undefined for 204 responses', async () => {
    mockFetch(new Response(null, { status: 204 }));
    await expect(apiRequest('/tasks/t1', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('returns null when a successful body is not valid JSON', async () => {
    mockFetch(new Response('not json at all', { status: 200 }));
    await expect(apiRequest('/tasks')).resolves.toBeNull();
  });

  it('throws ApiError with server-provided code, message and details', async () => {
    mockFetch(
      new Response(
        JSON.stringify({ error: { code: 'invalid_input', message: 'Title is required', details: { field: 'title' } } }),
        { status: 400 },
      ),
    );
    await expect(apiRequest('/tasks', { method: 'POST', body: {} })).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      code: 'invalid_input',
      message: 'Title is required',
      details: { field: 'title' },
    });
  });

  it('falls back to a generic error for malformed error responses', async () => {
    mockFetch(new Response('<html>oops</html>', { status: 502 }));
    let caught: unknown;
    try {
      await apiRequest('/bootstrap');
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ApiError);
    const apiError = caught as ApiError;
    expect(apiError.status).toBe(502);
    expect(apiError.code).toBe('request_failed');
    expect(apiError.message).toBe('Request failed (502).');
    expect(apiError.details).toBeUndefined();
  });

  it('wraps network failures in a friendly ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    await expect(apiRequest('/bootstrap')).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
      code: 'network_error',
      message: 'Could not reach the studio. Check your connection and try again.',
    });
  });

  it('rethrows abort errors untouched', async () => {
    const abort = new DOMException('Aborted', 'AbortError');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw abort;
      }),
    );
    await expect(apiRequest('/bootstrap')).rejects.toBe(abort);
    expect(isAbort(abort)).toBe(true);
    expect(isAbort(new Error('nope'))).toBe(false);
    expect(isAbort(null)).toBe(false);
  });

  it('fetches the bootstrap snapshot', async () => {
    const fetchMock = mockFetch(new Response(JSON.stringify({ today: '2026-12-24' }), { status: 200 }));
    const controller = new AbortController();
    const data = await fetchBootstrap(controller.signal);
    expect(data).toEqual({ today: '2026-12-24' });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/studio/bootstrap');
    expect((fetchMock.mock.calls[0][1] as RequestInit).signal).toBe(controller.signal);
  });
});
