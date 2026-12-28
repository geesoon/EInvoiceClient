import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminApi } from './admin-api';

describe('AdminApi', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('exchanges the API key for a session and sends the CSRF token on writes', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrfToken: 'csrf-value' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'job-1' }), { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);
    const api = new AdminApi();

    await api.openSession('one-time-api-key');
    const result = await api.request<{ id: string }>('/api/v1/admin/jobs/job-1/retry', { method: 'POST' });

    expect(result.id).toBe('job-1');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      credentials: 'same-origin',
      body: JSON.stringify({ apiKey: 'one-time-api-key' }),
    });
    const writeHeaders = new Headers(fetchMock.mock.calls[1][1]?.headers);
    expect(writeHeaders.get('x-csrf-token')).toBe('csrf-value');
  });

  it('restores a session cookie and clears it during logout', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrfToken: 'restored-csrf' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    const api = new AdminApi();

    await expect(api.restoreSession()).resolves.toBe(true);
    await api.logout();

    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/admin/session');
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'DELETE', credentials: 'same-origin' });
  });
});
