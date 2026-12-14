<template>
  <ListPageLayout
    title="Campagnes d'évaluation"
    :subtitle="`${store.campaigns.length} campagne(s)`"
    :columns="columns"
    :items="pageItems"
    :total="filtered.length"
    :total-text="`${filtered.length} campagne(s)`"
    :loading="store.loading.campaigns"
    search-placeholder="Rechercher une campagne…"
    :page-size-options="[15, 25, 50]"
    v-model:search-query="searchQuery"
    v-model:page="page"
    v-model:page-size="pageSize"
    @reset-filters="searchQuery = ''"
    @open-card="open"
  >
    <template #header-actions>
      <button :class="L.btnPrimary" @click="openId = ''"><Plus class="w-4 h-4" /> Nouvelle campagne</button>
    </template>

    <template #cell-name="{ item }"><span class="font-medium text-foreground text-xs truncate">{{ item.name }}</span></template>
    <template #cell-period="{ item }"><span class="text-muted-foreground text-xs">{{ formatDate(item.startDate) }} au {{ formatDate(item.endDate) }}</span></template>
    <template #cell-status="{ item }"><span class="text-xs" :class="item.status === 'open' ? 'text-success' : 'text-muted-foreground'">{{ STATUS[item.status as Campaign['status']] }}</span></template>
    <template #cell-participation="{ item }"><span class="text-muted-foreground text-xs">{{ participation(item) }}</span></template>

    <template #details-panel="{ item }">
      <div class="flex flex-col gap-3.5">
        <div class="text-sm font-semibold text-foreground">{{ item.name }}</div>
        <div class="text-[12px] text-foreground">{{ STATUS[item.status as Campaign['status']] }} · {{ participation(item) }}</div>
        <button :class="L.btnPrimary" class="w-full justify-center" @click="open(item)">Ouvrir</button>
      </div>
    </template>

    <template #empty>
      <CalendarCheck class="w-8 h-8" />
      <p class="text-[13px]">Aucune campagne</p>
    </template>

    <CampaignModal v-if="openId !== null" :campaign-id="openId || null" @close="openId = null" />
  </ListPageLayout>
</template>

<script setup lang="ts">
/** Campagnes d'evaluation des competences (COM02-US02). */
import { ref, computed, watch, onMounted } from 'vue'
import { Plus, CalendarCheck } from 'lucide-vue-next'
import { ListPageLayout } from '../../components'
import type { ListColumn } from '../../components/shared/ListPageLayout.vue'
import CampaignModal from '../../components/competencies/CampaignModal.vue'
import * as L from '../../lib/listClasses'
import { formatDate } from '../../lib/date'
import { loadAll } from '../../lib/runAction'
import { useSkillStore, type Campaign } from '../../stores/skills'

const store = useSkillStore()
onMounted(() => loadAll(() => store.fetchCampaigns()))

const STATUS = { draft: 'En préparation', open: 'En cours', closed: 'Clôturée' } as const
const participation = (c: Campaign) => (c.participants ? `${Math.round((c.done / c.participants) * 100)} % (${c.done}/${c.participants})` : '')

// null = fermee, '' = nouvelle campagne.
const openId = ref<string | null>(null)
function open(item: Campaign) { openId.value = item.id }

const columns: ListColumn[] = [
  { key: 'name', label: 'Campagne', hideable: false, width: 260 },
  { key: 'period', label: 'Période', width: 200 },
  { key: 'status', label: 'Statut', width: 130 },
  { key: 'participation', label: 'Participation', width: 150 },
]

const searchQuery = ref('')
const page = ref(1)
const pageSize = ref(15)
watch([searchQuery, pageSize], () => { page.value = 1 })

const filtered = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return store.campaigns.filter(c => !q || c.name.toLowerCase().includes(q))
})
const pageItems = computed(() => filtered.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))
</script>
