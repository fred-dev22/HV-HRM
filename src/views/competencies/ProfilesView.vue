<template>
  <ListPageLayout
    title="Profils de compétences"
    :subtitle="`${store.everyone.length} collaborateur(s)`"
    :columns="columns"
    :items="pageItems"
    :total="filtered.length"
    :total-text="`${filtered.length} collaborateur(s)`"
    :loading="store.loading.everyone"
    search-placeholder="Rechercher un nom, un poste…"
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
    <template #cell-name="{ item }"><span class="font-medium text-foreground text-xs truncate">{{ item.name }}</span></template>
    <template #cell-position="{ item }"><span class="text-muted-foreground text-xs truncate">{{ item.position }}</span></template>
    <template #cell-assessed="{ item }"><span class="text-muted-foreground text-xs">{{ item.assessed }}</span></template>
    <template #cell-lastReview="{ item }"><span class="text-muted-foreground text-xs">{{ item.lastReview ? formatDate(item.lastReview) : '' }}</span></template>
    <template #cell-state="{ item }">
      <span class="text-xs" :class="item.toConfirm.length ? 'text-warning' : 'text-muted-foreground'">{{ stateOf(item) }}</span>
    </template>

    <template #details-panel="{ item }">
      <div class="flex flex-col gap-3.5">
        <div>
          <div class="text-sm font-semibold text-foreground truncate">{{ item.name }}</div>
          <div class="text-[11px] text-muted-foreground truncate">{{ item.position }}</div>
        </div>
        <div class="text-[12px] text-foreground">{{ item.assessed }} compétence(s) évaluée(s)</div>
        <button :class="L.btnPrimary" class="w-full justify-center" @click="open(item)">Ouvrir le profil</button>
      </div>
    </template>

    <template #empty>
      <Users class="w-8 h-8" />
      <p class="text-[13px]">Aucun collaborateur</p>
    </template>

    <ProfileModal v-if="selected" :employee="selected" @close="selectedId = null" />
  </ListPageLayout>
</template>

<script setup lang="ts">
/** Profils de tous les collaborateurs, pour la RH. */
import { ref, computed, watch, onMounted } from 'vue'
import { Users } from 'lucide-vue-next'
import { ListPageLayout } from '../../components'
import type { ListColumn } from '../../components/shared/ListPageLayout.vue'
import ProfileModal from '../../components/competencies/ProfileModal.vue'
import * as L from '../../lib/listClasses'
import { formatDate } from '../../lib/date'
import { loadAll } from '../../lib/runAction'
import { useSkillStore, type EmployeeSummary } from '../../stores/skills'

const store = useSkillStore()
onMounted(() => loadAll(() => store.fetchEveryone()))

// La liste attend un champ « id ».
const rows = computed(() => store.everyone.map(e => ({ ...e, id: e.employeeId })))
const selectedId = ref<string | null>(null)
const selected = computed(() => store.everyone.find(e => e.employeeId === selectedId.value) ?? null)
function open(item: EmployeeSummary) { selectedId.value = item.employeeId }

const stateOf = (e: EmployeeSummary) => (e.toConfirm.length ? 'À confirmer' : e.inProgress ? 'Évaluation en cours' : '')

const columns: ListColumn[] = [
  { key: 'name', label: 'Collaborateur', sortable: true, hideable: false, width: 220 },
  { key: 'position', label: 'Poste', sortable: true, width: 190 },
  { key: 'assessed', label: 'Évaluées', align: 'center', width: 100 },
  { key: 'lastReview', label: 'Dernière revue', width: 130 },
  { key: 'state', label: 'Évaluation', width: 160 },
]

const scopeOptions = [
  { value: '', label: 'Tous' },
  { value: 'confirm', label: 'À confirmer' },
  { value: 'never', label: 'Jamais évalués' },
]
const scope = ref('')
const searchQuery = ref('')
const sortKey = ref('name')
const sortDir = ref<'asc' | 'desc'>('asc')
const page = ref(1)
const pageSize = ref(15)

watch([scope, searchQuery, pageSize], () => { page.value = 1 })
function resetFilters() { searchQuery.value = ''; scope.value = ''; page.value = 1 }

const filtered = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const key = (sortKey.value === 'position' ? 'position' : 'name') as 'name' | 'position'
  return rows.value
    .filter(e => (scope.value !== 'confirm' || e.toConfirm.length) && (scope.value !== 'never' || !e.assessed)
      && (!q || e.name.toLowerCase().includes(q) || e.position.toLowerCase().includes(q)))
    .sort((a, b) => (sortDir.value === 'asc' ? 1 : -1) * a[key].localeCompare(b[key]))
})
const pageItems = computed(() => filtered.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))
</script>
