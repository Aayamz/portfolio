// A tiny dependency-free router for catch-all API functions. Keeping every API
// behind a few catch-all route files avoids per-route serverless function limits.

export interface RouteMatchContext {
  request: Request;
  url: URL;
  params: Record<string, string>;
}

export type RouteHandler = (ctx: RouteMatchContext) => Promise<Response> | Response;

interface RouteEntry {
  method: string;
  segments: string[];
  handler: RouteHandler;
}

export type MatchResult =
  | { kind: 'found'; handler: RouteHandler; params: Record<string, string> }
  | { kind: 'method_not_allowed'; allowed: string[] }
  | { kind: 'not_found' };

function splitPath(path: string): string[] {
  return path
    .split('?')[0]
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    });
}

function matchSegments(pattern: string[], path: string[]): Record<string, string> | null {
  if (pattern.length !== path.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < pattern.length; i++) {
    const p = pattern[i];
    const actual = path[i];
    if (p.startsWith(':')) {
      if (!actual) return null;
      params[p.slice(1)] = actual;
    } else if (p !== actual) {
      return null;
    }
  }
  return params;
}

export class Router {
  private routes: RouteEntry[] = [];

  add(method: string, pattern: string, handler: RouteHandler): this {
    const upper = method.toUpperCase();
    this.routes.push({
      method: upper,
      segments: splitPath(pattern),
      handler: handler as RouteHandler,
    });
    return this;
  }

  get(pattern: string, handler: RouteHandler): this {
    return this.add('GET', pattern, handler);
  }

  post(pattern: string, handler: RouteHandler): this {
    return this.add('POST', pattern, handler);
  }

  patch(pattern: string, handler: RouteHandler): this {
    return this.add('PATCH', pattern, handler);
  }

  delete(pattern: string, handler: RouteHandler): this {
    return this.add('DELETE', pattern, handler);
  }

  match(method: string, path: string): MatchResult {
    const segments = splitPath(path);
    const upper = method.toUpperCase();
    const allowed = new Set<string>();
    let pathMatched = false;

    for (const route of this.routes) {
      const params = matchSegments(route.segments, segments);
      if (!params) continue;
      pathMatched = true;
      allowed.add(route.method);
      if (route.method === upper || route.method === 'ALL') {
        return { kind: 'found', handler: route.handler, params };
      }
    }

    if (pathMatched) {
      allowed.add('OPTIONS');
      return { kind: 'method_not_allowed', allowed: [...allowed] };
    }
    return { kind: 'not_found' };
  }
}

export function splitSubPath(pathname: string, prefix: string): string {
  if (!pathname.startsWith(prefix)) return '';
  return pathname.slice(prefix.length).replace(/^\/+|\/+$/g, '');
}
