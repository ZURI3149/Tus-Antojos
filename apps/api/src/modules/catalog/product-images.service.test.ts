import { createClient } from '@supabase/supabase-js';
import type { Database } from '@tus-antojos/shared';
import { describe, expect, it, vi } from 'vitest';
import type { SupabaseService } from '../../supabase/supabase.service.js';
import { ProductImagesService } from './product-images.service.js';
import type { ProductsService } from './products.service.js';

// SPEC-tls TL-07: con SUPABASE_URL https, la URL firmada de subida que recibe el navegador es https.
const SUPABASE_URL = 'https://abc.supabase.co';
const PRODUCT_ID = '6f1c2b0e-8a4d-4f5e-9b7a-1c2d3e4f5a6b';

describe('ProductImagesService.createUpload (TL-07)', () => {
  it('emite una URL firmada https del Storage de Supabase', async () => {
    const fakeFetch = vi.fn<typeof fetch>(
      async (input) =>
        new Response(
          JSON.stringify({
            url: `/object/upload/sign/${new URL(String(input)).pathname.split('/object/upload/sign/')[1]}?token=token-firmado`,
          }),
        ),
    );
    const admin = createClient<Database>(SUPABASE_URL, 'service-role', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fakeFetch },
    });
    const products = { get: vi.fn(async () => ({ id: PRODUCT_ID })) };
    const service = new ProductImagesService(
      { admin } as unknown as SupabaseService,
      products as unknown as ProductsService,
    );

    const upload = await service.createUpload(PRODUCT_ID);

    const signed = new URL(upload.signedUrl);
    expect(signed.protocol).toBe('https:');
    expect(signed.origin).toBe(SUPABASE_URL);
    expect(signed.pathname).toMatch(
      new RegExp(
        `^/storage/v1/object/upload/sign/product-images/products/${PRODUCT_ID}/.+\\.webp$`,
      ),
    );
    expect(upload.token).toBe('token-firmado');
    expect(new URL(String(fakeFetch.mock.calls[0]![0])).protocol).toBe('https:');
  });
});
