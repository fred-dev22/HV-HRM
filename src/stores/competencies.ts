/** Referentiel de competences (backend /competencies, JSON en camelCase). */
import { defineStore } from 'pinia'
import { api } from '../lib/api'

export interface CompetencyLevel { rank: number; label: string; description: string }

export interface Competency {
  id: string
  code: string
  name: string
  category: string
  description: string
  status: 'active' | 'obsolete'
  levels: CompetencyLevel[]
}

export interface CompetencyInput {
  code?: string
  name: string
  category: string
  description: string
  levels: { label: string; description: string }[]
}

export const COMPETENCY_CATEGORIES = ['Technique', 'Comportementale', 'Linguistique', 'Managériale']

export const useCompetencyStore = defineStore('competencies', {
  state: () => ({ items: [] as Competency[], loaded: false, loading: false }),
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
        const { data } = await api.get<Competency[]>('/competencies')
        this.items = data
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
    },
  },
})
