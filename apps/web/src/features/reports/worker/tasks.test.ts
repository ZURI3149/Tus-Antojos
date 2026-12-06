import { toCsv, type CsvColumn } from '@tus-antojos/shared';
import { describe, expect, it } from 'vitest';
import { toCsvMatrix } from './protocol';
import { buildCsv, CSV_MIME, handleRequest } from './tasks';

type Row = { name: string; units: number; totalCents: number; note: string | null };

const columns: CsvColumn<Row>[] = [
  { header: 'Producto', value: (r) => r.name },
  { header: 'Unidades', value: (r) => r.units },
  { header: 'Total (Bs)', value: (r) => r.totalCents, format: 'money' },
  { header: 'Nota', value: (r) => r.note },
];

const rows: Row[] = [
  { name: 'Salteña de pollo', units: 5, totalCents: 7000, note: null },
  { name: 'Api; morado "grande"', units: 2, totalCents: 3000, note: '=1+1' },
];

// Como arreglos: jsdom y Node tienen cada uno su `Uint8Array`.
const bytes = async (blob: Blob) => [...new Uint8Array(await blob.arrayBuffer())];
const encode = (text: string) => [...new TextEncoder().encode(text)];

// SPEC-reports-worker RW-04: el CSV que arma el worker es byte a byte el de `toCsv`.
describe('buildCsv', () => {
  it('produce los mismos bytes que toCsv, con BOM', async () => {
    const blob = buildCsv(toCsvMatrix(rows, columns));
    const expected = encode(toCsv(rows, columns));
    expect(await bytes(blob)).toEqual(expected);
    expect((await bytes(blob)).slice(0, 3)).toEqual([0xef, 0xbb, 0xbf]);
    expect(blob.type).toBe(CSV_MIME);
  });

  it('sin filas deja solo el encabezado', async () => {
    const blob = buildCsv(toCsvMatrix([], columns));
    expect(await bytes(blob)).toEqual(encode(toCsv([], columns)));
  });
});

describe('toCsvMatrix', () => {
  it('calcula los valores en la página y deja solo datos que se pueden clonar', () => {
    const matrix = toCsvMatrix(rows, columns);
    expect(matrix).toEqual({
      headers: ['Producto', 'Unidades', 'Total (Bs)', 'Nota'],
      formats: [undefined, undefined, 'money', undefined],
      cells: [
        ['Salteña de pollo', 5, 7000, null],
        ['Api; morado "grande"', 2, 3000, '=1+1'],
      ],
    });
    expect(structuredClone(matrix)).toEqual(matrix);
  });
});

describe('handleRequest', () => {
  it('csv devuelve el Blob del CSV', async () => {
    const blob = await handleRequest({ type: 'csv', matrix: toCsvMatrix(rows, columns) });
    expect(await bytes(blob)).toEqual(encode(toCsv(rows, columns)));
  });
});
