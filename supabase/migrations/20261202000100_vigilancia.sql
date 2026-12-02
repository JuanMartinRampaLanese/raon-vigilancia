begin;

create table public.administradores (
  email text primary key check (email = lower(btrim(email)) and position('@' in email) > 1)
);

create function public.es_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.administradores
    where email = lower((select auth.jwt())->>'email')
  );
$$;
revoke all on function public.es_admin() from public, anon;
grant execute on function public.es_admin() to authenticated, service_role;

-- Los documentos conservan los tipos del motor. Las columnas generadas imponen
-- relaciones e índices sin mantener dos copias editables de los identificadores.
create table public.clientes (
  id text primary key,
  datos jsonb not null check ((datos->>'id') is not distinct from id)
);
create table public.dominios (
  id text primary key,
  datos jsonb not null check ((datos->>'id') is not distinct from id),
  cliente_id text generated always as (datos->>'clienteId') stored not null
    references public.clientes(id) on delete cascade,
  dominio text generated always as (datos->>'dominio') stored not null unique
    check (dominio = lower(btrim(dominio)))
);
create index dominios_cliente_idx on public.dominios(cliente_id);

create table public.revisiones (
  id text primary key,
  datos jsonb not null check ((datos->>'id') is not distinct from id),
  archivada boolean not null default false,
  dominio_id text generated always as (datos->>'dominioId') stored not null
    references public.dominios(id) on delete cascade,
  fecha text generated always as (datos->>'fecha') stored not null
    check (fecha ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$'),
  general text generated always as (datos->>'general') stored not null
    check (general in ('bien', 'revisar', 'riesgo', 'sin_datos'))
);
create index revisiones_dominio_fecha_idx on public.revisiones(dominio_id, fecha desc);

create table public.alertas (
  id text primary key,
  datos jsonb not null check ((datos->>'id') is not distinct from id),
  dominio_id text generated always as (datos->>'dominioId') stored not null
    references public.dominios(id) on delete cascade,
  destino text generated always as (datos->>'destino') stored not null
    check (destino in ('cliente', 'raon', 'informe')),
  estado text generated always as (datos->>'estado') stored not null
    check (estado in ('pendiente', 'confirmada', 'descartada', 'enviada', 'registrada'))
);
create index alertas_dominio_idx on public.alertas(dominio_id);
create index alertas_revision_confirmada_idx on public.alertas((datos->>'revisionId'))
  where estado = 'confirmada';

create table public.parecidos (
  id text primary key,
  datos jsonb not null check ((datos->>'id') is not distinct from id),
  dominio_id text generated always as (datos->>'dominioId') stored not null
    references public.dominios(id) on delete cascade,
  candidato text generated always as (datos->>'candidato') stored not null,
  unique (dominio_id, candidato)
);

create table public.envios (
  id text primary key,
  datos jsonb not null check ((datos->>'id') is not distinct from id),
  clave text generated always as (datos->>'clave') stored not null unique,
  cliente_id text generated always as (datos->>'clienteId') stored
    references public.clientes(id) on delete cascade,
  estado text generated always as (datos->>'estado') stored not null
    check (estado in ('enviando', 'enviado', 'error', 'en_espera', 'fallido'))
);
create index envios_cliente_idx on public.envios(cliente_id);

create table public.corridas (
  id uuid primary key,
  tarea text not null check (tarea in ('revisar', 'parecidos', 'informe')),
  origen text not null check (origen in ('programada', 'manual')),
  inicio timestamptz not null,
  fin timestamptz check (fin is null or fin >= inicio),
  dominios integer not null default 0 check (dominios >= 0),
  errores integer not null default 0 check (errores >= 0)
);
create index corridas_tarea_inicio_idx on public.corridas(tarea, inicio desc)
  where origen = 'programada';

-- Una versión compartida serializa los cambios de una transacción del almacén.
create table public.estado_almacen (
  id boolean primary key check (id),
  version bigint not null default 0,
  ultima_retencion date
);
insert into public.estado_almacen (id) values (true);

do $$
declare tabla text;
begin
  foreach tabla in array array['clientes', 'dominios', 'revisiones', 'alertas', 'parecidos', 'envios', 'corridas', 'administradores', 'estado_almacen'] loop
    execute format('alter table public.%I enable row level security', tabla);
    execute format('revoke all on public.%I from public, anon, authenticated', tabla);
    execute format('grant select, insert, update, delete on public.%I to service_role', tabla);
    if tabla in ('administradores', 'estado_almacen') then
      execute format('grant select on public.%I to authenticated', tabla);
      execute format('create policy lectura_admin on public.%I for select to authenticated using ((select public.es_admin()))', tabla);
    else
      execute format('grant select, insert, update, delete on public.%I to authenticated', tabla);
      execute format('create policy acceso_admin on public.%I for all to authenticated using ((select public.es_admin())) with check ((select public.es_admin()))', tabla);
    end if;
  end loop;
end;
$$;

create function public.avanzar_version_vigilancia() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.estado_almacen set version = version + 1 where id;
  return null;
end;
$$;
revoke all on function public.avanzar_version_vigilancia() from public, anon, authenticated;

do $$
declare tabla text;
begin
  foreach tabla in array array['clientes', 'dominios', 'revisiones', 'alertas', 'parecidos', 'envios'] loop
    execute format('create trigger version_vigilancia before insert or update or delete or truncate on public.%I for each statement execute function public.avanzar_version_vigilancia()', tabla);
  end loop;
end;
$$;

create function public.leer_vigilancia(p_desde text default null, p_cliente text default null)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  with dominios_visibles as (
    select * from public.dominios d where p_cliente is null or d.cliente_id = p_cliente
  ), alertas_visibles as (
    select a.* from public.alertas a join dominios_visibles d on d.id = a.dominio_id
  )
  select jsonb_build_object(
    'version', v.version::text,
    'datos', jsonb_build_object(
      'clientes', coalesce((select jsonb_agg(c.datos order by c.id) from public.clientes c where p_cliente is null or c.id = p_cliente), '[]'),
      'dominios', coalesce((select jsonb_agg(d.datos - 'intentoRevision' - 'progresoParecidos' order by d.id) from dominios_visibles d), '[]'),
      'revisiones', coalesce((
        select jsonb_agg(r.datos order by r.fecha, r.id)
        from public.revisiones r join dominios_visibles d on d.id = r.dominio_id
        where not r.archivada and (
          r.fecha >= p_desde or r.fecha = d.datos->>'ultimaRevisionEl'
          or exists (select 1 from alertas_visibles a where a.estado = 'confirmada' and a.datos->>'revisionId' = r.id)
        )
      ), '[]'),
      'alertas', coalesce((select jsonb_agg(a.datos order by a.datos->>'creadaEl', a.id) from alertas_visibles a), '[]'),
      'parecidos', coalesce((select jsonb_agg(p.datos order by p.id) from public.parecidos p join dominios_visibles d on d.id = p.dominio_id), '[]'),
      'envios', coalesce((select jsonb_agg(e.datos order by e.datos->>'creadoEl', e.id) from public.envios e where p_cliente is null or e.cliente_id = p_cliente), '[]'),
      'intentosRevision', coalesce((select jsonb_object_agg(d.id, d.datos->'intentoRevision') from dominios_visibles d where d.datos ? 'intentoRevision'), '{}'),
      'progresoParecidos', coalesce((select jsonb_object_agg(d.id, d.datos->'progresoParecidos') from dominios_visibles d where d.datos ? 'progresoParecidos'), '{}')
    )
  )
  from public.estado_almacen v where v.id;
$$;

revoke all on function public.leer_vigilancia(text, text) from public, anon;
grant execute on function public.leer_vigilancia(text, text) to authenticated, service_role;

create function public.guardar_vigilancia(p_version bigint, p_cambios jsonb)
returns boolean language plpgsql volatile security invoker set search_path = ''
as $$
declare
  actual bigint;
  tabla text;
  borrar jsonb;
  guardar jsonb;
begin
  select version into actual from public.estado_almacen where id for update;
  if actual is distinct from p_version then return false; end if;
  foreach tabla in array array['envios', 'parecidos', 'alertas', 'revisiones', 'dominios', 'clientes'] loop
    borrar := p_cambios->tabla->'borrar';
    if jsonb_array_length(borrar) > 0 then
      execute format('delete from public.%I where id in (select jsonb_array_elements_text($1))', tabla) using borrar;
    end if;
  end loop;
  foreach tabla in array array['clientes', 'dominios', 'revisiones', 'alertas', 'parecidos', 'envios'] loop
    guardar := p_cambios->tabla->'guardar';
    if jsonb_array_length(guardar) > 0 then
      execute format(
        'insert into public.%I (id, datos) select e->>''id'', e from jsonb_array_elements($1) as e
         on conflict (id) do update set datos = excluded.datos', tabla
      ) using guardar;
    end if;
  end loop;
  return true;
end;
$$;
revoke all on function public.guardar_vigilancia(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.guardar_vigilancia(bigint, jsonb) to service_role;

create function public.retener_revisiones(p_ahora timestamptz)
returns boolean language plpgsql volatile security invoker set search_path = ''
as $$
declare
  hoy date := (p_ahora at time zone 'America/Montevideo')::date;
  ultima date;
  limite timestamptz := (hoy - 89)::timestamp at time zone 'America/Montevideo';
begin
  select ultima_retencion into ultima from public.estado_almacen where id for update;
  if ultima >= hoy then return false; end if;

  with antiguas as (
    select r.id, r.datos, r.archivada,
      row_number() over (
        partition by r.dominio_id, date_trunc('month', r.fecha::timestamptz at time zone 'America/Montevideo')
        order by r.fecha desc, r.id desc
      ) as posicion
    from public.revisiones r
    where r.fecha::timestamptz < limite
  ), eliminadas as (
    delete from public.revisiones r using antiguas a
    where r.id = a.id and a.posicion > 1
  )
  update public.revisiones r
  set archivada = true,
      datos = jsonb_build_object(
        'id', r.id, 'dominioId', r.dominio_id, 'fecha', r.fecha, 'general', r.general,
        'codigos', coalesce((
          select jsonb_object_agg(h->>'id', h->>'codigo')
          from jsonb_array_elements(a.datos->'informe'->'hallazgos') h
        ), '{}')
      )
  from antiguas a where r.id = a.id and a.posicion = 1 and not a.archivada;

  update public.estado_almacen set ultima_retencion = hoy where id;
  return true;
end;
$$;
revoke all on function public.retener_revisiones(timestamptz) from public, anon, authenticated;
grant execute on function public.retener_revisiones(timestamptz) to service_role;

commit;
