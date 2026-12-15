<template>
  <div class="flex flex-col py-1">
    <div v-for="(r, i) in sorted" :key="r.id" class="flex items-start gap-3 relative pb-4 last:pb-0">
      <div v-if="i < sorted.length - 1" class="absolute left-[11px] top-6 w-0.5 h-[calc(100%-8px)] bg-border z-0"></div>

      <div class="w-6 h-6 rounded-full flex items-center justify-center shrink-0 relative z-[1] border-2 border-current" :class="STATUS[r.status].dot">
        <component :is="STATUS[r.status].icon" class="w-3 h-3" />
      </div>

      <div class="flex flex-col gap-1.5 pt-0.5 flex-1 min-w-0">
        <div class="flex items-center gap-2 flex-wrap">
          <UserAvatar :name="r.requesterName" size="sm" />
          <span class="text-[13px] font-semibold text-foreground">{{ r.requesterName }}</span>
          <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-neutral-bg text-neutral whitespace-nowrap">
            {{ r.kind === 'Cancel' ? 'Demande d’annulation' : 'Demande de modification' }}
          </span>
          <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap" :class="STATUS[r.status].chip">{{ STATUS[r.status].label }}</span>
          <span class="text-[11px] text-muted-foreground ml-auto whitespace-nowrap">{{ formatStamp(r.createdAt) }}</span>
        </div>

        <div class="text-xs italic bg-background border-l-2 border-border px-2 py-1 rounded-r">"{{ r.message }}"</div>

        <div v-if="r.resolutionNote" class="text-xs rounded-md border border-border bg-background px-2.5 py-1.5">
          <div class="text-[10px] uppercase tracking-wide text-muted-foreground">Réponse des RH</div>
          <div>{{ r.resolutionNote }}</div>
        </div>

        <button v-if="r.status === 'Pending' && canDecline" type="button" class="self-start text-xs text-danger underline cursor-pointer" @click="emit('decline', r.id)">
          Ne pas donner suite
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Hourglass, CheckCheck, XCircle } from 'lucide-vue-next'
import UserAvatar from '../ui/UserAvatar.vue'
import type { LeaveChangeRequest } from '../../types'

const props = defineProps<{ requests: LeaveChangeRequest[]; canDecline: boolean }>()
const emit = defineEmits<{ (e: 'decline', id: string): void }>()
const sorted = computed(() => [...props.requests].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()))

const STATUS = {
  Pending:  { label: 'En attente', icon: Hourglass,  dot: 'text-info bg-info-bg',       chip: 'bg-info-bg text-info' },
  Done:     { label: 'Traitée',    icon: CheckCheck, dot: 'text-success bg-success-bg', chip: 'bg-success-bg text-success' },
  Declined: { label: 'Refusée',    icon: XCircle,    dot: 'text-danger bg-danger-bg',   chip: 'bg-danger-bg text-danger' },
} as const

function formatStamp(iso: string): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
</script>
