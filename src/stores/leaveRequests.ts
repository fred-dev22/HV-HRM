import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api, getApiErrorMessage } from '../lib/api'
import { withToast } from '../lib/withToast'
import { useAttachmentStore } from './attachments'
import type { LeaveRequest, LeaveRequestStatus, ValidationStep, LeaveChange, LeaveChangeRequest, LeaveSnapshot } from '../types'

// ── Backend <-> frontend mapping ────────────────────────────────
interface BackendEmployeeRef { Id: string; FullName: string; EmployeeNumber?: string }
interface BackendLeaveTypeRef { Id: string; Name: string; Color: string; WorkflowType: 'Standard' | 'Medical' }
interface BackendDecision {
  Id: string
  StepOrder: number
  Decision: 'Pending' | 'Approved' | 'Rejected' | 'Returned' | 'Cancelled'
  Comment: string | null
  DecidedAt: string | null
  CreatedAt: string
  validatedByEmployee?: BackendEmployeeRef
  OnBehalfOf?: BackendEmployeeRef | null
}
interface BackendLeaveRequest {
  Id: string
  ReferenceCode: string
  EmployeeId: string
  LeaveTypeId: string
  StartDate: string
  StartPeriod: 'full' | 'am' | 'pm'
  EndDate: string
  EndPeriod: 'full' | 'am' | 'pm'
  DaysCount: string | number
  Reason: string | null
  InterimEmployeeId: string | null
  Status: string
  ApprovalPoolId: string | null
  CurrentApprovalStep: number | null
  RejectionReason: string | null
  CreatedAt: string
  ModifiedAt?: string | null
  employee?: BackendEmployeeRef
  leaveType?: BackendLeaveTypeRef
  interimEmployee?: BackendEmployeeRef
  createdByEmployee?: BackendEmployeeRef
  decisions?: BackendDecision[]
  history?: BackendLeaveHistory[]
  changeRequests?: BackendChangeRequest[]
  ActingAsInterimOf?: BackendEmployeeRef | null
  InsufficientBalance?: boolean
}

function initialsFromFullName(name: string): string {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts[parts.length - 1]?.[0] ?? '')).toUpperCase()
}

const STEP_LEVEL: Record<number, ValidationStep['level']> = { 1: 'n1', 2: 'n2', 3: 'n3', 4: 'n4' }
const DECISION_ACTION: Record<string, ValidationStep['action']> = {
  Pending: 'pending', Approved: 'approved', Rejected: 'rejected', Returned: 'returned',
}

function mapDecision(d: BackendDecision): ValidationStep {
  const name = d.validatedByEmployee?.FullName ?? ''
  return {
    level: STEP_LEVEL[d.StepOrder] ?? 'n1',
    actorName: name,
    actorInitials: initialsFromFullName(name),
    action: DECISION_ACTION[d.Decision] ?? 'pending',
    date: d.DecidedAt ?? '',
    comment: d.Comment ?? undefined,
    onBehalfOfName: d.OnBehalfOf?.FullName ?? undefined,
  }
}

interface BackendLeaveHistory {
  Id: string
  Action: LeaveChange['action']
  Reason: string
  Before: string | null
  After: string | null
  DaysRestored: string | number
  CreatedAt: string
  actor?: { FullName: string }
}

interface BackendChangeRequest {
  Id: string
  Kind: LeaveChangeRequest['kind']
  Message: string
  Status: LeaveChangeRequest['status']
  CreatedAt: string
  ResolutionNote: string | null
  requester?: { FullName: string }
}

function parseSnapshot(raw: string | null): LeaveSnapshot | undefined {
  if (!raw) return undefined
  try { return JSON.parse(raw) as LeaveSnapshot } catch { return undefined }
}

function mapLeaveRequest(raw: BackendLeaveRequest): LeaveRequest {
  const employeeName = raw.employee?.FullName ?? ''
  return {
    id: raw.Id,
    referenceCode: raw.ReferenceCode,
    employeeId: raw.EmployeeId,
    employeeName,
    employeeInitials: initialsFromFullName(employeeName),
    createdById: raw.createdByEmployee?.Id,
    createdByName: raw.createdByEmployee?.FullName,
    leaveTypeId: raw.LeaveTypeId,
    leaveTypeName: raw.leaveType?.Name ?? '',
    leaveTypeColor: raw.leaveType?.Color ?? '#94A3B8',
    workflowType: raw.leaveType?.WorkflowType ?? 'Standard',
    startDate: raw.StartDate.slice(0, 10),
    startPeriod: raw.StartPeriod ?? 'full',
    endDate: raw.EndDate.slice(0, 10),
    endPeriod: raw.EndPeriod ?? 'full',
    daysCount: Number(raw.DaysCount),
    reason: raw.Reason ?? undefined,
    interimEmployeeId: raw.InterimEmployeeId ?? undefined,
    interimEmployeeName: raw.interimEmployee?.FullName,
    status: raw.Status as LeaveRequestStatus,
    approvalPoolId: raw.ApprovalPoolId ?? undefined,
    currentApprovalStep: raw.CurrentApprovalStep ?? undefined,
    rejectionReason: raw.RejectionReason ?? undefined,
    createdAt: raw.CreatedAt,
    modifiedAt: raw.ModifiedAt ?? undefined,
    actingAsInterimOfName: raw.ActingAsInterimOf?.FullName ?? undefined,
    validationHistory: raw.decisions ? raw.decisions.filter(d => d.Decision !== 'Cancelled').map(mapDecision) : undefined,
    insufficientBalance: raw.InsufficientBalance ?? false,
    changeRequests: raw.changeRequests?.map(r => ({
      id: r.Id, kind: r.Kind, message: r.Message, status: r.Status,
      requesterName: r.requester?.FullName ?? '', createdAt: r.CreatedAt,
      resolutionNote: r.ResolutionNote ?? undefined,
    })),
    changes: raw.history?.map(h => ({
      id: h.Id, action: h.Action, reason: h.Reason, actorName: h.actor?.FullName ?? '',
      daysRestored: Number(h.DaysRestored), createdAt: h.CreatedAt,
      before: parseSnapshot(h.Before), after: parseSnapshot(h.After),
    })),
  }
}

export interface CreateLeaveRequestPayload {
  leaveTypeId: string
  startDate: string
  // 'full' | 'am' | 'pm' — voir LeaveRequest.StartPeriod (backend) et la
  // règle vendredi/week-end (reunion Dominique du 12/06, utils/calendar.ts).
  startPeriod?: 'full' | 'am' | 'pm'
  endDate: string
  endPeriod?: 'full' | 'am' | 'pm'
  reason?: string
  interimEmployeeId?: string
  employeeId?: string // uniquement si on soumet pour un autre employé (CONGE_VOIR_TOUT)
}

function toBackendCreatePayload(p: CreateLeaveRequestPayload) {
  return {
    EmployeeId: p.employeeId,
    LeaveTypeId: p.leaveTypeId,
    StartDate: p.startDate,
    StartPeriod: p.startPeriod,
    EndDate: p.endDate,
    EndPeriod: p.endPeriod,
    Reason: p.reason,
    InterimEmployeeId: p.interimEmployeeId,
  }
}

export interface HrCancelPreview {
  action: 'Cancelled' | 'Shortened'
  totalDays: number; keptDays: number; restoredDays: number
  effectiveFrom: string; newEndDate: string | null
  balanceBefore: number; balanceAfter: number
}
export interface HrModifyBody {
  Motif?: string; StartDate?: string; StartPeriod?: string; EndDate?: string; EndPeriod?: string
  Reason?: string; InterimEmployeeId?: string; Preview?: boolean
}
export interface HrModifyPreview {
  action: 'Modified' | 'Revalidation'; needsRevalidation: boolean
  oldDays: number; newDays: number
  balanceBefore: number; balanceAfter: number; balanceAfterApproval: number
}

export interface LeavePageParams {
  scope: 'all' | 'team' | 'mine'
  page: number
  pageSize: number
  search?: string
  sort?: string
  dir?: 'asc' | 'desc'
  status?: string
  type?: string
  from?: string
  to?: string
}

export const useLeaveRequestStore = defineStore('leaveRequests', () => {
  const mine          = ref<LeaveRequest[]>([])
  const team          = ref<LeaveRequest[]>([])
  const all           = ref<LeaveRequest[]>([])
  // Donnees BORNEES pour tout ce qui se charge a la connexion (tableau de
  // bord, barre laterale, temps reel) : demandes en cours de validation +
  // celles qui chevauchent une fenetre de dates. Leur volume ne grossit pas
  // avec les annees, contrairement a all/mine (listes completes, chargees
  // seulement par les ecrans de liste).
  const recentAll     = ref<LeaveRequest[]>([])
  const recentMine    = ref<LeaveRequest[]>([])
  const recentWindow  = ref<{ from: string; to: string } | null>(null)
  const recentApproved = ref<LeaveRequest[]>([])
  const mineLoaded    = ref(false)
  const allLoaded     = ref(false)
  const teamLoaded    = ref(false)
  // Page courante de l'ecran "Demandes d'absence" (pagination, recherche,
  // filtres et tri faits par le serveur sur TOUTES les demandes).
  const pageItems     = ref<LeaveRequest[]>([])
  const pageTotal     = ref(0)
  const pagePending   = ref(0)
  const pageLoading   = ref(false)
  let lastPageParams: LeavePageParams | null = null
  // Voir employees.ts : page gardee affichee tout de suite, relue en silence, videe a
  // chaque changement et a la deconnexion.
  const pageCache = new Map<string, { items: LeaveRequest[]; total: number; pending: number }>()
  let pageSeq = 0
  const pendingForMe  = ref<LeaveRequest[]>([])
  const validatedByMe = ref<LeaveRequest[]>([])
  const loading       = ref(false)
  // Fonctions de lecture deja reussies au moins une fois : pas de loader ensuite
  // (la liste affichee est relue en silence), meme si elle est vide.
  const loadedFetches = new Set<string>()
  const error         = ref<string | null>(null)

  async function fetchMine() {
    loading.value = !loadedFetches.has('fetchMine')
    error.value = null
    try {
      const { data } = await api.get<BackendLeaveRequest[]>('/leave-requests/mine')
      mine.value = data.map(mapLeaveRequest)
      loadedFetches.add('fetchMine')
      mineLoaded.value = true
    } catch (err) {
      error.value = getApiErrorMessage(err, 'Impossible de charger vos demandes de congé')
      throw err
    } finally {
      loading.value = false
    }
  }

  async function fetchTeam() {
    loading.value = !loadedFetches.has('fetchTeam')
    error.value = null
    try {
      const { data } = await api.get<BackendLeaveRequest[]>('/leave-requests/team')
      team.value = data.map(mapLeaveRequest)
      loadedFetches.add('fetchTeam')
      teamLoaded.value = true
    } catch (err) {
      error.value = getApiErrorMessage(err, "Impossible de charger les demandes de l'équipe")
      throw err
    } finally {
      loading.value = false
    }
  }

  async function fetchAll() {
    loading.value = !loadedFetches.has('fetchAll')
    error.value = null
    try {
      const { data } = await api.get<BackendLeaveRequest[]>('/leave-requests')
      all.value = data.map(mapLeaveRequest)
      loadedFetches.add('fetchAll')
      allLoaded.value = true
    } catch (err) {
      error.value = getApiErrorMessage(err, 'Impossible de charger les demandes de congé')
      throw err
    } finally {
      loading.value = false
    }
  }

  // Fenetre par defaut : le mois en cours seulement (le calendrier du tableau
  // de bord n'affiche qu'un mois a la fois ; les autres mois se chargent a la
  // navigation, voir ensureRecentMonth).
  function defaultWindow(): { from: string; to: string } {
    const now = new Date()
    return monthRange(now.getFullYear(), now.getMonth(), now.getFullYear(), now.getMonth())
  }
  function monthRange(y1: number, m1: number, y2: number, m2: number) {
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    return { from: iso(new Date(y1, m1, 1)), to: iso(new Date(y2, m2 + 1, 0)) }
  }

  function mergeById(current: LeaveRequest[], incoming: LeaveRequest[]): LeaveRequest[] {
    const byId = new Map(current.map((l) => [l.id, l]))
    for (const l of incoming) byId.set(l.id, l)
    return [...byId.values()]
  }

  // withAll : vrai pour un compte qui voit toutes les demandes (CONGE_VOIR_TOUT).
  async function fetchRecent(withAll: boolean, window = defaultWindow()) {
    const params = { from: window.from, to: window.to }
    loading.value = true
    try {
      const [mineRes, allRes] = await Promise.all([
        api.get<BackendLeaveRequest[]>('/leave-requests/mine', { params }),
        withAll ? api.get<BackendLeaveRequest[]>('/leave-requests', { params }) : Promise.resolve(null),
      ])
      recentMine.value = mineRes.data.map(mapLeaveRequest)
      if (allRes) recentAll.value = allRes.data.map(mapLeaveRequest)
      recentWindow.value = window
    } finally {
      loading.value = false
    }
  }

  // Le calendrier change de mois : on ne charge que ce qui manque, en
  // prolongeant la fenetre deja chargee (navigation mois par mois).
  async function ensureRecentMonth(year: number, month: number, withAll: boolean) {
    const w = recentWindow.value
    if (!w) return
    const m = monthRange(year, month, year, month)
    if (m.from >= w.from && m.to <= w.to) return
    const params = { from: m.from, to: m.to }
    const [mineRes, allRes] = await Promise.all([
      api.get<BackendLeaveRequest[]>('/leave-requests/mine', { params }),
      withAll ? api.get<BackendLeaveRequest[]>('/leave-requests', { params }) : Promise.resolve(null),
    ])
    recentMine.value = mergeById(recentMine.value, mineRes.data.map(mapLeaveRequest))
    if (allRes) recentAll.value = mergeById(recentAll.value, allRes.data.map(mapLeaveRequest))
    recentWindow.value = { from: m.from < w.from ? m.from : w.from, to: m.to > w.to ? m.to : w.to }
  }

  // Page de l'ecran liste. Les reponses arrivent parfois dans le desordre
  // (frappe rapide dans la recherche) : seule la derniere requete compte.
  async function fetchPage(params: LeavePageParams, opts: { silent?: boolean } = {}) {
    lastPageParams = params
    const seq = ++pageSeq
    const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null))
    const key = JSON.stringify(clean)
    const cached = pageCache.get(key)
    if (cached) {
      pageItems.value = cached.items
      pageTotal.value = cached.total
      pagePending.value = cached.pending
    }
    pageLoading.value = !cached && !opts.silent
    try {
      const { data } = await api.get<{ items: BackendLeaveRequest[]; total: number; meta?: { pending: number } }>('/leave-requests/page', { params: clean })
      if (seq !== pageSeq) return
      pageItems.value = data.items.map(mapLeaveRequest)
      pageTotal.value = data.total
      pagePending.value = data.meta?.pending ?? 0
      pageCache.set(key, { items: pageItems.value, total: pageTotal.value, pending: pagePending.value })
    } catch (err) {
      if (seq === pageSeq) error.value = getApiErrorMessage(err, 'Impossible de charger les demandes de congé')
      throw err
    } finally {
      if (seq === pageSeq) pageLoading.value = false
    }
  }
  // Rafraichit la page affichee (temps reel, action de workflow) — sans effet
  // si l'ecran liste n'est pas ouvert.
  function refreshPage() {
    pageCache.clear()
    return lastPageParams ? fetchPage(lastPageParams, { silent: true }).catch(() => {}) : Promise.resolve()
  }
  function releasePage() { lastPageParams = null }

  // Les dernieres demandes approuvees (onglet "Recents approuves"), toutes
  // periodes confondues, sans charger l'historique.
  async function fetchRecentApproved() {
    const { data } = await api.get<BackendLeaveRequest[]>('/leave-requests/recently-approved', { params: { limit: 10 } })
    recentApproved.value = data.map(mapLeaveRequest)
  }

  async function fetchPendingForMe() {
    loading.value = !loadedFetches.has('fetchPendingForMe')
    error.value = null
    try {
      const { data } = await api.get<BackendLeaveRequest[]>('/leave-requests/pending-for-me')
      pendingForMe.value = data.map(mapLeaveRequest)
      loadedFetches.add('fetchPendingForMe')
    } catch (err) {
      error.value = getApiErrorMessage(err, 'Impossible de charger les demandes à valider')
      throw err
    } finally {
      loading.value = false
    }
  }

  // Demandes deja decidees par l'utilisateur courant (approuve/refuse/
  // retourne), peu importe leur statut actuel — permet a "à valider" de
  // garder ces lignes visibles apres validation, au lieu de les faire
  // disparaitre comme le fait pendingForMe (qui lui reste une file d'attente
  // exacte, utilisee pour le badge de notification).
  async function fetchValidatedByMe() {
    loading.value = !loadedFetches.has('fetchValidatedByMe')
    error.value = null
    try {
      const { data } = await api.get<BackendLeaveRequest[]>('/leave-requests/validated-by-me')
      validatedByMe.value = data.map(mapLeaveRequest)
      loadedFetches.add('fetchValidatedByMe')
    } catch (err) {
      error.value = getApiErrorMessage(err, 'Impossible de charger les demandes déjà traitées')
      throw err
    } finally {
      loading.value = false
    }
  }

  async function fetchOne(id: string): Promise<LeaveRequest> {
    const { data } = await api.get<BackendLeaveRequest>(`/leave-requests/${id}`)
    return mapLeaveRequest(data)
  }

  // Remplace l'entrée correspondante dans toutes les listes locales déjà
  // chargées (mine/team/all/pendingForMe) — évite un refetch complet après
  // chaque action de workflow.
  function replaceEverywhere(updated: LeaveRequest) {
    for (const list of [mine, team, all, pendingForMe, validatedByMe, pageItems, recentAll, recentMine, recentApproved]) {
      const idx = list.value.findIndex(l => l.id === updated.id)
      if (idx !== -1) list.value[idx] = updated
    }
  }
  function removeEverywhere(id: string) {
    for (const list of [mine, team, all, pendingForMe, validatedByMe, pageItems, recentAll, recentMine, recentApproved]) {
      list.value = list.value.filter(l => l.id !== id)
    }
  }
  // Ajoute (ou met a jour) la demande dans "deja traitees par moi" juste
  // apres une decision — sans ça il faut un fetchValidatedByMe() complet
  // pour la voir apparaitre dans "à valider" (voir removeFromPending
  // ci-dessous, qui la retire du cote "en attente" au meme moment).
  function upsertValidatedByMe(item: LeaveRequest) {
    const idx = validatedByMe.value.findIndex(l => l.id === item.id)
    if (idx !== -1) validatedByMe.value[idx] = item
    else validatedByMe.value.unshift(item)
  }
  // Une decision (approuver/refuser/retourner) retire la demande de "à
  // valider" pour l'acteur courant tout de suite — meme si elle escalade au
  // niveau superieur, ce n'est plus a lui de la traiter. Sans ça la ligne
  // restait affichee (avec un statut/des boutons perimes) jusqu'à un
  // rechargement complet de la page.
  function removeFromPending(id: string) {
    pendingForMe.value = pendingForMe.value.filter(l => l.id !== id)
  }

  async function create(payload: CreateLeaveRequestPayload): Promise<LeaveRequest> {
    error.value = null
    try {
      const { data } = await api.post<BackendLeaveRequest>('/leave-requests', toBackendCreatePayload(payload))
      const mapped = mapLeaveRequest(data)
      mine.value.unshift(mapped)
      return mapped
    } catch (err) {
      error.value = getApiErrorMessage(err, 'Impossible de créer la demande de congé')
      throw err
    }
  }

  // Pas de try/catch avant (Lot corrections 12/08) : un echec (ex: aucun
  // pool de validation configure) passait inapercu — le bouton "Soumettre"
  // de la fiche/liste ne fait qu'appeler cette fonction sans l'attendre, il
  // faut donc que l'erreur soit visible d'elle-meme (toast), pas seulement
  // propagee a un appelant qui ne l'observe pas toujours.
  async function submit(id: string): Promise<LeaveRequest> {
    error.value = null
    return withToast('Soumission en cours…', async () => {
      try {
        const { data } = await api.post<BackendLeaveRequest>(`/leave-requests/${id}/submit`)
        const mapped = mapLeaveRequest(data)
        replaceEverywhere(mapped)
        return mapped
      } catch (err) {
        error.value = getApiErrorMessage(err, 'Impossible de soumettre cette demande')
        throw err
      }
    }, () => error.value ?? 'Impossible de soumettre cette demande')
  }

  // Le justificatif se rattache a la demande par son Id (voir le modele
  // Attachment, reference polymorphe) : il ne peut donc partir qu'apres la
  // creation du brouillon, et avant la soumission qui verifie sa presence.
  async function uploadJustificatifs(leaveRequestId: string, files: File[]) {
    const attachmentStore = useAttachmentStore()
    for (const file of files) {
      await attachmentStore.upload('LeaveRequest', leaveRequestId, file, { silent: true })
    }
  }

  // Annule un brouillon cree juste avant un echec. Le serveur supprime aussi
  // les justificatifs deja rattaches (voir LeaveRequestService.remove).
  async function discardDraft(id: string) {
    try {
      await api.delete(`/leave-requests/${id}`)
      removeEverywhere(id)
    } catch {
      // Suppression refusee (reseau...) : le brouillon existe toujours cote
      // serveur, on le laisse dans les listes plutot que de le cacher.
    }
    // Ne garde pas en memoire les fichiers d'un brouillon qu'on abandonne.
    delete useAttachmentStore().byEntity[`LeaveRequest:${id}`]
  }

  /** Crée puis soumet immédiatement — équivalent de l'ancien submitLeave() du mock. */
  async function createAndSubmit(payload: CreateLeaveRequestPayload, files: File[] = []): Promise<LeaveRequest> {
    error.value = null
    return withToast('Soumission de la demande en cours…', async () => {
      let created: LeaveRequest | undefined
      try {
        created = await create(payload)
        await uploadJustificatifs(created.id, files)
        return await submit(created.id)
      } catch (err) {
        // La soumission peut echouer apres coup (ex: preavis insuffisant,
        // solde insuffisant, justificatif non envoye), on ne laisse pas
        // trainer le brouillon cree juste avant, l'utilisateur a demande une
        // soumission directe, pas un brouillon.
        if (created) await discardDraft(created.id)
        error.value = getApiErrorMessage(err, 'Impossible de soumettre la demande de congé')
        throw err
      }
    }, () => error.value ?? 'Impossible de soumettre la demande de congé')
  }

  async function saveDraft(payload: CreateLeaveRequestPayload, files: File[] = []): Promise<LeaveRequest> {
    error.value = null
    return withToast('Enregistrement du brouillon en cours…', async () => {
      let created: LeaveRequest | undefined
      try {
        created = await create(payload)
        await uploadJustificatifs(created.id, files)
        return created
      } catch (err) {
        // Tout ou rien : si l'envoi du justificatif echoue, on n'garde pas un
        // brouillon a moitie enregistre (un nouvel essai en creerait un
        // second en double).
        if (created) await discardDraft(created.id)
        error.value = getApiErrorMessage(err, "Impossible d'enregistrer le brouillon")
        throw err
      }
    }, () => error.value ?? "Impossible d'enregistrer le brouillon")
  }

  async function update(id: string, patch: Partial<Omit<CreateLeaveRequestPayload, 'employeeId'>>): Promise<LeaveRequest> {
    error.value = null
    return withToast('Enregistrement en cours…', async () => {
      try {
        const body: Record<string, unknown> = {}
        if (patch.leaveTypeId !== undefined) body.LeaveTypeId = patch.leaveTypeId
        if (patch.startDate !== undefined) body.StartDate = patch.startDate
        if (patch.startPeriod !== undefined) body.StartPeriod = patch.startPeriod
        if (patch.endDate !== undefined) body.EndDate = patch.endDate
        if (patch.endPeriod !== undefined) body.EndPeriod = patch.endPeriod
        if (patch.reason !== undefined) body.Reason = patch.reason
        if (patch.interimEmployeeId !== undefined) body.InterimEmployeeId = patch.interimEmployeeId
        const { data } = await api.patch<BackendLeaveRequest>(`/leave-requests/${id}`, body)
        const mapped = mapLeaveRequest(data)
        replaceEverywhere(mapped)
        return mapped
      } catch (err) {
        error.value = getApiErrorMessage(err, 'Impossible de mettre à jour la demande')
        throw err
      }
    }, () => error.value ?? 'Impossible de mettre à jour la demande')
  }

  async function remove(id: string) {
    error.value = null
    return withToast('Suppression en cours…', async () => {
      try {
        await api.delete(`/leave-requests/${id}`)
        removeEverywhere(id)
      } catch (err) {
        error.value = getApiErrorMessage(err, 'Impossible de supprimer la demande')
        throw err
      }
    }, () => error.value ?? 'Impossible de supprimer la demande')
  }

  // DELETE /leave-requests/:id/permanent (Lot I) — suppression définitive,
  // distincte de remove() ci-dessus (réservée aux brouillons). Ici, une
  // demande dans n'importe quel statut peut être cachée de tout l'app —
  // seul un dev peut la restaurer en base.
  async function deletePermanently(id: string) {
    error.value = null
    return withToast('Suppression en cours…', async () => {
      try {
        await api.delete(`/leave-requests/${id}/permanent`)
        removeEverywhere(id)
      } catch (err) {
        error.value = getApiErrorMessage(err, 'Impossible de supprimer la demande')
        throw err
      }
    }, () => error.value ?? 'Impossible de supprimer la demande')
  }

  async function approve(id: string, comment?: string) {
    error.value = null
    return withToast('Validation en cours…', async () => {
      try {
        const { data } = await api.patch<BackendLeaveRequest>(`/leave-requests/${id}/approve`, { Comment: comment })
        const mapped = mapLeaveRequest(data)
        replaceEverywhere(mapped)
        removeFromPending(mapped.id)
        upsertValidatedByMe(mapped)
        return mapped
      } catch (err) {
        error.value = getApiErrorMessage(err, 'Impossible de valider cette demande')
        throw err
      }
    }, () => error.value ?? 'Impossible de valider cette demande')
  }

  async function reject(id: string, comment: string) {
    error.value = null
    return withToast('Refus en cours…', async () => {
      try {
        const { data } = await api.patch<BackendLeaveRequest>(`/leave-requests/${id}/reject`, { Comment: comment })
        const mapped = mapLeaveRequest(data)
        replaceEverywhere(mapped)
        removeFromPending(mapped.id)
        upsertValidatedByMe(mapped)
        return mapped
      } catch (err) {
        error.value = getApiErrorMessage(err, 'Impossible de refuser cette demande')
        throw err
      }
    }, () => error.value ?? 'Impossible de refuser cette demande')
  }

  async function returnLeave(id: string, comment: string) {
    error.value = null
    return withToast('Retour en cours…', async () => {
      try {
        const { data } = await api.patch<BackendLeaveRequest>(`/leave-requests/${id}/return`, { Comment: comment })
        const mapped = mapLeaveRequest(data)
        replaceEverywhere(mapped)
        removeFromPending(mapped.id)
        upsertValidatedByMe(mapped)
        return mapped
      } catch (err) {
        error.value = getApiErrorMessage(err, 'Impossible de retourner cette demande')
        throw err
      }
    }, () => error.value ?? 'Impossible de retourner cette demande')
  }

  async function cancel(id: string) {
    error.value = null
    return withToast('Annulation en cours…', async () => {
      try {
        const { data } = await api.patch<BackendLeaveRequest>(`/leave-requests/${id}/cancel`)
        const mapped = mapLeaveRequest(data)
        replaceEverywhere(mapped)
        return mapped
      } catch (err) {
        error.value = getApiErrorMessage(err, 'Impossible d’annuler cette demande')
        throw err
      }
    }, () => error.value ?? 'Impossible d’annuler cette demande')
  }

  // Conge deja valide ou consomme : action des RH (droit CONGE_MODIFIER_VALIDE).
  // preview=true : calcule l'effet sur le solde sans rien changer.
  async function hrCancel(id: string, body: { Motif?: string; EffectiveFrom?: string; Preview?: boolean }) {
    error.value = null
    try {
      const { data } = await api.post(`/leave-requests/${id}/hr-cancel`, body)
      if (body.Preview) return data as HrCancelPreview
      const mapped = mapLeaveRequest(data as BackendLeaveRequest)
      replaceEverywhere(mapped)
      return mapped
    } catch (err) {
      error.value = getApiErrorMessage(err, 'Impossible d’annuler ce congé')
      throw err
    }
  }

  // L'employe demande aux RH de modifier ou d'annuler son conge valide.
  async function requestChange(id: string, kind: 'Modify' | 'Cancel', message: string) {
    error.value = null
    try {
      await api.post(`/leave-requests/${id}/change-request`, { Kind: kind, Message: message })
    } catch (err) {
      error.value = getApiErrorMessage(err, 'Impossible d’envoyer la demande')
      throw err
    }
  }

  async function declineChangeRequest(id: string, requestId: string, note: string) {
    error.value = null
    try {
      await api.patch(`/leave-requests/${id}/change-request/${requestId}/decline`, { Note: note })
    } catch (err) {
      error.value = getApiErrorMessage(err, 'Impossible de refuser cette demande')
      throw err
    }
  }

  async function hrModify(id: string, body: HrModifyBody) {
    error.value = null
    try {
      const { data } = await api.post(`/leave-requests/${id}/hr-modify`, body)
      if (body.Preview) return data as HrModifyPreview
      const mapped = mapLeaveRequest(data as BackendLeaveRequest)
      replaceEverywhere(mapped)
      return mapped
    } catch (err) {
      error.value = getApiErrorMessage(err, 'Impossible de modifier ce congé')
      throw err
    }
  }

  async function markDone(id: string) {
    error.value = null
    try {
      const { data } = await api.patch<BackendLeaveRequest>(`/leave-requests/${id}/mark-done`)
      const mapped = mapLeaveRequest(data)
      replaceEverywhere(mapped)
      return mapped
    } catch (err) {
      error.value = getApiErrorMessage(err, "Impossible de marquer cette demande comme effectuée")
      throw err
    }
  }

  // Toast d'erreur (comme submit) : le bouton "Régulariser" appelle cette
  // fonction sans l'attendre, et le serveur peut maintenant refuser (justificatif
  // obligatoire manquant, voir LeaveRequestService.regularize) : sans toast,
  // ce refus resterait invisible pour l'utilisateur.
  async function regularize(id: string) {
    error.value = null
    return withToast('Régularisation en cours…', async () => {
      try {
        const { data } = await api.patch<BackendLeaveRequest>(`/leave-requests/${id}/regularize`)
        const mapped = mapLeaveRequest(data)
        replaceEverywhere(mapped)
        return mapped
      } catch (err) {
        error.value = getApiErrorMessage(err, 'Impossible de régulariser cette demande')
        throw err
      }
    }, () => error.value ?? 'Impossible de régulariser cette demande')
  }

  return {
    mine, team, all, recentAll, recentMine, recentWindow, mineLoaded, allLoaded, teamLoaded, pendingForMe, validatedByMe, loading, error,
    pageItems, pageTotal, pagePending, pageLoading, fetchPage, refreshPage, releasePage,
    hrCancel, hrModify, requestChange, declineChangeRequest,
    recentApproved, fetchRecentApproved, fetchRecent, ensureRecentMonth, fetchMine, fetchTeam, fetchAll, fetchPendingForMe, fetchValidatedByMe, fetchOne,
    create, submit, createAndSubmit, saveDraft, update, remove, deletePermanently,
    approve, reject, returnLeave, cancel, markDone, regularize,
  }
})
