import { Component, inject, signal } from '@angular/core';
import { AdminApi, InvoiceRow, JobRow } from '../../admin-api';

@Component({
  template: `
    <section><h2>Dashboard</h2><p>Current gateway queue and invoice summary.</p>
      <button type="button" (click)="load()">Refresh</button>
      @if (error()) { <p class="error">{{ error() }}</p> }
      <div class="cards">
        @for (status of statuses; track status) { <article><strong>{{ count(status) }}</strong><span>{{ status }}</span></article> }
        <article><strong>{{ failedJobs() }}</strong><span>Failed jobs</span></article>
      </div>
      <h3>Recent invoices</h3><ul>@for (invoice of invoices(); track invoice.id) {
        <li>{{ invoice.invoiceNumber }} — {{ invoice.status }} — {{ invoice.currencyCode }} {{ invoice.payableAmount }}</li>
      } @empty { <li>No invoices recorded.</li> }</ul>
    </section>
  `,
})
export class DashboardComponent {
  private readonly api = inject(AdminApi);
  protected readonly statuses = ['PENDING', 'SUBMITTED', 'VALID', 'INVALID', 'WAITING_CONSOLIDATION'];
  protected readonly invoices = signal<InvoiceRow[]>([]);
  protected readonly jobs = signal<JobRow[]>([]);
  protected readonly error = signal('');
  constructor() { void this.load(); }
  protected count(status: string): number { return this.invoices().filter((invoice) => invoice.status === status).length; }
  protected failedJobs(): number { return this.jobs().filter((job) => job.status === 'FAILED').length; }
  protected async load(): Promise<void> {
    try {
      const [invoices, jobs] = await Promise.all([
        this.api.request<{ invoices: InvoiceRow[] }>('/api/v1/invoices?limit=200'),
        this.api.request<{ jobs: JobRow[] }>('/api/v1/admin/jobs'),
      ]);
      this.invoices.set(invoices.invoices); this.jobs.set(jobs.jobs); this.error.set('');
    } catch (error) { this.error.set(error instanceof Error ? error.message : 'Unable to load summary'); }
  }
}
