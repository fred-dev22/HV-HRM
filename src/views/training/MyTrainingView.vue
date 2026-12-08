<template>
  <div class="px-7 py-6">
    <div :class="L.pageHeader">
      <div>
        <div :class="L.pageTitle">Formations lancées</div>
        <div :class="L.pageSub">Les prochaines sessions de formation de l'entreprise. Demandez à y participer : la RH valide votre inscription.</div>
      </div>
    </div>

    <div v-if="loading" class="text-[13px] text-muted-foreground mt-4">Chargement…</div>
    <div v-else-if="sessions.length === 0" :class="L.emptyState">
      <GraduationCap class="w-8 h-8" />
      <p class="text-[13px]">Aucune formation planifiée pour le moment.</p>
    </div>
    <div v-else class="grid grid-cols-2 gap-3 max-md:grid-cols-1 mt-2">
      <div v-for="s in sessions" :key="s.id" :class="[L.card, 'flex flex-col gap-2']">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="text-sm font-semibold text-foreground">{{ s.courseTitle }}</div>
            <div class="text-[11px] text-muted-foreground mt-0.5">
              {{ formatDate(s.scheduledAt) }} au {{ formatDate(s.endAt) }} · {{ s.mode === 'VideoCall' ? 'Visioconférence' : (s.location || 'Présentiel') }}
            </div>
          </div>
          <span class="text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap bg-tint text-primary shrink-0">{{ s.referenceCode }}</span>
        </div>
        <div class="text-[12px] text-muted-foreground">Formateur : {{ s.trainerName }} · {{ s.enrolledCount }}/{{ s.capacity }} places occupées</div>
        <div class="flex items-center gap-3 mt-1">
          <span v-if="s.myEnrollmentStatus" class="text-[12px] font-medium" :class="statusClass(s.myEnrollmentStatus)">{{ statusLabel(s.myEnrollmentStatus) }}</span>
          <button v-else :class="L.btnPrimary" :disabled="s.enrolledCount >= s.capacity" @click="request(s)">
            <Send class="w-3.5 h-3.5" /> {{ s.enrolledCount >= s.capacity ? 'Session complète' : 'Demander à participer' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * Espace employé / manager, module Formation : liste des formations lancées
 * (sessions planifiées à venir) et demande de participation. Aucune
 * permission Formation n'est nécessaire, la RH approuve ensuite l'inscription.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { onDomainChanged } from '../../lib/realtime'
import { useClearNotificationsForPage } from '../../composables/useClearNotificationsForPage'
import { GraduationCap, Send } from 'lucide-vue-next'
import * as L from '../../lib/listClasses'
import { formatDate } from '../../lib/date'
import { api, getApiErrorMessage } from '../../lib/api'
import { confirmDialog } from '../../lib/confirm'
import { withToast } from '../../lib/withToast'

interface MySession {
  id: string; referenceCode: string; courseTitle: string; scheduledAt: string; endAt: string
  mode: string; location?: string; trainerName: string; capacity: number; enrolledCount: number
  myEnrollmentStatus?: string
}

const sessions = ref<MySession[]>([])
const loading = ref(true)

async function load() {
  try {
    const { data } = await api.get<MySession[]>('/training/my/sessions')
    sessions.value = data
  } catch (err) {
    sessions.value = []
    console.error(getApiErrorMessage(err, 'Impossible de charger les formations'))
  } finally {
    loading.value = false
  }
}
// Une session creee, une inscription confirmee... : la liste se relit toute seule.
let stopListening: (() => void) | null = null
onMounted(() => { void load(); stopListening = onDomainChanged('training', () => { void load() }) })
onBeforeUnmount(() => stopListening?.())
useClearNotificationsForPage('/employee/training')

const STATUS_LABELS: Record<string, string> = {
  Requested: 'Demande envoyée, en attente de la RH',
  Approved: 'Inscription confirmée',
  Attended: 'Formation suivie',
}
function statusLabel(s: string) { return STATUS_LABELS[s] ?? s }
function statusClass(s: string) { return s === 'Requested' ? 'text-warning' : 'text-success' }

async function request(s: MySession) {
  if (!(await confirmDialog(`Demander à participer à « ${s.courseTitle} » ?`, { danger: false }))) return
  await withToast('Envoi de la demande…', async () => { await api.post(`/training/my/sessions/${s.id}/request`) }, () => 'Demande impossible')
  await load()
}
</script>
