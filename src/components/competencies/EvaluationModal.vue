<script setup lang="ts">
/** Evaluation d'un collaborateur : auto-evaluation, confirmation par le
 *  manager, ou lecture. */
import { ref, computed, onMounted } from 'vue'
import ModalShell from '../ui/ModalShell.vue'
import * as cls from '../../lib/formClasses'
import { getApiErrorMessage } from '../../lib/api'
import { confirmDialog } from '../../lib/confirm'
import { withToast } from '../../lib/withToast'
import { useSkillStore, EVALUATION_STATUS_LABELS, type EvaluationDetail } from '../../stores/skills'

const props = defineProps<{ evaluationId: string }>()
const emit = defineEmits<{ close: [] }>()
const store = useSkillStore()

const detail = ref<EvaluationDetail | null>(null)
const rows = ref<Record<string, { level: number | null; comment: string }>>({})
const comment = ref('')
const error = ref('')
const saving = ref(false)

const mode = computed<'self' | 'confirm' | 'read'>(() =>
  detail.value?.canSelfAssess ? 'self' : detail.value?.canConfirm ? 'confirm' : 'read')

onMounted(async () => {
  try {
    const data = await store.evaluation(props.evaluationId)
    detail.value = data
    // Le manager part des niveaux declares par le collaborateur.
    rows.value = Object.fromEntries(data.lines.map(l => [l.id, data.canConfirm
      ? { level: l.selfLevel, comment: '' }
      : { level: l.selfLevel, comment: l.selfComment }]))
    comment.value = data.canConfirm ? '' : data.selfComment
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Lecture impossible')
  }
})

const labelOf = (line: EvaluationDetail['lines'][number], rank: number | null) =>
  line.levels.find(l => l.rank === rank)?.label ?? 'non renseigné'

async function save(submit: boolean) {
  const data = detail.value
  if (!data || mode.value === 'read') return
  const lines = data.lines.map(l => ({ id: l.id, level: rows.value[l.id]!.level, comment: rows.value[l.id]!.comment }))
  const complete = lines.every(l => l.level)
  error.value = (submit || mode.value === 'confirm') && !complete ? 'Choisissez un niveau pour chaque compétence' : ''
  if (error.value) return
  if (submit && !(await confirmDialog('Terminer et transmettre à votre manager ? Vous ne pourrez plus la modifier.'))) return
  if (mode.value === 'confirm' && !(await confirmDialog(`Confirmer ces niveaux pour ${data.employee} ?`))) return
  saving.value = true
  try {
    await withToast('Enregistrement…', () => store.saveEvaluation(data.id, mode.value as 'self' | 'confirm', { lines, comment: comment.value, submit }), () => 'Enregistrement impossible')
    emit('close')
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Enregistrement impossible')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <ModalShell
    :open="true"
    :title="detail ? `${detail.title} · ${detail.employee}` : 'Évaluation'"
    max-width="max-w-[760px]"
    @close="emit('close')"
  >
    <p v-if="!detail && !error" class="text-[13px] text-muted-foreground">Chargement…</p>

    <template v-if="detail">
      <p class="text-[12px] text-muted-foreground">Statut : {{ EVALUATION_STATUS_LABELS[detail.status] }}</p>
      <p v-if="detail.instructions" :class="cls.fieldWarningBlock" class="whitespace-pre-line">{{ detail.instructions }}</p>

      <div v-for="line in detail.lines" :key="line.id" class="border border-border rounded-md px-3 py-2.5 flex flex-col gap-2 shrink-0">
        <div class="flex items-center justify-between gap-3 flex-wrap">
          <span class="text-[13px] font-medium text-foreground">{{ line.name }}</span>
          <span v-if="line.expectedLabel" class="text-[11px] text-muted-foreground">Attendu : {{ line.expectedLabel }}</span>
        </div>
        <div v-if="line.criteria.length" class="text-[11px] text-muted-foreground">
          Critères : {{ line.criteria.map(c => `${c.label} (${c.weight})`).join(', ') }}
        </div>
        <div v-if="line.proofs.length" class="text-[11px] text-muted-foreground">Au profil : {{ line.proofs.join(', ') }}</div>
        <div v-if="mode === 'confirm' || detail.status === 'confirmed'" class="text-[12px] text-foreground">
          Auto-évaluation : <strong>{{ labelOf(line, line.selfLevel) }}</strong>
          <span v-if="line.selfComment" class="text-muted-foreground"> · {{ line.selfComment }}</span>
        </div>
        <div v-if="detail.status === 'confirmed'" class="text-[12px] text-foreground">
          Niveau confirmé : <strong>{{ labelOf(line, line.managerLevel) }}</strong>
          <span v-if="line.managerComment" class="text-muted-foreground"> · {{ line.managerComment }}</span>
        </div>
        <div v-else-if="mode !== 'read'" class="flex gap-2 max-sm:flex-col">
          <select v-model="rows[line.id]!.level" :class="cls.fieldSelect" class="!w-52 shrink-0" :aria-label="`Niveau : ${line.name}`">
            <option :value="null">Choisir un niveau</option>
            <option v-for="l in line.levels" :key="l.rank" :value="l.rank" :title="l.description">{{ l.rank }}. {{ l.label }}</option>
          </select>
          <input
            v-model="rows[line.id]!.comment"
            :class="cls.fieldInput"
            class="flex-1"
            maxlength="1000"
            :aria-label="`Commentaire : ${line.name}`"
            :placeholder="mode === 'self' ? 'Commentaire ou preuve (facultatif)' : 'Commentaire (facultatif)'"
          />
        </div>
        <div v-else class="text-[12px] text-muted-foreground">
          {{ line.selfLevel ? `Auto-évaluation : ${labelOf(line, line.selfLevel)}` : 'Pas encore transmise' }}
        </div>
      </div>

      <div v-if="mode !== 'read'" :class="cls.field">
        <label :class="cls.fieldLabel">Commentaire général <span :class="cls.fieldOptional">(facultatif)</span></label>
        <textarea v-model="comment" :class="cls.fieldTextarea" rows="2" maxlength="1000"></textarea>
        <span v-if="mode === 'confirm' && detail.selfComment" class="text-[11px] text-muted-foreground">Le collaborateur : {{ detail.selfComment }}</span>
      </div>
      <p v-else-if="detail.managerComment" class="text-[12px] text-foreground">Commentaire du manager : {{ detail.managerComment }}</p>
    </template>

    <span v-if="error" :class="cls.fieldError">{{ error }}</span>

    <template #footer>
      <button type="button" :class="cls.btnOutline" @click="emit('close')">Fermer</button>
      <template v-if="mode === 'self'">
        <button type="button" :class="cls.btnOutline" :disabled="saving" @click="save(false)">Enregistrer en brouillon</button>
        <button type="button" :class="cls.btnPrimary" :disabled="saving" @click="save(true)">Terminer</button>
      </template>
      <button v-if="mode === 'confirm'" type="button" :class="cls.btnPrimary" :disabled="saving" @click="save(false)">Confirmer</button>
    </template>
  </ModalShell>
</template>
