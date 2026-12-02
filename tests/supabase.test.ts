import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { almacenSupabase } from "@/lib/almacen/supabase";
import type { Rpc } from "@/lib/almacen/transporte";
import { canalResend } from "@/lib/envio/resend";
import { despachar, encolar } from "@/lib/tareas/envios";
import { cliente, dominio, ahora, informe, control } from "./datos";

let db: PGlite;
const consulta: Rpc = async (nombre, params = {}) => {
  if (nombre === "leer_vigilancia") {
    return (
      await db.query<{ resultado: unknown }>(
        "select public.leer_vigilancia($1, $2) as resultado",
        [params.p_desde ?? null, params.p_cliente ?? null],
      )
    ).rows[0].resultado;
  }
  if (nombre === "guardar_vigilancia") {
    return (
      await db.query<{ resultado: unknown }>(
        "select public.guardar_vigilancia($1, $2) as resultado",
        [params.p_version, JSON.stringify(params.p_cambios)],
      )
    ).rows[0].resultado;
  }
  throw new Error("RPC de prueba desconocida");
};

beforeAll(async () => {
  db = await PGlite.create();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    grant usage on schema auth to authenticated, service_role;
    create function auth.jwt() returns jsonb language sql stable
    as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  `);
  await db.exec(
    await readFile("supabase/migrations/20261202000100_vigilancia.sql", "utf8"),
  );
  await db.exec(
    "insert into public.administradores values ('admin@raon.example')",
  );
});

afterAll(async () => {
  await db?.close();
});

describe("Migración de vigilancia en PostgreSQL local", () => {
  it("activa RLS en todas las tablas y permite leer y escribir solo al administrador", async () => {
    expect(
      (
        await db.query<{ tablas: number }>(`
      select count(*)::int as tablas from pg_class
      where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity
    `)
      ).rows[0].tablas,
    ).toBe(9);
    try {
      await db.exec("set role anon");
      await expect(
        db.query("select * from public.clientes"),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        db.query("select public.leer_vigilancia()"),
      ).rejects.toMatchObject({ code: "42501" });

      await db.exec(
        `set role authenticated; set "request.jwt.claims" = '{"email":"visita@raon.example"}';`,
      );
      expect(
        (await db.query("select public.es_admin() as admin")).rows,
      ).toEqual([{ admin: false }]);
      expect((await db.query("select * from public.clientes")).rows).toEqual(
        [],
      );
      await expect(
        db.query("insert into public.clientes values ($1,$2)", [
          cliente.id,
          JSON.stringify(cliente),
        ]),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        db.query(
          "insert into public.administradores values ('visita@raon.example')",
        ),
      ).rejects.toMatchObject({ code: "42501" });

      await db.exec(
        `set "request.jwt.claims" = '{"email":"Admin@raon.example"}';`,
      );
      expect(
        (await db.query("select public.es_admin() as admin")).rows,
      ).toEqual([{ admin: true }]);
      await db.query("insert into public.clientes values ($1,$2)", [
        cliente.id,
        JSON.stringify(cliente),
      ]);
      expect((await almacenSupabase(consulta).leer()).clientes).toEqual([
        cliente,
      ]);
      await expect(
        db.query("select public.guardar_vigilancia(0, '{}')"),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        db.query("select public.retener_revisiones(now())"),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await db.exec("reset role");
    }
    await db.exec("delete from public.clientes");
  });

  it("rechaza dominios duplicados y reserva una sola entrega bajo concurrencia", async () => {
    await db.exec("set role service_role");
    try {
      const almacen = almacenSupabase(consulta);
      await almacen.actualizar((datos) => {
        datos.clientes.push(cliente);
        datos.dominios.push(dominio);
      });
      await expect(
        almacen.actualizar((datos) => {
          datos.clientes.push({ ...cliente, id: "otro-cliente" });
          datos.dominios.push({
            ...dominio,
            id: "otro-dominio",
            clienteId: "otro-cliente",
          });
        }),
      ).rejects.toMatchObject({ code: "23505" });
      expect((await almacen.leer()).clientes).toEqual([cliente]);
      const correo = {
        desde: "envio@raon.example",
        raon: "raon@raon.example",
        chequeoUrl: "https://chequeo.example",
      };
      const mensaje = {
        desde: correo.desde,
        responderA: correo.raon,
        para: cliente.emailsAviso,
        cco: [],
        asunto: "Un cambio",
        texto: "Aviso de prueba",
        html: "<p>Aviso de prueba</p>",
      };
      const crear = () =>
        almacen.actualizar((datos) =>
          encolar(datos, {
            clave: "alerta:uno",
            cliente,
            tipo: "alerta",
            correo: mensaje,
            ahora,
            paraCliente: true,
          }),
        );
      await Promise.all([crear(), crear()]);
      await expect(
        db.query("insert into public.envios values ($1,$2)", [
          "otro",
          JSON.stringify({ ...(await almacen.leer()).envios[0], id: "otro" }),
        ]),
      ).rejects.toMatchObject({ code: "23505" });
      const solicitudes: RequestInit[] = [];
      const pedir: typeof fetch = async (_, init) => {
        if (init) solicitudes.push(init);
        return Response.json({ id: "envio-de-prueba" });
      };
      const servicios = {
        almacen,
        correo,
        canal: canalResend("ficticia", undefined, pedir),
        reloj: { ahora: () => new Date(ahora), esperar: () => () => {} },
      };
      await Promise.all([
        despachar(servicios, new AbortController().signal),
        despachar(servicios, new AbortController().signal),
      ]);
      await despachar(servicios, new AbortController().signal);
      expect(solicitudes).toHaveLength(1);
      expect(new Headers(solicitudes[0].headers).get("Idempotency-Key")).toBe(
        "alerta:uno",
      );
      expect((await almacen.leer()).envios[0]).toMatchObject({
        estado: "enviado",
        idProveedor: "envio-de-prueba",
      });
    } finally {
      await db.exec("reset role");
      await db.exec("delete from public.clientes");
      expect((await db.query("select * from public.envios")).rows).toEqual([]);
      expect((await db.query("select * from public.dominios")).rows).toEqual(
        [],
      );
    }
  });

  it("conserva los informes recientes y compacta los antiguos una vez por fecha de Montevideo", async () => {
    await db.exec("set role service_role");
    try {
      const almacen = almacenSupabase(consulta, {
        desde: "2026-01-01T00:00:00.000Z",
      });
      await almacen.actualizar((datos) => {
        datos.clientes.push(cliente);
        datos.dominios.push(dominio);
        for (const [id, fecha] of [
          ["agosto-1", "2026-08-01T12:00:00.000Z"],
          ["agosto-2", "2026-08-15T12:00:00.000Z"],
          ["agosto-3", "2026-09-01T02:30:00.000Z"],
          ["reciente", "2026-09-04T03:00:00.000Z"],
        ])
          datos.revisiones.push({
            id,
            fecha,
            dominioId: dominio.id,
            general: "bien",
            informe: informe([control("spf")]),
          });
      });
      expect(
        (
          await db.query(
            "select public.retener_revisiones('2026-12-02T01:00:00Z') as aplicada",
          )
        ).rows,
      ).toEqual([{ aplicada: true }]);
      expect(
        (
          await db.query(
            "select public.retener_revisiones('2026-12-02T02:59:59Z') as aplicada",
          )
        ).rows,
      ).toEqual([{ aplicada: false }]);
      const filas = (
        await db.query(
          "select id, archivada, datos->'codigos' as codigos, datos ? 'informe' as informe from public.revisiones order by fecha",
        )
      ).rows;
      expect(filas).toEqual([
        {
          id: "agosto-3",
          archivada: true,
          codigos: { spf: "spf.bien" },
          informe: false,
        },
        { id: "reciente", archivada: false, codigos: null, informe: true },
      ]);
      expect((await almacen.leer()).revisiones.map(({ id }) => id)).toEqual([
        "reciente",
      ]);
    } finally {
      await db.exec("reset role");
      await db.exec("delete from public.clientes");
      expect((await db.query("select * from public.revisiones")).rows).toEqual(
        [],
      );
    }
  });
});
