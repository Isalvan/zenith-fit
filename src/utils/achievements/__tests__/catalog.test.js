import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ACHIEVEMENTS, PENDING_ACHIEVEMENTS } from '../catalog';

// Ids de la matriz resumen de docs/LOGROS.md (sección 3)
const DOC_IDS = [
  'disciplina_de_acero', 'fuego_semanal', 'arquitecto_del_habito', 'madrugon_espartano', 'bascula_implacable', 'maestro_de_la_descarga',
  'trono_de_banca', 'pilar_de_la_tierra', 'levantamiento_ancestral', 'boveda_celeste', 'gravedad_cero', 'traccion_pesada', 'bastion_de_fondos',
  'leviatan_del_volumen', 'forja_milenaria', 'tonelaje_titanico', 'semana_de_acero', 'densidad_implacable',
  'devorador_de_asfalto', 'resistencia_zenith', 'combustion_activa', 'cadencia_infinita', 'zona_aerobica_prolongada',
  'billetera_blindada', 'capital_salvado', 'recompensa_suprema', 'escudo_tactico', 'redencion_de_hierro',
  'cazador_de_records', 'tormenta_de_prs', 'progresion_exponencial', 'fuerza_relativa_titan',
  'guardia_nocturna', 'guerrero_del_fin_de_semana', 'vacio_muscular', 'al_limite_del_fallo', 'sesion_relampago',
];

// Ids de la matriz leídos del propio documento, si está en el repositorio
const DOC_PATH = fileURLToPath(new URL('../../../../docs/LOGROS.md', import.meta.url));
const idsFromDoc = () => {
  const text = readFileSync(DOC_PATH, 'utf8');
  // Encabezados de nivel 2 exactos: «#### 4.» también contiene «## 4.»
  const start = text.search(/^## 3\./m);
  const matrix = text.slice(start, text.slice(start).search(/^## 4\./m) + start);
  return [...matrix.matchAll(/^\| `([a-z_]+)` \|/gm)].map((m) => m[1]);
};

const implemented = ACHIEVEMENTS.map((a) => a.id);
const pending = PENDING_ACHIEVEMENTS.map((a) => a.id);

describe('catálogo frente a docs/LOGROS.md', () => {
  it('cada id del documento está implementado o marcado como pendiente, sin solaparse', () => {
    expect(DOC_IDS).toHaveLength(37);
    DOC_IDS.forEach((id) => expect(implemented.includes(id) !== pending.includes(id), id).toBe(true));
    expect([...implemented, ...pending].sort()).toEqual([...DOC_IDS].sort());
    expect(new Set(implemented).size).toBe(implemented.length);
  });

  it('tiene 36 implementados y solo la descarga pendiente', () => {
    expect(implemented).toHaveLength(36);
    expect(pending).toEqual(['maestro_de_la_descarga']);
  });

  it.skipIf(!existsSync(DOC_PATH))('la lista coincide con la matriz del documento', () => {
    expect(idsFromDoc()).toEqual(DOC_IDS);
  });
});
