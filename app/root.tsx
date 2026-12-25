import "@fontsource/archivo/latin-700.css";
import "@fontsource/archivo/latin-800.css";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./app.css";
import type { ReactNode } from "react";
import { isRouteErrorResponse, Link, Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";
import type { Route } from "./+types/root";
import { MARCA } from "./lib/marca.ts";
import { prepararVisita } from "./lib/sesion.server.ts";

export const middleware: Route.MiddlewareFunction[] = [prepararVisita];
export const links: Route.LinksFunction = () => [{ rel: "icon", type: "image/png", href: "/marca/isotipo.png" }];
export const meta: Route.MetaFunction = () => [{ title: MARCA.nombre }];

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-CL">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#F8F6F2" />
        {/* Quitar cuando los fundadores decidan abrir Fogaro a los buscadores. */}
        <meta name="robots" content="noindex" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const esperado = isRouteErrorResponse(error) && error.status < 500;
  const mensaje = !esperado ? "Algo falló de nuestro lado. Prueba de nuevo en un momento." : typeof error.data === "string" && error.data && !error.data.startsWith("Error:") ? error.data : "Esta página no existe.";
  return (
    <main className="angosto centro">
      <img src="/marca/isotipo.png" alt="" style={{ height: 72 }} />
      <h1>{esperado ? "No está aquí" : "Se apagó el fuego"}</h1>
      <p className="suave">{mensaje}</p>
      <Link className="boton" to="/inicio">Ir al inicio</Link>
    </main>
  );
}
