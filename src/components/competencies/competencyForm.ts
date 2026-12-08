import type { Competency, CompetencyInput } from '../../stores/competencies'

import { criteriaError } from './criteria'

export const DEFAULT_LEVELS = ['Débutant', 'Intermédiaire', 'Avancé', 'Expert']

export function emptyCompetencyForm(): CompetencyInput {
  return { code: '', name: '', category: '', description: '', levels: DEFAULT_LEVELS.map(label => ({ label, description: '' })), criteria: [] }
}

export function competencyToForm(c: Competency): CompetencyInput {
  return {
    code: c.code, name: c.name, category: c.category, description: c.description,
    levels: c.levels.map(l => ({ label: l.label, description: l.description })),
    criteria: c.criteria.map(x => ({ ...x })),
  }
}

/** Message de la premiere erreur de saisie, ou null. */
export function competencyFormError(form: CompetencyInput): string | null {
  if (!form.name.trim()) return 'Le nom est requis'
  if (!form.category.trim()) return 'La catégorie est requise'
  if (form.levels.length === 0) return 'Indiquez au moins un niveau de maîtrise'
  if (form.levels.some(l => !l.label.trim())) return 'Chaque niveau doit avoir un libellé'
  return criteriaError(form.criteria)
}
