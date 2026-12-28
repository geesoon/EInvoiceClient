export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface MyInvoisClientOptions {
  baseUrl: string;
  clientId?: string;
  clientSecret: string;
  onBehalfOf?: string;
  fetch?: FetchLike;
  maxRetries?: number;
  requestTimeoutMs?: number;
  refreshBeforeExpiryMs?: number;
  sleep?: (milliseconds: number) => Promise<void>;
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  token_type?: string;
  scope?: string;
}

export class MyInvoisError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body: unknown
  ) {
    super(message);
  }
}

function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
}

function retryAfterMilliseconds(response: Response): number | null {
  const value = response.headers.get("retry-after");
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now());
}

async function defaultSleep(milliseconds: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export class MyInvoisClient {
  private readonly fetchImpl: FetchLike;
  private readonly maxRetries: number;
  private readonly requestTimeoutMs: number;
  private readonly refreshBeforeExpiryMs: number;
  private readonly sleep: (milliseconds: number) => Promise<void>;
  private token: string | undefined;
  private tokenExpiresAt = 0;
  private tokenRequest: Promise<string> | undefined;

  constructor(private readonly options: MyInvoisClientOptions) {
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
    this.maxRetries = options.maxRetries ?? 3;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 30_000;
    this.refreshBeforeExpiryMs = options.refreshBeforeExpiryMs ?? 5 * 60 * 1000;
    this.sleep = options.sleep ?? defaultSleep;
  }

  async getAccessToken(): Promise<string> {
    if (this.token && Date.now() < this.tokenExpiresAt) return this.token;
    if (this.tokenRequest) return this.tokenRequest;

    this.tokenRequest = this.login().finally(() => {
      this.tokenRequest = undefined;
    });
    return this.tokenRequest;
  }

  private async login(): Promise<string> {
    const body = new URLSearchParams({
      grant_type: "client_credentials",
      scope: "InvoicingAPI",
      client_secret: this.options.clientSecret
    });
    if (this.options.clientId) body.set("client_id", this.options.clientId);

    const headers: Record<string, string> = {
      "content-type": "application/x-www-form-urlencoded"
    };
    if (this.options.onBehalfOf) headers.onbehalfof = this.options.onBehalfOf;

    const response = await this.requestRaw(joinUrl(this.options.baseUrl, "connect/token"), {
      method: "POST",
      headers,
      body
    });
    if (!response.ok) {
      throw await this.toError(response, "MyInvois login failed");
    }
    const token = await response.json() as TokenResponse;
    this.token = token.access_token;
    this.tokenExpiresAt = Date.now() + (token.expires_in * 1000) - this.refreshBeforeExpiryMs;
    return token.access_token;
  }

  async validateTin(tin: string, idType: string, idValue: string, signal?: AbortSignal): Promise<boolean> {
    const params = new URLSearchParams({ idType, idValue });
    const response = await this.request("GET", `api/v1.0/taxpayer/validate/${encodeURIComponent(tin)}?${params}`, undefined, signal);
    return response.ok;
  }

  async submitDocuments(documents: unknown[], signal?: AbortSignal): Promise<unknown> {
    return this.requestJson("POST", "api/v1.0/documentsubmissions", { documents }, signal);
  }

  async getSubmission(submissionUid: string, pageNo = 1, pageSize = 100, signal?: AbortSignal): Promise<unknown> {
    const params = new URLSearchParams({ pageNo: String(pageNo), pageSize: String(pageSize) });
    return this.requestJson("GET", `api/v1.0/documentsubmissions/${encodeURIComponent(submissionUid)}?${params}`, undefined, signal);
  }

  async getDocumentDetails(uuid: string, signal?: AbortSignal): Promise<unknown> {
    return this.requestJson("GET", `api/v1.0/documents/state/${encodeURIComponent(uuid)}/details`, undefined, signal);
  }

  async cancelDocument(uuid: string, reason: string, signal?: AbortSignal): Promise<unknown> {
    return this.requestJson("PUT", `api/v1.0/documents/state/${encodeURIComponent(uuid)}/state`, {
      status: "cancelled",
      reason
    }, signal);
  }

  async rejectDocument(uuid: string, reason: string, signal?: AbortSignal): Promise<unknown> {
    return this.requestJson("PUT", `api/v1.0/documents/state/${encodeURIComponent(uuid)}/state`, {
      status: "rejected",
      reason
    }, signal);
  }

  private async requestJson(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<unknown> {
    const response = await this.request(method, path, body, signal);
    if (!response.ok) throw await this.toError(response, `MyInvois ${method} ${path} failed`);
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  private async request(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
    const token = await this.getAccessToken();
    const headers: Record<string, string> = { authorization: `Bearer ${token}` };
    if (body !== undefined) headers["content-type"] = "application/json";
    return this.requestRaw(joinUrl(this.options.baseUrl, path), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal
    });
  }

  private async requestRaw(url: string, init: RequestInit): Promise<Response> {
    let attempt = 0;
    while (true) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.requestTimeoutMs);
      const callerSignal = init.signal;
      const abortFromCaller = () => controller.abort(callerSignal?.reason);
      callerSignal?.addEventListener("abort", abortFromCaller, { once: true });
      if (callerSignal?.aborted) abortFromCaller();

      let response: Response;
      try {
        response = await this.fetchImpl(url, { ...init, signal: controller.signal });
      } finally {
        clearTimeout(timeout);
        callerSignal?.removeEventListener("abort", abortFromCaller);
      }

      if ((response.status === 429 || response.status >= 500) && attempt < this.maxRetries) {
        const retryAfter = retryAfterMilliseconds(response);
        const jitter = Math.floor(Math.random() * 250);
        const delay = retryAfter ?? (250 * (2 ** attempt)) + jitter;
        await this.sleep(delay);
        attempt++;
        continue;
      }
      return response;
    }
  }

  private async toError(response: Response, message: string): Promise<MyInvoisError> {
    const text = await response.text();
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      // Keep plain-text response bodies as-is.
    }
    return new MyInvoisError(message, response.status, body);
  }
}
