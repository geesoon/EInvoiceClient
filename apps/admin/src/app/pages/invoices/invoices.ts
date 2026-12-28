import { Component, inject, signal } from '@angular/core';
import { JsonPipe } from '@angular/common';
import { AdminApi, InvoiceRow, JobRow } from '../../admin-api';

@Component({
  imports: [JsonPipe],
  template: `
    <section>
      <h2>Invoices</h2>
      <div class="toolbar">
        <label>Status
          <select [value]="status()" (change)="status.set($any($event.target).value); load()">
            <option value="">All</option><option>PENDING</option><option>SUBMITTED</option>
            <option>VALID</option><option>INVALID</option><option>WAITING_CONSOLIDATION</option>
            <option>CANCEL_REQUESTED</option><option>CANCELLED</option>
          </select>
        </label>
        <button type="button" (click)="load()">Refresh</button>
      </div>
      @if (error()) { <p class="error">{{ error() }}</p> }
      <div class="table-wrap"><table>
        <thead><tr><th>Invoice</th><th>Buyer</th><th>Amount</th><th>Status</th><th>Created</th><th>Details</th></tr></thead>
        <tbody>@for (invoice of invoices(); track invoice.id) {
          <tr><td>{{ invoice.invoiceNumber }}</td><td>{{ invoice.buyerName }}</td>
            <td>{{ invoice.currencyCode }} {{ invoice.payableAmount }}</td><td><span class="badge">{{ invoice.status }}</span></td>
            <td>{{ invoice.createdAt }}</td><td><button type="button" (click)="selected.set(selected()?.id === invoice.id ? null : invoice)">Inspect</button></td></tr>
          @if (selected()?.id === invoice.id) {
            <tr><td colspan="6"><strong>Invoice ID:</strong> {{ invoice.id }}
              @if (invoice.validationErrors) { <pre>{{ invoice.validationErrors | json }}</pre> } @else { <p>No validation errors recorded.</p> }
              <a [href]="'/api/v1/invoices/' + invoice.id + '/pdf'" target="_blank" rel="noreferrer">Open PDF</a>
            </td></tr>
          }
        } @empty { <tr><td colspan="6">No invoices found.</td></tr> }</tbody>
      </table></div>
      <h3>Upload batch</h3>
      <label>CSV or XLSX <input type="file" accept=".csv,.xlsx" (change)="chooseFile($event)"></label>
      @if (batchMessage()) { <p>{{ batchMessage() }}</p> }

      <h3>Jobs and dead letters</h3>
      <button type="button" (click)="loadJobs()">Refresh jobs</button>
      <div class="table-wrap"><table><thead><tr><th>Type</th><th>Reference</th><th>Status</th><th>Attempts</th><th>Last error</th><th></th></tr></thead>
        <tbody>@for (job of jobs(); track job.id) { <tr><td>{{ job.job_type }}</td><td>{{ job.reference_id }}</td>
          <td>{{ job.status }}</td><td>{{ job.attempts }}/{{ job.max_attempts }}</td><td>{{ job.last_error }}</td>
          <td>@if (job.status === 'FAILED' || job.status === 'QUEUED') { <button type="button" (click)="retry(job)">Retry</button> }</td></tr>
        } @empty { <tr><td colspan="6">No jobs found.</td></tr> }</tbody>
      </table></div>
    </section>
  `,
})
export class InvoicesComponent {
  private readonly api = inject(AdminApi);
  protected readonly invoices = signal<InvoiceRow[]>([]);
  protected readonly jobs = signal<JobRow[]>([]);
  protected readonly selected = signal<InvoiceRow | null>(null);
  protected readonly status = signal('');
  protected readonly error = signal('');
  protected readonly batchMessage = signal('');

  constructor() { void this.load(); void this.loadJobs(); }

  protected async load(): Promise<void> {
    try {
      const query = this.status() ? `?status=${encodeURIComponent(this.status())}` : '';
      this.invoices.set((await this.api.request<{ invoices: InvoiceRow[] }>(`/api/v1/invoices${query}`)).invoices);
      this.error.set('');
    } catch (error) { this.error.set(error instanceof Error ? error.message : 'Unable to load invoices'); }
  }

  protected async loadJobs(): Promise<void> {
    try { this.jobs.set((await this.api.request<{ jobs: JobRow[] }>('/api/v1/admin/jobs')).jobs); }
    catch (error) { this.error.set(error instanceof Error ? error.message : 'Unable to load jobs'); }
  }

  protected async chooseFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement | null)?.files?.item(0);
    if (!file) return;
    const form = new FormData(); form.append('file', file);
    try {
      const result = await this.api.request<{ acceptedRows: number; rejectedRows: number }>('/api/v1/invoices/batch-upload', { method: 'POST', body: form });
      this.batchMessage.set(`Batch queued: ${result.acceptedRows} accepted, ${result.rejectedRows} rejected.`);
      await this.load(); await this.loadJobs();
    } catch (error) { this.batchMessage.set(error instanceof Error ? error.message : 'Batch upload failed'); }
  }

  protected async retry(job: JobRow): Promise<void> {
    try {
      await this.api.request(`/api/v1/admin/jobs/${job.id}/retry`, { method: 'POST' });
      await this.loadJobs();
    } catch (error) { this.error.set(error instanceof Error ? error.message : 'Unable to retry job'); }
  }
}
