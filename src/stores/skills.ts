/** Profils de compétences, évaluations et campagnes (COM02). */
import { defineStore } from 'pinia'
import { api } from '../lib/api'

export interface ProfileCompetency {
  competencyId: string
  name: string
  level: number
  levelLabel: string
  assessedAt: string | null
  expectedLevel: number | null
  expectedLabel: string
}

export interface Achievement {
  id: string
  kind: 'experience' | 'diploma'
  title: string
  organization: string
  description: string
  startDate: string | null
  endDate: string | null
  validUntil: string | null
  competencyId: string | null
  competencyName: string
}

export type AchievementInput = Omit<Achievement, 'id' | 'competencyName'>

export interface LevelHistory {
  competencyId: string
  name: string
  date: string
  campaign: string
  reviewer: string
  selfLevel: string
  levelLabel: string
  comment: string
}

export interface Profile {
  employeeId: string
  name: string
  position: string
  competencies: ProfileCompetency[]
  achievements: Achievement[]
  history: LevelHistory[]
}

export type EvaluationStatus = 'todo' | 'draft' | 'submitted' | 'confirmed'

export const EVALUATION_STATUS_LABELS: Record<EvaluationStatus, string> = {
  todo: 'À faire', draft: 'Brouillon', submitted: 'Transmise', confirmed: 'Confirmée',
}

export interface MyEvaluation {
  id: string
  title: string
  endDate: string | null
  status: EvaluationStatus
  count: number
  open: boolean
}

export interface EvaluationDetail {
  id: string
  employee: string
  title: string
  instructions: string
  status: EvaluationStatus
  selfComment: string
  managerComment: string
  canSelfAssess: boolean
  canConfirm: boolean
  lines: {
    id: string
    name: string
    levels: { rank: number; label: string; description: string }[]
    criteria: { label: string; weight: number }[]
    expectedLabel: string
    selfLevel: number | null
    selfComment: string
    managerLevel: number | null
    managerComment: string
    proofs: string[]
  }[]
}

export interface EmployeeSummary {
  employeeId: string
  name: string
  position: string
  assessed: number
  lastReview: string | null
  toConfirm: string[]
  inProgress: boolean
}

export interface Campaign {
  id: string
  name: string
  startDate: string
  endDate: string
  status: 'draft' | 'open' | 'closed'
  scopeType: 'all' | 'units' | 'jobs'
  scopeIds: string[]
  usePositionRequirements: boolean
  extraCompetencyIds: string[]
  instructions: string
  participants: number
  done: number
  confirmed: number
}

export type CampaignInput = Pick<Campaign,
  'name' | 'startDate' | 'endDate' | 'scopeType' | 'scopeIds' | 'usePositionRequirements' | 'extraCompetencyIds' | 'instructions'>

export interface CampaignDetail extends Campaign {
  evaluations: { id: string; employee: string; status: EvaluationStatus }[]
}

export const useSkillStore = defineStore('skills', {
  state: () => ({
    profile: null as Profile | null,
    evaluations: [] as MyEvaluation[],
    team: [] as EmployeeSummary[],
    everyone: [] as EmployeeSummary[],
    campaigns: [] as Campaign[],
    // Listes deja ouvertes : relues en silence, sans loader.
    loaded: { mine: false, everyone: false, campaigns: false },
    loading: { mine: false, everyone: false, campaigns: false },
    // Incremente a chaque changement recu : les fenetres ouvertes se relisent.
    revision: 0,
  }),
  actions: {
    async load(key: 'mine' | 'everyone' | 'campaigns', read: () => Promise<void>) {
      this.loading[key] = !this.loaded[key]
      try {
        await read()
        this.loaded[key] = true
      } finally {
        this.loading[key] = false
      }
    },
    fetchMine() {
      return this.load('mine', async () => {
        const [profile, evaluations, team] = await Promise.all([
          api.get<Profile>('/competencies/my/profile'),
          api.get<MyEvaluation[]>('/competencies/my/evaluations'),
          api.get<EmployeeSummary[]>('/competencies/my/team'),
        ])
        this.profile = profile.data
        this.evaluations = evaluations.data
        this.team = team.data
      })
    },
    fetchEveryone() {
      return this.load('everyone', async () => {
        this.everyone = (await api.get<EmployeeSummary[]>('/competencies/profiles')).data
      })
    },
    fetchCampaigns() {
      return this.load('campaigns', async () => {
        this.campaigns = (await api.get<Campaign[]>('/competencies/campaigns')).data
      })
    },
    refresh() {
      this.revision++
      if (this.loaded.mine) this.fetchMine().catch(() => {})
      if (this.loaded.everyone) this.fetchEveryone().catch(() => {})
      if (this.loaded.campaigns) this.fetchCampaigns().catch(() => {})
    },

    async profileOf(employeeId: string) {
      return (await api.get<Profile>(`/competencies/my/team/${employeeId}/profile`)).data
    },
    async evaluation(id: string) {
      return (await api.get<EvaluationDetail>(`/competencies/my/evaluations/${id}`)).data
    },
    async saveEvaluation(
      id: string,
      mode: 'self' | 'confirm',
      payload: { lines: { id: string; level: number | null; comment: string }[]; comment: string; submit?: boolean },
    ) {
      await api.put(`/competencies/my/evaluations/${id}${mode === 'confirm' ? '/confirm' : ''}`, payload)
      this.refresh()
      return true
    },
    async openReview(employeeId: string) {
      await api.post(`/competencies/my/team/${employeeId}/review`)
      this.refresh()
      return true
    },

    async saveAchievement(id: string | null, payload: AchievementInput) {
      const { data } = id
        ? await api.patch<{ id: string }>(`/competencies/my/achievements/${id}`, payload)
        : await api.post<{ id: string }>('/competencies/my/achievements', payload)
      await this.fetchMine()
      return data.id
    },
    async removeAchievement(id: string) {
      await api.delete(`/competencies/my/achievements/${id}`)
      await this.fetchMine()
      return true
    },

    async campaign(id: string) {
      return (await api.get<CampaignDetail>(`/competencies/campaigns/${id}`)).data
    },
    async saveCampaign(id: string | null, payload: CampaignInput) {
      const { data } = id
        ? await api.patch<Campaign>(`/competencies/campaigns/${id}`, payload)
        : await api.post<Campaign>('/competencies/campaigns', payload)
      await this.fetchCampaigns()
      return data.id
    },
    async removeCampaign(id: string) {
      await api.delete(`/competencies/campaigns/${id}`)
      await this.fetchCampaigns()
      return true
    },
    async campaignAction(id: string, action: 'launch' | 'remind' | 'close') {
      const { data } = await api.post<{ participants?: number; withoutCompetency?: number; reminded?: number }>(
        `/competencies/campaigns/${id}/${action}`)
      this.refresh()
      return data
    },
  },
})
