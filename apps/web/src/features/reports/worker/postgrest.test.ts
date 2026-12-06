import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeOrderLines } from './order-lines.fixtures';
import { DETAIL_EXPORT_ERROR, postgrestOrderLines } from './postgrest';

const RANGE = { from: '2026-12-01', to: '2026-12-31' };
const CONFIG = { supabaseUrl: 'https://abc.supabase.co', anonKey: 'sb_publishable_x' };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => vi.restoreAllMocks());

describe('postgrestOrderLines (RW-D6)', () => {
  it('llama a las RPC con la clave pública y el token, y pasa el cursor', async () => {
    const fetch = vi.fn(async () => json(fakeOrderLines(2)));
    const src = postgrestOrderLines(CONFIG, 'token-1', async () => 'token-2', fetch);

    await src.fetchPage(RANGE, { orderId: 'o-1', lineNo: 3 }, 1_000);

    expect(fetch).toHaveBeenCalledWith(
      'https://abc.supabase.co/rest/v1/rpc/report_order_lines',
      expect.objectContaining({
        method: 'POST',
        headers: {
          apikey: 'sb_publishable_x',
          Authorization: 'Bearer token-1',
          'Content-Type': 'application/json',
        },
      }),
    );
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({
      p_from: '2026-12-01',
      p_to: '2026-12-31',
      p_after_order_id: 'o-1',
      p_after_line_no: 3,
      p_limit: 1_000,
    });
  });

  it('la primera página va sin cursor y el conteo es un número', async () => {
    const fetch = vi.fn(async (url: RequestInfo | URL) =>
      String(url).endsWith('_count') ? json('2500') : json([]),
    );
    const src = postgrestOrderLines(CONFIG, 't', async () => 't', fetch);
    expect(await src.fetchCount(RANGE)).toBe(2_500);
    await src.fetchPage(RANGE, null, 1_000);
    const [, init] = fetch.mock.calls[1] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({
      p_after_order_id: null,
      p_after_line_no: null,
    });
  });

  it('ante un 401 pide un token nuevo una vez y sigue con él', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({ message: 'JWT expired' }, 401))
      .mockImplementation(async () => json(7));
    const refresh = vi.fn(async () => 'token-nuevo');
    const src = postgrestOrderLines(CONFIG, 'token-viejo', refresh, fetch);

    expect(await src.fetchCount(RANGE)).toBe(7);
    expect(await src.fetchCount(RANGE)).toBe(7);
    expect(refresh).toHaveBeenCalledOnce();
    const auth = fetch.mock.calls.map(([, init]) => (init as RequestInit).headers);
    expect(auth.map((h) => (h as Record<string, string>).Authorization)).toEqual([
      'Bearer token-viejo',
      'Bearer token-nuevo',
      'Bearer token-nuevo',
    ]);
  });

  it('un segundo 401 seguido rechaza con el error en español', async () => {
    const fetch = vi.fn(async () => json({ message: 'JWT expired' }, 401));
    const src = postgrestOrderLines(CONFIG, 't', async () => 't2', fetch);
    await expect(src.fetchCount(RANGE)).rejects.toThrow(DETAIL_EXPORT_ERROR);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('un 500 o un error de red rechaza con el error en español', async () => {
    const src500 = postgrestOrderLines(
      CONFIG,
      't',
      async () => 't',
      async () => json({ message: 'boom' }, 500),
    );
    await expect(src500.fetchPage(RANGE, null, 10)).rejects.toThrow(DETAIL_EXPORT_ERROR);
    const offline = postgrestOrderLines(
      CONFIG,
      't',
      async () => 't',
      async () => {
        throw new TypeError('Failed to fetch');
      },
    );
    await expect(offline.fetchPage(RANGE, null, 10)).rejects.toThrow(DETAIL_EXPORT_ERROR);
    expect(DETAIL_EXPORT_ERROR).toBe('No se pudo exportar el detalle. Intenta de nuevo.');
  });

  it('si el token nuevo no llega (sesión cerrada), rechaza', async () => {
    const fetch = vi.fn(async () => json({}, 401));
    const src = postgrestOrderLines(CONFIG, 't', async () => null, fetch);
    await expect(src.fetchCount(RANGE)).rejects.toThrow(DETAIL_EXPORT_ERROR);
    expect(fetch).toHaveBeenCalledOnce();
  });
});
