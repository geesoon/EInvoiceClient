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
    <section><h2>Tenant configuration</h2>
      @if (tenant(); as value) {
        <dl class="details">
          <dt>Business name</dt><dd>{{ value.name }}</dd><dt>TIN</dt><dd>{{ value.tin }}</dd>
          <dt>Registration / identity</dt><dd>{{ value.brnOrId }} ({{ value.idType }})</dd>
          <dt>MSIC</dt><dd>{{ value.msicCode }}</dd><dt>SST number</dt><dd>{{ value.sstNumber || '—' }}</dd>
          <dt>Environment</dt><dd>{{ value.environment }}</dd><dt>Client ID</dt><dd>{{ value.hasClientId ? 'Configured' : 'Missing' }}</dd>
          <dt>Client secret</dt><dd>{{ value.hasClientSecret ? 'Configured' : 'Missing' }}</dd>
          <dt>Certificate</dt><dd>{{ value.hasCertificate ? 'Configured' : 'Missing' }}</dd>
          <dt>Certificate passphrase</dt><dd>{{ value.hasCertificatePassphrase ? 'Configured' : 'Missing' }}</dd>
          <dt>Webhook URL</dt><dd>{{ value.webhookUrl || '—' }}</dd>
          <dt>Webhook secret</dt><dd>{{ value.hasWebhookSecret ? 'Configured' : 'Missing' }}</dd>
          <dt>Updated</dt><dd>{{ value.updatedAt }}</dd>
        </dl>
      } @else if (error()) { <p class="error">{{ error() }}</p> }
      <button type="button" (click)="load()">Refresh</button>
      <p>Secrets are intentionally never returned to the browser. Tenant editing and secret rotation remain API-only.</p>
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
