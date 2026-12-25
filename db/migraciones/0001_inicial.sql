-- Fogaro, esquema inicial. Postgres estándar, compatible con Supabase.
-- La aplicación es la única que consulta la base. Las tablas tienen RLS activado y sin
-- políticas, para que las claves públicas de Supabase no puedan leer nada directamente.

create table cuenta (
  id uuid primary key default gen_random_uuid(),
  correo_norm text not null unique,
  estado text not null default 'activa' check (estado in ('activa', 'suspendida')),
  mayor_de_18_en timestamptz,
  normas_en timestamptz,
  creada_en timestamptz not null default now()
);

create table codigo_acceso (
  id uuid primary key default gen_random_uuid(),
  correo_norm text not null,
  codigo_hash text not null,
  intentos int not null default 0,
  vence_en timestamptz not null,
  usado_en timestamptz,
  creado_en timestamptz not null default now()
);
create index on codigo_acceso (correo_norm, creado_en desc);

create table sesion (
  token_hash text primary key,
  cuenta_id uuid not null references cuenta (id) on delete cascade,
  vence_en timestamptz not null,
  creada_en timestamptz not null default now()
);
create index on sesion (cuenta_id);

create table rol (
  cuenta_id uuid not null references cuenta (id) on delete cascade,
  rol text not null check (rol in ('moderador', 'administrador')),
  otorgado_en timestamptz not null default now(),
  primary key (cuenta_id, rol)
);

create table perfil (
  id uuid primary key references cuenta (id) on delete cascade,
  nickname text not null check (char_length(nickname) between 3 and 24),
  nickname_norm text not null unique,
  bio text not null default '' check (char_length(bio) <= 160),
  creado_en timestamptz not null default now(),
  nivel text check (nivel in ('aprendiendo', 'anfitrion', 'tecnica'))
);

-- Las mismas etiquetas sirven para intereses y publicaciones.
create table etiqueta (
  id text primary key,
  nombre text not null,
  tipo text not null check (tipo in ('fuego', 'alimento', 'contenido')),
  orden int not null
);
insert into etiqueta (id, nombre, tipo, orden) values
  ('carbon', 'Carbón', 'fuego', 1), ('lena', 'Leña', 'fuego', 2), ('gas', 'Gas', 'fuego', 3),
  ('ahumador', 'Ahumador', 'fuego', 4), ('electrica', 'Eléctrica', 'fuego', 5),
  ('vacuno', 'Vacuno', 'alimento', 1), ('cerdo', 'Cerdo', 'alimento', 2), ('pollo', 'Pollo', 'alimento', 3),
  ('cordero', 'Cordero', 'alimento', 4), ('pescados', 'Pescados', 'alimento', 5), ('verduras', 'Verduras', 'alimento', 6),
  ('recetas', 'Recetas', 'contenido', 1), ('tutoriales', 'Tutoriales', 'contenido', 2),
  ('parrillas', 'Parrillas y equipos', 'contenido', 3), ('asados', 'Asados de otros', 'contenido', 4);

create table interes (
  perfil_id uuid not null references perfil (id) on delete cascade,
  etiqueta_id text not null references etiqueta (id),
  puntaje double precision not null,
  origen text not null check (origen in ('respuesta', 'uso')),
  actualizado_en timestamptz not null default now(),
  primary key (perfil_id, etiqueta_id)
);

create table publicacion (
  id uuid primary key default gen_random_uuid(),
  autor_id uuid not null references perfil (id) on delete cascade,
  tipo text not null check (tipo in ('foto', 'receta')),
  titulo text not null default '' check (char_length(titulo) <= 90),
  texto text not null default '' check (char_length(texto) <= 1500),
  visibilidad text not null default 'comunidad' check (visibilidad in ('comunidad', 'publica')),
  estado text not null default 'publicada' check (estado in ('publicada', 'oculta', 'eliminada')),
  busqueda text not null default '',
  version int not null default 1,
  clave_envio text not null,
  publicada_en timestamptz not null default now(),
  unique (autor_id, clave_envio),
  unique (id, tipo),
  check (tipo = 'foto' or char_length(titulo) >= 3)
);
create index on publicacion (publicada_en desc, id desc) where estado = 'publicada';

-- La referencia a (id, tipo) impide que una foto tenga datos de receta.
create table receta (
  publicacion_id uuid primary key,
  tipo text not null default 'receta' check (tipo = 'receta'),
  pasos text not null check (char_length(pasos) between 1 and 4000),
  ingredientes text not null default '' check (char_length(ingredientes) <= 2000),
  peso_g int check (peso_g between 1 and 200000),
  fuego text references etiqueta (id),
  minutos int check (minutos between 1 and 4320),
  reposo_min int check (reposo_min between 1 and 1440),
  foreign key (publicacion_id, tipo) references publicacion (id, tipo) on delete cascade
);

create table foto (
  id uuid primary key,
  publicacion_id uuid not null references publicacion (id) on delete cascade,
  orden int not null check (orden between 0 and 3),
  ancho int not null,
  alto int not null,
  unique (publicacion_id, orden)
);

create table publicacion_etiqueta (
  publicacion_id uuid not null references publicacion (id) on delete cascade,
  etiqueta_id text not null references etiqueta (id),
  primary key (publicacion_id, etiqueta_id)
);

create table comentario (
  id uuid primary key default gen_random_uuid(),
  publicacion_id uuid not null references publicacion (id) on delete cascade,
  autor_id uuid not null references perfil (id) on delete cascade,
  respuesta_a uuid references comentario (id) on delete cascade,
  texto text not null check (char_length(texto) between 1 and 1000),
  estado text not null default 'visible' check (estado in ('visible', 'oculto', 'eliminado')),
  clave_envio text not null,
  creado_en timestamptz not null default now(),
  unique (autor_id, clave_envio)
);
create index on comentario (publicacion_id, creado_en);

create table brasa (
  publicacion_id uuid not null references publicacion (id) on delete cascade,
  perfil_id uuid not null references perfil (id) on delete cascade,
  creada_en timestamptz not null default now(),
  primary key (publicacion_id, perfil_id)
);

create table guardado (
  perfil_id uuid not null references perfil (id) on delete cascade,
  publicacion_id uuid not null references publicacion (id) on delete cascade,
  creado_en timestamptz not null default now(),
  primary key (perfil_id, publicacion_id)
);

create table prueba (
  publicacion_id uuid not null,
  tipo text not null default 'receta' check (tipo = 'receta'),
  perfil_id uuid not null references perfil (id) on delete cascade,
  resultado text not null check (resultado in ('resulto', 'ajustes', 'no_resulto')),
  nota text not null default '' check (char_length(nota) <= 300),
  creada_en timestamptz not null default now(),
  primary key (publicacion_id, perfil_id),
  foreign key (publicacion_id, tipo) references publicacion (id, tipo) on delete cascade
);

-- Cada señal suma una sola vez por persona, publicación y acción.
create table senal (
  perfil_id uuid not null references perfil (id) on delete cascade,
  publicacion_id uuid not null references publicacion (id) on delete cascade,
  accion text not null check (accion in ('probar', 'guardar', 'comentar', 'brasa', 'abrir', 'no_interesa')),
  creada_en timestamptz not null default now(),
  primary key (perfil_id, publicacion_id, accion)
);

-- El orden de «Para ti» se fija durante la visita para que no cambie al avanzar.
create table visita_inicio (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references perfil (id) on delete cascade,
  orden jsonb not null,
  creada_en timestamptz not null default now()
);

create table bloqueo (
  perfil_id uuid not null references perfil (id) on delete cascade,
  bloqueado_id uuid not null references perfil (id) on delete cascade,
  creado_en timestamptz not null default now(),
  primary key (perfil_id, bloqueado_id),
  check (perfil_id <> bloqueado_id)
);

create table aviso (
  id uuid primary key default gen_random_uuid(),
  destinatario_id uuid not null references perfil (id) on delete cascade,
  actor_id uuid references perfil (id) on delete cascade,
  tipo text not null check (tipo in ('comentario', 'respuesta', 'prueba', 'brasa', 'moderacion')),
  publicacion_id uuid references publicacion (id) on delete cascade,
  detalle text not null default '',
  leido_en timestamptz,
  creado_en timestamptz not null default now()
);
create index on aviso (destinatario_id, creado_en desc);

create table reporte (
  id uuid primary key default gen_random_uuid(),
  reportante_id uuid not null references perfil (id) on delete cascade,
  publicacion_id uuid not null references publicacion (id) on delete cascade,
  comentario_id uuid references comentario (id) on delete cascade,
  motivo text not null check (motivo in ('acoso', 'datos', 'spam', 'peligro', 'otro')),
  estado text not null default 'abierto' check (estado in ('abierto', 'resuelto')),
  creado_en timestamptz not null default now()
);
create unique index reporte_unico on reporte (reportante_id, publicacion_id, coalesce(comentario_id, publicacion_id)) where estado = 'abierto';

create table decision_moderacion (
  id uuid primary key default gen_random_uuid(),
  moderador_id uuid references perfil (id) on delete set null,
  publicacion_id uuid not null references publicacion (id) on delete cascade,
  comentario_id uuid references comentario (id) on delete cascade,
  accion text not null check (accion in ('ocultar', 'desestimar', 'restituir')),
  motivo text not null check (char_length(motivo) between 5 and 500),
  creada_en timestamptz not null default now()
);

create function impedir_cambios() returns trigger language plpgsql as $$
begin raise exception 'Las decisiones de moderación no se editan'; end $$;
create trigger decision_solo_agregar before update of accion, motivo, publicacion_id, comentario_id, creada_en on decision_moderacion
  for each row execute function impedir_cambios();

create function hay_bloqueo(a uuid, b uuid) returns boolean language sql stable as $$
  select exists (select 1 from bloqueo where (perfil_id = a and bloqueado_id = b) or (perfil_id = b and bloqueado_id = a));
$$;

-- ÚNICA regla de lectura para listas: inicio, búsqueda, perfil, guardados y relacionados.
create function publicaciones_visibles(quien uuid) returns setof publicacion language sql stable as $$
  select p.* from publicacion p
  where p.estado = 'publicada'
    and (p.visibilidad = 'publica' or quien is not null)
    and (quien is null or not hay_bloqueo(quien, p.autor_id));
$$;

-- Regla para abrir una publicación o su foto. Suma al autor y a moderación cuando está oculta.
create function puede_ver(que uuid, quien uuid) returns boolean language sql stable as $$
  select exists (select 1 from publicaciones_visibles(quien) v where v.id = que)
    or exists (
      select 1 from publicacion p
      where p.id = que and p.estado <> 'eliminada' and quien is not null
        and (p.autor_id = quien or exists (select 1 from rol r where r.cuenta_id = quien))
    );
$$;

create function comentarios_visibles(quien uuid) returns setof comentario language sql stable as $$
  select c.* from comentario c
  where c.estado = 'visible' and (quien is null or not hay_bloqueo(quien, c.autor_id));
$$;

do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = current_schema() loop
    execute format('alter table %I enable row level security', t.tablename);
  end loop;
end $$;
