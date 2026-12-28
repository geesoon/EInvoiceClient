import { Injectable } from '@angular/core';

export interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  documentType: string;
  status: string;
  buyerName: string;
  payableAmount: number;
  currencyCode: string;
  validationErrors: unknown;
  createdAt: string;
}

export interface JobRow {
  id: string;
  job_type: string;
  reference_id: string;
  status: string;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
}

@Injectable({ providedIn: 'root' })
export class AdminApi {
  private csrfToken: string | null = null;

  async openSession(apiKey: string): Promise<void> {
    const response = await fetch('/api/v1/admin/session', {
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ apiKey }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? 'Unable to sign in');
    this.csrfToken = body.csrfToken;
  }

  async restoreSession(): Promise<boolean> {
    const response = await fetch('/api/v1/admin/session', { credentials: 'same-origin' });
    if (!response.ok) return false;
    this.csrfToken = (await response.json()).csrfToken;
    return true;
  }

  async logout(): Promise<void> {
    await this.request('/api/v1/admin/session', { method: 'DELETE' });
    this.csrfToken = null;
  }

  async request<T>(url: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    if (this.csrfToken) headers.set('x-csrf-token', this.csrfToken);
    const response = await fetch(url, { ...init, headers, credentials: 'same-origin' });
    if (response.status === 204) return undefined as T;
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status})`);
    return body as T;
  }
}
