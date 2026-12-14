<script setup lang="ts">
/**
 * Modification et annulation d'un congé déjà validé ou consommé, réservées aux
 * RH (droit CONGE_MODIFIER_VALIDE), décision GDP du 11/12. Chaque fenêtre
 * affiche, avant de confirmer, ce qui sera fait au solde : jours restitués,
 * jours qui restent consommés, solde avant et après. Le motif est obligatoire
 * et l'action est tracée dans l'historique du congé.
 */
import { computed, reactive, watch } from 'vue'
import { Ban, Pencil } from 'lucide-vue-next'
import ModalShell from '../ui/ModalShell.vue'
import * as cls from '../../lib/formClasses'
import { formatDate } from '../../lib/date'
import { useLeaveRequestStore, type HrCancelPreview, type HrModifyPreview } from '../../stores/leaveRequests'
import { useAuthStore } from '../../stores/auth'
import type { LeaveRequest } from '../../types'

const props = defineProps<{ leave: LeaveRequest }>()
const store = useLeaveRequestStore()
const auth = useAuthStore()

const btn = 'px-2.5 py-[5px] rounded text-xs font-medium cursor-pointer whitespace-nowrap inline-flex items-center gap-1 transition-colors'
const allowed = computed(() =>
  auth.hasPermission('CONGE_MODIFIER_VALIDE') && ['Approved', 'Consumed'].includes(props.leave.status))

const jours = (n: number) => `${n} jour${n > 1 ? 's' : ''}`
const today = () => {
  const t = new Date()
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

/* ── Annulation ───────────────────────────────────────────────── */
const cancelModal = reactive({
  open: false, from: '', motif: '', error: '', busy: false, preview: null as HrCancelPreview | null,
})
async function refreshCancel() {
  cancelModal.error = ''
  try {
    cancelModal.preview = await store.hrCancel(props.leave.id, { Preview: true, EffectiveFrom: cancelModal.from || undefined }) as HrCancelPreview
  } catch {
    cancelModal.preview = null
    cancelModal.error = store.error ?? 'Impossible de calculer l’effet sur le solde'
  }
}
function openCancel() {
  Object.assign(cancelModal, { open: true, from: today() < props.leave.startDate ? props.leave.startDate : today(), motif: '', error: '', preview: null })
  refreshCancel()
}
watch(() => cancelModal.from, () => { if (cancelModal.open) refreshCancel() })
const cancelText = computed(() => {
  const p = cancelModal.preview
  if (!p) return []
  if (p.action === 'Cancelled') {
    return [
      `Le congé sera annulé en entier (${jours(p.totalDays)}).`,
      `${jours(p.restoredDays)} seront restitués au solde.`,
    ]
  }
  return [
    `${jours(p.keptDays)} déjà pris resteront consommés et ne seront pas restitués.`,
    `${jours(p.restoredDays)} seront restitués au solde.`,
    `Le congé se terminera le ${formatDate(p.newEndDate ?? '')}.`,
  ]
})
async function confirmCancel() {
  if (cancelModal.motif.trim().length < 3) { cancelModal.error = 'Le motif est obligatoire'; return }
  cancelModal.busy = true
  try {
    await store.hrCancel(props.leave.id, { Motif: cancelModal.motif.trim(), EffectiveFrom: cancelModal.from || undefined })
    cancelModal.open = false
  } catch {
    cancelModal.error = store.error ?? 'Impossible d’annuler ce congé'
  } finally {
    cancelModal.busy = false
  }
}

/* ── Modification ─────────────────────────────────────────────── */
const modifyModal = reactive({
  open: false, startDate: '', startPeriod: 'full', endDate: '', endPeriod: 'full', reason: '', motif: '',
  error: '', busy: false, preview: null as HrModifyPreview | null,
})
function modifyBody() {
  return {
    StartDate: modifyModal.startDate, StartPeriod: modifyModal.startPeriod,
    EndDate: modifyModal.endDate, EndPeriod: modifyModal.endPeriod, Reason: modifyModal.reason,
  }
}
let previewTimer: ReturnType<typeof setTimeout> | undefined
async function refreshModify() {
  modifyModal.error = ''
  try {
    modifyModal.preview = await store.hrModify(props.leave.id, { ...modifyBody(), Preview: true }) as HrModifyPreview
  } catch {
    modifyModal.preview = null
    // "Aucune modification" n'est pas une erreur tant que rien n'a été changé.
    const msg = store.error ?? ''
    modifyModal.error = msg.startsWith('Aucune modification') ? '' : msg
  }
}
function openModify() {
  const l = props.leave
  Object.assign(modifyModal, {
    open: true, startDate: l.startDate, startPeriod: l.startPeriod, endDate: l.endDate, endPeriod: l.endPeriod,
    reason: l.reason ?? '', motif: '', error: '', preview: null,
  })
}
watch(
  () => [modifyModal.startDate, modifyModal.startPeriod, modifyModal.endDate, modifyModal.endPeriod, modifyModal.reason] as const,
  () => {
    if (!modifyModal.open) return
    clearTimeout(previewTimer)
    previewTimer = setTimeout(refreshModify, 250)
  },
)
const modifyText = computed(() => {
  const p = modifyModal.preview
  if (!p) return []
  if (!p.needsRevalidation) return ['Aucun effet sur le solde. La modification s’applique tout de suite.']
  return [
    'La modification sera soumise au valideur de l’employé. Le congé repasse en validation.',
    `Les ${jours(p.oldDays)} actuels sont rendus au solde maintenant, puis les ${jours(p.newDays)} du nouveau congé seront déduits à la validation.`,
  ]
})
async function confirmModify() {
  if (modifyModal.motif.trim().length < 3) { modifyModal.error = 'Le motif est obligatoire'; return }
  modifyModal.busy = true
  try {
    await store.hrModify(props.leave.id, { ...modifyBody(), Motif: modifyModal.motif.trim() })
    modifyModal.open = false
  } catch {
    modifyModal.error = store.error ?? 'Impossible de modifier ce congé'
  } finally {
    modifyModal.busy = false
  }
}
</script>

<template>
  <template v-if="allowed">
    <button :class="btn + ' bg-info-bg text-info hover:brightness-95'" @click="openModify"><Pencil class="w-3.5 h-3.5" /> Modifier (RH)</button>
    <button :class="btn + ' bg-danger-bg text-danger hover:brightness-95'" @click="openCancel"><Ban class="w-3.5 h-3.5" /> Annuler (RH)</button>
  </template>

  <!-- Annulation par les RH -->
  <ModalShell :open="cancelModal.open" :title="`Annuler le congé de ${leave.employeeName}`" max-width="max-w-[480px]" @close="cancelModal.open = false">
    <div class="text-[13px] text-muted-foreground mb-3">
      Congé du {{ formatDate(leave.startDate) }} au {{ formatDate(leave.endDate) }} ({{ jours(leave.daysCount) }}).
    </div>
    <label :class="cls.fieldLabel">Annuler à partir du</label>
    <input type="date" v-model="cancelModal.from" :min="leave.startDate" :max="leave.endDate" :class="cls.fieldInput" />
    <div v-if="cancelModal.preview" class="mt-3 rounded-md bg-warning-bg px-3 py-2.5 text-[13px] text-foreground space-y-1">
      <div v-for="line in cancelText" :key="line">{{ line }}</div>
      <div class="font-medium pt-1">Solde : {{ cancelModal.preview.balanceBefore }} → {{ cancelModal.preview.balanceAfter }} jour(s)</div>
    </div>
    <label :class="cls.fieldLabel + ' mt-3 block'">Motif *</label>
    <textarea v-model="cancelModal.motif" :class="cls.fieldTextarea" rows="3" placeholder="Pourquoi ce congé est-il annulé ?"></textarea>
    <div v-if="cancelModal.error" :class="cls.fieldError">{{ cancelModal.error }}</div>
    <template #footer>
      <button :class="cls.btnDestructive" :disabled="cancelModal.busy || !cancelModal.preview" @click="confirmCancel">Confirmer l'annulation</button>
      <button :class="cls.btnOutline" @click="cancelModal.open = false">Fermer</button>
    </template>
  </ModalShell>

  <!-- Modification par les RH -->
  <ModalShell :open="modifyModal.open" :title="`Modifier le congé de ${leave.employeeName}`" max-width="max-w-[520px]" @close="modifyModal.open = false">
    <div :class="cls.fieldRow">
      <div :class="cls.field">
        <label :class="cls.fieldLabel">Date de début</label>
        <input type="date" v-model="modifyModal.startDate" :class="cls.fieldInput" />
        <select v-model="modifyModal.startPeriod" :class="cls.fieldSelect">
          <option value="full">Journée entière</option><option value="am">Matin</option><option value="pm">Après-midi</option>
        </select>
      </div>
      <div :class="cls.field">
        <label :class="cls.fieldLabel">Date de fin</label>
        <input type="date" v-model="modifyModal.endDate" :min="modifyModal.startDate" :class="cls.fieldInput" />
        <select v-model="modifyModal.endPeriod" :class="cls.fieldSelect">
          <option value="full">Journée entière</option><option value="am">Matin</option><option value="pm">Après-midi</option>
        </select>
      </div>
    </div>
    <label :class="cls.fieldLabel + ' mt-3 block'">Commentaire du congé <span :class="cls.fieldOptional">(appliqué sans revalidation)</span></label>
    <textarea v-model="modifyModal.reason" :class="cls.fieldTextarea" rows="2"></textarea>
    <div v-if="modifyModal.preview" class="mt-3 rounded-md bg-warning-bg px-3 py-2.5 text-[13px] text-foreground space-y-1">
      <div v-for="line in modifyText" :key="line">{{ line }}</div>
      <div v-if="modifyModal.preview.needsRevalidation" class="font-medium pt-1">
        Solde : {{ modifyModal.preview.balanceBefore }} → {{ modifyModal.preview.balanceAfter }} jour(s) maintenant,
        puis {{ modifyModal.preview.balanceAfterApproval }} après validation
      </div>
    </div>
    <label :class="cls.fieldLabel + ' mt-3 block'">Motif de la modification *</label>
    <textarea v-model="modifyModal.motif" :class="cls.fieldTextarea" rows="2" placeholder="Pourquoi ce congé est-il modifié ?"></textarea>
    <div v-if="modifyModal.error" :class="cls.fieldError">{{ modifyModal.error }}</div>
    <template #footer>
      <button :class="cls.btnPrimary" :disabled="modifyModal.busy || !modifyModal.preview" @click="confirmModify">Confirmer la modification</button>
      <button :class="cls.btnOutline" @click="modifyModal.open = false">Fermer</button>
    </template>
  </ModalShell>
</template>
