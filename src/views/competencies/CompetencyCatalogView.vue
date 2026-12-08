<template>
  <ListPageLayout
    title="Référentiel de compétences"
    :subtitle="`${store.items.length} compétence(s)`"
    :columns="columns"
    :items="pageItems"
    :total="filtered.length"
    :total-text="`${filtered.length} compétence(s)`"
    :loading="store.loading"
    search-placeholder="Rechercher un nom, un code…"
    :page-size-options="[15, 25, 50]"
    scope-label="Compétences :"
    :scope-options="scopeOptions"
    v-model:scope="scope"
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
        <button v-if="store.submission" :class="L.btnOutline" @click="showSubmission = true">
          <ClipboardCheck class="w-4 h-4" /> Lot en validation ({{ store.submission.count }})
        </button>
        <button v-else-if="draftCount > 0" :class="L.btnOutline" @click="submitDrafts">
          <Send class="w-4 h-4" /> Soumettre à validation ({{ draftCount }})
        </button>
        <button :class="L.btnOutline" @click="showImport = true">
          <Upload class="w-4 h-4" /> Importer
        </button>
        <button :class="L.btnPrimary" @click="openCreate">
          <Plus class="w-4 h-4" /> Nouvelle compétence
        </button>
      </div>
    </template>

    <template #filters>
      <div :class="L.fpField">
        <label :class="L.fpFieldLabel">Catégorie</label>
        <select v-model="fCategory" :class="L.fpSelect">
          <option value="">Toutes</option>
          <option v-for="c in usedCategories" :key="c" :value="c">{{ c }}</option>
        </select>
      </div>
    </template>

    <template #cell-code="{ item }"><span class="text-muted-foreground text-xs">{{ item.code }}</span></template>
    <template #cell-name="{ item }"><span class="font-medium text-foreground text-xs truncate">{{ item.name }}</span></template>
    <template #cell-category="{ item }"><span class="text-muted-foreground text-xs truncate">{{ item.category }}</span></template>
    <template #cell-levels="{ item }"><span class="text-muted-foreground text-xs">{{ item.levels.length }}</span></template>
    <template #cell-status="{ item }"><StatusPill :status="item.status" /></template>

    <template #details-panel="{ item }">
      <div class="flex flex-col gap-3.5">
        <div>
          <div class="text-sm font-semibold text-foreground truncate">{{ item.name }}</div>
          <div class="text-[11px] text-muted-foreground truncate">{{ item.code }} · {{ item.category }}</div>
        </div>
        <div><StatusPill :status="item.status" /></div>
        <p v-if="item.description" class="text-[12px] text-foreground">{{ item.description }}</p>
        <div class="text-[12px]">
          <div class="text-muted-foreground text-[11px]">Niveaux</div>
          {{ item.levels.map((l: CompetencyLevel) => l.label).join(', ') }}
        </div>
        <button :class="L.btnPrimary" class="w-full justify-center" @click="openCard(item)">Ouvrir la fiche</button>
      </div>
    </template>

    <template #empty>
      <Library class="w-8 h-8" />
      <p class="text-[13px]">Aucune compétence</p>
    </template>

    <CreateModalShell
      v-if="showCreate"
      title="Nouvelle compétence"
      banner-label="Nouvelle compétence"
      create-label="Créer"
      :is-saving="submitting"
      :save-error="error"
      @close="showCreate = false"
      @create="create"
    >
      <template #form>
        <div class="flex-1 overflow-auto px-6 py-5">
          <div class="max-w-3xl mx-auto">
            <CompetencyFields v-model="form" />
          </div>
        </div>
      </template>
    </CreateModalShell>

    <CompetencyCard v-if="openCardId !== null" :items="filtered" :item-id="openCardId" @close="openCardId = null" />
    <ImportWizardModal v-if="showImport" :open="showImport" :config="importConfig" @close="showImport = false" @imported="loadAll(() => store.fetchAll())" />
    <CompetencySubmissionModal v-if="showSubmission && store.submission" @close="showSubmission = false" />
  </ListPageLayout>
</template>

<script setup lang="ts">
/** Referentiel de competences (COM01-US01) et sa validation (COM01-US02). */
import { ref, computed, watch, onMounted } from 'vue'
import { Plus, Upload, Library, Send, ClipboardCheck } from 'lucide-vue-next'
import { ListPageLayout, StatusPill, CreateModalShell } from '../../components'
import type { ListColumn } from '../../components/shared/ListPageLayout.vue'
import ImportWizardModal from '../../components/shared/import/ImportWizardModal.vue'
import { buildCompetencyImportConfig } from '../../components/shared/import/configs/competencyImportConfig'
import CompetencyCard from '../../components/competencies/CompetencyCard.vue'
import CompetencyFields from '../../components/competencies/CompetencyFields.vue'
import CompetencySubmissionModal from '../../components/competencies/CompetencySubmissionModal.vue'
import { competencyFormError, emptyCompetencyForm } from '../../components/competencies/competencyForm'
import * as L from '../../lib/listClasses'
import { getApiErrorMessage } from '../../lib/api'
import { withToast } from '../../lib/withToast'
import { loadAll, runAction } from '../../lib/runAction'
import { confirmDialog } from '../../lib/confirm'
import { useSubmitGuard } from '../../lib/submitGuard'
import { useCompetencyStore, type Competency, type CompetencyLevel } from '../../stores/competencies'

const store = useCompetencyStore()
onMounted(() => loadAll(() => store.fetchAll()))

const openCardId = ref<string | null>(null)
function openCard(item: Competency) { openCardId.value = item.id }

const columns: ListColumn[] = [
  { key: 'code', label: 'Code', sortable: true, width: 110 },
  { key: 'name', label: 'Nom', sortable: true, hideable: false, width: 260 },
  { key: 'category', label: 'Catégorie', sortable: true, width: 180 },
  { key: 'levels', label: 'Niveaux', align: 'center', width: 90 },
  { key: 'status', label: 'Statut', width: 110 },
]

// Par defaut tout sauf les obsoletes : un brouillon qu'on vient de creer reste
// visible.
const scopeOptions = [
  { value: 'current', label: 'En cours' },
  { value: 'active', label: 'Actives' },
  { value: 'draft', label: 'Brouillons' },
  { value: 'pending', label: 'En validation' },
  { value: 'obsolete', label: 'Obsolètes' },
  { value: '', label: 'Toutes' },
]
const scope = ref('current')
const fCategory = ref('')
const searchQuery = ref('')
const sortKey = ref('name')
const sortDir = ref<'asc' | 'desc'>('asc')
const page = ref(1)
const pageSize = ref(15)

watch([scope, fCategory, searchQuery, pageSize], () => { page.value = 1 })
function resetFilters() { searchQuery.value = ''; fCategory.value = ''; scope.value = 'current'; page.value = 1 }

const usedCategories = computed(() => [...new Set(store.items.map(c => c.category))].sort((a, b) => a.localeCompare(b)))

const filtered = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const rows = store.items.filter(c =>
    (!scope.value || (scope.value === 'current' ? c.status !== 'obsolete' : c.status === scope.value))
    && (!fCategory.value || c.category === fCategory.value)
    && (!q || c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)))
  const key = (['code', 'name', 'category'].includes(sortKey.value) ? sortKey.value : 'name') as 'code' | 'name' | 'category'
  return rows.sort((a, b) => (sortDir.value === 'asc' ? 1 : -1) * a[key].localeCompare(b[key]))
})
const pageItems = computed(() => filtered.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))

const draftCount = computed(() => store.items.filter(c => c.status === 'draft').length)
const showSubmission = ref(false)
async function submitDrafts() {
  const ok = await confirmDialog(`Soumettre ${draftCount.value} compétence(s) à validation ? Elles ne seront plus modifiables jusqu'à la décision.`)
  if (ok) await runAction('Soumission…', () => store.submit(), 'Soumission impossible')
}

const showImport = ref(false)
const importConfig = computed(() => buildCompetencyImportConfig())

const showCreate = ref(false)
const error = ref<string | null>(null)
const form = ref(emptyCompetencyForm())
const { submitting, guard } = useSubmitGuard()

function openCreate() {
  form.value = emptyCompetencyForm()
  error.value = null
  showCreate.value = true
}

async function create() {
  error.value = competencyFormError(form.value)
  if (error.value) return
  try {
    await guard(() => withToast('Création…', () => store.create(form.value), () => 'Création impossible'))
    showCreate.value = false
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Création impossible')
  }
}
</script>
