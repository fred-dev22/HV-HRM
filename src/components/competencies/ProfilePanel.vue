<script setup lang="ts">
/** Profil de competences d'un collaborateur. Modifiable par lui seul. */
import { ref } from 'vue'
import { Plus, Pencil, Paperclip } from 'lucide-vue-next'
import AchievementModal from './AchievementModal.vue'
import * as cls from '../../lib/formClasses'
import { formatDate } from '../../lib/date'
import { useAttachmentStore } from '../../stores/attachments'
import { useToastStore } from '../../stores/toast'
import type { Achievement, Profile } from '../../stores/skills'

const props = defineProps<{ profile: Profile; editable?: boolean }>()
const attachments = useAttachmentStore()

const editing = ref<{ kind: Achievement['kind']; achievement: Achievement | null } | null>(null)

const sections: { kind: Achievement['kind']; title: string; add: string }[] = [
  { kind: 'diploma', title: 'Diplômes et certifications', add: 'Ajouter un diplôme' },
  { kind: 'experience', title: 'Expériences et projets', add: 'Ajouter une expérience' },
]
const itemsOf = (kind: Achievement['kind']) => props.profile.achievements.filter(a => a.kind === kind)
const today = new Date().toISOString().slice(0, 10)

function period(a: Achievement) {
  const parts = a.kind === 'diploma'
    ? [a.endDate && `obtenu le ${formatDate(a.endDate)}`, a.validUntil && `valable jusqu'au ${formatDate(a.validUntil)}`]
    : [a.startDate && `du ${formatDate(a.startDate)}`, a.endDate && `au ${formatDate(a.endDate)}`]
  return parts.filter(Boolean).join(' ')
}

// Ouvre le justificatif d'un element (le premier fichier depose).
async function openProof(a: Achievement) {
  await attachments.fetchByEntity('EmployeeAchievement', a.id)
  const file = attachments.forEntity('EmployeeAchievement', a.id)[0]
  if (file) await attachments.open(file)
  else useToastStore().error('Aucun justificatif déposé')
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <section>
      <h3 class="text-[13px] font-semibold text-foreground mb-2">Compétences</h3>
      <p v-if="!profile.competencies.length" class="text-[12px] text-muted-foreground">Profil vierge : les niveaux apparaîtront après une première évaluation.</p>
      <div v-else class="border border-border rounded-md divide-y divide-border">
        <div v-for="c in profile.competencies" :key="c.competencyId" class="flex items-center gap-3 px-3 py-2 text-[12px] flex-wrap">
          <span class="flex-1 min-w-[140px] text-foreground font-medium">{{ c.name }}</span>
          <span :class="c.expectedLevel && c.level < c.expectedLevel ? 'text-warning' : 'text-foreground'">{{ c.levelLabel || 'Non évaluée' }}</span>
          <span v-if="c.expectedLabel" class="text-muted-foreground">attendu : {{ c.expectedLabel }}</span>
          <span v-if="c.assessedAt" class="text-muted-foreground">le {{ formatDate(c.assessedAt) }}</span>
        </div>
      </div>
    </section>

    <section v-for="s in sections" :key="s.kind">
      <div class="flex items-center justify-between gap-3 mb-2">
        <h3 class="text-[13px] font-semibold text-foreground">{{ s.title }}</h3>
        <button v-if="editable" type="button" :class="cls.btnOutline" @click="editing = { kind: s.kind, achievement: null }">
          <Plus class="w-4 h-4" /> {{ s.add }}
        </button>
      </div>
      <p v-if="!itemsOf(s.kind).length" class="text-[12px] text-muted-foreground">Rien pour le moment.</p>
      <div v-else class="border border-border rounded-md divide-y divide-border">
        <div v-for="a in itemsOf(s.kind)" :key="a.id" class="flex items-start gap-3 px-3 py-2 text-[12px]">
          <div class="flex-1 min-w-0">
            <div class="text-foreground font-medium">
              {{ a.title }}
              <span v-if="a.validUntil && a.validUntil < today" class="text-danger font-normal">(expiré)</span>
            </div>
            <div class="text-muted-foreground">{{ [a.organization, period(a), a.competencyName].filter(Boolean).join(' · ') }}</div>
            <div v-if="a.description" class="text-muted-foreground">{{ a.description }}</div>
          </div>
          <button type="button" class="text-muted-foreground hover:text-foreground" :aria-label="`Justificatif de ${a.title}`" title="Justificatif" @click="openProof(a)">
            <Paperclip class="w-4 h-4" />
          </button>
          <button v-if="editable" type="button" class="text-muted-foreground hover:text-foreground" :aria-label="`Modifier ${a.title}`" title="Modifier" @click="editing = { kind: a.kind, achievement: a }">
            <Pencil class="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>

    <section v-if="profile.history.length">
      <h3 class="text-[13px] font-semibold text-foreground mb-2">Historique des niveaux</h3>
      <div class="border border-border rounded-md divide-y divide-border">
        <div v-for="(h, i) in profile.history" :key="i" class="px-3 py-2 text-[12px]">
          <span class="text-muted-foreground mr-2">{{ formatDate(h.date) }}</span>
          <span class="text-foreground font-medium mr-1">{{ h.name }} : {{ h.levelLabel }}</span>
          <span class="text-muted-foreground"> (auto-évaluation : {{ h.selfLevel }}) · {{ h.campaign }}<template v-if="h.reviewer"> · confirmé par {{ h.reviewer }}</template></span>
          <div v-if="h.comment" class="text-muted-foreground">{{ h.comment }}</div>
        </div>
      </div>
    </section>

    <AchievementModal v-if="editing" :kind="editing.kind" :achievement="editing.achievement" @close="editing = null" />
  </div>
</template>
