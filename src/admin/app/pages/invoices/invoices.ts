import { Component, inject, signal } from '@angular/core';
import { JsonPipe } from '@angular/common';
import { AdminApi, InvoiceRow, JobRow } from '../../admin-api';

@Component({
  imports: [JsonPipe],
  template: `
    <section class="space-y-6">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p class="text-sm font-medium text-indigo-600">Document operations</p><h1 class="mt-1 text-3xl font-semibold tracking-tight text-slate-950">Invoices &amp; jobs</h1><p class="mt-2 text-sm text-slate-500">Review incoming documents, upload a batch, and manage queued work.</p></div><div class="flex gap-2"><label class="sr-only" for="invoice-status">Filter invoices by status</label><select id="invoice-status" class="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 shadow-sm outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100" [value]="status()" (change)="status.set($any($event.target).value); load()"><option value="">All statuses</option><option>PENDING</option><option>SUBMITTED</option><option>VALID</option><option>INVALID</option><option>WAITING_CONSOLIDATION</option><option>CANCEL_REQUESTED</option><option>CANCELLED</option></select><button type="button" (click)="load()" class="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50">Refresh</button></div></div>
      @if (error()) { <div role="alert" class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{{ error() }}</div> }
      <section class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03]"><div class="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6"><div><h2 class="font-semibold text-slate-900">Invoice register</h2><p class="mt-1 text-xs text-slate-500">Inspect status, validation details, and generated PDFs</p></div><span class="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{{ invoices().length }} records</span></div>
        @if (invoices().length) { <div class="overflow-x-auto"><table class="w-full min-w-[760px] text-left text-sm"><thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th class="px-5 py-3 font-semibold sm:px-6">Invoice</th><th class="px-5 py-3 font-semibold">Buyer</th><th class="px-5 py-3 font-semibold">Amount</th><th class="px-5 py-3 font-semibold">Status</th><th class="px-5 py-3 font-semibold">Created</th><th class="px-5 py-3 font-semibold">Inspect</th></tr></thead><tbody class="divide-y divide-slate-100">@for (invoice of invoices(); track invoice.id) {
          <tr class="hover:bg-slate-50/70"><td class="px-5 py-4 font-semibold text-slate-800 sm:px-6">{{ invoice.invoiceNumber }}</td><td class="px-5 py-4 text-slate-600">{{ invoice.buyerName }}</td><td class="px-5 py-4 font-medium text-slate-800">{{ invoice.currencyCode }} {{ invoice.payableAmount }}</td><td class="px-5 py-4"><span class="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">{{ invoice.status }}</span></td><td class="px-5 py-4 text-xs text-slate-500">{{ invoice.createdAt }}</td><td class="px-5 py-4"><button type="button" (click)="selected.set(selected()?.id === invoice.id ? null : invoice)" class="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">{{ selected()?.id === invoice.id ? 'Close' : 'Inspect' }}</button></td></tr>
          @if (selected()?.id === invoice.id) { <tr><td colspan="6" class="bg-slate-50/70 px-5 py-5 sm:px-6"><div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Invoice details</p><p class="mt-2 break-all font-mono text-xs text-slate-700">{{ invoice.id }}</p>@if (invoice.validationErrors) { <pre class="mt-3 max-h-48 overflow-auto whitespace-pre-wrap rounded-xl border border-rose-100 bg-rose-50 p-3 text-xs text-rose-800">{{ invoice.validationErrors | json }}</pre> } @else { <p class="mt-3 text-sm text-slate-500">No validation errors recorded.</p> }</div><a class="inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50" [href]="'/api/v1/invoices/' + invoice.id + '/pdf'" target="_blank" rel="noreferrer">Open PDF <span class="ml-2" aria-hidden="true">↗</span></a></div></td></tr> }
        }</tbody></table></div> } @else { <div class="px-6 py-12 text-center"><div class="mx-auto grid size-12 place-items-center rounded-2xl bg-slate-100 text-xl text-slate-500" aria-hidden="true">▤</div><h3 class="mt-4 text-sm font-semibold text-slate-900">No invoices match this view</h3><p class="mt-1 text-sm text-slate-500">Choose another status or upload a batch below.</p></div> }
      </section>
      <div class="grid gap-6 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.03] sm:p-6"><div class="flex items-start gap-3"><span class="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700" aria-hidden="true">↑</span><div><h2 class="font-semibold text-slate-900">Upload a batch</h2><p class="mt-1 text-sm leading-6 text-slate-500">Choose a CSV or XLSX file to validate and queue its invoices.</p></div></div><label class="mt-5 block cursor-pointer rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center transition hover:border-indigo-400 hover:bg-indigo-50/40"><span class="block text-sm font-semibold text-slate-700">Choose a file</span><span class="mt-1 block text-xs text-slate-500">CSV or XLSX · up to 10 MB</span><input class="sr-only" type="file" accept=".csv,.xlsx" (change)="chooseFile($event)"></label>@if (batchMessage()) { <p role="status" class="mt-4 rounded-xl bg-indigo-50 px-4 py-3 text-sm text-indigo-800">{{ batchMessage() }}</p> }</section>
        <section class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03]"><div class="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6"><div><h2 class="font-semibold text-slate-900">Job queue</h2><p class="mt-1 text-xs text-slate-500">Background submissions and failed work</p></div><button type="button" (click)="loadJobs()" class="rounded-lg px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">Refresh jobs</button></div><div class="divide-y divide-slate-100">@for (job of jobs(); track job.id) { <article class="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"><div class="min-w-0"><div class="flex flex-wrap items-center gap-2"><span class="text-sm font-semibold text-slate-800">{{ job.job_type }}</span><span class="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{{ job.status }}</span><span class="text-xs text-slate-400">{{ job.attempts }}/{{ job.max_attempts }} attempts</span></div><p class="mt-1 truncate font-mono text-[11px] text-slate-500">{{ job.reference_id }}</p>@if (job.last_error) { <p class="mt-1 line-clamp-2 text-xs text-rose-600">{{ job.last_error }}</p> }</div>@if (job.status === 'FAILED' || job.status === 'QUEUED') { <button type="button" (click)="retry(job)" class="shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700">Retry job</button> }</article> } @empty { <div class="px-6 py-10 text-center"><p class="text-sm font-medium text-slate-700">Queue is clear</p><p class="mt-1 text-xs text-slate-500">New batch work appears here.</p></div> }</div></section>
      </div>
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
