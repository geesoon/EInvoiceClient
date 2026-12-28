import { Component, inject, signal } from '@angular/core';
import { AdminApi, InvoiceRow, JobRow } from '../../admin-api';

@Component({
  template: `
    <section class="space-y-7">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div><p class="text-sm font-medium text-indigo-600">Overview</p><h1 class="mt-1 text-3xl font-semibold tracking-tight text-slate-950">Dashboard</h1><p class="mt-2 text-sm text-slate-500">A live snapshot of invoice activity and gateway jobs.</p></div>
        <button type="button" (click)="load()" class="inline-flex items-center justify-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 sm:self-auto"><span aria-hidden="true">↻</span> Refresh data</button>
      </div>
      @if (error()) { <div role="alert" class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{{ error() }}</div> }
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        @for (status of statuses; track status) {
          <article class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.03]">
            <div class="flex items-start justify-between"><p class="text-sm font-medium text-slate-500">{{ status }}</p><span class="grid size-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600" aria-hidden="true">▤</span></div>
            <p class="mt-4 text-3xl font-semibold tracking-tight text-slate-950">{{ count(status) }}</p><p class="mt-1 text-xs text-slate-400">Invoices in this state</p>
          </article>
        }
        <article class="rounded-2xl border border-rose-100 bg-gradient-to-br from-white to-rose-50 p-5 shadow-sm shadow-slate-900/[0.03]">
          <div class="flex items-start justify-between"><p class="text-sm font-medium text-slate-500">Failed jobs</p><span class="grid size-9 place-items-center rounded-xl bg-rose-100 text-rose-700" aria-hidden="true">!</span></div>
          <p class="mt-4 text-3xl font-semibold tracking-tight text-slate-950">{{ failedJobs() }}</p><p class="mt-1 text-xs text-slate-400">Need attention in the job queue</p>
        </article>
      </div>
      <section class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03]">
        <div class="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6"><div><h2 class="font-semibold text-slate-900">Recent invoices</h2><p class="mt-1 text-xs text-slate-500">Latest documents received by this gateway</p></div><span class="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{{ invoices().length }} shown</span></div>
        @if (invoices().length) {
          <div class="overflow-x-auto"><table class="w-full min-w-[620px] text-left text-sm"><thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th class="px-5 py-3 font-semibold sm:px-6">Invoice</th><th class="px-5 py-3 font-semibold">Status</th><th class="px-5 py-3 font-semibold">Buyer</th><th class="px-5 py-3 text-right font-semibold sm:px-6">Amount</th></tr></thead><tbody class="divide-y divide-slate-100">@for (invoice of invoices().slice(0, 8); track invoice.id) {<tr class="hover:bg-slate-50/70"><td class="px-5 py-4 font-semibold text-slate-800 sm:px-6">{{ invoice.invoiceNumber }}</td><td class="px-5 py-4"><span class="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">{{ invoice.status }}</span></td><td class="px-5 py-4 text-slate-600">{{ invoice.buyerName }}</td><td class="px-5 py-4 text-right font-medium text-slate-800 sm:px-6">{{ invoice.currencyCode }} {{ invoice.payableAmount }}</td></tr>}</tbody></table></div>
        } @else {
          <div class="px-6 py-14 text-center"><div class="mx-auto grid size-12 place-items-center rounded-2xl bg-slate-100 text-xl text-slate-500" aria-hidden="true">▤</div><h3 class="mt-4 text-sm font-semibold text-slate-900">No invoices yet</h3><p class="mx-auto mt-1 max-w-sm text-sm leading-6 text-slate-500">Upload a CSV or XLSX batch from Invoices &amp; jobs to see activity here.</p></div>
        }
      </section>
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
