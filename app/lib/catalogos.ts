export const RESULTADOS = { resulto: "Me resultó", ajustes: "Con ajustes", no_resulto: "No resultó" } as const;
export type Resultado = keyof typeof RESULTADOS;

export const MOTIVOS = {
  acoso: "Acoso o insultos",
  datos: "Muestra datos personales",
  spam: "Spam o publicidad",
  peligro: "Consejo que puede causar daño",
  otro: "Otro motivo",
} as const;

/** Cómo se describe la persona. Suma el tema que más le serviría al partir; es una hipótesis por comprobar. */
export const NIVELES = {
  aprendiendo: { nombre: "Estoy aprendiendo", etiqueta: "tutoriales" },
  anfitrion: { nombre: "Soy anfitrión", etiqueta: "recetas" },
  tecnica: { nombre: "Me gusta la técnica", etiqueta: "parrillas" },
} as const;
export type Nivel = keyof typeof NIVELES;
