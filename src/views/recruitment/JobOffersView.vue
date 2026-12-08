<template>
  <ListPageLayout
    title="Offres d'emploi"
    :subtitle="`${jobOfferStore.items.length} offre(s)`"
    :columns="columns"
    :items="pageItems"
    :loading="jobOfferStore.loading"
    :total="totalCount"
    :total-text="`${totalCount} offre(s)`"
    search-placeholder="Rechercher un titre, une entité, un lieu…"
    :page-size-options="[15, 25, 50]"
    scope-label="Offres :"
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
      <button :class="L.btnPrimary" @click="showCreate = true">
        <Plus class="w-4 h-4" /> Nouvelle offre
      </button>
    </template>

    <!-- KPIs -->
    <template #above-table>
      <div class="grid grid-cols-4 gap-2.5 mb-3.5 max-md:grid-cols-2">
        <div :class="kpiItem">
          <div :class="kpiIcon" class="bg-tint"><Briefcase class="w-[18px] h-[18px] text-primary" /></div>
          <div><div :class="kpiVal">{{ jobOfferStore.items.length }}</div><div :class="kpiLbl">Total</div></div>
        </div>
        <div :class="kpiItem">
          <div :class="kpiIcon" class="bg-success-bg"><Globe class="w-[18px] h-[18px] text-success" /></div>
          <div><div :class="kpiVal">{{ publishedCount }}</div><div :class="kpiLbl">Publiées</div></div>
        </div>
        <div :class="kpiItem">
          <div :class="kpiIcon" class="bg-warning-bg"><Clock class="w-[18px] h-[18px] text-warning" /></div>
          <div><div :class="kpiVal">{{ pendingCount }}</div><div :class="kpiLbl">Brouillons</div></div>
        </div>
        <div :class="kpiItem">
          <div :class="kpiIcon" class="bg-info-bg"><Users class="w-[18px] h-[18px] text-info" /></div>
          <div><div :class="kpiVal">{{ totalApplications }}</div><div :class="kpiLbl">Candidatures totales</div></div>
        </div>
      </div>
    </template>

    <!-- Actions contextuelles (ligne sélectionnée) -->
    <template #row-actions="{ item }">
      <JobOfferWorkflowActions :item="item" />
    </template>

    <!-- Filtres -->
    <template #filters>
      <div :class="L.fpField">
        <label :class="L.fpFieldLabel">Entité</label>
        <select v-model="fEntity" :class="L.fpSelect">
          <option value="">Entité</option>
          <option v-for="e in entityStore.approvedEntities" :key="e.id" :value="e.name">{{ e.code }} · {{ e.name }}</option>
        </select>
      </div>
      <div :class="L.fpField">
        <label :class="L.fpFieldLabel">Type de contrat</label>
        <select v-model="fContract" :class="L.fpSelect">
          <option value="">Type de contrat</option>
          <option v-for="c in CONTRACT_TYPES" :key="c.value" :value="c.value">{{ c.label }}</option>
        </select>
      </div>
      <button class="mt-auto py-[7px] bg-transparent border-0 text-xs text-muted-foreground cursor-pointer text-left hover:text-primary" @click="resetFilters">Réinitialiser les filtres</button>
    </template>

    <!-- Cellules -->
    <template #cell-title="{ item }"><span class="font-medium text-foreground text-xs truncate">{{ item.title }}</span></template>
    <template #cell-entityName="{ item }"><span class="text-muted-foreground text-xs truncate">{{ item.entityName }}</span></template>
    <template #cell-contractType="{ item }"><span class="text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap bg-tint text-primary">{{ item.contractType }}</span></template>
    <template #cell-location="{ item }"><span class="text-muted-foreground text-xs truncate">{{ item.location }}</span></template>
    <template #cell-status="{ item }"><StatusPill :status="item.status" /></template>
    <template #cell-views="{ item }"><span class="text-xs font-medium tabular-nums">{{ item.views }}</span></template>
    <template #cell-applications="{ item }"><span class="bg-info-bg text-info text-[11px] font-semibold px-2 py-0.5 rounded-full">{{ jobOfferStore.applicationsCount(item.id) }}</span></template>

    <!-- Aperçu rapide -->
    <template #details-panel="{ item }">
      <div class="flex flex-col gap-3.5">
        <div>
          <div class="text-sm font-semibold text-foreground truncate">{{ item.title }}</div>
        </div>
        <div><StatusPill :status="item.status" /></div>
        <div class="grid grid-cols-2 gap-2 text-[12px]">
          <div><div class="text-muted-foreground text-[11px]">Entité</div>{{ item.entityName }}</div>
          <div><div class="text-muted-foreground text-[11px]">Type de contrat</div>{{ item.contractType }}</div>
          <div><div class="text-muted-foreground text-[11px]">Lieu</div>{{ item.location }}</div>
        </div>
        <div class="pt-2 border-t border-border">
          <JobOfferWorkflowActions :item="item" />
        </div>
        <button :class="L.btnPrimary" class="w-full justify-center" @click="openCard(item)">Ouvrir la fiche</button>
      </div>
    </template>

    <template #empty>
      <Briefcase class="w-8 h-8" />
      <p class="text-[13px]">Aucune offre d'emploi</p>
    </template>

    <!-- Création -->
    <CreateModalShell
      v-if="showCreate"
      title="Nouvelle offre d'emploi"
      banner-label="Nouvelle offre d'emploi"
      create-label="Publier"
      draft-label="Enregistrer le brouillon"
      :is-saving="submitting"
      :save-error="error"
      @close="showCreate = false"
      @create="create"
      @save-draft="saveDraft"
    >
      <template #form>
        <div class="flex-1 overflow-auto px-6 py-5">
          <div class="max-w-3xl mx-auto">

            <FormSection title="Rattachement">
              <div :class="cls.field">
                <label :class="cls.fieldLabel">Rattacher à une demande approuvée <span :class="cls.fieldOptional">(optionnel)</span></label>
                <select v-model="form.hiringRequestId" :class="cls.fieldSelect">
                  <option value="">Aucune</option>
                  <option v-for="r in approvedHiringRequests" :key="r.id" :value="r.id">{{ r.positionTitle }} · {{ r.entityName }}{{ r.capacityWarning ? ' · ⚠ effectif > places' : '' }}</option>
                </select>
                <p v-if="selectedRequestWarning" :class="cls.fieldError">{{ selectedRequestWarning }}</p>
                <p class="text-[11px] text-muted-foreground mt-1">En sélectionnant une demande, le titre, l'entité et la description ci-dessous se pré-remplissent.</p>
              </div>
            </FormSection>

            <FormSection title="Offre">
              <div class="grid grid-cols-2 gap-x-6 gap-y-4 max-sm:grid-cols-1">
                <div :class="cls.field" class="col-span-2">
                  <label :class="cls.fieldLabel">Titre <span class="text-danger">*</span></label>
                  <input v-model="form.title" :class="cls.fieldInput" placeholder="ex : Comptable, Chauffeur poids lourd…" />
                </div>
                <div :class="cls.field">
                  <label :class="cls.fieldLabel">Entité <span class="text-danger">*</span></label>
                  <select v-model="form.entityId" :class="cls.fieldSelect">
                    <option value="">Sélectionnez une entité</option>
                    <option v-for="e in entityStore.approvedEntities" :key="e.id" :value="e.id">{{ e.code }} · {{ e.name }}</option>
                  </select>
                </div>
                <div :class="cls.field">
                  <label :class="cls.fieldLabel">Type de contrat <span class="text-danger">*</span></label>
                  <select v-model="form.contractType" :class="cls.fieldSelect">
                    <option v-for="c in CONTRACT_TYPES" :key="c.value" :value="c.value">{{ c.label }}</option>
                  </select>
                </div>
                <div :class="cls.field">
                  <label :class="cls.fieldLabel">Lieu <span class="text-danger">*</span></label>
                  <input v-model="form.location" :class="cls.fieldInput" placeholder="ex : Antananarivo, Toamasina…" />
                </div>
              </div>
            </FormSection>

            <FormSection title="Description">
              <div :class="cls.field">
                <label :class="cls.fieldLabel">Description <span class="text-danger">*</span></label>
                <textarea v-model="form.description" :class="cls.fieldTextarea" rows="4" placeholder="Missions, responsabilités, profil recherché…"></textarea>
                <button v-if="requirementPositionId" type="button" :class="cls.btnOutline" class="self-start mt-1" @click="addRequirements">
                  Ajouter les compétences requises du poste
                </button>
              </div>
            </FormSection>

            <FormSection title="Grille d'évaluation d'entretien">
              <div :class="cls.field">
                <label :class="cls.fieldLabel">Grille rattachée <span :class="cls.fieldOptional">(optionnel)</span></label>
                <select v-model="form.evaluationTemplateId" :class="cls.fieldSelect">
                  <option value="">Aucune</option>
                  <option v-for="t in evalTemplateStore.items" :key="t.id" :value="t.id">{{ t.name }}</option>
                </select>
                <p class="text-[11px] text-muted-foreground mt-1">Proposée par défaut lors de l'évaluation des entretiens de cette offre. Gérez les grilles dans « Grilles d'évaluation ».</p>
              </div>
            </FormSection>

            <FormSection title="Période d'essai">
              <label class="flex items-center gap-2 text-[13px] text-foreground">
                <input v-model="form.trialPeriodEnabled" type="checkbox" />
                Ce poste comporte une période d'essai
              </label>
              <div v-if="form.trialPeriodEnabled" :class="cls.field" class="mt-2.5 max-w-[160px]">
                <label :class="cls.fieldLabel">Durée (mois) <span class="text-danger">*</span></label>
                <input type="number" min="1" max="24" v-model.number="form.trialPeriodMonths" :class="cls.fieldInput" />
              </div>
              <p class="text-[11px] text-muted-foreground mt-2">Reprise automatiquement dans le contrat généré pour ce poste, modifiable au cas par cas à l'acceptation.</p>
            </FormSection>

            <FormSection title="Diffusion">
              <div :class="cls.field">
                <label :class="cls.fieldLabel">Rémunération affichée <span :class="cls.fieldOptional">(optionnel)</span></label>
                <input v-model="form.salaryText" :class="cls.fieldInput" placeholder="ex : Selon profil, à partir de 1 500 000 MGA / mois…" />
                <p class="text-[11px] text-muted-foreground mt-1">Texte libre repris tel quel sur le portail public et dans les contenus à partager. Laisser vide pour ne rien afficher.</p>
              </div>
              <!-- Case "exclure des flux publics / webhooks" masquee (decision du
                   11/09) : aucun canal de diffusion configure chez le client et
                   portail carriere pas encore expose publiquement, donc inutile
                   pour l'instant. form.excludeFromFeed / buildPayload() restent
                   inchanges (valeur par defaut false) : reafficher ce bloc suffit
                   a reactiver la fonctionnalite le jour ou elle sert.
              <label class="flex items-center gap-2 text-[13px] text-foreground mt-3">
                <input v-model="form.excludeFromFeed" type="checkbox" />
                Ne pas inclure dans les flux publics (feed.json / feed.xml) ni les webhooks
              </label>
              -->
            </FormSection>

          </div>
        </div>
      </template>
    </CreateModalShell>

    <!-- Fiche complète -->
    <JobOfferCard v-if="openCardId !== null" :items="filtered" :item-id="openCardId" @close="openCardId = null" />
  </ListPageLayout>
</template>

<script setup lang="ts">
/**
 * Liste des offres d'emploi (JobOffer), module Recrutement, design
 * uniquement (données fictives, voir src/stores/recruitment). Calquée sur
 * EmployeeListView.vue / MissionListView.vue : ListPageLayout + boutons de
 * workflow repris à l'identique de MissionWorkflowActions.vue. Pas de bouton
 * Retourner (JobOfferStatus n'a pas d'état Returned) ni Annuler (pas
 * d'action cancel exposée par useJobOfferStore).
 */
import { ref, reactive, computed, watch, onMounted } from 'vue'
import { Plus, Briefcase, Clock, Globe, Users } from 'lucide-vue-next'
import { ListPageLayout, StatusPill, CreateModalShell } from '../../components'
import type { ListColumn } from '../../components/shared/ListPageLayout.vue'
import FormSection from '../../components/ui/form-field/FormSection.vue'
import JobOfferWorkflowActions from '../../components/recruitment/JobOfferWorkflowActions.vue'
import JobOfferCard from '../../components/recruitment/JobOfferCard.vue'
import * as cls from '../../lib/formClasses'
import * as L from '../../lib/listClasses'
import { getApiErrorMessage } from '../../lib/api'
import { capacityWarningText } from '../../lib/hiringCapacity'
import { withToast } from '../../lib/withToast'
import { useSubmitGuard } from '../../lib/submitGuard'
import { useJobOfferStore, useHiringRequestStore, useEvalTemplateStore } from '../../stores/recruitment'
import { fetchRequirements, requirementsText } from '../../stores/requirements'
import { COMPETENCY_MODULE_ENABLED } from '../../config/features'
import { useAuthStore } from '../../stores/auth'
import { runAction } from '../../lib/runAction'
import type { JobOffer } from '../../stores/recruitment'
import { useEntityStore } from '../../stores/entities'

const jobOfferStore = useJobOfferStore()
const hiringRequestStore = useHiringRequestStore()
const auth = useAuthStore()
const evalTemplateStore = useEvalTemplateStore()
const entityStore = useEntityStore()
entityStore.fetchAll().catch(() => {})

onMounted(() => {
  jobOfferStore.fetchAll()
  hiringRequestStore.fetchAll()
  evalTemplateStore.fetchAll()
})

const CONTRACT_TYPES = [
  { value: 'CDI', label: 'CDI' },
  { value: 'CDD', label: 'CDD' },
  { value: 'Stage', label: 'Stage' },
  { value: 'Freelance', label: 'Freelance' },
]

/* ── Styles (KPI) ───────────────────────────────────────────── */
const kpiItem = 'bg-card border border-border rounded-lg px-3.5 py-3 flex items-center gap-3'
const kpiIcon = 'w-9 h-9 rounded-lg flex items-center justify-center shrink-0'
const kpiVal = 'text-[22px] font-bold leading-none'
const kpiLbl = 'text-xs text-muted-foreground mt-0.5'

/* ── Colonnes ───────────────────────────────────────────────── */
const columns: ListColumn[] = [
  { key: 'title', label: 'Titre', sortable: true, hideable: false, width: 220 },
  { key: 'entityName', label: 'Entité', sortable: true, width: 180 },
  { key: 'contractType', label: 'Type de contrat', width: 130 },
  { key: 'location', label: 'Lieu', sortable: true, width: 150 },
  { key: 'status', label: 'Statut', width: 140 },
  { key: 'views', label: 'Vues', align: 'center', sortable: true, width: 90 },
  { key: 'applications', label: 'Candidatures', align: 'center', hideable: false, width: 120 },
]

/* ── KPIs ───────────────────────────────────────────────────── */
const publishedCount = computed(() => jobOfferStore.items.filter(o => o.status === 'Published').length)
const pendingCount = computed(() => jobOfferStore.items.filter(o => o.status === 'Draft').length)
const totalApplications = computed(() => jobOfferStore.items.reduce((s, o) => s + jobOfferStore.applicationsCount(o.id), 0))

/* ── Scope / recherche / tri / pagination ──────────────────────
   Même pattern que EmployeeListView.vue : la vue calcule elle-même
   "filtered" puis passe la page déjà filtrée/triée à ListPageLayout. */
const scopeOptions = [
  { value: '', label: 'Toutes' },
  { value: 'Draft', label: 'Brouillon' },
  { value: 'Published', label: 'Publiée' },
  { value: 'Closed', label: 'Clôturée' },
]
const activeScope = ref('')
const fEntity = ref('')
const fContract = ref('')
const searchQuery = ref('')
const sortKey = ref('')
const sortDir = ref<'asc' | 'desc'>('asc')
const page = ref(1)
const pageSize = ref(15)

watch([activeScope, fEntity, fContract, searchQuery, pageSize], () => { page.value = 1 })

function resetFilters() {
  fEntity.value = ''; fContract.value = ''; searchQuery.value = ''; activeScope.value = ''; page.value = 1
}

const sortFieldMap: Record<string, keyof JobOffer> = {
  title: 'title', entityName: 'entityName', location: 'location', views: 'views',
}

const filtered = computed(() => {
  let rows = jobOfferStore.items.filter(o => {
    if (activeScope.value && o.status !== activeScope.value) return false
    if (fEntity.value && o.entityName !== fEntity.value) return false
    if (fContract.value && o.contractType !== fContract.value) return false
    if (searchQuery.value) {
      const q = searchQuery.value.toLowerCase()
      if (!o.title.toLowerCase().includes(q) && !o.entityName.toLowerCase().includes(q) && !o.location.toLowerCase().includes(q)) return false
    }
    return true
  })
  if (sortKey.value && sortFieldMap[sortKey.value]) {
    const f = sortFieldMap[sortKey.value]!
    rows = [...rows].sort((a, b) => {
      const va = a[f], vb = b[f]
      const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb))
      return sortDir.value === 'asc' ? cmp : -cmp
    })
  }
  return rows
})

const totalCount = computed(() => filtered.value.length)
const pageItems = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return filtered.value.slice(start, start + pageSize.value)
})

/* ── Création ───────────────────────────────────────────────── */
// Expressions de besoin exprimées (non encore clôturées) — rattachables.
const approvedHiringRequests = computed(() => hiringRequestStore.items.filter(r => r.status === 'Open'))
// Alerte non bloquante de la demande choisie (effectif > places du poste).
const selectedRequestWarning = computed(() => {
  const r = hiringRequestStore.items.find(x => x.id === form.hiringRequestId)
  return r?.capacityWarning ? capacityWarningText(r.headcount, r.positionAvailable ?? 0, r.positionCapacity ?? 0) : ''
})

const showCreate = ref(false)
const error = ref<string | null>(null)
const form = reactive({
  title: '', entityId: '', contractType: 'CDI', location: '', description: '', hiringRequestId: '', evaluationTemplateId: '',
  salaryText: '', excludeFromFeed: false, trialPeriodEnabled: false, trialPeriodMonths: 2,
})

function resetForm() {
  Object.assign(form, {
    title: '', entityId: '', contractType: 'CDI', location: '', description: '', hiringRequestId: '', evaluationTemplateId: '',
    salaryText: '', excludeFromFeed: false, trialPeriodEnabled: false, trialPeriodMonths: 2,
  })
  error.value = null
}

// Rattacher une demande approuvée pré-remplit ce que l'offre partage avec
// elle (titre, entité, description ← profil recherché) — le reste
// (type de contrat, lieu) n'existe pas sur l'expression de besoin, à
// renseigner à la main. Ne s'applique qu'au moment du choix : décocher la
// demande ensuite ne réinitialise pas les champs déjà pré-remplis.
watch(() => form.hiringRequestId, (id) => {
  if (!id) return
  const request = hiringRequestStore.items.find(r => r.id === id)
  if (!request) return
  form.title = request.positionTitle
  const entity = entityStore.approvedEntities.find(e => e.name === request.entityName)
  if (entity) form.entityId = entity.id
  if (!form.description.trim()) form.description = request.profile
})

// Reprise des exigences du poste (module Compétences) quand la demande choisie
// est rattachée à un poste.
const requirementPositionId = computed(() => {
  if (!COMPETENCY_MODULE_ENABLED || !auth.hasPermission('COMPETENCE_ACCES')) return null
  return hiringRequestStore.items.find(r => r.id === form.hiringRequestId)?.positionId ?? null
})

async function addRequirements() {
  const id = requirementPositionId.value
  if (!id) return
  const text = await runAction('Lecture des exigences…', async () => requirementsText((await fetchRequirements('position', id)).effective), 'Lecture impossible')
  if (text === undefined) return
  if (!text) { error.value = 'Aucune exigence définie pour ce poste (module Compétences)'; return }
  error.value = null
  form.description = [form.description.trim(), text].filter(Boolean).join('\n\n')
}

function validate(): boolean {
  if (!form.title.trim()) { error.value = 'Le titre est requis'; return false }
  if (!form.entityId) { error.value = "L'entité est requise"; return false }
  if (!form.location.trim()) { error.value = 'Le lieu est requis'; return false }
  if (!form.description.trim()) { error.value = 'La description est requise'; return false }
  if (form.trialPeriodEnabled && (!form.trialPeriodMonths || form.trialPeriodMonths < 1)) {
    error.value = "La durée de la période d'essai doit être d'au moins 1 mois"
    return false
  }
  error.value = null
  return true
}

function buildPayload() {
  const entity = entityStore.approvedEntities.find(e => e.id === form.entityId)
  return {
    title: form.title.trim(),
    entityName: entity?.name ?? '',
    contractType: form.contractType,
    location: form.location.trim(),
    description: form.description.trim(),
    hiringRequestId: form.hiringRequestId || undefined,
    evaluationTemplateId: form.evaluationTemplateId || undefined,
    salaryText: form.salaryText.trim() || undefined,
    excludeFromFeed: form.excludeFromFeed || undefined,
    trialPeriodEnabled: form.trialPeriodEnabled,
    trialPeriodMonths: form.trialPeriodEnabled ? form.trialPeriodMonths : undefined,
  }
}

const { submitting, guard } = useSubmitGuard()
// Pas de circuit de validation : "Publier" crée puis publie en une fois.
async function create() {
  if (!validate()) return
  try {
    await guard(() => withToast('Publication...', async () => {
      const created = await jobOfferStore.create(buildPayload())
      await jobOfferStore.publish(created.id)
    }, () => 'Enregistrement impossible'))
    showCreate.value = false
    resetForm()
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Enregistrement impossible')
  }
}

async function saveDraft() {
  if (!validate()) return
  try {
    await guard(() => withToast('Enregistrement...', () => jobOfferStore.create(buildPayload()), () => 'Enregistrement impossible'))
    showCreate.value = false
    resetForm()
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Enregistrement impossible')
  }
}

/* ── Fiche complète (double-clic sur une ligne ou bouton "Ouvrir la
   fiche") ──────────────────────────────────────────────────── */
const openCardId = ref<string | null>(null)
function openCard(item: JobOffer) { openCardId.value = item.id }
</script>
