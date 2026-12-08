/** Exigences des métiers et postes (backend /competencies/requirements). */
import { defineStore } from 'pinia'
import { api } from '../lib/api'
import type { Competency, Criterion } from './competencies'

export type TargetType = 'job' | 'position'

export interface RequirementTarget {
  type: TargetType
  id: string
  code: string
  title: string
  /** Métier d'un poste, vide pour un métier. */
  jobTitle: string
  ownCount: number
  inheritedCount: number
  defined: boolean
}

export interface RequiredCompetency {
  competencyId: string
  code: string
  name: string
  status: Competency['status']
  level: number
  levelLabel: string
}

export interface Requirements {
  competencies: RequiredCompetency[]
  diplomas: string[]
  trainings: string[]
  criteria: Criterion[]
}

export interface RequirementDetail {
  title: string
  own: Requirements
  inherited: Requirements | null
  effective: Requirements
}

export interface RequirementInput {
  competencies: { competencyId: string; level: number }[]
  diplomas: string[]
  trainings: string[]
  criteria: Criterion[]
}

export async function fetchRequirements(type: TargetType, id: string) {
  return (await api.get<RequirementDetail>(`/competencies/requirements/${type}/${id}`)).data
}

/** Exigences en texte, pour une offre d'emploi ; vide s'il n'y en a aucune. */
export function requirementsText(r: Requirements): string {
  const block = (title: string, lines: string[]) => (lines.length ? `${title} :\n${lines.map(l => `- ${l}`).join('\n')}` : '')
  return [
    block('Compétences requises', r.competencies.map(c => `${c.name} (niveau ${c.levelLabel})`)),
    block('Diplômes exigés', r.diplomas),
    block('Formations exigées', r.trainings),
  ].filter(Boolean).join('\n\n')
}

export const useRequirementStore = defineStore('requirements', {
  state: () => ({ items: [] as RequirementTarget[], loaded: false, loading: false }),
  actions: {
    // Loader au premier chargement seulement, ensuite relecture en silence.
    async fetchAll() {
      this.loading = !this.loaded
      try {
        this.items = (await api.get<RequirementTarget[]>('/competencies/requirements')).data
        this.loaded = true
      } finally {
        this.loading = false
      }
    },
    async save(type: TargetType, id: string, payload: RequirementInput) {
      await api.put(`/competencies/requirements/${type}/${id}`, payload)
      await this.fetchAll()
      return true
    },
  },
})
