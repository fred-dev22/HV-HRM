<template>
  <div class="flex flex-col py-1">
    <div v-for="(c, i) in sorted" :key="c.id" class="flex items-start gap-3 relative pb-4 last:pb-0">
      <div v-if="i < sorted.length - 1" class="absolute left-[11px] top-6 w-0.5 h-[calc(100%-8px)] bg-border z-0"></div>

      <div class="w-6 h-6 rounded-full flex items-center justify-center shrink-0 relative z-[1] border-2 border-current" :class="look(c.action).dot">
        <component :is="look(c.action).icon" class="w-3 h-3" />
      </div>

      <div class="flex flex-col gap-1.5 pt-0.5 flex-1 min-w-0">
        <div class="flex items-center gap-2 flex-wrap">
          <UserAvatar :name="c.actorName" size="sm" />
          <span class="text-[13px] font-semibold text-foreground">{{ c.actorName }}</span>
          <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-neutral-bg text-neutral whitespace-nowrap">RH</span>
          <span class="text-[11px] text-muted-foreground ml-auto whitespace-nowrap">{{ formatStamp(c.createdAt) }}</span>
        </div>

        <div class="text-xs font-medium" :class="look(c.action).text">{{ look(c.action).label }}</div>

        <div v-if="hasDateChange(c)" class="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2 text-xs">
          <div class="rounded-md border border-border bg-background px-2.5 py-1.5">
            <div class="text-[10px] uppercase tracking-wide text-muted-foreground">Avant</div>
            <div class="font-medium">{{ formatDate(c.before!.start) }} au {{ formatDate(c.before!.end) }}</div>
            <div class="text-muted-foreground">{{ c.before!.days }} jour(s)</div>
          </div>
          <div class="flex items-center text-muted-foreground"><ArrowRight class="w-4 h-4" /></div>
          <div class="rounded-md border px-2.5 py-1.5" :class="look(c.action).box">
            <div class="text-[10px] uppercase tracking-wide text-muted-foreground">Après</div>
            <div class="font-medium">{{ formatDate(c.after!.start) }} au {{ formatDate(c.after!.end) }}</div>
            <div class="text-muted-foreground">{{ c.after!.days }} jour(s)</div>
          </div>
        </div>

        <div v-if="c.daysRestored > 0" class="inline-flex items-center gap-1 self-start text-[11px] font-semibold px-2 py-0.5 rounded-full bg-success-bg text-success">
          <Undo2 class="w-3 h-3" /> {{ c.daysRestored }} jour(s) rendu(s) au solde
        </div>

        <div class="text-xs text-muted-foreground italic bg-background border-l-2 border-border px-2 py-1 rounded-r">Motif : "{{ c.reason }}"</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { ArrowRight, Ban, Scissors, Pencil, RefreshCw, Undo2, Circle } from 'lucide-vue-next'
import UserAvatar from '../ui/UserAvatar.vue'
import { formatDate } from '../../lib/date'
import type { LeaveChange } from '../../types'

const props = defineProps<{ changes: LeaveChange[] }>()
// Ordre chronologique : la plus ancienne action en haut, comme l'historique de validation.
const sorted = computed(() => [...props.changes].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()))

const LOOKS: Record<string, { label: string; icon: typeof Circle; dot: string; text: string; box: string }> = {
  Cancelled:    { label: 'Congé annulé',                          icon: Ban,       dot: 'text-danger bg-danger-bg',   text: 'text-danger',  box: 'border-danger bg-danger-bg' },
  Shortened:    { label: 'Congé raccourci',                       icon: Scissors,  dot: 'text-warning bg-warning-bg', text: 'text-warning', box: 'border-warning bg-warning-bg' },
  Modified:     { label: 'Congé modifié',                         icon: Pencil,    dot: 'text-info bg-info-bg',       text: 'text-info',    box: 'border-info bg-info-bg' },
  Revalidation: { label: 'Dates modifiées, renvoi en validation', icon: RefreshCw, dot: 'text-info bg-info-bg',       text: 'text-info',    box: 'border-info bg-info-bg' },
}
function look(action: string) {
  return LOOKS[action] ?? { label: action, icon: Circle, dot: 'text-neutral bg-neutral-bg', text: 'text-muted-foreground', box: 'border-border bg-background' }
}
function hasDateChange(c: LeaveChange) {
  return !!(c.before && c.after && (c.before.start !== c.after.start || c.before.end !== c.after.end || c.before.days !== c.after.days))
}
function formatStamp(iso: string): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
</script>
