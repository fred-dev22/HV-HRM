import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { api, getApiErrorMessage } from '../lib/api'
import { withToast } from '../lib/withToast'
import { toDateInput } from '../lib/date'
import { useEntityStore } from './entities'
import { usePositionStore } from './positions'
import type { Employee, ContractType, EmployeeStatus } from '../types'

const PALETTE = [
  { bg: '#B5D4F4', text: '#0C447C' },
  { bg: '#C0DD97', text: '#3B6D11' },
  { bg: '#F4C0D1', text: '#72243E' },
  { bg: '#FAC775', text: '#633806' },
  { bg: '#AFA9EC', text: '#3C3489' },
  { bg: '#B8E8D8', text: '#1A6B4B' },
  { bg: '#FAD9B0', text: '#7A3B09' },
]

function p(i: number) { return PALETTE[i % PALETTE.length]! }
// Meme palette pour les ecrans qui n'ont pas la liste des employes en memoire
// (ex : widget des soldes du tableau de bord).
export function avatarPalette(i: number) { return p(i) }

const CONTRACT_TYPE_TO_BACKEND: Record<ContractType, string> = {
  CDI: 'Permanent', CDD: 'FixedTerm', Stage: 'Internship', Freelance: 'Freelance',
  Apprenti: 'Apprenticeship', Alternant: 'WorkStudy',
}
const CONTRACT_TYPE_FROM_BACKEND: Record<string, ContractType> = {
  Permanent: 'CDI', FixedTerm: 'CDD', Internship: 'Stage', Freelance: 'Freelance',
  Apprenticeship: 'Apprenti', WorkStudy: 'Alternant',
}
const STATUS_TO_BACKEND: Record<EmployeeStatus, string> = {
  active: 'Active', trial: 'OnTrial', onleave: 'OnLeave', inactive: 'Inactive',
}
const STATUS_FROM_BACKEND: Record<string, EmployeeStatus> = {
  Active: 'active', OnTrial: 'trial', OnLeave: 'onleave', Inactive: 'inactive',
}

export interface EmployeePageMeta { total: number; active: number; trial: number; validators: number }
export interface EmployeePageParams {
  page: number
  pageSize: number
  search?: string
  sort?: string
  dir?: 'asc' | 'desc'
  status?: string
  entity?: string
  category?: string
  contract?: string
}

// ── Backend <-> frontend mapping ────────────────────────────────
// Employee n'a pas de colonne JobTitle libre (seulement PositionId, une FK
// vers le module Position), pas de ManagerId propre (dérivé du responsable
// de l'OrganizationUnit de rattachement). hasAccount reflète la vraie
// colonne backend Employee.UserId ; les droits effectifs d'un compte sont
// portés par sa Catégorie (voir stores/employeeCategories.ts), plus aucun
// "rôle" séparé/mock côté Employee (voir decision du 29/07).
interface BackendEmployee {
  Id: string
  EmployeeNumber: string
  FirstName: string
  LastName: string
  FullName: string
  Gender: string
  BirthDate: string
  BirthPlace: string | null
  MaritalStatus: string
  IdType: string
  IdNumber: string | null
  MobilePhone: string | null
  WorkPhone: string | null
  Email: string
  ContractType: string
  HireDate: string
  TerminationDate: string | null
  PositionId: string | null
  OrganizationUnitId: string
  EmployeeCategoryId: string | null
  UserId: string | null
  Status: string
  IsExpatriate: boolean
  IsCadre?: boolean
  TimeSiteId?: string | null
  LeaveRegime?: string | null
  DirectValidatorId: string | null
  ValidatorInterimId?: string | null
  // Droits de validation effectivement accordes au compte (voir type Employee
  // ci-dessus / findAll() backend). Absent des reponses allegees (directory).
  ValidatorPermissions?: string[]
}

function mapEmployee(raw: BackendEmployee, paletteIndex: number): Employee {
  const position = raw.PositionId
    ? usePositionStore().positions.find(p => p.id === raw.PositionId)
    : undefined
  const entity = useEntityStore().getEntityById(raw.OrganizationUnitId)
  const c = p(paletteIndex)

  return {
    id:           raw.Id,
    code:         raw.EmployeeNumber,
    firstName:    raw.FirstName,
    lastName:     raw.LastName,
    name:         raw.FullName,
    initials:     (raw.FirstName.charAt(0) + raw.LastName.charAt(0)).toUpperCase(),
    avatarBg:     c.bg,
    avatarText:   c.text,
    jobTitle:     position?.title ?? '',
    positionId:   raw.PositionId ?? undefined,
    entityId:     raw.OrganizationUnitId,
    entityName:   entity?.name,
    email:        raw.Email,
    phone:        raw.MobilePhone ?? raw.WorkPhone ?? undefined,
    hireDate:     toDateInput(raw.HireDate),
    contractType:CONTRACT_TYPE_FROM_BACKEND[raw.ContractType] ?? 'CDI',
    status:       STATUS_FROM_BACKEND[raw.Status] ?? 'active',
    managerId:    entity?.managerId ?? undefined,
    gender:        raw.Gender === 'F' ? 'F' : 'M',
    birthDate:     toDateInput(raw.BirthDate),
    birthPlace:    raw.BirthPlace ?? undefined,
    maritalStatus: (raw.MaritalStatus as Employee['maritalStatus']) ?? 'Single',
    idType:        (raw.IdType as Employee['idType']) ?? 'NationalId',
    idNumber:      raw.IdNumber ?? undefined,
    employeeCategoryId: raw.EmployeeCategoryId ?? undefined,
    hasAccount:   raw.UserId != null,
    userId:       raw.UserId ?? undefined,
    isExpatriate: raw.IsExpatriate,
    isCadre:      raw.IsCadre ?? false,
    timeSiteId:   raw.TimeSiteId ?? undefined,
    leaveRegime:  (raw.LeaveRegime as Employee['leaveRegime']) ?? null,
    directValidatorId: raw.DirectValidatorId ?? undefined,
    validatorInterimId: raw.ValidatorInterimId ?? undefined,
    validatorPermissions: raw.ValidatorPermissions ?? [],
  }
}

// Reponse allegee de GET /employees/directory — accessible a tout compte
// authentifie, sans EMPLOYE_VOIR_TOUT/EQUIPE (voir employee.service.ts
// findDirectory) : juste ce qu'il faut pour peupler un selecteur de
// beneficiaire/interimaire (n'importe qui peut soumettre pour n'importe
// qui, decision du 01/08), sans exposer les champs sensibles de findAll().
interface BackendDirectoryEmployee {
  Id: string
  FirstName: string
  LastName: string
  FullName: string
  EmployeeNumber: string
  OrganizationUnitId: string
  EmployeeCategoryId: string | null
  Status: string
  IsExpatriate: boolean
  LeaveRegime?: string | null
  // Necessaire au filtrage des types de conge/jours feries restreints par
  // genre (voir lib/eligibility.ts) — pas une donnee sensible au meme titre
  // que les autres champs qu'omet cette reponse allegee (voir sa doc).
  Gender: string
}

// Complete les champs absents de la reponse allegee par des valeurs neutres
// — jamais lus par les ecrans qui consomment ce mapping (selecteurs), donc
// sans consequence, contrairement a mapEmployee() qui alimente aussi les
// fiches employe completes. Exception : gender/isExpatriate ci-dessous, bien
// reels (pas neutres), necessaires au filtrage d'eligibilite.
function mapDirectoryEmployee(raw: BackendDirectoryEmployee, paletteIndex: number): Employee {
  const entity = useEntityStore().getEntityById(raw.OrganizationUnitId)
  const c = p(paletteIndex)
  return {
    id:           raw.Id,
    code:         raw.EmployeeNumber,
    firstName:    raw.FirstName,
    lastName:     raw.LastName,
    name:         raw.FullName,
    initials:     (raw.FirstName.charAt(0) + raw.LastName.charAt(0)).toUpperCase(),
    avatarBg:     c.bg,
    avatarText:   c.text,
    jobTitle:     '',
    entityId:     raw.OrganizationUnitId,
    entityName:   entity?.name,
    hireDate:     '',
    contractType: 'CDI',
    status:       STATUS_FROM_BACKEND[raw.Status] ?? 'active',
    managerId:    entity?.managerId ?? undefined,
    gender:        raw.Gender === 'F' ? 'F' : 'M',
    birthDate:     '',
    maritalStatus: 'Single',
    idType:        'NationalId',
    employeeCategoryId: raw.EmployeeCategoryId ?? undefined,
    hasAccount:   false,
    isExpatriate: raw.IsExpatriate,
    leaveRegime:  (raw.LeaveRegime as Employee['leaveRegime']) ?? null,
    // L'annuaire allege ne porte pas les droits du compte — les selecteurs de
    // validateur travaillent sur la liste complete (fetchAll), pas sur celle-ci.
    validatorPermissions: [],
  }
}

function toBackendPayload(payload: Partial<Employee>): Record<string, unknown> {
  const body: Record<string, unknown> = {}
  if (payload.code !== undefined) body.EmployeeNumber = payload.code
  if (payload.firstName !== undefined) body.FirstName = payload.firstName
  if (payload.lastName !== undefined) body.LastName = payload.lastName
  if (payload.gender !== undefined) body.Gender = payload.gender
  if (payload.birthDate !== undefined) body.BirthDate = payload.birthDate
  if (payload.birthPlace !== undefined) body.BirthPlace = payload.birthPlace || undefined
  if (payload.maritalStatus !== undefined) body.MaritalStatus = payload.maritalStatus
  if (payload.idType !== undefined) body.IdType = payload.idType
  if (payload.idNumber !== undefined) body.IdNumber = payload.idNumber || undefined
  if (payload.phone !== undefined) body.MobilePhone = payload.phone || undefined
  if (payload.email !== undefined) body.Email = payload.email
  if (payload.contractType !== undefined) body.ContractType = CONTRACT_TYPE_TO_BACKEND[payload.contractType]
  if (payload.hireDate !== undefined) body.HireDate = payload.hireDate
  if (payload.positionId !== undefined) body.PositionId = payload.positionId || null
  if (payload.entityId !== undefined) body.OrganizationUnitId = payload.entityId
  if (payload.employeeCategoryId !== undefined) body.EmployeeCategoryId = payload.employeeCategoryId || null
  if (payload.status !== undefined) body.Status = STATUS_TO_BACKEND[payload.status]
  if (payload.isExpatriate !== undefined) body.IsExpatriate = payload.isExpatriate
  if (payload.isCadre !== undefined) body.IsCadre = payload.isCadre
  // '' -> null : retirer l'employe de son site.
  if (payload.timeSiteId !== undefined) body.TimeSiteId = payload.timeSiteId || null
  // null / '' = regime non renseigne (efface le regime).
  if (payload.leaveRegime !== undefined) body.LeaveRegime = payload.leaveRegime || null
  // '' (sentinel "aucun validateur direct" côté formulaire) -> null, pour
  // permettre de repasser au pool par entité par défaut (voir PositionId
  // ci-dessus, même pattern de désassignation explicite).
  if (payload.directValidatorId !== undefined) body.DirectValidatorId = payload.directValidatorId || null
  if (payload.validatorInterimId !== undefined) body.ValidatorInterimId = payload.validatorInterimId || null
  return body
}

export const useEmployeeStore = defineStore('employees', () => {
  const employees = ref<Employee[]>([])
  // Vrai une fois la liste COMPLETE chargee par un ecran : le temps reel ne la
  // relit alors que dans ce cas (sinon un evenement rechargerait tous les employes).
  const allLoaded = ref(false)
  // Page courante de l'ecran Employes (recherche, filtres et tri faits par le
  // serveur sur TOUS les employes) + compteurs de l'en-tete, toujours calcules
  // sur l'ensemble (jamais sur la page ou le filtre).
  const pageItems = ref<Employee[]>([])
  const pageTotal = ref(0)
  const pageMeta = ref<EmployeePageMeta | null>(null)
  const pageLoading = ref(false)
  let lastPageParams: EmployeePageParams | null = null
  // Dernieres pages lues, par criteres (filtres, recherche, tri, page). Au retour sur
  // l'ecran, la page gardee s'affiche tout de suite, sans indicateur de chargement,
  // et elle est TOUJOURS relue en arriere-plan (donnees exactes). Videe a chaque
  // changement (refreshPage) et a la deconnexion (le store est reinitialise).
  const pageCache = new Map<string, { items: Employee[]; total: number; meta: EmployeePageMeta }>()
  let pageSeq = 0
  // Annuaire léger (fetchDirectory), tenu à part de `employees` : fetchAll/
  // fetchTeam/fetchDirectory partageaient auparavant le même tableau, donc
  // le dernier appelé écrasait les autres — un écran de liste chargé avec
  // de vraies données pouvait se faire remplacer par les entrées à champs
  // vides de la version allégée si un sélecteur (Nouvelle demande...) était
  // interrogé après coup. `directory` ne sert plus qu'aux pickers
  // bénéficiaire/intérimaire, jamais aux écrans de liste/fiche.
  const directory = ref<Employee[]>([])
  // "Mon équipe" (fetchTeam), tenu à part de `employees` pour la même raison
  // que `directory` ci-dessus : fetchAll et fetchTeam écrivaient auparavant
  // dans le même tableau, donc le dernier résolu écrasait l'autre — un souci
  // silencieux la plupart du temps (une seule vue chargée à la fois), mais
  // qui devenait un vrai bug via lib/realtime.ts : un événement `data:changed`
  // (ex. déclenché par la désactivation d'un employé) déclenche fetchTeam()
  // ET fetchAll() en parallèle pour tout utilisateur ayant les deux
  // permissions (EMPLOYE_VOIR_EQUIPE + EMPLOYE_VOIR_TOUT) — sans cette
  // séparation, la liste complète de EmployeeListView.vue pouvait se faire
  // remplacer par la petite liste d'équipe (voire vide) selon l'ordre
  // d'arrivée des deux réponses.
  const team = ref<Employee[]>([])
  // "Mon equipe" (fetchCollaborators) : entite dirigee + employes dont on valide les demandes.
// `collaboratorLinks` dit pourquoi chacun y figure : 'Entite', 'Direct', 'Pool'.
  const collaborators = ref<Employee[]>([])
  const collaboratorLinks = ref<Record<string, string[]>>({})
  // Soldes de chaque collaborateur, par type de conge : { idEmploye: { idType: solde } }.
  const collaboratorBalances = ref<Record<string, Record<string, number>>>({})
  const loading   = ref(false)
  // Fonctions de lecture deja reussies au moins une fois : pas de loader ensuite
  // (la liste affichee est relue en silence), meme si elle est vide.
  const loadedFetches = new Set<string>()
  const error     = ref<string | null>(null)

  const activeEmployees   = computed(() => employees.value.filter(e => e.status === 'active'))
  const trialEmployees    = computed(() => employees.value.filter(e => e.status === 'trial'))
  // Droits de validation RÉELS du compte (validatorPermissions, calculé côté
  // backend depuis les UserPermission effectives — voir findAll()), et non
  // plus le gabarit de la catégorie qui peut avoir divergé (retour du 10/09).
  const validatorEmployees = computed(() =>
    employees.value.filter(e => e.validatorPermissions.length > 0),
  )

  // Genere cote serveur (voir employee.service.ts:generateEmployeeNumber) —
  // evite les collisions qu'avait le calcul cote client (base sur la liste
  // deja chargee en memoire, potentiellement incomplete ou desynchronisee).
  async function fetchNextNumber(): Promise<string> {
    const { data } = await api.get<{ EmployeeNumber: string }>('/employees/next-number')
    return data.EmployeeNumber
  }

  function getById(id: string): Employee | undefined {
    return employees.value.find(e => e.id === id) ?? directory.value.find(e => e.id === id)
  }

  function getByEntityId(entityId: string): Employee[] {
    return employees.value.filter(e => e.entityId === entityId)
  }

  // mapEmployee lit usePositionStore() de façon synchrone (jobTitle) —
  // s'assurer qu'elle est chargée avant. Ne PAS faire l'équivalent pour
  // useEntityStore() ici : entities.ts.fetchAll() dépend déjà de ce store
  // (pour headcount/responsibleName) et attendrait en retour — un aller-retour
  // circulaire qui bloquerait les deux si les deux stores démarrent vides
  // (voir consumer views : elles chargent l'entityStore avant d'appeler ceci
  // quand l'affichage du nom d'entité importe, ex. EmployeeListView.vue).
  async function ensurePositionsLoaded() {
    const posStore = usePositionStore()
    if (posStore.positions.length === 0) await posStore.fetchAll()
  }

  // Liste complete des employes (sert aux selecteurs : validateur, interimaire...).
  // Relue a chaque ouverture d'un ecran qui l'utilise, sans loader apres le premier
  // chargement. Les appels simultanes partagent la meme requete, et une relecture
  // de moins de 5 s est sautee, sauf { force: true } apres un changement de droits
  // ou de comptes : sans cela un employe qui vient de recevoir le droit de valider
  // n'apparaissait pas dans le choix du validateur avant un rechargement de page.
  let fetchAllInflight: Promise<void> | null = null
  let fetchAllAt = 0
  async function fetchAll(opts: { force?: boolean } = {}): Promise<void> {
    if (fetchAllInflight) return fetchAllInflight
    if (!opts.force && allLoaded.value && Date.now() - fetchAllAt < 5000) return
    fetchAllInflight = (async () => {
      loading.value = !loadedFetches.has('fetchAll')
      error.value = null
      try {
        await ensurePositionsLoaded()
        const { data } = await api.get<BackendEmployee[]>('/employees')
        employees.value = data.map(mapEmployee)
        loadedFetches.add('fetchAll')
        allLoaded.value = true
        fetchAllAt = Date.now()
      } catch (err) {
        error.value = getApiErrorMessage(err, 'Impossible de charger les employés')
        throw err
      } finally {
        loading.value = false
        fetchAllInflight = null
      }
    })()
    return fetchAllInflight
  }

  // Annuaire minimal (voir mapDirectoryEmployee) — a utiliser pour peupler
  // un selecteur de beneficiaire/interimaire quand l'appelant n'a pas
  // EMPLOYE_VOIR_TOUT/EQUIPE (fetchAll/fetchTeam echoueraient en 403).
  async function fetchDirectory() {
    loading.value = !loadedFetches.has('fetchDirectory')
    error.value = null
    try {
      const { data } = await api.get<BackendDirectoryEmployee[]>('/employees/directory')
      directory.value = data.map(mapDirectoryEmployee)
      loadedFetches.add('fetchDirectory')
    } catch (err) {
      error.value = getApiErrorMessage(err, "Impossible de charger l'annuaire des employés")
      throw err
    } finally {
      loading.value = false
    }
  }

  // "Mon équipe" — les employés des unités que le demandeur dirige, cote
  // EMPLOYE_VOIR_EQUIPE plutot que EMPLOYE_VOIR_TOUT (voir /employees/team
  // cote backend).
  async function fetchCollaborators() {
    loading.value = !loadedFetches.has('fetchCollaborators')
    error.value = null
    try {
      await ensurePositionsLoaded()
      const { data } = await api.get<(BackendEmployee & { Links?: string[]; Balances?: Record<string, number> })[]>('/employees/collaborators')
      collaborators.value = data.map(mapEmployee)
      loadedFetches.add('fetchCollaborators')
      collaboratorLinks.value = Object.fromEntries(data.map(e => [e.Id, e.Links ?? []]))
      collaboratorBalances.value = Object.fromEntries(data.map(e => [e.Id, e.Balances ?? {}]))
    } catch (err) {
      error.value = getApiErrorMessage(err, 'Impossible de charger vos collaborateurs')
      throw err
    } finally {
      loading.value = false
    }
  }

  async function fetchTeam() {
    loading.value = !loadedFetches.has('fetchTeam')
    error.value = null
    try {
      await ensurePositionsLoaded()
      const { data } = await api.get<BackendEmployee[]>('/employees/team')
      team.value = data.map(mapEmployee)
      loadedFetches.add('fetchTeam')
    } catch (err) {
      error.value = getApiErrorMessage(err, 'Impossible de charger votre équipe')
      throw err
    } finally {
      loading.value = false
    }
  }

  // GET /employees/:id — accessible sans EMPLOYE_VOIR_TOUT/EQUIPE tant que
  // c'est son propre dossier (voir employee.controller.ts findOne). Utilisé
  // pour la fiche "Mon profil", pas de raison d'exiger fetchAll ici.
  async function fetchOne(id: string) {
    error.value = null
    try {
      await ensurePositionsLoaded()
      const { data } = await api.get<BackendEmployee>(`/employees/${id}`)
      const idx = employees.value.findIndex(e => e.id === id)
      const mapped = mapEmployee(data, idx !== -1 ? idx : employees.value.length)
      if (idx !== -1) employees.value[idx] = mapped
      else employees.value.push(mapped)
      return mapped
    } catch (err) {
      error.value = getApiErrorMessage(err, "Impossible de charger cette fiche employé")
      throw err
    }
  }

  // Chaine de validation des conges portee par la fiche : les validateurs dans
  // l'ordre, N+1 en premier (jusqu'a 4). Les noms viennent du serveur.
  const validatorNames = ref<Record<string, string>>({})
  function rememberValidatorNames(names: Record<string, string>) {
    validatorNames.value = { ...validatorNames.value, ...names }
  }
  async function fetchValidatorChain(id: string): Promise<string[]> {
    const { data } = await api.get<{ ValidatorIds: string[]; Names: Record<string, string> }>(`/employees/${id}/validator-chain`)
    rememberValidatorNames(data.Names)
    return data.ValidatorIds
  }
  // Chaines de toute une entite en une requete : { idEmploye: [N+1, N+2...] }.
  async function fetchValidatorChains(entityId?: string): Promise<Record<string, string[]>> {
    const { data } = await api.get<{ chains: Record<string, string[]>; names: Record<string, string> }>('/employees/validator-chains', { params: entityId ? { entity: entityId } : {} })
    rememberValidatorNames(data.names)
    return data.chains
  }
  async function saveValidatorChain(id: string, validatorIds: string[]): Promise<string[]> {
    const { data } = await api.put<{ ValidatorIds: string[]; Names: Record<string, string> }>(`/employees/${id}/validator-chain`, { ValidatorIds: validatorIds })
    rememberValidatorNames(data.Names)
    const idx = employees.value.findIndex(e => e.id === id)
    if (idx !== -1) employees.value[idx] = { ...employees.value[idx]!, directValidatorId: data.ValidatorIds[0] ?? undefined }
    refreshPage()
    return data.ValidatorIds
  }
  // Choix de validateurs : tous les employes, plus les validateurs connus du serveur qui n'y
  // figurent pas, pour qu'une chaine existante s'affiche en entier. Le compte systeme n'est jamais
  // renvoye par le serveur : il n'apparait nulle part.
  function validatorPickerItems(): { id: string; label: string; code?: string; sublabel?: string; status?: string }[] {
    const known = new Set(employees.value.map(e => e.id))
    return [
      ...employees.value.map(e => ({ id: e.id, label: e.name, code: e.code, sublabel: e.entityName, status: e.status })),
      ...Object.entries(validatorNames.value).filter(([id]) => !known.has(id)).map(([id, name]) => ({ id, label: name, status: 'active' })),
    ]
  }
  function validatorName(id: string): string {
    return employees.value.find(e => e.id === id)?.name ?? validatorNames.value[id] ?? '—'
  }

  async function fetchPage(params: EmployeePageParams, opts: { silent?: boolean } = {}) {
    lastPageParams = params
    const seq = ++pageSeq
    const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null))
    const key = JSON.stringify(clean)
    const cached = pageCache.get(key)
    if (cached) {
      pageItems.value = cached.items
      pageTotal.value = cached.total
      pageMeta.value = cached.meta
    }
    pageLoading.value = !cached && !opts.silent
    try {
      const { data } = await api.get<{ items: (BackendEmployee & { PaletteIndex?: number })[]; total: number; meta: EmployeePageMeta }>('/employees/page', { params: clean })
      if (seq !== pageSeq) return
      pageItems.value = data.items.map(r => mapEmployee(r, r.PaletteIndex ?? 0))
      pageTotal.value = data.total
      pageMeta.value = data.meta
      pageCache.set(key, { items: pageItems.value, total: pageTotal.value, meta: pageMeta.value })
    } catch (err) {
      if (seq === pageSeq) error.value = getApiErrorMessage(err, 'Impossible de charger les employés')
      throw err
    } finally {
      if (seq === pageSeq) pageLoading.value = false
    }
  }
  // Rafraichit la page affichee (temps reel, creation/modification) — sans effet
  // si l'ecran liste n'est pas ouvert.
  function refreshPage() {
    pageCache.clear()
    return lastPageParams ? fetchPage(lastPageParams, { silent: true }).catch(() => {}) : Promise.resolve()
  }
  function releasePage() { lastPageParams = null }
  function replaceInPage(mapped: Employee) {
    const i = pageItems.value.findIndex(e => e.id === mapped.id)
    if (i !== -1) pageItems.value[i] = { ...mapped, avatarBg: pageItems.value[i]!.avatarBg, avatarText: pageItems.value[i]!.avatarText }
  }

  async function createEmployee(payload: Omit<Employee, 'id' | 'code' | 'name' | 'initials' | 'avatarBg' | 'avatarText' | 'validatorPermissions'> & { code?: string }) {
    error.value = null
    return withToast("Création de l'employé en cours…", async () => {
      try {
        const body = toBackendPayload(payload)
        const { data } = await api.post<BackendEmployee>('/employees', body)
        const mapped = mapEmployee(data, employees.value.length)
        employees.value.push(mapped)
        refreshPage()
        return mapped
      } catch (err) {
        error.value = getApiErrorMessage(err, "Impossible de créer l'employé")
        throw err
      }
    }, () => error.value ?? "Impossible de créer l'employé")
  }

  async function updateEmployee(id: string, payload: Partial<Employee>) {
    error.value = null
    return withToast('Enregistrement en cours…', async () => {
      try {
        const { data } = await api.patch<BackendEmployee>(`/employees/${id}`, toBackendPayload(payload))
        const idx = employees.value.findIndex(e => e.id === id)
        const paletteIndex = idx !== -1 ? idx : employees.value.length
        const mapped = mapEmployee(data, paletteIndex)
        if (idx !== -1) employees.value[idx] = mapped
        replaceInPage(mapped)
        refreshPage()
        return mapped
      } catch (err) {
        error.value = getApiErrorMessage(err, "Impossible de mettre à jour l'employé")
        throw err
      }
    }, () => error.value ?? "Impossible de mettre à jour l'employé")
  }

  // DELETE /employees/:id — soft delete côté backend (Status=Inactive,
  // libère le poste) : on reflète juste le même changement localement plutôt
  // que de retirer l'employé du tableau, il reste consultable (historique).
  async function deactivateEmployee(id: string) {
    error.value = null
    return withToast("Désactivation en cours…", async () => {
      try {
        const { data } = await api.delete<BackendEmployee>(`/employees/${id}`)
        const idx = employees.value.findIndex(e => e.id === id)
        if (idx !== -1) employees.value[idx] = mapEmployee(data, idx)
        replaceInPage(mapEmployee(data, 0))
        refreshPage()
      } catch (err) {
        error.value = getApiErrorMessage(err, "Impossible de désactiver l'employé")
        throw err
      }
    }, () => error.value ?? "Impossible de désactiver l'employé")
  }

  // PATCH /employees/:id { Status: 'Active' } — réactivation d'un employé
  // désactivé, symétrique de deactivateEmployee ci-dessus. Appel direct
  // (pas via updateEmployee) pour garder un message de toast dédié plutôt
  // que le générique "Enregistrement en cours…".
  async function reactivateEmployee(id: string) {
    error.value = null
    return withToast('Réactivation en cours…', async () => {
      try {
        const { data } = await api.patch<BackendEmployee>(`/employees/${id}`, { Status: 'Active' })
        const idx = employees.value.findIndex(e => e.id === id)
        if (idx !== -1) employees.value[idx] = mapEmployee(data, idx)
        replaceInPage(mapEmployee(data, 0))
        refreshPage()
      } catch (err) {
        error.value = getApiErrorMessage(err, "Impossible de réactiver l'employé")
        throw err
      }
    }, () => error.value ?? "Impossible de réactiver l'employé")
  }

  // DELETE /employees/:id/permanent (Lot I) — suppression définitive,
  // distincte de deactivateEmployee ci-dessus (Status=Inactive, réversible
  // depuis l'app). Retiré du tableau local : contrairement à la
  // désactivation, un employé supprimé ne doit plus jamais réapparaître
  // dans l'app pour un utilisateur — seul un dev peut le restaurer en base.
  async function deleteEmployeePermanently(id: string) {
    error.value = null
    return withToast('Suppression en cours…', async () => {
      try {
        await api.delete(`/employees/${id}/permanent`)
        employees.value = employees.value.filter(e => e.id !== id)
        pageItems.value = pageItems.value.filter(e => e.id !== id)
        refreshPage()
      } catch (err) {
        error.value = getApiErrorMessage(err, "Impossible de supprimer l'employé")
        throw err
      }
    }, () => error.value ?? "Impossible de supprimer l'employé")
  }

  // Mise à jour locale après la création réussie d'un compte utilisateur
  // (POST /users, voir stores/users.ts) — évite un re-fetch, la source de
  // vérité (Employee.UserId) vient d'être posée côté backend à l'instant.
  function markHasAccount(employeeId: string, userId: string) {
    const idx = employees.value.findIndex(e => e.id === employeeId)
    if (idx !== -1) employees.value[idx] = { ...employees.value[idx]!, hasAccount: true, userId }
    const pi = pageItems.value.findIndex(e => e.id === employeeId)
    if (pi !== -1) pageItems.value[pi] = { ...pageItems.value[pi]!, hasAccount: true, userId }
  }

  // Recale validatorPermissions d'un employé après un grant/revoke de
  // permission sur son compte (EmployeeCard.vue toggleUserPermission), à
  // partir de la liste effective renvoyée par l'API — sans ça le sélecteur de
  // validateur (qui lit `employees`) ne voyait le nouveau droit qu'après un
  // rechargement complet de la page (retour du 10/09).
  const VALIDATOR_CODES = ['CONGE_VALIDER', 'MISSION_VALIDER', 'FRAIS_VALIDER']
  function applyEffectivePermissions(employeeId: string, effectiveCodes: string[]) {
    const next = VALIDATOR_CODES.filter(c => effectiveCodes.includes(c))
    for (const list of [employees.value, team.value, collaborators.value, pageItems.value]) {
      const idx = list.findIndex(e => e.id === employeeId)
      if (idx !== -1) list[idx] = { ...list[idx]!, validatorPermissions: next }
    }
  }

  return {
    employees, directory, team, collaborators, collaboratorLinks, collaboratorBalances, loading, error,
    pageItems, pageTotal, pageMeta, pageLoading, fetchPage, refreshPage, releasePage,
    allLoaded, activeEmployees, trialEmployees, validatorEmployees, fetchNextNumber,
    getById, getByEntityId, fetchAll, fetchTeam, fetchCollaborators, fetchDirectory, fetchOne, fetchValidatorChain, fetchValidatorChains, saveValidatorChain, validatorNames, validatorPickerItems, validatorName, createEmployee, updateEmployee, deactivateEmployee, reactivateEmployee, deleteEmployeePermanently, markHasAccount, applyEffectivePermissions,
  }
})
