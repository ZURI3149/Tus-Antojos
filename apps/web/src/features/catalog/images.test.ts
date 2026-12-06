import { createClient } from '@supabase/supabase-js';
import type { Database } from '@tus-antojos/shared';
import { describe, expect, it, vi } from 'vitest';
import { createSupabaseProductImageStorage } from './images';

// SPEC-tls TL-07: con un Supabase https, las fotos del catálogo se leen y se suben por https.
const SUPABASE_URL = 'https://abc.supabase.co';

function storageWith(fetchImpl: typeof fetch) {
  const db = createClient<Database>(SUPABASE_URL, 'clave-publica', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchImpl },
  });
  return createSupabaseProductImageStorage(db);
}

describe('fotos del catálogo por https (TL-07)', () => {
  it('la URL pública de una foto es https y del origen de Supabase', () => {
    const url = new URL(storageWith(fetch).publicUrl('products/p1/foto.webp'));
    expect(url.protocol).toBe('https:');
    expect(url.origin).toBe(SUPABASE_URL);
    expect(url.pathname).toBe('/storage/v1/object/public/product-images/products/p1/foto.webp');
  });

  it('la subida con la URL firmada va por https al Storage de Supabase', async () => {
    const fakeFetch = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ Key: 'product-images/products/p1/foto.webp' })),
    );
    await storageWith(fakeFetch).upload(
      { path: 'products/p1/foto.webp', token: 'token-firmado', signedUrl: 'no-se-usa' },
      new Blob(['x'], { type: 'image/webp' }),
    );

    expect(fakeFetch).toHaveBeenCalledTimes(1);
    const [input] = fakeFetch.mock.calls[0]!;
    const url = new URL(input instanceof Request ? input.url : String(input));
    expect(url.protocol).toBe('https:');
    expect(url.origin).toBe(SUPABASE_URL);
    expect(url.pathname).toBe(
      '/storage/v1/object/upload/sign/product-images/products/p1/foto.webp',
    );
    expect(url.searchParams.get('token')).toBe('token-firmado');
  });
});
