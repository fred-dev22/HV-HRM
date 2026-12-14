<script setup lang="ts">
/**
 * Fiche d'une demande d'absence (lecture / édition) — sur CardModalShell,
 * pattern frontdesk. Navigateur de N° à gauche, barre d'actions métier, mode
 * lecture par défaut ; édition possible pour les brouillons.
 */
import { ref, computed, watch } from 'vue'
import { TriangleAlert, Paperclip, Upload, Download, Trash2 } from 'lucide-vue-next'
import CardModalShell from '../shared/CardModalShell.vue'
import ModalShell from '../ui/ModalShell.vue'
import StatusPill from '../ui/StatusPill.vue'
import UserAvatar from '../ui/UserAvatar.vue'
import ValidationTimeline from '../ui/ValidationTimeline.vue'
import FormSection from '../ui/form-field/FormSection.vue'
import SearchableDropdown from '../ui/SearchableDropdown.vue'
import AbsenceWorkflowActions from './AbsenceWorkflowActions.vue'
import * as cls from '../../lib/formClasses'
import { formatDate } from '../../lib/date'
import { useLeaveRequestStore } from '../../stores/leaveRequests'
import { useLeaveTypesStore } from '../../stores/leaveTypes'
import { useLeaveTransactionStore } from '../../stores/leaveTransactions'
import { useCalendarStore } from '../../stores/calendar'
import { useAttachmentStore, MAX_ATTACHMENT_BYTES, ATTACHMENT_TOO_LARGE_MESSAGE } from '../../stores/attachments'
import { useToastStore } from '../../stores/toast'
import { useAuthStore } from '../../stores/auth'
import { useEmployeeStore } from '../../stores/employees'
import { confirmDialog } from '../../lib/confirm'
import { calculateEndDate, getChargedDaysBetween, getWorkingDaysBetween } from '../../utils/calendar'
import type { LeaveRequest } from '../../types'

const props = defineProps<{
  /** Demandes de la liste courante (pour la navigation N°) */
  leaves: LeaveRequest[]
  /** Demande affichée */
  requestId: string
}>()

const emit = defineEmits<{ close: [] }>()

const store = useLeaveRequestStore()
const leaveTypesStore = useLeaveTypesStore()
const leaveTransactionStore = useLeaveTransactionStore()
const calendarStore = useCalendarStore()
const attachmentStore = useAttachmentStore()
const auth = useAuthStore()
const employeeStore = useEmployeeStore()
leaveTypesStore.fetchAll().catch(() => {})
employeeStore.fetchDirectory().catch(() => {})
// Toujours rafraîchi (pas de garde "si vide") : le solde utilisé pour
// l'avertissement "solde insuffisant" ci-dessous doit refléter les
// approbations décidées entre-temps, voir DashboardEmployee.vue.
leaveTransactionStore.fetchMyBalances()

function leaveNo(l: LeaveRequest) { return l.referenceCode }

// Une fois approuvee (ou tout statut derive), une demande ne doit plus
// pouvoir etre supprimee definitivement — meme regle cote backend
// (leave-request.service.ts softDelete). InApprovalN2+ inclus : y arriver
// implique qu'un validateur a deja approuve une etape (decision du 12/08).
const APPROVED_LINEAGE: LeaveRequest['status'][] = [
  'Approved', 'Consumed', 'Registered', 'Done', 'Regularized', 'InApprovalN2', 'InApprovalN3', 'InApprovalN4',
]

// Retour client du 23/09 : plus d'avertissement de préavis nulle part,
// noticeWarning()/formNoticeWarning() supprimées (elles l'affichaient ici).

const currentId = ref(props.requestId)
watch(() => props.requestId, (v) => { currentId.value = v; isEditMode.value = false })

const current = computed<LeaveRequest | null>(() => props.leaves.find(l => l.id === currentId.value) ?? null)
const currentIndex = computed(() => props.leaves.findIndex(l => l.id === currentId.value))
const hasPrev = computed(() => currentIndex.value > 0)
const hasNext = computed(() => currentIndex.value >= 0 && currentIndex.value < props.leaves.length - 1)

const sidebarItems = computed(() => props.leaves.map(l => ({ no: leaveNo(l), label: `${l.employeeName} · ${l.leaveTypeName}` })))
const currentNo = computed(() => (current.value ? leaveNo(current.value) : null))

// La liste passée en prop (mine/team/all) ne porte pas l'historique de
// validation — seul le détail (GET /leave-requests/:id) l'inclut.
const validationHistory = ref<LeaveRequest['validationHistory']>(undefined)
const changes = ref<LeaveRequest['changes']>(undefined)
const changeRequests = ref<LeaveRequest['changeRequests']>(undefined)
const declineModal = ref<{ open: boolean; id: string; note: string; error: string }>({ open: false, id: '', note: '', error: '' })
// Re-fetch aussi quand le statut de l'enregistrement courant change (ex :
// approbation depuis cette même fiche, currentId inchangé) — sinon
// l'historique reste figé sur son état d'ouverture jusqu'au rechargement.
watch(() => [currentId.value, current.value?.status] as const, async ([id]) => {
  validationHistory.value = undefined
  changes.value = undefined
  changeRequests.value = undefined
  if (!id) return
  try {
    const detail = await store.fetchOne(id)
    validationHistory.value = detail.validationHistory
    changes.value = detail.changes
    changeRequests.value = detail.changeRequests
  } catch {
    // silencieux : l'historique est une amélioration, pas bloquant pour la fiche
  }
}, { immediate: true })

// Justificatif (pièce jointe de la demande), voir stores/attachments.ts
// (upload vers SharePoint via /attachments). Disponible pour tous les types
// depuis le 28/09 ; isMedicalLeave distingue juste le workflow médical, où
// le document est exigé à la régularisation plutôt qu'à la soumission.
const isMedicalLeave = computed(() => {
  if (!current.value) return false
  const type = leaveTypesStore.leaveTypes.find(t => t.id === current.value!.leaveTypeId)
  return type?.workflowType === 'Medical'
})
watch(currentId, (id) => { if (id) attachmentStore.fetchByEntity('LeaveRequest', id).catch(() => {}) }, { immediate: true })
const attachments = computed(() => currentId.value ? attachmentStore.forEntity('LeaveRequest', currentId.value) : [])
const attachmentInput = ref<HTMLInputElement | null>(null)
function triggerAttachmentUpload() { attachmentInput.value?.click() }
async function onAttachmentSelected(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  ;(e.target as HTMLInputElement).value = ''
  if (!file || !currentId.value) return
  if (file.size > MAX_ATTACHMENT_BYTES) { useToastStore().error(ATTACHMENT_TOO_LARGE_MESSAGE); return }
  try {
    await attachmentStore.upload('LeaveRequest', currentId.value, file)
  } catch {
    // attachmentStore.error porte le message pour l'UI (toast)
  }
}
async function removeAttachment(id: string) {
  if (!currentId.value) return
  if (!(await confirmDialog('Supprimer ce justificatif ?'))) return
  try {
    await attachmentStore.remove(id, 'LeaveRequest', currentId.value)
  } catch {
    // attachmentStore.error porte le message pour l'UI (toast)
  }
}
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`
}

function goPrev() { if (hasPrev.value) { currentId.value = props.leaves[currentIndex.value - 1]!.id; isEditMode.value = false } }
function goNext() { if (hasNext.value) { currentId.value = props.leaves[currentIndex.value + 1]!.id; isEditMode.value = false } }
function selectSidebar(no: string) {
  const l = props.leaves.find(x => leaveNo(x) === no)
  if (l) { currentId.value = l.id; isEditMode.value = false }
}

/* ── Mode édition (brouillons uniquement) ───────────────────── */
const isEditMode = ref(false)
const canEdit = computed(() => current.value?.status === 'Draft' || current.value?.status === 'Returned')
const form = ref({
  leaveTypeId: '', startDate: '', startPeriod: 'full' as 'full' | 'am' | 'pm',
  endDate: '', endPeriod: 'full' as 'full' | 'am' | 'pm',
  interimEmployeeId: '', reason: '',
})
const saveError = ref('')
// Nombre de jours demandes (jours ouvres, hors week-end "avale"), saisissable : lie
// a la date de fin (retour client du 14/10) - modifier l'un recalcule l'autre.
const formDays = ref<number | null>(null)

const leaveTypeItems = computed(() => leaveTypesStore.activeTypes.map(lt => ({ id: lt.id, label: lt.name })))
// Meme regle qu'AbsenceCreate.vue (decision du 01/08) : pas de restriction
// d'entite sur l'interimaire, seul le beneficiaire est exclu.
const interimItems = computed(() =>
  employeeStore.directory
    .filter(e => e.id !== current.value?.employeeId)
    .map(e => ({
      id: e.id, label: e.name, sublabel: e.entityName, initials: e.avatarText, avatarColor: e.avatarBg,
      itemDisabled: e.status !== 'active',
      disabledReason: e.status !== 'active' ? 'compte désactivé' : undefined,
    })),
)

function enterEdit() {
  if (!current.value) return
  form.value = {
    leaveTypeId: current.value.leaveTypeId,
    startDate: current.value.startDate,
    startPeriod: current.value.startPeriod,
    endDate: current.value.endDate,
    endPeriod: current.value.endPeriod,
    interimEmployeeId: current.value.interimEmployeeId ?? '',
    reason: current.value.reason ?? '',
  }
  // Le calendrier qui pilote isNotWorkingDay/formWorkingDaysCount doit etre
  // celui DU BENEFICIAIRE (meme regle qu'AbsenceCreate.vue) — jamais
  // refetch si deja en memoire pour la bonne personne, mais on ne le sait
  // pas d'avance donc on le rejoue a chaque entree en edition.
  calendarStore.fetchCalendar(current.value.employeeId)
  formDays.value = daysFromDates()
  isEditMode.value = true
}

// Calendrier et regles du beneficiaire (utilises par les deux sens du calcul).
function beneficiaryCountsWeekend(): boolean {
  const isExpatriate = employeeStore.getById(current.value?.employeeId ?? '')?.isExpatriate ?? false
  return isExpatriate || currentType.value?.countWeekendAfterFriday === false
}
function daysFromDates(): number | null {
  const f = form.value
  if (!f.startDate || !f.endDate || f.endDate < f.startDate) return null
  const d = getWorkingDaysBetween(f.startDate, f.endDate, calendarStore.calendar, f.startPeriod, f.endPeriod, currentType.value?.countCalendarDays ?? false)
  return d > 0 ? d : null
}
// Date de fin / periode de fin / periode de debut modifiees : le nombre de jours suit.
function onDatesChange() { formDays.value = daysFromDates() }
// Nombre de jours (ou date de debut) modifie : la date de fin suit.
function onDaysChange() {
  const f = form.value
  const days = formDays.value
  if (!f.startDate || !days || days <= 0) return
  const r = calculateEndDate(f.startDate, days, calendarStore.calendar, f.startPeriod, beneficiaryCountsWeekend(), currentType.value?.countCalendarDays ?? false)
  f.endDate = r.endDate
  f.endPeriod = r.endPeriod
}
function cancelEdit() { isEditMode.value = false }
async function declineRequest() {
  if (declineModal.value.note.trim().length < 3) { declineModal.value.error = 'Le motif est obligatoire'; return }
  try {
    await store.declineChangeRequest(currentId.value, declineModal.value.id, declineModal.value.note.trim())
    declineModal.value.open = false
    const detail = await store.fetchOne(currentId.value)
    changeRequests.value = detail.changeRequests
  } catch {
    declineModal.value.error = store.error ?? 'Impossible de refuser cette demande'
  }
}

// ── Avertissements en direct pendant l'edition (meme regle qu'AbsenceCreate.vue,
// decision du 04/08 : solde/préavis/date passée restent non bloquants, le
// validateur decide) — recalcules depuis `form`, pas depuis `current` figé,
// pour ne pas perdre ces controles quand on modifie un brouillon. ──
const currentType = computed(() => leaveTypesStore.leaveTypes.find(t => t.id === form.value.leaveTypeId) ?? null)
const isMedicalType = computed(() => currentType.value?.workflowType === 'Medical')

// Justificatif (retour client du 28/09) : la section est visible pour tous les
// types (avant, seulement le medical), facultative sauf si le type d'absence
// l'exige. En modification, on suit le type en cours de saisie : changer de
// type peut rendre le justificatif obligatoire.
const justificatifType = computed(() => {
  const typeId = isEditMode.value ? form.value.leaveTypeId : current.value?.leaveTypeId
  return leaveTypesStore.leaveTypes.find(t => t.id === typeId) ?? null
})
const justificatifRequired = computed(() => !!justificatifType.value?.documentRequired)
// Ajout/retrait possibles tant que la demande est modifiable (brouillon ou
// retournee), et pour un type medical jusqu'a la regularisation (le
// certificat arrive apres la declaration). Reserve au demandeur ou a celui qui
// a saisi la demande ; le serveur refait la meme verification.
const justificatifPhase = computed(() => {
  const c = current.value
  if (!c) return false
  if (c.status === 'Draft' || c.status === 'Returned') return true
  return isMedicalLeave.value && (c.status === 'Registered' || c.status === 'Done')
})
const canManageJustificatif = computed(() => {
  const c = current.value
  if (!c || !justificatifPhase.value) return false
  return c.employeeId === auth.user?.id || c.createdById === auth.user?.id
})
// Le libelle "pour la regularisation" suit le type affiche (celui en cours de
// saisie en modification), comme l'obligation elle-meme.
const isMedicalJustificatif = computed(() => justificatifType.value?.workflowType === 'Medical')

const formIsPastDate = computed(() => {
  if (!form.value.startDate) return false
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const p = form.value.startDate.split('-').map(Number)
  return new Date(p[0] ?? 0, (p[1] ?? 1) - 1, p[2] ?? 1) < today
})

// Jours decomptes du solde, recalcules en direct a chaque changement de dates,
// de periode ou de type (decompte calendaire) : meme calcul que le formulaire de
// creation (miroir de computeWorkingDays cote serveur, qui reste l'autorite a
// l'enregistrement). Affiche dans "Jours ouvres" pendant la modification.
const formWorkingDaysCount = computed(() => {
  if (!form.value.startDate || !form.value.endDate || form.value.endDate < form.value.startDate) return 0
  const isExpatriate = employeeStore.getById(current.value?.employeeId ?? '')?.isExpatriate ?? false
  return getChargedDaysBetween(
    form.value.startDate, form.value.endDate, calendarStore.calendar,
    form.value.startPeriod, form.value.endPeriod,
    isExpatriate || currentType.value?.countWeekendAfterFriday === false,
    currentType.value?.countCalendarDays ?? false,
  )
})

// Meme restriction qu'a la creation : le solde "myBalances" n'est connu que
// pour l'utilisateur connecte, l'avertissement en direct ne peut donc
// s'afficher que si le beneficiaire de la demande, c'est lui-meme.
const isOwnRequest = computed(() => !!current.value && current.value.employeeId === auth.user?.id)
const myBalance = computed(() => {
  if (!form.value.leaveTypeId) return null
  return leaveTransactionStore.myBalances.find(b => b.leaveTypeId === form.value.leaveTypeId) ?? null
})
const formIsBalanceInsufficient = computed(() => {
  if (!formWorkingDaysCount.value || !currentType.value) return false
  if (currentType.value.daysPerYear <= 0) return false
  if (!isOwnRequest.value || !myBalance.value) return false
  return formWorkingDaysCount.value > myBalance.value.balance
})

async function save() {
  if (!current.value || !form.value.leaveTypeId) return
  try {
    await store.update(current.value.id, {
      leaveTypeId: form.value.leaveTypeId,
      startDate: form.value.startDate,
      startPeriod: form.value.startPeriod,
      endDate: form.value.endDate,
      endPeriod: form.value.endPeriod,
      interimEmployeeId: form.value.interimEmployeeId || undefined,
      reason: form.value.reason,
    })
    isEditMode.value = false
  } catch {
    saveError.value = store.error ?? "La mise à jour a échoué."
  }
}

const pageTitle = computed(() => (current.value ? `${leaveNo(current.value)} · ${current.value.employeeName}` : ''))
const readBox = 'text-[13px] text-foreground bg-background border border-border rounded-md px-2.5 h-[38px] flex items-center'

// Suppression definitive (Lot I) — jamais mise en avant, toujours en bas de
// la fiche (decision du 11/08, meme pattern que EmployeeCard.vue). Disponible
// quel que soit le statut courant de la demande.
const deleting = ref(false)
async function deletePermanently() {
  if (!current.value) return
  if (!(await confirmDialog(
    `Supprimer définitivement cette demande (${leaveNo(current.value)}) ? Elle disparaîtra de toute l'application. Cette action est irréversible.`,
    { danger: true },
  ))) return
  deleting.value = true
  try {
    await store.deletePermanently(current.value.id)
    emit('close')
  } catch {
    // store.error porte le message pour l'UI (toast)
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <CardModalShell
    v-if="current"
    :page-title="pageTitle"
    :page-number="leaveNo(current)"
    banner-label="Fiche demande d'absence"
    :is-edit-mode="isEditMode"
    :show-edit="canEdit"
    :show-title-new-button="false"
    :sidebar-items="sidebarItems"
    :current-no="currentNo"
    :has-prev="hasPrev"
    :has-next="hasNext"
    :has-unsaved-changes="isEditMode"
    @close="emit('close')"
    @enter-edit="enterEdit"
    @cancel-edit="cancelEdit"
    @save="save"
    @go-prev="goPrev"
    @go-next="goNext"
    @select-sidebar="selectSidebar"
  >
    <template #title-badges>
      <StatusPill :status="current.status" :end-date="current.endDate" />
    </template>

    <!-- Barre d'actions métier (mode lecture) -->
    <template v-if="!isEditMode" #action-buttons>
      <AbsenceWorkflowActions :leave="current" @deleted="emit('close')" />
    </template>

    <template #form>
      <div class="px-6 py-5 max-w-4xl">
        <!-- Section Général -->
        <FormSection title="Général" :recaps="[current.employeeName, current.leaveTypeName, `${current.daysCount}j`]">
        <div class="grid grid-cols-2 gap-x-6 gap-y-4 max-sm:grid-cols-1">
          <!-- Employé -->
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Employé</label>
            <div class="flex items-center gap-2 h-[38px]">
              <UserAvatar :name="current.employeeName" size="sm" />
              <span class="text-[13px] font-medium text-foreground">{{ current.employeeName }}</span>
            </div>
          </div>

          <!-- Type -->
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Type d'absence</label>
            <SearchableDropdown
              v-if="isEditMode"
              :items="leaveTypeItems"
              :model-value="form.leaveTypeId"
              :show-avatar="false"
              @update:model-value="form.leaveTypeId = String($event)"
            />
            <div v-else :class="readBox">{{ current.leaveTypeName }}</div>
          </div>

          <!-- Date début -->
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Date de début</label>
            <input v-if="isEditMode" type="date" v-model="form.startDate" :class="cls.fieldInput" @change="onDaysChange" />
            <div v-else :class="readBox">{{ formatDate(current.startDate) }}</div>
            <div v-if="isEditMode && formIsPastDate && !isMedicalType" :class="cls.fieldWarning"><TriangleAlert class="w-3.5 h-3.5 shrink-0" /> La date est dans le passé, confirmez-vous ?</div>
          </div>

          <!-- Période de début -->
          <div :class="cls.field">
            <span :class="cls.fieldLabel">Période de début</span>
            <div v-if="isEditMode" :class="cls.radioGroup">
              <label :class="cls.radioItem"><input type="radio" v-model="form.startPeriod" value="full" @change="onDaysChange" /><span>Journée entière</span></label>
              <label :class="cls.radioItem"><input type="radio" v-model="form.startPeriod" value="am" @change="onDaysChange" /><span>Matin</span></label>
              <label :class="cls.radioItem"><input type="radio" v-model="form.startPeriod" value="pm" @change="onDaysChange" /><span>Après-midi</span></label>
            </div>
            <div v-else :class="readBox">{{ { full: 'Journée entière', am: 'Matin', pm: 'Après-midi' }[current.startPeriod] }}</div>
          </div>

          <!-- Date fin -->
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Date de fin</label>
            <input v-if="isEditMode" type="date" v-model="form.endDate" :min="form.startDate" :class="cls.fieldInput" @change="onDatesChange" />
            <div v-else :class="readBox">{{ formatDate(current.endDate) }}</div>
          </div>

          <!-- Période de fin -->
          <div :class="cls.field">
            <span :class="cls.fieldLabel">Période de fin</span>
            <div v-if="isEditMode" :class="cls.radioGroup">
              <label :class="cls.radioItem"><input type="radio" v-model="form.endPeriod" value="full" @change="onDatesChange" /><span>Journée entière</span></label>
              <label :class="cls.radioItem"><input type="radio" v-model="form.endPeriod" value="am" @change="onDatesChange" /><span>Matin</span></label>
              <label :class="cls.radioItem"><input type="radio" v-model="form.endPeriod" value="pm" @change="onDatesChange" /><span>Après-midi</span></label>
            </div>
            <div v-else :class="readBox">{{ { full: 'Journée entière', am: 'Matin', pm: 'Après-midi' }[current.endPeriod] }}</div>
          </div>

          <!-- Jours ouvrés -->
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Jours ouvrés</label>
            <input
              v-if="isEditMode" type="number" min="0.5" step="0.5"
              v-model.number="formDays" :class="cls.fieldInput" placeholder="ex: 3.5" @input="onDaysChange"
            />
            <div v-else :class="readBox">{{ current.daysCount }} jour(s)</div>
            <div v-if="isEditMode && formDays && formWorkingDaysCount !== formDays" class="text-[11px] text-muted-foreground mt-1">= {{ formWorkingDaysCount }} jour(s) décompté(s) du solde</div>
          </div>

          <!-- Référence -->
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Référence</label>
            <div :class="readBox">{{ current.referenceCode }}</div>
          </div>

          <!-- Créée par -->
          <div v-if="current.createdByName && current.createdByName !== current.employeeName" :class="cls.field">
            <label :class="cls.fieldLabel">Créée par</label>
            <div :class="readBox">{{ current.createdByName }}</div>
          </div>

          <!-- Intérimaire -->
          <div v-if="isEditMode || current.interimEmployeeName" :class="cls.field">
            <label :class="cls.fieldLabel">Intérimaire</label>
            <SearchableDropdown
              v-if="isEditMode"
              :items="interimItems"
              :model-value="form.interimEmployeeId"
              placeholder="Qui assure l'intérim ?"
              @update:model-value="form.interimEmployeeId = String($event)"
            />
            <div v-else :class="readBox">{{ current.interimEmployeeName }}</div>
          </div>

          <!-- Motif -->
          <div :class="cls.field">
            <label :class="cls.fieldLabel">Motif</label>
            <textarea v-if="isEditMode" v-model="form.reason" :class="cls.fieldTextarea" rows="3" placeholder="Motif de la demande…"></textarea>
            <div v-else :class="[readBox, 'min-h-[38px] h-auto py-2']">{{ current.reason || '-' }}</div>
          </div>

          <!-- Solde insuffisant : avertissement non bloquant, le validateur décide.
               En édition, recalculé en direct depuis le formulaire (form*) plutôt
               que depuis le flag figé du serveur (current.insufficientBalance),
               sinon changer de type/dates ne met plus à jour l'avertissement. -->
          <div v-if="isEditMode ? formIsBalanceInsufficient : current.insufficientBalance" class="flex items-center gap-2 text-[13px] text-danger bg-danger-bg rounded-md px-2.5 py-2 col-span-full">
            <TriangleAlert class="w-4 h-4 shrink-0" /> Solde insuffisant pour ce type de congé, à valider en connaissance de cause.
          </div>

          <!-- Motif de refus / retour -->
          <div v-if="current.rejectionReason" :class="cls.field">
            <label :class="cls.fieldLabel">{{ current.status === 'Returned' ? 'Commentaire de retour' : 'Motif du refus' }}</label>
            <div class="text-[13px] text-danger bg-danger-bg border border-danger/20 rounded-md px-2.5 py-2">{{ current.rejectionReason }}</div>
          </div>
        </div>
        <div v-if="saveError" class="text-xs text-danger bg-danger-bg px-3 py-2 rounded-md mt-3">{{ saveError }}</div>
        </FormSection>

        <!-- Justificatif (pièce jointe) : tous les types, facultatif sauf si le
             type d'absence l'exige (voir justificatifRequired). -->
        <FormSection :title="`Justificatif (${attachments.length})`">
          <!-- Seulement tant que le justificatif peut encore etre fourni : sur
               une demande deja soumise/approuvee (dont celles anterieures a
               la regle), "obligatoire pour soumettre" serait trompeur. -->
          <div v-if="justificatifRequired && justificatifPhase" class="mb-2">
            <span :class="attachments.length === 0 ? cls.hintChipWarning : cls.hintChipNeutral">
              <Paperclip class="w-3 h-3" /> Obligatoire{{ isMedicalJustificatif ? ' pour la régularisation' : ' pour soumettre la demande' }}
            </span>
          </div>
          <template v-if="canManageJustificatif">
            <input ref="attachmentInput" type="file" class="hidden" accept=".pdf,image/*,.doc,.docx" @change="onAttachmentSelected" />
            <button
              class="inline-flex items-center gap-1 px-3 py-[5px] rounded-md bg-tint text-primary text-xs font-semibold cursor-pointer hover:bg-primary/20 mb-2 disabled:opacity-50 disabled:cursor-not-allowed"
              :disabled="attachmentStore.uploading"
              @click="triggerAttachmentUpload"
            >
              <Upload class="w-3.5 h-3.5" /> {{ attachmentStore.uploading ? 'Envoi…' : 'Ajouter un justificatif' }}
            </button>
          </template>
          <div v-if="attachments.length === 0" class="text-[12px] text-muted-foreground italic">Aucun justificatif fourni</div>
          <ul v-else class="flex flex-col gap-1.5">
            <li v-for="a in attachments" :key="a.id" class="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-background border border-border text-[13px]">
              <Paperclip class="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <a :href="attachmentStore.linkOf(a)" @click.prevent="attachmentStore.open(a)" class="flex-1 truncate text-foreground hover:text-primary hover:underline" :title="a.fileName">{{ a.fileName }}</a>
              <span class="text-[11px] text-muted-foreground shrink-0">{{ formatFileSize(a.fileSize) }}</span>
              <a :href="attachmentStore.linkOf(a)" @click.prevent="attachmentStore.open(a)" class="w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-primary shrink-0" title="Ouvrir">
                <Download class="w-3.5 h-3.5" />
              </a>
              <button v-if="canManageJustificatif && a.createdBy === auth.user?.id" class="w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-danger shrink-0" title="Supprimer" @click="removeAttachment(a.id)">
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </li>
          </ul>
        </FormSection>

        <!-- Historique de validation -->
        <FormSection v-if="validationHistory?.length" title="Historique de validation">
          <ValidationTimeline :history="validationHistory" />
        </FormSection>

        <!-- Demandes de l'employé aux RH (GDP, 11/12) -->
        <FormSection v-if="changeRequests?.length" title="Demandes aux RH">
          <ul class="space-y-2.5">
            <li v-for="r in changeRequests" :key="r.id" class="text-[13px] border-l-2 pl-3" :class="r.status === 'Pending' ? 'border-info' : 'border-border'">
              <div class="font-medium">
                {{ r.kind === 'Cancel' ? 'Demande d’annulation' : 'Demande de modification' }}
                <span class="font-normal text-muted-foreground">de {{ r.requesterName }} le {{ formatDate(r.createdAt.slice(0, 10)) }}</span>
                <span class="ml-1.5 text-[11px] rounded-full px-2 py-0.5" :class="r.status === 'Pending' ? 'bg-info-bg text-info' : r.status === 'Done' ? 'bg-success-bg text-success' : 'bg-neutral-bg text-neutral'">
                  {{ { Pending: 'En attente', Done: 'Traitée', Declined: 'Refusée' }[r.status] }}
                </span>
              </div>
              <div>{{ r.message }}</div>
              <div v-if="r.resolutionNote" class="text-muted-foreground">Réponse des RH : {{ r.resolutionNote }}</div>
              <button v-if="r.status === 'Pending' && auth.hasPermission('CONGE_MODIFIER_VALIDE')" type="button" class="mt-1 text-xs text-danger underline cursor-pointer"
                      @click="declineModal = { open: true, id: r.id, note: '', error: '' }">Ne pas donner suite</button>
            </li>
          </ul>
        </FormSection>
        <ModalShell :open="declineModal.open" title="Ne pas donner suite à la demande" max-width="max-w-[420px]" @close="declineModal.open = false">
          <label :class="cls.fieldLabel">Motif communiqué à l'employé *</label>
          <textarea v-model="declineModal.note" :class="cls.fieldTextarea" rows="3"></textarea>
          <div v-if="declineModal.error" :class="cls.fieldError">{{ declineModal.error }}</div>
          <template #footer>
            <button :class="cls.btnPrimary" @click="declineRequest">Confirmer</button>
            <button :class="cls.btnOutline" @click="declineModal.open = false">Fermer</button>
          </template>
        </ModalShell>

        <!-- Actions des RH après validation (GDP, 11/12) : qui, quand, pourquoi, avant et après -->
        <FormSection v-if="changes?.length" title="Modifications par les RH">
          <ul class="space-y-2.5">
            <li v-for="c in changes" :key="c.id" class="text-[13px] border-l-2 border-warning pl-3">
              <div class="font-medium">
                {{ { Cancelled: 'Congé annulé', Shortened: 'Congé raccourci', Modified: 'Congé modifié', Revalidation: 'Dates modifiées, renvoi en validation' }[c.action] }}
                <span class="font-normal text-muted-foreground">par {{ c.actorName }} le {{ formatDate(c.createdAt.slice(0, 10)) }}</span>
              </div>
              <div v-if="c.before && c.after && (c.before.start !== c.after.start || c.before.end !== c.after.end || c.before.days !== c.after.days)" class="text-muted-foreground">
                Avant : {{ formatDate(c.before.start) }} au {{ formatDate(c.before.end) }} ({{ c.before.days }} j).
                Après : {{ formatDate(c.after.start) }} au {{ formatDate(c.after.end) }} ({{ c.after.days }} j).
              </div>
              <div v-if="c.daysRestored > 0" class="text-muted-foreground">{{ c.daysRestored }} jour(s) rendu(s) au solde.</div>
              <div>Motif : {{ c.reason }}</div>
            </li>
          </ul>
        </FormSection>

        <!-- Suppression définitive — jamais possible une fois approuvée
             (Approved/Registered/Done/Regularized) : c'est la trace qui
             justifie le solde de congés consommé. -->
        <div v-if="auth.hasPermission('CONGE_SUPPRIMER') && !APPROVED_LINEAGE.includes(current.status)" class="flex justify-end mt-1">
          <button :class="cls.btnDestructive" :disabled="deleting" @click="deletePermanently">
            <Trash2 class="w-3.5 h-3.5" /> {{ deleting ? 'Suppression…' : 'Supprimer définitivement' }}
          </button>
        </div>
      </div>
    </template>
  </CardModalShell>
</template>
