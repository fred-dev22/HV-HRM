<template>
  <ListPageLayout
    title="Exigences des postes"
    subtitle="Compétences, niveau attendu et diplômes par métier et par poste"
    :columns="columns"
    :items="pageItems"
    :total="filtered.length"
    :total-text="`${filtered.length} métier(s) et poste(s)`"
    :loading="store.loading"
    search-placeholder="Rechercher un intitulé, un code…"
    :page-size-options="[15, 25, 50]"
    scope-label="Afficher :"
    :scope-options="scopeOptions"
    v-model:scope="scope"
    v-model:search-query="searchQuery"
    v-model:sort-key="sortKey"
    v-model:sort-dir="sortDir"
    v-model:page="page"
    v-model:page-size="pageSize"
    @reset-filters="resetFilters"
    @open-card="open"
  >
    <template #cell-type="{ item }"><span class="text-muted-foreground text-xs">{{ item.type === 'job' ? 'Métier' : 'Poste' }}</span></template>
    <template #cell-title="{ item }"><span class="font-medium text-foreground text-xs truncate">{{ item.title }}</span></template>
    <template #cell-code="{ item }"><span class="text-muted-foreground text-xs">{{ item.code }}</span></template>
    <template #cell-jobTitle="{ item }"><span class="text-muted-foreground text-xs truncate">{{ item.jobTitle }}</span></template>
    <template #cell-count="{ item }"><span class="text-xs" :class="item.defined ? 'text-foreground' : 'text-muted-foreground'">{{ summary(item) }}</span></template>

    <template #details-panel="{ item }">
      <div class="flex flex-col gap-3.5">
        <div>
          <div class="text-sm font-semibold text-foreground truncate">{{ item.title }}</div>
          <div class="text-[11px] text-muted-foreground truncate">{{ item.type === 'job' ? 'Métier' : 'Poste' }} · {{ item.code }}</div>
        </div>
        <div class="text-[12px] text-foreground">{{ summary(item) }}</div>
        <button :class="L.btnPrimary" class="w-full justify-center" @click="open(item)">Définir les exigences</button>
      </div>
    </template>

    <template #empty>
      <ListChecks class="w-8 h-8" />
      <p class="text-[13px]">Aucun métier ni poste : créez-les dans la classification</p>
    </template>

    <RequirementModal v-if="selected" :target="selected" @close="selected = null" />
  </ListPageLayout>
</template>

<script setup lang="ts">
/** Exigences par metier et par poste (COM01-US03). */
import { ref, computed, watch, onMounted } from 'vue'
import { ListChecks } from 'lucide-vue-next'
import { ListPageLayout } from '../../components'
import type { ListColumn } from '../../components/shared/ListPageLayout.vue'
import RequirementModal from '../../components/competencies/RequirementModal.vue'
import * as L from '../../lib/listClasses'
import { loadAll } from '../../lib/runAction'
import { useRequirementStore, type RequirementTarget } from '../../stores/requirements'

const store = useRequirementStore()
onMounted(() => loadAll(() => store.fetchAll()))

const selected = ref<RequirementTarget | null>(null)
function open(item: RequirementTarget) { selected.value = item }

function summary(item: RequirementTarget) {
  if (!item.defined) return 'Non définies'
  if (item.type === 'job') return `${item.ownCount} compétence(s)`
  return `${item.ownCount} propre(s), ${item.inheritedCount} du métier`
}

const columns: ListColumn[] = [
  { key: 'type', label: 'Type', width: 90 },
  { key: 'title', label: 'Intitulé', sortable: true, hideable: false, width: 240 },
  { key: 'code', label: 'Code', sortable: true, width: 110 },
  { key: 'jobTitle', label: 'Métier du poste', sortable: true, width: 190 },
  { key: 'count', label: 'Exigences', width: 190 },
]

const scopeOptions = [
  { value: '', label: 'Métiers et postes' },
  { value: 'job', label: 'Métiers' },
  { value: 'position', label: 'Postes' },
]
const scope = ref('')
const searchQuery = ref('')
const sortKey = ref('title')
const sortDir = ref<'asc' | 'desc'>('asc')
const page = ref(1)
const pageSize = ref(15)

watch([scope, searchQuery, pageSize], () => { page.value = 1 })
function resetFilters() { searchQuery.value = ''; scope.value = ''; page.value = 1 }

const filtered = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const key = (['title', 'code', 'jobTitle'].includes(sortKey.value) ? sortKey.value : 'title') as 'title' | 'code' | 'jobTitle'
  // La liste attend un identifiant unique : celui du metier ou du poste.
  return store.items
    .filter(t => (!scope.value || t.type === scope.value) && (!q || t.title.toLowerCase().includes(q) || t.code.toLowerCase().includes(q)))
    .sort((a, b) => (sortDir.value === 'asc' ? 1 : -1) * a[key].localeCompare(b[key]))
})
const pageItems = computed(() => filtered.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))
</script>
