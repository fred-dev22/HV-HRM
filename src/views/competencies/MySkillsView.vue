<template>
  <div class="px-7 py-6 max-sm:px-4 flex flex-col gap-4">
    <div>
      <h1 class="text-xl font-bold text-foreground">Mes compétences</h1>
      <p class="text-[13px] text-muted-foreground mt-0.5">{{ store.team.length ? 'Mon profil, mes évaluations et celles de mon équipe' : 'Mon profil et mes évaluations' }}</p>
    </div>

    <div class="flex gap-1.5 border-b border-border">
      <button
        v-for="t in tabs" :key="t.key"
        class="px-3.5 py-2 text-[13px] font-medium border-b-2 -mb-px transition-colors"
        :class="tab === t.key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'"
        @click="tab = t.key"
      >{{ t.label }}</button>
    </div>

    <SkeletonLoader v-if="store.loading.mine" type="table" :lines="5" />

    <div v-else-if="tab === 'profile'" class="max-w-3xl">
      <ProfilePanel v-if="store.profile" :profile="store.profile" editable />
    </div>

    <div v-else-if="tab === 'evaluations'" class="max-w-3xl">
      <p v-if="!store.evaluations.length" class="text-[13px] text-muted-foreground">Aucune évaluation pour le moment.</p>
      <div v-else class="bg-card border border-border rounded-md divide-y divide-border">
        <button v-for="e in store.evaluations" :key="e.id" type="button" class="w-full flex items-center gap-3 px-4 py-3 text-left text-[13px] hover:bg-background flex-wrap" @click="evaluating = e.id">
          <span class="flex-1 min-w-[180px] text-foreground font-medium">{{ e.title }}</span>
          <span class="text-muted-foreground text-[12px]">{{ e.count }} compétence(s)<template v-if="e.endDate"> · avant le {{ formatDate(e.endDate) }}</template></span>
          <span class="text-[12px]" :class="e.open ? 'text-warning' : 'text-muted-foreground'">{{ EVALUATION_STATUS_LABELS[e.status] }}</span>
        </button>
      </div>
    </div>

    <div v-else class="max-w-3xl bg-card border border-border rounded-md divide-y divide-border">
      <button v-for="m in store.team" :key="m.employeeId" type="button" class="w-full flex items-center gap-3 px-4 py-3 text-left text-[13px] hover:bg-background flex-wrap" @click="memberId = m.employeeId">
        <span class="flex-1 min-w-[180px] text-foreground font-medium">{{ m.name }}</span>
        <span class="text-muted-foreground text-[12px]">{{ m.position }}</span>
        <span class="text-[12px]" :class="m.toConfirm.length ? 'text-warning' : 'text-muted-foreground'">
          {{ m.toConfirm.length ? 'Évaluation à confirmer' : `${m.assessed} compétence(s) évaluée(s)` }}
        </span>
      </button>
    </div>

    <EvaluationModal v-if="evaluating" :evaluation-id="evaluating" @close="evaluating = null" />
    <ProfileModal v-if="member" :employee="member" @close="memberId = null" />
  </div>
</template>

<script setup lang="ts">
/** Espace du collaborateur et du manager (COM02-US01, US03, US04). */
import { ref, computed, onMounted } from 'vue'
import ProfilePanel from '../../components/competencies/ProfilePanel.vue'
import ProfileModal from '../../components/competencies/ProfileModal.vue'
import EvaluationModal from '../../components/competencies/EvaluationModal.vue'
import { SkeletonLoader } from '../../components'
import { formatDate } from '../../lib/date'
import { loadAll } from '../../lib/runAction'
import { useSkillStore, EVALUATION_STATUS_LABELS } from '../../stores/skills'

const store = useSkillStore()
onMounted(() => loadAll(() => store.fetchMine()))

type Tab = 'profile' | 'evaluations' | 'team'
const tab = ref<Tab>('profile')
const tabs = computed(() => {
  const open = store.evaluations.filter(e => e.open).length
  const toConfirm = store.team.reduce((n, m) => n + m.toConfirm.length, 0)
  const list: { key: Tab; label: string }[] = [
    { key: 'profile', label: 'Mon profil' },
    { key: 'evaluations', label: open ? `Mes évaluations (${open} à faire)` : 'Mes évaluations' },
  ]
  if (store.team.length) list.push({ key: 'team', label: toConfirm ? `Mon équipe (${toConfirm} à confirmer)` : 'Mon équipe' })
  return list
})

const evaluating = ref<string | null>(null)
const memberId = ref<string | null>(null)
const member = computed(() => store.team.find(m => m.employeeId === memberId.value) ?? null)
</script>
