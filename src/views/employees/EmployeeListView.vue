<template>
  <ListPageLayout
    :title="t('employee.title')"
    :subtitle="t('employee.sub_title', { count: store.pageMeta?.total ?? 0 })"
    :loading="store.pageLoading"
    :columns="columns"
    :items="pageItems"
    :total="totalCount"
    :total-text="`${totalCount} employé(s)`"
    :search-placeholder="t('topbar.search_placeholder')"
    :page-size-options="[15, 25, 50]"
    scope-label="Employés :"
    :scope-options="scopeOptions"
    v-model:scope="activeScope"
    v-model:search-query="searchQuery"
    v-model:sort-key="sortKey"
    v-model:sort-dir="sortDir"
    v-model:page="page"
    v-model:page-size="pageSize"
    @reset-filters="resetFilters"
    @open-card="openCard"
  >
    <template #header-actions>
      <div class="flex items-center gap-2">
        <button :class="L.btnOutline" @click="openExport">
          <FileDown class="w-4 h-4" /> Exporter
        </button>
        <button v-if="auth.hasPermission('EMPLOYE_MODIFIER')" :class="L.btnOutline" @click="showValidatorImport = true">
          <UserRoundCog class="w-4 h-4" /> Assigner des validateurs
        </button>
        <template v-if="auth.hasPermission('EMPLOYE_CREER')">
          <button :class="L.btnOutline" @click="showImport = true">
            <Upload class="w-4 h-4" /> Importer
          </button>
          <button :class="L.btnPrimary" @click="showCreate = true">
            <UserPlus class="w-4 h-4" /> {{ t('employee.new') }}
          </button>
        </template>
      </div>
    </template>

    <!-- KPIs -->
    <template #above-table>
      <div class="grid grid-cols-4 gap-2.5 mb-3.5 max-md:grid-cols-2">
        <div :class="kpiItem"><div :class="kpiIcon" class="bg-success-bg"><Users class="w-[18px] h-[18px] text-success" /></div><div><div :class="kpiVal">{{ store.pageMeta?.total ?? 0 }}</div><div :class="kpiLbl">{{ t('employee.kpi_total') }}</div></div></div>
        <div :class="kpiItem"><div :class="kpiIcon" class="bg-success-bg"><UserCheck class="w-[18px] h-[18px] text-success" /></div><div><div :class="kpiVal">{{ store.pageMeta?.active ?? 0 }}</div><div :class="kpiLbl">{{ t('employee.kpi_active') }}</div></div></div>
        <div :class="kpiItem"><div :class="kpiIcon" class="bg-tint"><Clock class="w-[18px] h-[18px] text-primary" /></div><div><div :class="kpiVal">{{ store.pageMeta?.trial ?? 0 }}</div><div :class="kpiLbl">{{ t('employee.kpi_trial') }}</div></div></div>
        <div :class="kpiItem"><div :class="kpiIcon" class="bg-warning-bg"><ShieldCheck class="w-[18px] h-[18px] text-warning" /></div><div><div :class="kpiVal">{{ store.pageMeta?.validators ?? 0 }}</div><div :class="kpiLbl">{{ t('employee.kpi_managers') }}</div></div></div>
      </div>
    </template>

    <!-- Actions contextuelles (ligne sélectionnée) -->
    <template #row-actions="{ item }">
      <button :class="quickBtn" @click="openCard(item)">Ouvrir la fiche</button>
    </template>

    <!-- Filtres -->
    <template #filters>
      <div :class="L.fpField">
        <label :class="L.fpFieldLabel">{{ t('employee.filter_entity') }}</label>
        <select v-model="fEntity" :class="L.fpSelect">
          <option value="">{{ t('employee.filter_entity') }}</option>
          <option v-for="e in entityStore.approvedEntities" :key="e.id" :value="e.id">{{ e.code }} · {{ e.name }}</option>
        </select>
      </div>
      <div :class="L.fpField">
        <label :class="L.fpFieldLabel">Catégorie</label>
        <select v-model="fCategory" :class="L.fpSelect">
          <option value="">Catégorie</option>
          <option v-for="c in categoryStore.categories" :key="c.id" :value="c.id">{{ c.name }}</option>
        </select>
      </div>
      <div :class="L.fpField">
        <label :class="L.fpFieldLabel">{{ t('employee.filter_contract') }}</label>
        <select v-model="fContract" :class="L.fpSelect">
          <option value="">{{ t('employee.filter_contract') }}</option>
          <option value="CDI">CDI</option><option value="CDD">CDD</option><option value="Stage">Stage</option><option value="Freelance">Freelance</option><option value="Apprenti">Apprenti</option><option value="Alternant">Alternant</option>
        </select>
      </div>
      <button class="mt-auto py-[7px] bg-transparent border-0 text-xs text-muted-foreground cursor-pointer text-left hover:text-primary" @click="resetFilters">{{ t('employee.filter_reset') }}</button>
    </template>

    <!-- Cellules -->
    <template #cell-employee="{ item }">
      <div class="flex items-center gap-2.5">
        <div class="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0" :style="{ background: item.avatarBg, color: item.avatarText }">{{ item.initials }}</div>
        <div class="min-w-0">
          <div class="font-medium text-[13px] truncate">{{ item.name }}</div>
          <div class="text-[11px] text-muted-foreground truncate">{{ item.jobTitle }}</div>
        </div>
      </div>
    </template>
    <template #cell-code="{ item }"><span class="font-mono text-xs font-semibold text-primary">{{ item.code }}</span></template>
    <template #cell-jobTitle="{ item }"><span class="text-foreground text-xs truncate">{{ item.jobTitle || '-' }}</span></template>
    <template #cell-entityName="{ item }"><span class="text-muted-foreground text-xs truncate">{{ item.entityName || '-' }}</span></template>
    <template #cell-category="{ item }"><span class="text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap bg-tint text-primary">{{ categoryName(item.employeeCategoryId) }}</span></template>
    <template #cell-contractType="{ item }"><span class="text-muted-foreground text-xs">{{ item.contractType }}</span></template>
    <template #cell-hireDate="{ item }"><span class="text-muted-foreground text-xs">{{ formatDate(item.hireDate) }}</span></template>
    <template #cell-status="{ item }"><StatusPill :status="item.status" /></template>

    <!-- Aperçu rapide -->
    <template #details-panel="{ item }">
      <div class="flex flex-col gap-3.5">
        <div class="flex items-center gap-2.5">
          <div class="w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0" :style="{ background: item.avatarBg, color: item.avatarText }">{{ item.initials }}</div>
          <div class="min-w-0">
            <div class="text-sm font-semibold text-foreground truncate">{{ item.name }}</div>
            <div class="text-[11px] text-muted-foreground">{{ item.jobTitle }}</div>
          </div>
        </div>
        <div><StatusPill :status="item.status" /></div>
        <div class="grid grid-cols-2 gap-2 text-[12px]">
          <div><div class="text-muted-foreground text-[11px]">Matricule</div>{{ item.code }}</div>
          <div><div class="text-muted-foreground text-[11px]">Catégorie</div>{{ categoryName(item.employeeCategoryId) }}</div>
          <div><div class="text-muted-foreground text-[11px]">Entité</div>{{ item.entityName || '-' }}</div>
          <div><div class="text-muted-foreground text-[11px]">Contrat</div>{{ item.contractType }}</div>
          <div><div class="text-muted-foreground text-[11px]">Embauche</div>{{ formatDate(item.hireDate) }}</div>
        </div>
        <div v-if="item.email" class="text-[12px]"><div class="text-muted-foreground text-[11px]">Email</div>{{ item.email }}</div>
        <button :class="L.btnPrimary" class="w-full justify-center" @click="openCard(item)">Ouvrir la fiche</button>
      </div>
    </template>

    <template #empty>
      <Users class="w-8 h-8" />
      <p class="text-[13px]">{{ t('employee.empty') }}</p>
    </template>

    <EmployeeCard v-if="openCardId !== null" :employees="store.pageItems" :employee-id="openCardId" @close="openCardId = null" />
    <EmployeeCreate v-if="showCreate" @close="showCreate = false" />
    <ImportWizardModal v-if="showImport" :open="showImport" :config="employeeImportConfig" @close="showImport = false" @imported="store.refreshPage()" />
    <!-- Export configurable : colonnes, ordre, titres, valeur fixe, format, modeles
         (meme outil que l'export des soldes de conges). -->
    <ExportConfigModal
      v-if="showExport"
      :open="showExport"
      title="Employés"
      scope="employees"
      file-base-name="employes"
      :sources="exportSources"
      :rows="exportRows"
      :default-columns="exportDefaultColumns"
      @close="showExport = false"
    >
      <template #filters>
        <div :class="fcls.field">
          <label :class="fcls.fieldLabel">Entité</label>
          <select v-model="exportEntity" :class="fcls.fieldSelect">
            <option value="">Toutes les entités</option>
            <option v-for="e in entityStore.approvedEntities" :key="e.id" :value="e.id">{{ e.code }} · {{ e.name }}</option>
          </select>
        </div>
        <div :class="fcls.field">
          <label :class="fcls.fieldLabel">Statut</label>
          <select v-model="exportStatus" :class="fcls.fieldSelect">
            <option v-for="o in scopeOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </div>
      </template>
    </ExportConfigModal>
    <ImportWizardModal v-if="showValidatorImport" :open="showValidatorImport" :config="directValidatorImportConfig" @close="showValidatorImport = false" @imported="store.refreshPage()" />
  </ListPageLayout>
</template>

<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { UserPlus, Upload, Users, UserCheck, Clock, ShieldCheck, UserRoundCog, FileDown } from 'lucide-vue-next'
import { StatusPill, ListPageLayout } from '../../components'
import type { ListColumn } from '../../components/shared/ListPageLayout.vue'
import EmployeeCard from '../../components/employees/EmployeeCard.vue'
import EmployeeCreate from '../../components/employees/EmployeeCreate.vue'
import ImportWizardModal from '../../components/shared/import/ImportWizardModal.vue'
import ExportConfigModal from '../../components/shared/export/ExportConfigModal.vue'
import type { ExportSource, ExportColumnConfig } from '../../lib/exportFile'
import { buildEmployeeImportConfig } from '../../components/shared/import/configs/employeeImportConfig'
import { buildDirectValidatorImportConfig } from '../../components/shared/import/configs/directValidatorImportConfig'
import * as L from '../../lib/listClasses'
import * as fcls from '../../lib/formClasses'
import { formatDate } from '../../lib/date'
import { useDeepLinkOpen } from '../../composables/useDeepLinkOpen'
import { useEmployeeStore } from '../../stores/employees'
import { useEntityStore } from '../../stores/entities'
import { useAuthStore } from '../../stores/auth'
import { useEmployeeCategoryStore } from '../../stores/employeeCategories'
import { usePositionStore } from '../../stores/positions'
import type { Employee } from '../../types'
import type { EmployeePageParams } from '../../stores/employees'

const { t } = useI18n()
const store = useEmployeeStore()
const entityStore = useEntityStore()
const auth = useAuthStore()
const categoryStore = useEmployeeCategoryStore()
categoryStore.fetchAll().catch(() => {})
// Chargé ici (pas seulement depuis Classification > Poste) — sinon le menu
// "Poste" de l'assistant d'import reste vide tant que l'utilisateur n'a pas
// déjà visité cet écran dans la session.
const positionStore = usePositionStore()
const openCardId = ref<string | null>(null)
function openCard(item: Employee) { openCardId.value = item.id }
const { applyDeepLink } = useDeepLinkOpen(openCardId)
// Les noms d'entite et de poste sont resolus a la lecture de chaque page :
// entites et postes sont donc charges AVANT la premiere page (voir `ready`).
const ready = ref(false)
;(async () => {
  await Promise.all([
    entityStore.entities.length === 0 ? entityStore.fetchAll().catch(() => {}) : Promise.resolve(),
    positionStore.positions.length === 0 ? positionStore.fetchAll().catch(() => {}) : Promise.resolve(),
  ])
  ready.value = true
})()
onBeforeUnmount(() => store.releasePage())

const quickBtn = 'px-2.5 py-[5px] rounded text-xs font-medium cursor-pointer bg-background text-muted-foreground hover:text-foreground'

const kpiItem = 'bg-card border border-border rounded-lg px-3.5 py-3 flex items-center gap-3'
const kpiIcon = 'w-9 h-9 rounded-lg flex items-center justify-center shrink-0'
const kpiVal = 'text-[22px] font-bold leading-none'
const kpiLbl = 'text-xs text-muted-foreground mt-0.5'

const showCreate = ref(false)
const showImport = ref(false)
const employeeImportConfig = computed(() => buildEmployeeImportConfig())
const showValidatorImport = ref(false)
const directValidatorImportConfig = computed(() => buildDirectValidatorImportConfig())

function categoryName(id?: string): string {
  if (!id) return '-'
  return categoryStore.categories.find(c => c.id === id)?.name ?? '-'
}

const columns = computed<ListColumn[]>(() => [
  { key: 'code', label: t('employee.col_code'), sortable: true, hideable: false, width: 110 },
  { key: 'employee', label: t('employee.col_employee'), sortable: true, width: 230 },
  { key: 'jobTitle', label: t('employee.col_job_title'), sortable: true, width: 160 },
  { key: 'entityName', label: t('employee.col_entity'), sortable: true, width: 160 },
  { key: 'category', label: 'Catégorie', width: 150 },
  { key: 'contractType', label: t('employee.col_contract'), width: 110 },
  { key: 'hireDate', label: t('employee.col_hire_date'), sortable: true, width: 130 },
  { key: 'status', label: t('employee.col_status'), width: 120 },
])

const scopeOptions = [
  { value: '', label: 'Tous' },
  { value: 'active', label: t('employee.status_active') },
  { value: 'trial', label: t('employee.status_trial') },
  { value: 'onleave', label: t('employee.status_onleave') },
  { value: 'inactive', label: t('employee.status_inactive') },
]
const activeScope = ref('')

const fEntity = ref('')
const fCategory = ref('')
const fContract = ref('')
const searchQuery = ref('')

// ── Export configurable ──────────────────────────────────────
// Meme outil que l'export des soldes : l'utilisateur choisit les colonnes, leur ordre et leur
// titre, ajoute au besoin une colonne a valeur fixe, choisit Excel ou CSV et peut enregistrer
// ses reglages comme modele. L'export porte sur TOUS les employes (liste complete chargee a la
// demande), pas seulement la page affichee.
const showExport = ref(false)
const exportEntity = ref('')
const exportStatus = ref('')

async function openExport() {
  // On part des filtres de la liste : l'export reprend ce que l'on regarde.
  exportEntity.value = fEntity.value
  exportStatus.value = activeScope.value
  await store.fetchAll({ force: true }).catch(() => {})
  showExport.value = true
}

const EXPORT_STATUS_LABELS: Record<string, string> = { active: 'Actif', trial: "Période d'essai", onleave: 'En congé', inactive: 'Désactivé' }
const EXPORT_GENDER_LABELS: Record<string, string> = { M: 'Homme', F: 'Femme' }
const EXPORT_MARITAL_LABELS: Record<string, string> = { Single: 'Célibataire', Married: 'Marié(e)', Divorced: 'Divorcé(e)', Widowed: 'Veuf / Veuve' }
const EXPORT_ID_TYPE_LABELS: Record<string, string> = { NationalId: "Carte d'identité nationale", Passport: 'Passeport', ResidencePermit: 'Carte de séjour' }
// Dates au format JJ/MM/AAAA, en texte : pas de decalage de fuseau ni de format regional d'Excel.
const exportDate = (iso?: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '')
const yesNo = (v?: boolean) => (v ? 'Oui' : 'Non')
// Regime de conge annuel propre a GRT : calendaire (32 j) ou ouvrables (26 j).
const EXPORT_LEAVE_REGIME_LABELS: Record<string, string> = { Calendar: 'Calendaire (32 j)', Working: 'Ouvrables (26 j)' }

// Le matricule est un TEXTE (un matricule "03958" ne doit pas perdre son zero initial dans Excel).
const exportSources = computed<ExportSource[]>(() => [
  { key: 'matricule', label: 'Matricule', get: (e: Employee) => e.code ?? '' },
  { key: 'name', label: 'Nom complet', get: (e: Employee) => e.name },
  { key: 'lastName', label: 'Nom', get: (e: Employee) => e.lastName },
  { key: 'firstName', label: 'Prénom', get: (e: Employee) => e.firstName },
  { key: 'email', label: 'Email', get: (e: Employee) => e.email ?? '' },
  { key: 'phone', label: 'Téléphone', get: (e: Employee) => e.phone ?? '' },
  { key: 'entityCode', label: "Code de l'entité", get: (e: Employee) => entityStore.getEntityById(e.entityId ?? '')?.code ?? '' },
  { key: 'entity', label: 'Entité', get: (e: Employee) => e.entityName ?? '' },
  { key: 'jobTitle', label: 'Poste', get: (e: Employee) => e.jobTitle ?? '' },
  { key: 'category', label: 'Catégorie', get: (e: Employee) => (categoryName(e.employeeCategoryId) === '-' ? '' : categoryName(e.employeeCategoryId)) },
  { key: 'contract', label: 'Contrat', get: (e: Employee) => e.contractType },
  { key: 'hireDate', label: "Date d'embauche", get: (e: Employee) => exportDate(e.hireDate) },
  { key: 'status', label: 'Statut', get: (e: Employee) => EXPORT_STATUS_LABELS[e.status] ?? e.status },
  { key: 'gender', label: 'Genre', get: (e: Employee) => EXPORT_GENDER_LABELS[e.gender] ?? '' },
  { key: 'birthDate', label: 'Date de naissance', get: (e: Employee) => exportDate(e.birthDate) },
  { key: 'birthPlace', label: 'Lieu de naissance', get: (e: Employee) => e.birthPlace ?? '' },
  { key: 'marital', label: 'Situation familiale', get: (e: Employee) => EXPORT_MARITAL_LABELS[e.maritalStatus] ?? '' },
  { key: 'idType', label: "Type de pièce d'identité", get: (e: Employee) => EXPORT_ID_TYPE_LABELS[e.idType] ?? '' },
  { key: 'idNumber', label: "Numéro de pièce d'identité", get: (e: Employee) => e.idNumber ?? '' },
  { key: 'expatriate', label: 'Expatrié', get: (e: Employee) => yesNo(e.isExpatriate) },
  { key: 'account', label: 'Compte utilisateur', get: (e: Employee) => yesNo(e.hasAccount) },
  { key: 'validator', label: 'Validateur direct', get: (e: Employee) => (e.directValidatorId ? store.getById(e.directValidatorId)?.name ?? '' : '') },
  { key: 'cadre', label: 'Cadre', get: (e: Employee) => yesNo(e.isCadre) },
  { key: 'leaveRegime', label: 'Régime de congés', get: (e: Employee) => EXPORT_LEAVE_REGIME_LABELS[e.leaveRegime ?? ''] ?? '' },
])

let exportColSeq = 0
const exportCol = (sourceKey: string, header: string): ExportColumnConfig => ({ uid: `seed-${exportColSeq++}`, sourceKey, header })
const exportDefaultColumns = computed<ExportColumnConfig[]>(() => [
  exportCol('matricule', 'Matricule'),
  exportCol('name', 'Nom complet'),
  exportCol('entity', 'Entité'),
  exportCol('jobTitle', 'Poste'),
  exportCol('contract', 'Contrat'),
  exportCol('hireDate', "Date d'embauche"),
  exportCol('status', 'Statut'),
])

// Tri par matricule (ordre numerique naturel) : un fichier est plus facile a controler quand il
// suit la numerotation.
const exportRows = computed(() =>
  store.employees
    .filter(e => (!exportEntity.value || e.entityId === exportEntity.value) && (!exportStatus.value || e.status === exportStatus.value))
    .sort((a, b) => (a.code ?? '').localeCompare(b.code ?? '', 'fr', { numeric: true })),
)
const sortKey = ref('')
const sortDir = ref<'asc' | 'desc'>('asc')
const page = ref(1)
const pageSize = ref(15)

function resetFilters() {
  fEntity.value = ''; fCategory.value = ''; fContract.value = ''; searchQuery.value = ''; debouncedSearch.value = ''; activeScope.value = ''; page.value = 1
}

// Recherche : on attend la fin de la frappe avant d'interroger le serveur.
const debouncedSearch = ref('')
let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(searchQuery, (v) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { debouncedSearch.value = v }, 300)
})
onBeforeUnmount(() => clearTimeout(searchTimer))

// Tout changement de filtre, de recherche, de tri ou de taille de page
// ramene a la premiere page.
watch([activeScope, fEntity, fCategory, fContract, debouncedSearch, sortKey, sortDir, pageSize], () => { page.value = 1 })

// Colonne -> cle de tri comprise par le serveur (Categorie/Contrat/Statut ne se trient pas).
const sortKeyMap: Record<string, string> = { code: 'code', employee: 'employee', jobTitle: 'jobTitle', entityName: 'entityName', hireDate: 'hireDate' }
const STATUS_TO_BACKEND: Record<string, string> = { active: 'Active', trial: 'OnTrial', onleave: 'OnLeave', inactive: 'Inactive' }
const CONTRACT_TO_BACKEND: Record<string, string> = { CDI: 'Permanent', CDD: 'FixedTerm', Stage: 'Internship', Freelance: 'Freelance', Apprenti: 'Apprenticeship', Alternant: 'WorkStudy' }

const params = computed<EmployeePageParams>(() => ({
  page: page.value,
  pageSize: pageSize.value,
  search: debouncedSearch.value,
  sort: sortKeyMap[sortKey.value] ?? '',
  dir: sortDir.value,
  status: STATUS_TO_BACKEND[activeScope.value] ?? '',
  entity: fEntity.value,
  category: fCategory.value,
  contract: CONTRACT_TO_BACKEND[fContract.value] ?? '',
}))
// Premiere lecture une fois entites et postes charges, puis a chaque changement.
watch([params, ready], () => { if (ready.value) store.fetchPage(params.value).catch(() => {}) }, { immediate: true })

const totalCount = computed(() => store.pageTotal)
const pageItems = computed(() => store.pageItems)
</script>
