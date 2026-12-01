import { APP_ROLES, type AppRole } from '@tus-antojos/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anonClient, closeSql, signedInClient, sql, type Client } from './helpers.js';

/**
 * CE-09: ningún cliente (anon ni los tres roles) puede insertar, actualizar ni borrar
 * en ninguna tabla o vista de `public`. Toda escritura pasa por la API (service_role).
 *
 * Recorre el catálogo de Postgres en vez de una lista fija: una tabla nueva queda
 * cubierta sin tocar esta prueba. Las pruebas de RLS de cada módulo revisan la lectura.
 */
const PERMISSION_DENIED = '42501';
/** Una vista con agregados no admite escrituras: Postgres la rechaza antes de mirar permisos. */
const VIEW_NOT_WRITABLE = '55000';

type Actor = AppRole | 'anon';
const ACTORS: Actor[] = ['anon', ...APP_ROLES];
const clients = {} as Record<Actor, Client>;

type Relation = { name: string; kind: 'tabla' | 'vista'; column: string };
let relations: Relation[] = [];

beforeAll(async () => {
  clients.anon = anonClient();
  for (const role of APP_ROLES) clients[role] = await signedInClient(role);
  relations = await sql<Relation>(
    `select c.relname as name,
            case when c.relkind in ('v', 'm') then 'vista' else 'tabla' end as kind,
            (select a.attname from pg_attribute a
              where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
                and a.attidentity = '' and a.attgenerated = ''
              order by a.attnum limit 1) as column
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
     order by c.relname`,
  );
});

afterAll(async () => {
  await closeSql();
});

describe('privilegios en el catálogo', () => {
  it('encuentra las tablas y vistas de public', () => {
    // Si esto falla, cambió el esquema: la prueba sigue valiendo, solo hay que revisar el número.
    expect(relations.length).toBeGreaterThanOrEqual(18);
    expect(relations.map((r) => r.name)).toEqual(
      expect.arrayContaining(['orders', 'payments', 'cash_sessions', 'cash_session_totals']),
    );
  });

  it('anon y authenticated no tienen INSERT, UPDATE, DELETE ni TRUNCATE en public', async () => {
    const grants = await sql<{ relation: string; role: string; privilege: string }>(
      `select c.relname as relation, r.role, p.privilege
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       cross join (values ('anon'), ('authenticated')) r(role)
       cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) p(privilege)
       where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
         and has_table_privilege(r.role, c.oid, p.privilege)`,
    );
    expect(grants).toEqual([]);
  });

  it('toda tabla de public tiene RLS activada', async () => {
    const withoutRls = await sql<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity`,
    );
    expect(withoutRls).toEqual([]);
  });
});

describe.each(ACTORS)('desde el cliente como %s', (actor) => {
  it('ninguna tabla ni vista acepta insert, update ni delete', async () => {
    const accepted: string[] = [];
    for (const { name, kind, column } of relations) {
      const rejected = (code?: string) =>
        code === PERMISSION_DENIED || (kind === 'vista' && code === VIEW_NOT_WRITABLE);
      const table = clients[actor].from(name as never);
      const attempts = {
        insert: await table.insert({} as never),
        update: await clients[actor]
          .from(name as never)
          .update({ [column]: null } as never)
          .is(column, null),
        delete: await clients[actor]
          .from(name as never)
          .delete()
          .is(column, null),
      };
      for (const [op, { error }] of Object.entries(attempts)) {
        if (!rejected(error?.code)) {
          accepted.push(`${op} ${name}: ${error ? `${error.code} ${error.message}` : 'sin error'}`);
        }
      }
    }
    expect(accepted).toEqual([]);
  });
});
