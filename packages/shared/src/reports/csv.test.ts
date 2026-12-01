import { describe, expect, it } from 'vitest';
import { CSV_BOM, toCsv } from './csv';

type Row = { name: string; units: number; totalCents: number; note: string | null };

const columns = [
  { header: 'Producto', value: (r: Row) => r.name },
  { header: 'Unidades', value: (r: Row) => r.units },
  { header: 'Total (Bs)', value: (r: Row) => r.totalCents, format: 'money' as const },
  { header: 'Nota', value: (r: Row) => r.note },
];

describe('toCsv', () => {
  it('empieza con BOM, separa con ; y termina las filas con CRLF', () => {
    const csv = toCsv([{ name: 'Salteña', units: 3, totalCents: 1250, note: null }], columns);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv.slice(1)).toBe('Producto;Unidades;Total (Bs);Nota\r\nSalteña;3;12,50;\r\n');
  });

  it('escribe dinero con coma decimal, sin miles y con signo', () => {
    const csv = toCsv(
      [
        { name: 'a', units: 1, totalCents: 123456789, note: null },
        { name: 'b', units: 1, totalCents: -5, note: null },
      ],
      columns,
    );
    expect(csv).toContain(';1234567,89;');
    expect(csv).toContain(';-0,05;');
  });

  it('pone entre comillas los textos con ;, comillas o saltos de línea', () => {
    const csv = toCsv(
      [{ name: 'Té "frío"; grande', units: 1, totalCents: 0, note: 'línea 1\nlínea 2' }],
      columns,
    );
    expect(csv).toContain('"Té ""frío""; grande";1;0,00;"línea 1\nlínea 2"\r\n');
  });

  it('neutraliza textos que Excel leería como fórmula', () => {
    const csv = toCsv(
      [{ name: '=HYPERLINK("x")', units: 1, totalCents: 0, note: '@SUM' }],
      columns,
    );
    expect(csv).toContain(`"'=HYPERLINK(""x"")";1;0,00;'@SUM\r\n`);
  });

  it('sin filas deja solo los encabezados', () => {
    expect(toCsv([], columns)).toBe(`${CSV_BOM}Producto;Unidades;Total (Bs);Nota\r\n`);
  });
});
