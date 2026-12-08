/** Referentiel de competences (backend /competencies, JSON en camelCase). */
import { defineStore } from 'pinia'
import { api } from '../lib/api'

export interface CompetencyLevel { rank: number; label: string; description: string }
/** Ligne d'une grille d'évaluation. */
export interface Criterion { label: string; weight: number }

export interface Competency {
  id: string
  code: string
  name: string
  category: string
  description: string
  status: 'draft' | 'pending' | 'active' | 'obsolete'
  /** Motif du dernier retour ou refus, tant que la compétence reste à corriger. */
  review: { decision: 'returned' | 'refused'; reason: string } | null
  levels: CompetencyLevel[]
  criteria: Criterion[]
}

export interface CompetencyInput {
  code?: string
  name: string
  category: string
  description: string
  levels: { label: string; description: string }[]
  criteria: Criterion[]
}

/** Lot en attente de validation. */
export interface CompetencySubmission {
  id: string
  submittedAt: string
  submittedByName: string
  count: number
  mine: boolean
  canDecide: boolean
}

export type SubmissionDecision = 'approved' | 'returned' | 'refused'

export const COMPETENCY_CATEGORIES = ['Technique', 'Comportementale', 'Linguistique', 'Managériale']

export const useCompetencyStore = defineStore('competencies', {
  state: () => ({ items: [] as Competency[], submission: null as CompetencySubmission | null, loaded: false, loading: false }),
  getters: {
    // Categories proposees a la saisie : les usuelles puis celles deja saisies.
    categories: (state) => [...new Set([...COMPETENCY_CATEGORIES, ...state.items.map(c => c.category)])]
      .sort((a, b) => a.localeCompare(b)),
  },
  actions: {
    // Loader au premier chargement seulement, ensuite relecture en silence.
    async fetchAll() {
      this.loading = !this.loaded
      try {
        const [list, pending] = await Promise.all([
          api.get<Competency[]>('/competencies'),
          api.get<CompetencySubmission | ''>('/competencies/submission'),
        ])
        this.items = list.data
        this.submission = pending.data || null
        this.loaded = true
      } finally {
        this.loading = false
      }
    },
    keep(row: Competency) {
      const i = this.items.findIndex(c => c.id === row.id)
      if (i >= 0) this.items[i] = row
      else this.items.unshift(row)
      return row
    },
    async create(payload: CompetencyInput) {
      const { data } = await api.post<Competency>('/competencies', payload)
      return this.keep(data)
    },
    async update(id: string, patch: Partial<CompetencyInput & { status: Competency['status'] }>) {
      const { data } = await api.patch<Competency>(`/competencies/${id}`, patch)
      return this.keep(data)
    },
    async remove(id: string) {
      await api.delete(`/competencies/${id}`)
      this.items = this.items.filter(c => c.id !== id)
      return true
    },
    async submit() {
      await api.post('/competencies/submission')
      await this.fetchAll()
      return true
    },
    async decide(id: string, decision: SubmissionDecision, reason: string) {
      await api.post(`/competencies/submission/${id}/decision`, { decision, reason })
      await this.fetchAll()
      return true
    },
    async cancelSubmission(id: string) {
      await api.delete(`/competencies/submission/${id}`)
      await this.fetchAll()
      return true
    },
  },
})
