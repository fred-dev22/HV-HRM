import type { Criterion } from '../../stores/competencies'

/** Message de la premiere erreur de grille, ou null. */
export function criteriaError(criteria: Criterion[]): string | null {
  if (criteria.some(c => !c.label.trim())) return 'Chaque critère doit avoir un libellé'
  if (criteria.some(c => !Number.isInteger(c.weight) || c.weight < 1 || c.weight > 100)) return 'Le coefficient va de 1 à 100'
  return null
}
