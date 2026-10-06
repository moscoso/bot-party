import type { IncomingMessage, ServerResponse } from "node:http";

export class HttpError extends Error {
    constructor(public readonly status: number, message: string) {
        super(message);
    }
}

export interface Request {
    method: string;
    path: string;
    params: Record<string, string>;
    query: URLSearchParams;
    raw: IncomingMessage;
    res: ServerResponse;
    /** The body as JSON (up to 1 MB unless a route allows more) */
    json<T = any>(maxBytes?: number): Promise<T>;
}

/** What a handler returns: a JSON body, a custom response, or nothing if it wrote the response itself */
export type Result = { status?: number; body?: unknown; headers?: Record<string, string>; text?: string } | void;
type Handler = (req: Request) => Result | Promise<Result>;

interface Route {
    method: string;
    pattern: RegExp;
    keys: string[];
    handler: Handler;
}

const MAX_BODY = 1_000_000;

export function readJson(req: IncomingMessage, maxBytes = MAX_BODY): Promise<any> {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks: Buffer[] = [];
        req.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > maxBytes) {
                reject(new HttpError(413, "Request body too large"));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on("end", () => {
            const text = Buffer.concat(chunks).toString("utf8");
            if (!text) return resolve({});
            try { resolve(JSON.parse(text)); } catch { reject(new HttpError(400, "Body must be valid JSON")); }
        });
        req.on("error", reject);
    });
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(body));
}

/** Minimal router: "/api/sessions/:id/stream" style patterns, JSON in and out */
export class Router {
    private routes: Route[] = [];

    on(method: string, path: string, handler: Handler): this {
        const keys: string[] = [];
        const pattern = new RegExp("^" + path.replace(/:(\w+)/g, (_, key) => { keys.push(key); return "([^/]+)"; }) + "/?$");
        this.routes.push({ method, pattern, keys, handler });
        return this;
    }

    get(path: string, handler: Handler) { return this.on("GET", path, handler); }
    post(path: string, handler: Handler) { return this.on("POST", path, handler); }
    delete(path: string, handler: Handler) { return this.on("DELETE", path, handler); }

    /** Returns false when no route matched */
    async handle(raw: IncomingMessage, res: ServerResponse): Promise<boolean> {
        const url = new URL(raw.url ?? "/", "http://localhost");
        const method = raw.method ?? "GET";
        const candidates = this.routes.filter(r => r.pattern.test(url.pathname));
        if (candidates.length === 0) return false;
        const route = candidates.find(r => r.method === method);
        if (!route) {
            sendJson(res, 405, { error: `${method} not allowed here` });
            return true;
        }

        const match = url.pathname.match(route.pattern)!;
        const params = Object.fromEntries(route.keys.map((k, i) => [k, decodeURIComponent(match[i + 1])]));
        const req: Request = { method, path: url.pathname, params, query: url.searchParams, raw, res, json: (maxBytes?: number) => readJson(raw, maxBytes) };
        try {
            const result = await route.handler(req);
            if (!result || res.headersSent) return true;
            if (result.text !== undefined) {
                res.writeHead(result.status ?? 200, { "Content-Type": "text/plain; charset=utf-8", ...result.headers });
                res.end(result.text);
            } else {
                res.writeHead(result.status ?? 200, { "Content-Type": "application/json; charset=utf-8", ...result.headers });
                res.end(JSON.stringify(result.body ?? { ok: true }));
            }
        } catch (err) {
            if (res.headersSent) return true;
            const status = err instanceof HttpError ? err.status : 400;
            sendJson(res, status, { error: err instanceof Error ? err.message : String(err) });
        }
        return true;
    }
}
