<script setup lang="ts">
/**
 * Fiche d'un employé (lecture / édition) — sur CardModalShell, pattern
 * frontdesk. Sélection de l'entité via TableLookupField (vraie entité).
 */
import { ref, computed, watch } from 'vue'
import { TIME_MODULE_ENABLED } from '../../config/features'
import { ShieldCheck, KeyRound, UserX, RotateCcw, Trash2, UserRoundCog } from 'lucide-vue-next'
import CardModalShell from '../shared/CardModalShell.vue'
import StatusPill from '../ui/StatusPill.vue'
import UserAvatar from '../ui/UserAvatar.vue'
import TableLookupField from '../ui/table-lookup/TableLookupField.vue'
import EmployeePicker from '../ui/EmployeePicker.vue'
import type { LookupFetchParams } from '../ui/table-lookup/TableLookupField.vue'
import FormSection from '../ui/form-field/FormSection.vue'
import CreateUserAccountDialog from './CreateUserAccountDialog.vue'
import ValidatorChainEditor from './ValidatorChainEditor.vue'
import ResetPasswordDialog from './ResetPasswordDialog.vue'
import * as cls from '../../lib/formClasses'
import { formatDate, todayIso } from '../../lib/date'
import { confirmDialog } from '../../lib/confirm'
import { useEmployeeStore } from '../../stores/employees'
import { useEntityStore } from '../../stores/entities'
import { usePositionStore } from '../../stores/positions'
import { useAuthStore } from '../../stores/auth'
import { useUserStore } from '../../stores/users'
import { usePermissionStore } from '../../stores/permissions'
import { useEmployeeCategoryStore } from '../../stores/employeeCategories'
import { useTimeSiteStore } from '../../stores/timeSites'
import type { Employee, ContractType, EmployeeStatus, Gender, MaritalStatus, IdDocumentType } from '../../types'

// Case "Cadre" proposee seulement si le module Temps de travail est actif.
const timeModuleEnabled = computed(() => TIME_MODULE_ENABLED)

const props = defineProps<{ employees: Employee[]; employeeId: string }>()
const emit = defineEmits<{ close: [] }>()

const store = useEmployeeStore()
const entityStore = useEntityStore()
const positionStore = usePositionStore()
const auth = useAuthStore()
const userStore = useUserStore()
const permissionStore = usePermissionStore()
const categoryStore = useEmployeeCategoryStore()
positionStore.fetchAll().catch(() => {})
permissionStore.fetchAll().catch(() => {})
categoryStore.fetchAll().catch(() => {})
const siteStore = useTimeSiteStore()
if (TIME_MODULE_ENABLED) siteStore.fetchAll().catch(() => {})
const siteName = (id: string | undefined) => siteStore.sites.find(s => s.id === id)?.name ?? 'Aucun'
// Liste complete (pas le prop `employees`, potentiellement filtre par la
// recherche/le scope actif de la liste) — necessaire au selecteur de
// validateur direct ci-dessous, voir aussi hasAccount.
store.fetchAll().catch(() => {})

const STATUS_LABELS: Record<string, string> = { active: 'Actif', trial: 'Période d\'essai', onleave: 'En congé', inactive: 'Désactivé' }
const GENDER_LABELS: Record<Gender, string> = { M: 'Homme', F: 'Femme' }
const MARITAL_LABELS: Record<MaritalStatus, string> = { Single: 'Célibataire', Married: 'Marié(e)', Divorced: 'Divorcé(e)', Widowed: 'Veuf / Veuve' }
const ID_TYPE_LABELS: Record<IdDocumentType, string> = { NationalId: "Carte d'identité nationale", Passport: 'Passeport', ResidencePermit: 'Carte de séjour' }
function categoryName(id?: string): string {
  if (!id) return '-'
  return categoryStore.categories.find(c => c.id === id)?.name ?? '-'
}

const entityColumns = [{ key: 'code', label: 'Code', width: '90px' }, { key: 'name', label: 'Nom' }]
// Une entité désactivée reste visible (grisée, non sélectionnable) plutôt
// que de disparaître — voir même pattern dans EntityCard.vue.
function fetchEntities({ searchQuery }: LookupFetchParams) {
  let items = entityStore.entities.filter(e => e.status === 'Active' || e.status === 'Inactive')
  if (searchQuery) {
    const q = searchQuery.toLowerCase()
    items = items.filter(e => e.name.toLowerCase().includes(q) || e.code.toLowerCase().includes(q))
  }
  return { items, total: items.length }
}
function isEntityDisabled(item: { status?: string }) { return item.status === 'Inactive' }

const positionColumns = [
  { key: 'code', label: 'Code', width: '90px' },
  { key: 'title', label: 'Poste' },
  { key: 'remaining', label: 'Places dispo.', width: '100px' },
]
function fetchPositions({ searchQuery }: LookupFetchParams) {
  // Un poste dont tous les sieges sont occupes ne doit plus etre propose —
  // sauf celui deja affecte a cet employe (sinon on ne pourrait plus
  // voir/reselectionner le sien) (voir Position.Capacity / decision du 30/07,
  // meme regle que EmployeeCreate.vue).
  let items = positionStore.positions.filter(p => p.occupiedCount < p.capacity || p.id === form.value.positionId)
  if (searchQuery) {
    const q = searchQuery.toLowerCase()
    items = items.filter(p => p.title.toLowerCase().includes(q) || p.code.toLowerCase().includes(q))
  }
  const withRemaining = items.map(p => ({ ...p, remaining: `${p.capacity - p.occupiedCount}/${p.capacity}` }))
  return { items: withRemaining, total: withRemaining.length }
}

const currentId = ref(props.employeeId)
watch(() => props.employeeId, (v) => { currentId.value = v; isEditMode.value = false })

const current = computed<Employee | null>(() => props.employees.find(e => e.id === currentId.value) ?? null)
const currentIndex = computed(() => props.employees.findIndex(e => e.id === currentId.value))
const hasPrev = computed(() => currentIndex.value > 0)
const hasNext = computed(() => currentIndex.value >= 0 && currentIndex.value < props.employees.length - 1)
const sidebarItems = computed(() => props.employees.map(e => ({ no: e.code, label: e.name })))
const currentNo = computed(() => current.value?.code ?? null)

function goPrev() { if (hasPrev.value) { currentId.value = props.employees[currentIndex.value - 1]!.id; isEditMode.value = false } }
function goNext() { if (hasNext.value) { currentId.value = props.employees[currentIndex.value + 1]!.id; isEditMode.value = false } }
function selectSidebar(no: string) {
  const e = props.employees.find(x => x.code === no)
  if (e) { currentId.value = e.id; isEditMode.value = false }
}

/* ── Édition ────────────────────────────────────────────────── */
const isEditMode = ref(false)
const entityCode = ref('')
const positionCode = ref('')
const saveError = ref('')
const form = ref({
  firstName: '', lastName: '', email: '', phone: '',
  positionId: '' as string | null, positionTitle: '',
  entityId: '' as string | null, entityName: '',
  employeeCategoryId: '' as string, contractType: 'CDI' as ContractType,
  hireDate: '', status: 'active' as EmployeeStatus, isExpatriate: false, isCadre: false, timeSiteId: '',
  leaveRegime: '' as '' | 'Calendar' | 'Working',
  gender: 'M' as Gender, birthDate: '', birthPlace: '',
  maritalStatus: 'Single' as MaritalStatus, idType: 'NationalId' as IdDocumentType, idNumber: '',
  directValidatorId: '' as string,
})

// Le mode de validation des congés (pool vs validateur direct) est un choix
// d'ENTITÉ, pas d'employé (retour du 09/09, voir ApprovalPoolConfig.vue) —
// cette rubrique ne s'affiche donc que si l'entité de l'employé (celle
// choisie dans le formulaire en cours d'édition, pas seulement celle déjà
// enregistrée — voir onEntitySelect) est en mode validateur direct ; sinon
// elle est masquée, le pool de l'entité s'applique automatiquement.
const relevantEntityId = computed(() => (isEditMode.value ? form.value.entityId : current.value?.entityId) ?? null)
const relevantEntityLeaveMode = computed(() => relevantEntityId.value ? entityStore.getEntityById(relevantEntityId.value)?.leaveApprovalMode : undefined)
const showDirectValidatorSection = computed(() => relevantEntityLeaveMode.value === 'DirectValidator')

// Chaine de validation des conges de la fiche (N+1 a N+4) : chargee a l'ouverture,
// seule source de verite en edition. directValidatorId du formulaire en suit le N+1.
const validatorChain = ref<string[]>([])
async function loadValidatorChain() {
  const e = current.value
  if (!e) { validatorChain.value = []; return }
  try {
    validatorChain.value = await store.fetchValidatorChain(e.id)
  } catch {
    // Pas le droit de lire la chaine : on garde au moins le N+1 connu de la fiche.
    validatorChain.value = e.directValidatorId ? [e.directValidatorId] : []
  }
}
function onChainChange(ids: string[]) {
  validatorChain.value = ids
  form.value.directValidatorId = ids[0] ?? ''
}
watch(() => [current.value?.id, showDirectValidatorSection.value] as const, ([id, shown]) => {
  if (id && shown) loadValidatorChain()
  else validatorChain.value = []
}, { immediate: true })

// Un employé n'est éligible comme validateur direct que si son compte est
// actif ET porte RÉELLEMENT la permission CONGE_VALIDER (validatorPermissions,
// calculé côté backend depuis les UserPermission effectives — voir findAll()).
// Avant on regardait le gabarit de sa catégorie : un droit ajouté
// individuellement à quelqu'un dont la catégorie ne l'a pas n'apparaissait
// jamais ici, alors que le backend l'aurait accepté (retour du 10/09).
function canValidateLeave(e: { validatorPermissions?: string[] }): boolean {
  return !!e.validatorPermissions?.includes('CONGE_VALIDER')
}
// Choix du validateur direct : EmployeePicker, le même choix d'employé partout dans l'application.
// Les employés qui ne peuvent pas valider restent visibles mais grisés, avec le motif.
const validatorItems = computed(() => store.employees.map(e => ({ id: e.id, label: e.name, code: e.code, sublabel: e.entityName, status: e.status })))
function validatorBlockedReason(id: string): string {
  const e = store.getById(id)
  if (!e) return ''
  if (e.status !== 'active') return 'compte désactivé'
  if (!e.hasAccount) return "n'a pas de compte utilisateur"
  if (!canValidateLeave(e)) return 'permission de validation des congés manquante'
  return ''
}

function enterEdit() {
  if (!current.value) return
  const e = current.value
  form.value = {
    firstName: e.firstName, lastName: e.lastName, email: e.email ?? '', phone: e.phone ?? '',
    positionId: e.positionId ?? '', positionTitle: e.jobTitle,
    entityId: e.entityId, entityName: e.entityName ?? '', employeeCategoryId: e.employeeCategoryId ?? '', contractType: e.contractType,
    hireDate: e.hireDate, status: e.status, isExpatriate: e.isExpatriate, isCadre: e.isCadre ?? false, timeSiteId: e.timeSiteId ?? '',
    leaveRegime: e.leaveRegime ?? '',
    gender: e.gender, birthDate: e.birthDate, birthPlace: e.birthPlace ?? '',
    maritalStatus: e.maritalStatus, idType: e.idType, idNumber: e.idNumber ?? '',
    directValidatorId: e.directValidatorId ?? '',
  }
  const ent = e.entityId ? entityStore.getEntityById(e.entityId) : undefined
  entityCode.value = ent?.code ?? ''
  positionCode.value = ''
  saveError.value = ''
  isEditMode.value = true
}
function cancelEdit() { isEditMode.value = false; saveError.value = ''; if (showDirectValidatorSection.value) loadValidatorChain() }
function onEntitySelect(item: Record<string, unknown>) {
  form.value.entityId = String(item.id); form.value.entityName = String(item.name); entityCode.value = String(item.code)
}
function onPositionSelect(item: Record<string, unknown>) {
  form.value.positionId = String(item.id); form.value.positionTitle = String(item.title); positionCode.value = String(item.code)
}
async function save() {
  if (!current.value) return
  // Le validateur direct n'est volontairement PAS bloquant a l'enregistrement
  // de la fiche (retour du 10/09) : on doit pouvoir modifier les autres
  // champs — permissions, contrat, statut — sans etre force d'assigner un
  // validateur au passage. L'absence de validateur est un etat connu et
  // signale (bandeau ci-dessous en lecture, texte d'aide en edition) ; le
  // vrai blocage se fait a la soumission d'une demande de conge cote backend
  // (routeToApproval), la ou le message a du sens.
  try {
    await store.updateEmployee(current.value.id, { ...form.value, leaveRegime: form.value.leaveRegime || null, jobTitle: form.value.positionTitle, positionId: form.value.positionId || undefined })
    if (showDirectValidatorSection.value) await store.saveValidatorChain(current.value.id, validatorChain.value.filter(Boolean))
    isEditMode.value = false
  } catch {
    saveError.value = store.error ?? "L'enregistrement a échoué. Veuillez réessayer."
  }
}

// Noms de la chaine de validation (mode lecture) — recherches dans la liste
// complete, pas dans props.employees qui peut etre filtre (voir plus haut).
const validatorChainNames = computed(() =>
  validatorChain.value.map(id => store.employees.find(e => e.id === id)?.name ?? store.getById(id)?.name ?? '—'))
const currentValidatorName = computed(() => (validatorChainNames.value.length > 0 ? validatorChainNames.value[0]! : null))

const pageTitle = computed(() => (current.value ? `${current.value.code} · ${current.value.name}` : ''))
const readBox = 'text-[13px] text-foreground bg-background border border-border rounded-md px-2.5 h-[38px] flex items-center'

/* ── Accès système (compte utilisateur) ────────────────────────── */
const showCreateAccount = ref(false)
// Reinitialisation du mot de passe par un administrateur (employe qui ne
// recoit pas ses emails). Jamais pour son propre compte (le serveur le refuse
// aussi) ; le compte administrateur systeme n'apparait pas dans cette liste.
const showResetPassword = ref(false)
const canResetPassword = computed(() =>
  !!current.value?.hasAccount
  && !!current.value?.userId
  && current.value.id !== auth.user?.id
  && auth.hasPermission('EMPLOYE_PERMISSION_GERER'),
)
function onAccountCreated(userId: string) {
  if (current.value) store.markHasAccount(current.value.id, userId)
  // userId passé explicitement plutôt que relu depuis current.value.userId :
  // markHasAccount() vient de muter le store, mais props.employees (donc
  // current) ne reflète la mise à jour qu'au prochain rendu du parent
  // (asynchrone) — le lire ici renverrait encore l'ancienne valeur (undefined)
  // et viderait silencieusement la liste des permissions jusqu'au prochain
  // rechargement de la fiche.
  loadUserPermissions(userId)
}

/* ── Permissions individuelles du compte — indépendantes de la
   catégorie une fois le compte créé (voir decision du 29/07). ────── */
const userPermissions = ref<{ permissionId: string; code: string; module: string; label: string }[]>([])
const loadingPermissions = ref(false)

async function loadUserPermissions(overrideUserId?: string) {
  const userId = overrideUserId ?? current.value?.userId
  if (!userId) { userPermissions.value = []; return }
  loadingPermissions.value = true
  try {
    const data = await userStore.fetchUserPermissions(userId)
    userPermissions.value = data.individualGrants
  } catch {
    userPermissions.value = []
  } finally {
    loadingPermissions.value = false
  }
}
watch(() => current.value?.id, () => { loadUserPermissions() }, { immediate: true })

const permissionsByModule = computed(() => {
  const groups = new Map<string, typeof permissionStore.permissions>()
  for (const p of permissionStore.permissions) {
    if (!groups.has(p.module)) groups.set(p.module, [])
    groups.get(p.module)!.push(p)
  }
  return [...groups.entries()].map(([module, items]) => ({ module, items }))
})

function hasUserPermission(permissionId: string): boolean {
  return userPermissions.value.some(p => p.permissionId === permissionId)
}

async function toggleUserPermission(permissionId: string, checked: boolean) {
  if (!current.value?.userId) return
  try {
    const data = checked
      ? await userStore.grantUserPermission(current.value.userId, permissionId)
      : await userStore.revokeUserPermission(current.value.userId, permissionId)
    userPermissions.value = data.individualGrants
    // Recale validatorPermissions dans le store employé pour que le sélecteur
    // de validateur direct reflète le changement immédiatement, sans recharger
    // la page (retour du 10/09).
    if (current.value) store.applyEffectivePermissions(current.value.id, data.permissions)
  } catch {
    // userStore.error porte le message pour l'UI (toast)
  }
}

/* ── Désactivation ──────────────────────────────────────────────── */
// Personne ne peut désactiver/supprimer son propre compte — sinon on se
// coupe soi-même l'accès sans possibilité de revenir en arrière depuis
// l'app (le backend refuse déjà la requête, ceci évite juste l'aller-retour
// pour rien). Voir mêmes gardes côté employee.service.ts (remove/update/
// softDelete).
const isSelf = computed(() => !!current.value && current.value.id === auth.user?.id)
const deactivating = ref(false)
async function deactivate() {
  if (!current.value) return
  if (!(await confirmDialog(`Désactiver ${current.value.name} ? L'employé ne sera plus actif mais reste consultable.`))) return
  deactivating.value = true
  try {
    await store.deactivateEmployee(current.value.id)
  } catch {
    // store.error porte le message pour l'UI (toast)
  } finally {
    deactivating.value = false
  }
}

/* ── Réactivation ───────────────────────────────────────────────── */
const reactivating = ref(false)
async function reactivate() {
  if (!current.value) return
  reactivating.value = true
  try {
    await store.reactivateEmployee(current.value.id)
  } catch {
    // store.error porte le message pour l'UI (toast)
  } finally {
    reactivating.value = false
  }
}

/* ── Suppression définitive (Lot I) ──────────────────────────────── */
const deleting = ref(false)
async function deletePermanently() {
  if (!current.value) return
  if (!(await confirmDialog(
    `Supprimer définitivement ${current.value.name} ? Cet employé disparaîtra de toute l'application. Cette action est irréversible.`,
    { danger: true },
  ))) return
  deleting.value = true
  try {
    await store.deleteEmployeePermanently(current.value.id)
    emit('close')
  } catch {
    // store.error porte le message pour l'UI (toast)
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <CardModalShell
    v-if="current"
    :page-title="pageTitle"
    :page-number="current.code"
    banner-label="Fiche employé"
    :is-edit-mode="isEditMode"
    :show-edit="auth.hasPermission('EMPLOYE_MODIFIER')"
    :show-title-new-button="false"
    :sidebar-items="sidebarItems"
    :current-no="currentNo"
    :has-prev="hasPrev"
    :has-next="hasNext"
    :has-unsaved-changes="isEditMode"
    :save-error="saveError"
    @close="emit('close')"
    @enter-edit="enterEdit"
    @cancel-edit="cancelEdit"
    @save="save"
    @go-prev="goPrev"
    @go-next="goNext"
    @select-sidebar="selectSidebar"
    @clear-save-error="saveError = ''"
  >
    <template #title-badges>
      <StatusPill :status="current.status" />
    </template>

    <template #form>
      <div class="px-6 py-5 max-w-4xl">
        <!-- Identité -->
        <FormSection title="Identité" :recaps="[current.name, current.jobTitle]">
        <div class="grid grid-cols-2 gap-x-6 gap-y-4 max-sm:grid-cols-1">
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Prénom</label>
            <input v-if="isEditMode" v-model="form.firstName" :class="cls.fieldInput" />
            <div v-else :class="readBox"><UserAvatar :name="current.name" size="sm" class="mr-2" />{{ current.firstName }}</div>
          </div>
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Nom</label>
            <input v-if="isEditMode" v-model="form.lastName" :class="cls.fieldInput" />
            <div v-else :class="readBox">{{ current.lastName }}</div>
          </div>
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Poste</label>
            <TableLookupField
              v-if="isEditMode"
              :code="positionCode" :name="form.positionTitle"
              value-key="code" name-key="title"
              :columns="positionColumns" :fetch-fn="fetchPositions"
              modal-title="Sélectionner un poste" placeholder="Code poste"
              @update:code="positionCode = $event" @update:name="form.positionTitle = $event" @select="onPositionSelect"
            />
            <div v-else :class="readBox">{{ current.jobTitle || '-' }}</div>
          </div>
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Email</label>
            <input v-if="isEditMode" type="email" v-model="form.email" :class="cls.fieldInput" />
            <div v-else :class="readBox">{{ current.email || '-' }}</div>
            <p v-if="isEditMode && current.hasAccount" class="text-[11px] text-muted-foreground mt-1">Cet employé a un compte de connexion : modifier cet email modifie aussi son identifiant de connexion et l'adresse qui reçoit ses mails.</p>
          </div>
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Téléphone</label>
            <input v-if="isEditMode" type="tel" v-model="form.phone" :class="cls.fieldInput" />
            <div v-else :class="readBox">{{ current.phone || '-' }}</div>
          </div>
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Genre</label>
            <select v-if="isEditMode" v-model="form.gender" :class="cls.fieldSelect">
              <option v-for="(l, v) in GENDER_LABELS" :key="v" :value="v">{{ l }}</option>
            </select>
            <div v-else :class="readBox">{{ GENDER_LABELS[current.gender] }}</div>
          </div>
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Date de naissance</label>
            <input v-if="isEditMode" type="date" v-model="form.birthDate" :max="todayIso()" :class="cls.fieldInput" />
            <div v-else :class="readBox">{{ formatDate(current.birthDate) }}</div>
          </div>
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Lieu de naissance</label>
            <input v-if="isEditMode" v-model="form.birthPlace" :class="cls.fieldInput" />
            <div v-else :class="readBox">{{ current.birthPlace || '-' }}</div>
          </div>
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Situation familiale</label>
            <select v-if="isEditMode" v-model="form.maritalStatus" :class="cls.fieldSelect">
              <option v-for="(l, v) in MARITAL_LABELS" :key="v" :value="v">{{ l }}</option>
            </select>
            <div v-else :class="readBox">{{ MARITAL_LABELS[current.maritalStatus] }}</div>
          </div>
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Type de pièce d'identité</label>
            <select v-if="isEditMode" v-model="form.idType" :class="cls.fieldSelect">
              <option v-for="(l, v) in ID_TYPE_LABELS" :key="v" :value="v">{{ l }}</option>
            </select>
            <div v-else :class="readBox">{{ ID_TYPE_LABELS[current.idType] }}</div>
          </div>
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Numéro de pièce</label>
            <input v-if="isEditMode" v-model="form.idNumber" :class="cls.fieldInput" />
            <div v-else :class="readBox">{{ current.idNumber || '-' }}</div>
          </div>
        </div>
        </FormSection>

        <!-- Affectation -->
        <FormSection title="Affectation" :recaps="[current.entityName, categoryName(current.employeeCategoryId)]">
        <div class="grid grid-cols-2 gap-x-6 gap-y-4 max-sm:grid-cols-1">
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Entité</label>
            <TableLookupField
              v-if="isEditMode"
              :code="entityCode" :name="form.entityName"
              value-key="code" name-key="name"
              :columns="entityColumns" :fetch-fn="fetchEntities"
              :is-item-disabled="isEntityDisabled" :item-disabled-reason="() => 'entité désactivée'"
              modal-title="Sélectionner une entité" placeholder="Code entité"
              @update:code="entityCode = $event" @update:name="form.entityName = $event" @select="onEntitySelect"
            />
            <div v-else :class="readBox">{{ current.entityName || '-' }}</div>
          </div>
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Catégorie</label>
            <select v-if="isEditMode" v-model="form.employeeCategoryId" :class="cls.fieldSelect">
              <option value="">-- Aucune --</option>
              <option v-for="c in categoryStore.categories" :key="c.id" :value="c.id">{{ c.name }}</option>
            </select>
            <div v-else :class="readBox">{{ categoryName(current.employeeCategoryId) }}</div>
          </div>
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Type de contrat</label>
            <select v-if="isEditMode" v-model="form.contractType" :class="cls.fieldSelect">
              <option value="CDI">CDI</option><option value="CDD">CDD</option><option value="Stage">Stage</option><option value="Freelance">Freelance</option><option value="Apprenti">Apprenti</option><option value="Alternant">Alternant</option>
            </select>
            <div v-else :class="readBox">{{ current.contractType }}</div>
          </div>
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Date d'embauche</label>
            <input v-if="isEditMode" type="date" v-model="form.hireDate" :max="todayIso()" :class="cls.fieldInput" />
            <div v-else :class="readBox">{{ formatDate(current.hireDate) }}</div>
          </div>
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Régime de congés</label>
            <label v-if="isEditMode" class="flex items-center gap-2 h-[34px] text-[13px] text-foreground cursor-pointer">
              <input type="checkbox" v-model="form.isExpatriate" class="accent-primary" /> Employé expatrié
            </label>
            <div v-else :class="readBox">{{ current.isExpatriate ? 'Expatrié' : 'Local' }}</div>
          </div>
          <div v-if="timeModuleEnabled" :class="cls.field">
            <label :class="cls.fieldLabel">Catégorie de paie</label>
            <label v-if="isEditMode" class="flex items-center gap-2 h-[34px] text-[13px] text-foreground cursor-pointer">
              <input type="checkbox" v-model="form.isCadre" class="accent-primary" /> Cadre (exclu du calcul des heures supplémentaires et de l'export paie)
            </label>
            <div v-else :class="readBox">{{ current.isCadre ? 'Cadre' : 'Non cadre' }}</div>
          </div>
          <div v-if="timeModuleEnabled" :class="cls.field">
            <label :class="cls.fieldLabel">Site de travail</label>
            <select v-if="isEditMode" v-model="form.timeSiteId" :class="cls.fieldSelect">
              <option value="">Aucun</option>
              <option v-for="s in siteStore.sites" :key="s.id" :value="s.id">{{ s.name }} ({{ s.deductionMinutes }} min)</option>
            </select>
            <div v-else :class="readBox">{{ siteName(current.timeSiteId) }}</div>
          </div>
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Régime de congé annuel</label>
            <select v-if="isEditMode" v-model="form.leaveRegime" :class="cls.fieldSelect">
              <option value="">Non renseigné</option>
              <option value="Calendar">Calendaire</option>
              <option value="Working">Ouvrables</option>
            </select>
            <div v-else :class="readBox">{{ current.leaveRegime === 'Calendar' ? 'Calendaire' : current.leaveRegime === 'Working' ? 'Ouvrables' : 'Non renseigné' }}</div>
          </div>
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Statut</label>
            <select v-if="isEditMode" v-model="form.status" :class="cls.fieldSelect">
              <option v-for="(l, v) in STATUS_LABELS" :key="v" :value="v">{{ l }}</option>
            </select>
            <div v-else :class="readBox"><StatusPill :status="current.status" /></div>
          </div>
        </div>
        </FormSection>

        <!-- Validation des congés — n'existe que si l'entité de l'employé
             est en mode "validateur direct" (voir ApprovalPoolConfig.vue) ;
             sinon le pool de l'entité s'applique automatiquement, rien à
             configurer ici (retour du 09/09 : les deux mécanismes ne
             s'affichent jamais en même temps). -->
        <FormSection v-if="showDirectValidatorSection" title="Validation des congés" :recaps="[validatorChainNames.length > 0 ? validatorChainNames.join(' → ') : 'Non assigné']">
          <p class="text-[11px] text-muted-foreground -mt-1 mb-2">
            Cette entité utilise une chaîne de validateurs par employé, jusqu'à quatre niveaux : la demande passe de l'un au suivant. Sans validateur assigné ici, les demandes de congé de {{ current.name }} seront bloquées à la soumission.
          </p>
          <ValidatorChainEditor
            v-if="isEditMode"
            :model-value="validatorChain"
            :employees="validatorItems"
            :disabled-reason-of="validatorBlockedReason"
            :self-id="current.id"
            @update:model-value="onChainChange"
          />
          <div v-else-if="validatorChainNames.length > 0" class="flex flex-col gap-1.5">
            <div v-for="(name, i) in validatorChainNames" :key="i" :class="readBox">
              <UserRoundCog class="w-3.5 h-3.5 mr-2 text-muted-foreground shrink-0" />
              Validateur N+{{ i + 1 }} : {{ name }}
            </div>
          </div>
          <div v-else :class="readBox">
            <UserRoundCog class="w-3.5 h-3.5 mr-2 text-muted-foreground shrink-0" />
            Aucun validateur assigné : demandes bloquées
          </div>
        </FormSection>

        <!-- Accès système -->
        <FormSection title="Accès système">
        <div class="flex items-center justify-between gap-3 bg-background border border-border rounded-lg px-4 py-3">
          <div class="flex items-center gap-2.5">
            <ShieldCheck v-if="current.hasAccount && current.status !== 'inactive'" class="w-4 h-4 text-success shrink-0" />
            <UserX v-else-if="current.hasAccount" class="w-4 h-4 text-danger shrink-0" />
            <KeyRound v-else class="w-4 h-4 text-muted-foreground shrink-0" />
            <div>
              <div class="text-[13px] font-medium text-foreground">
                {{ !current.hasAccount ? 'Aucun compte' : current.status === 'inactive' ? 'Compte bloqué' : 'Compte actif' }}
              </div>
              <div class="text-[11px] text-muted-foreground">
                {{
                  !current.hasAccount
                    ? 'Cet employé n\'a pas encore accès à l\'application'
                    : current.status === 'inactive'
                      ? 'Employé désactivé : il ne peut plus se connecter à l\'application'
                      : 'Cet employé peut se connecter à l\'application'
                }}
              </div>
            </div>
          </div>
          <button v-if="!current.hasAccount && auth.hasPermission('EMPLOYE_COMPTE_CREER')" :class="[cls.btnOutline, '!px-3 !py-1.5 !text-xs shrink-0']" @click="showCreateAccount = true">
            Créer un compte utilisateur
          </button>
          <button v-if="canResetPassword" :class="[cls.btnOutline, '!px-3 !py-1.5 !text-xs shrink-0']" @click="showResetPassword = true">
            <KeyRound class="w-3.5 h-3.5" /> Réinitialiser le mot de passe
          </button>
        </div>
        </FormSection>

        <!-- Permissions individuelles du compte -->
        <FormSection v-if="current.hasAccount && auth.hasPermission('EMPLOYE_PERMISSION_GERER')" title="Permissions individuelles">
          <p class="text-[11px] text-muted-foreground -mt-1 mb-2">
            Ajoutées/retirées indépendamment de la catégorie de l'employé. Un changement ici n'affecte que ce compte.
          </p>
          <div v-if="loadingPermissions" class="text-[13px] text-muted-foreground italic px-1 py-2">Chargement…</div>
          <div v-else class="flex flex-col gap-3 max-h-[280px] overflow-auto pr-1">
            <div v-for="mod in permissionsByModule" :key="mod.module">
              <div class="text-[11px] font-bold text-muted-foreground uppercase tracking-[0.05em] mb-1">{{ mod.module }}</div>
              <div class="flex flex-col gap-0.5">
                <label
                  v-for="p in mod.items"
                  :key="p.id"
                  class="flex items-center gap-2.5 px-2 py-1 rounded-md hover:bg-background cursor-pointer"
                >
                  <input
                    type="checkbox"
                    class="accent-primary"
                    :checked="hasUserPermission(p.id)"
                    @change="toggleUserPermission(p.id, ($event.target as HTMLInputElement).checked)"
                  />
                  <span class="text-[13px] text-foreground">{{ p.label }}</span>
                </label>
              </div>
            </div>
          </div>
        </FormSection>

        <!-- Désactivation / Réactivation / Suppression -->
        <div v-if="isSelf" class="text-[11px] text-muted-foreground text-right mt-1">
          Vous ne pouvez pas désactiver ou supprimer votre propre compte.
        </div>
        <div v-else class="flex justify-end gap-2 mt-1">
          <button
            v-if="current.status !== 'inactive' && auth.hasPermission('EMPLOYE_DESACTIVER')"
            :class="[cls.btnOutline, '!text-danger !border-danger/30 hover:!bg-danger-bg']"
            :disabled="deactivating"
            @click="deactivate"
          >
            <UserX class="w-3.5 h-3.5" /> {{ deactivating ? 'Désactivation…' : 'Désactiver cet employé' }}
          </button>
          <button
            v-if="current.status === 'inactive' && auth.hasPermission('EMPLOYE_DESACTIVER')"
            :class="[cls.btnOutline, '!text-success !border-success/30 hover:!bg-success-bg']"
            :disabled="reactivating"
            @click="reactivate"
          >
            <RotateCcw class="w-3.5 h-3.5" /> {{ reactivating ? 'Réactivation…' : 'Réactiver cet employé' }}
          </button>
          <button
            v-if="auth.hasPermission('EMPLOYE_SUPPRIMER')"
            :class="cls.btnDestructive"
            :disabled="deleting"
            @click="deletePermanently"
          >
            <Trash2 class="w-3.5 h-3.5" /> {{ deleting ? 'Suppression…' : 'Supprimer définitivement' }}
          </button>
        </div>
      </div>
    </template>
  </CardModalShell>

  <CreateUserAccountDialog
    v-if="showCreateAccount && current"
    :employee-id="current.id"
    :employee-name="current.name"
    :employee-email="current.email"
    @close="showCreateAccount = false"
    @created="onAccountCreated"
  />

  <ResetPasswordDialog
    v-if="showResetPassword && current && current.userId"
    :user-id="current.userId"
    :employee-name="current.name"
    :employee-email="current.email"
    @close="showResetPassword = false"
  />
</template>
