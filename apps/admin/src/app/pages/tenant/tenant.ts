import { Component, inject, signal } from '@angular/core';
import { AdminApi } from '../../admin-api';

interface TenantView {
  id: string; name: string; tin: string; brnOrId: string; idType: string; sstNumber: string | null;
  msicCode: string; environment: string; hasClientId: boolean; hasClientSecret: boolean;
  hasCertificate: boolean; hasCertificatePassphrase: boolean; webhookUrl: string | null; hasWebhookSecret: boolean;
  updatedAt: string;
}

@Component({
  template: `
    <section class="space-y-6">
      <div><p class="text-sm font-medium text-indigo-600">Workspace settings</p><h1 class="mt-1 text-3xl font-semibold tracking-tight text-slate-950">Tenant</h1><p class="mt-2 text-sm text-slate-500">Review the configured business profile and connected credentials.</p></div>
      @if (tenant(); as value) {
        <div class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03]">
          <div class="flex flex-col gap-3 border-b border-slate-100 bg-gradient-to-r from-white to-indigo-50/50 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6"><div class="flex items-center gap-3"><span class="grid size-11 place-items-center rounded-2xl bg-indigo-100 text-lg font-semibold text-indigo-700" aria-hidden="true">{{ value.name.slice(0, 1) }}</span><div><h2 class="font-semibold text-slate-900">{{ value.name }}</h2><p class="mt-1 text-xs text-slate-500">Business profile · Updated {{ value.updatedAt }}</p></div></div><span class="inline-flex w-fit items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold capitalize text-emerald-700"><span class="size-1.5 rounded-full bg-emerald-500"></span>{{ value.environment }} environment</span></div>
          <div class="grid gap-0 md:grid-cols-2"><div class="border-b border-slate-100 p-5 sm:p-6 md:border-r"><p class="mb-4 text-xs font-semibold uppercase tracking-wider text-slate-400">Business details</p><dl class="space-y-4"><div><dt class="text-xs text-slate-500">Tax identification number</dt><dd class="mt-1 text-sm font-medium text-slate-800">{{ value.tin }}</dd></div><div><dt class="text-xs text-slate-500">Registration / identity</dt><dd class="mt-1 text-sm font-medium text-slate-800">{{ value.brnOrId }} <span class="font-normal text-slate-500">({{ value.idType }})</span></dd></div><div class="grid grid-cols-2 gap-4"><div><dt class="text-xs text-slate-500">MSIC code</dt><dd class="mt-1 text-sm font-medium text-slate-800">{{ value.msicCode }}</dd></div><div><dt class="text-xs text-slate-500">SST number</dt><dd class="mt-1 text-sm font-medium text-slate-800">{{ value.sstNumber || 'Not set' }}</dd></div></div></dl></div>
            <div class="p-5 sm:p-6"><p class="mb-4 text-xs font-semibold uppercase tracking-wider text-slate-400">Connected services</p><dl class="space-y-3"><div class="flex items-center justify-between gap-3"><dt class="text-sm text-slate-600">Client ID</dt><dd><span [class]="value.hasClientId ? 'rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700' : 'rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700'">{{ value.hasClientId ? 'Configured' : 'Missing' }}</span></dd></div><div class="flex items-center justify-between gap-3"><dt class="text-sm text-slate-600">Client secret</dt><dd><span [class]="value.hasClientSecret ? 'rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700' : 'rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700'">{{ value.hasClientSecret ? 'Configured' : 'Missing' }}</span></dd></div><div class="flex items-center justify-between gap-3"><dt class="text-sm text-slate-600">Signing certificate</dt><dd><span [class]="value.hasCertificate ? 'rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700' : 'rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700'">{{ value.hasCertificate ? 'Configured' : 'Missing' }}</span></dd></div><div class="flex items-center justify-between gap-3"><dt class="text-sm text-slate-600">Certificate passphrase</dt><dd><span [class]="value.hasCertificatePassphrase ? 'rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700' : 'rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700'">{{ value.hasCertificatePassphrase ? 'Configured' : 'Missing' }}</span></dd></div><div class="flex items-center justify-between gap-3"><dt class="text-sm text-slate-600">Webhook secret</dt><dd><span [class]="value.hasWebhookSecret ? 'rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700' : 'rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600'">{{ value.hasWebhookSecret ? 'Configured' : 'Not set' }}</span></dd></div><div class="border-t border-slate-100 pt-3"><dt class="text-xs text-slate-500">Webhook URL</dt><dd class="mt-1 break-all text-sm text-slate-700">{{ value.webhookUrl || 'Not set' }}</dd></div></dl></div>
          </div>
          <div class="flex flex-col gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"><p class="text-xs leading-5 text-slate-500">Secrets are never returned to the browser. Tenant editing and secret rotation remain API-only.</p><button type="button" (click)="load()" class="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50">Refresh</button></div>
        </div>
      } @else if (error()) { <div role="alert" class="rounded-2xl border border-amber-200 bg-amber-50 p-5"><h2 class="text-sm font-semibold text-amber-900">Tenant configuration unavailable</h2><p class="mt-1 text-sm text-amber-800">{{ error() }}</p><button type="button" (click)="load()" class="mt-4 rounded-xl bg-amber-900 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800">Try again</button></div> }
    </section>
  `,
})
export class TenantComponent {
  private readonly api = inject(AdminApi);
  protected readonly tenant = signal<TenantView | null>(null);
  protected readonly error = signal('');
  constructor() { void this.load(); }

  protected async load(): Promise<void> {
    try {
      this.tenant.set(await this.api.request<TenantView>('/api/v1/admin/tenant'));
      this.error.set('');
    } catch (error) { this.tenant.set(null); this.error.set(error instanceof Error ? error.message : 'Unable to load tenant'); }
  }
}
