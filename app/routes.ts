import { index, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("rutas/portada.tsx"),
  route("entrar", "rutas/entrar.tsx"),
  route("salir", "rutas/salir.ts"),
  route("crear-perfil", "rutas/crear-perfil.tsx"),
  route("intereses", "rutas/intereses.tsx"),
  route("inicio", "rutas/inicio.tsx"),
  route("buscar", "rutas/buscar.tsx"),
  route("publicar", "rutas/publicar.tsx"),
  route("p/:id", "rutas/publicacion.tsx"),
  route("p/:id/editar", "rutas/editar.tsx"),
  route("p/:id/reportar", "rutas/reportar.tsx"),
  route("actividad", "rutas/actividad.tsx"),
  route("perfil", "rutas/perfil.tsx"),
  route("u/:nickname", "rutas/usuario.tsx"),
  route("cuenta", "rutas/cuenta.tsx"),
  route("moderacion", "rutas/moderacion.tsx"),
  route("foto/:id/:tamano", "rutas/foto.ts"),
] satisfies RouteConfig;
