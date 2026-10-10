/**
 * Los nombres de ejercicios y rutinas se guardan en mayúsculas.
 * Para mostrarlos se pasan a "Tipo frase" sin tocar el dato guardado.
 * Si el texto ya trae minúsculas se respeta tal cual.
 */
export const toSentenceCase = (text) => {
  if (typeof text !== 'string' || text === '') return text || '';
  if (text !== text.toUpperCase()) return text;
  const lower = text.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
};
