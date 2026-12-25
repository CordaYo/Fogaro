# Fogaro

Base del MVP de Fogaro: una comunidad de parrilleros que cuentan qué hicieron y qué resultó. Funciona en tu computador, con personas y recetas ficticias. No está publicada ni usa servicios contratados.

## Partir

Necesitas [Node.js](https://nodejs.org) 22.22 o superior.

```bash
npm install
npm run dev
```

Abre <http://localhost:5173> y elige una persona ficticia: Ana, Beto y Caro son miembros, y `mod_demo` modera. También puedes crear una cuenta con cualquier correo inventado. El código aparece en pantalla, porque no se envía ningún correo.

La primera vez se crea una base de datos local en `.data/`. Para volver al estado inicial, detén el servidor y ejecuta `npm run demo:borrar`.

## Qué incluye

- Entrada con código, perfil y cuatro preguntas de intereses.
- «Para ti», ordenado por intereses, y «Lo último», por fecha.
- Publicar solo una foto o una receta. En la receta son obligatorios el nombre y los pasos.
- Brasa, comentarios con respuestas, guardados privados y «Lo probé».
- Buscar, actividad, reportar, bloquear y moderar con motivo.

## Dónde está cada cosa

| Carpeta | Contenido |
| --- | --- |
| `app/rutas/` | Una pantalla por archivo: lee datos, recibe el formulario y dibuja |
| `app/modulos/` | Reglas de Fogaro, sin nada de interfaz. `mezcla.ts` ordena «Para ti» |
| `app/componentes/` | Piezas visuales compartidas |
| `app/lib/` | Base de datos, sesión, fotos y textos. `marca.ts` tiene el nombre y el lema |
| `app/app.css` | Colores, tipografías y estilos |
| `db/migraciones/` | Tablas y reglas de lectura. Los cambios nuevos van en un archivo nuevo |
| `db/demo/` | Datos ficticios. No poner datos reales |
| `tests/` | Pruebas de las reglas y recorrido en el navegador |

Quién puede ver una publicación se decide en un solo lugar: la función `publicaciones_visibles` de la base. Toda consulta nueva debe partir de ahí o de `puede_ver`.

## Comprobar

```bash
npm run typecheck
npm test
npm run test:e2e   # necesita Google Chrome; pensado para macOS y Linux
```

Para correr `npm test` contra un Postgres de prueba, define `FOGARO_PG_PRUEBAS` con su dirección. Crea bases temporales y las borra al terminar.

## Decisiones

- **Base local con PGlite.** Es Postgres dentro de Node, así que no hace falta instalar Docker ni abrir una cuenta. Las mismas tablas y consultas funcionan en un Postgres normal, como el de Supabase, con la variable `DATABASE_URL`.
- **Fotos.** Se vuelven a codificar con `sharp`, lo que elimina la ubicación y otros datos ocultos. `sharp` no funciona en Cloudflare Workers, que era el destino propuesto. Antes de la beta hay que elegir entre un servidor Node o reducir las fotos de otra forma.
- **Puntajes del inicio.** Los valores de `app/modulos/intereses.server.ts` son un punto de partida por juicio, no por datos.
- **Buscadores.** La etiqueta `noindex` de `app/root.tsx` pide que no indexen el sitio.

## Falta antes de invitar personas reales

- Enviar los códigos por correo. Sin eso, fuera del modo de desarrollo nadie puede entrar.
- Guardar las fotos en un almacenamiento privado, con respaldo.
- Exportar y eliminar la cuenta, y borrar definitivamente lo eliminado. Hoy deja de mostrarse, pero sigue guardado.
- Limitar solicitudes por dirección IP y definir una política de contenido (CSP).
- Escribir los términos, la política de privacidad y las normas completas, con revisión legal.
- Reducir las fotos en el teléfono antes de subirlas.
- Isotipo en SVG y versión para fondos oscuros. El lema sigue sin aprobar.
