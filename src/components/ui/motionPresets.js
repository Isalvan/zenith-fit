/**
 * Animaciones compartidas. Regla de la app:
 *  - cambiar de pantalla o de pestaña: un fundido corto, igual en todas (clase .view-enter);
 *  - diálogos y hojas: sheetMotion;
 *  - fondos oscuros de los diálogos: fadeMotion.
 * El contenido de una pantalla no se anima al entrar.
 */
export const sheetMotion = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 16 },
  transition: { duration: 0.18, ease: 'easeOut' },
};

export const fadeMotion = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.15 },
};
