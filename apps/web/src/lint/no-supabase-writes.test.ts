import { resolve } from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

/**
 * FE-12: la regla de `eslint.config.js` que impide escribir en Supabase desde la web.
 * Se lintea código de ejemplo como si estuviera en `apps/web/src/features/`.
 */
// Vitest corre en apps/web; la configuración de ESLint está en la raíz del repo.
const repoRoot = resolve(process.cwd(), '../..');
const eslint = new ESLint({ cwd: repoRoot });
const FILE = 'apps/web/src/features/example/reader.ts';

async function violations(code: string, filePath = FILE): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return result!.messages.filter((m) => m.ruleId === 'no-restricted-syntax').map((m) => m.message);
}

const header = `declare const db: any;\ndeclare const api: any;\n`;

describe('FE-12: la web no escribe en Supabase', () => {
  it.each([
    ['insert', `db.from('orders').insert({});`],
    ['upsert', `db.from('orders').upsert({});`],
    ['update', `db.from('orders').update({ status: 'anulado' }).eq('id', 1);`],
    ['delete', `db.from('orders').delete().eq('id', 1);`],
    ['rpc que escribe', `db.rpc('create_order', {});`],
    ['subida directa a Storage', `db.storage.from('product-images').upload('a.webp', new Blob());`],
    ['borrado en Storage', `db.storage.from('product-images').remove(['a.webp']);`],
  ])('rechaza %s', async (_case, code) => {
    expect(await violations(header + code)).toHaveLength(1);
  });

  it.each([
    ['lecturas', `db.from('orders').select('*').eq('id', 1);`],
    ['funciones de reportes', `db.rpc('report_sales_by_day', { p_from: 'a', p_to: 'b' });`],
    ['subida con URL firmada', `db.storage.from('b').uploadToSignedUrl('p', 't', new Blob());`],
    ['escrituras por la API', `api.post('/orders', {}); api.delete('/products/1');`],
    ['IndexedDB, Map y URLSearchParams', `db.delete('outbox', 'x'); new Map().delete('k');`],
  ])('permite %s', async (_case, code) => {
    expect(await violations(header + code)).toEqual([]);
  });

  it('no se aplica a las pruebas ni a los falsos', async () => {
    const code = `${header}db.from('orders').insert({});`;
    expect(await violations(code, 'apps/web/src/features/example/reader.test.ts')).toEqual([]);
    expect(await violations(code, 'apps/web/src/test/fake-orders.ts')).toEqual([]);
  });
});
