<script setup lang="ts">
/** Lot en attente de validation : le validateur decide, l'auteur peut annuler. */
import { ref, computed } from 'vue'
import ModalShell from '../ui/ModalShell.vue'
import * as cls from '../../lib/formClasses'
import { formatDate } from '../../lib/date'
import { confirmDialog } from '../../lib/confirm'
import { runAction } from '../../lib/runAction'
import { useCompetencyStore, type SubmissionDecision } from '../../stores/competencies'

const emit = defineEmits<{ close: [] }>()
const store = useCompetencyStore()

const submission = computed(() => store.submission)
const rows = computed(() => store.items.filter(c => c.status === 'pending'))
const reason = ref('')
const error = ref('')
const busy = ref(false)

async function run(label: string, action: () => Promise<unknown>) {
  busy.value = true
  const done = await runAction(label, action, 'Action impossible')
  busy.value = false
  if (done) emit('close')
}

async function decide(decision: SubmissionDecision) {
  if (!submission.value) return
  const { id, count } = submission.value
  error.value = decision !== 'approved' && !reason.value.trim() ? 'Indiquez le motif' : ''
  if (error.value) return
  if (decision === 'approved' && !(await confirmDialog(`Approuver ${count} compétence(s) ? Elles deviennent actives.`))) return
  await run('Enregistrement…', () => store.decide(id, decision, reason.value.trim()))
}

async function cancel() {
  if (!submission.value) return
  const { id } = submission.value
  if (!(await confirmDialog('Annuler la soumission ? Les compétences repassent en brouillon.'))) return
  await run('Annulation…', () => store.cancelSubmission(id))
}
</script>

<template>
  <ModalShell v-if="submission" :open="true" title="Lot en validation" @close="emit('close')">
    <p class="text-[12px] text-muted-foreground">
      {{ submission.count }} compétence(s), soumises le {{ formatDate(submission.submittedAt) }}
      <template v-if="submission.submittedByName">par {{ submission.submittedByName }}</template>
    </p>

    <ul class="border border-border rounded-md divide-y divide-border max-h-[40vh] overflow-y-auto shrink-0">
      <li v-for="c in rows" :key="c.id" class="px-3 py-2">
        <div class="text-[13px] text-foreground">{{ c.name }} <span class="text-muted-foreground text-[11px]">{{ c.code }} · {{ c.category }}</span></div>
        <div class="text-[11px] text-muted-foreground">{{ c.levels.map(l => l.label).join(', ') }}</div>
      </li>
    </ul>

    <div v-if="submission.canDecide" :class="cls.field">
      <label :class="cls.fieldLabel">Motif <span :class="cls.fieldOptional">(obligatoire pour retourner ou refuser)</span></label>
      <textarea v-model="reason" :class="cls.fieldTextarea" rows="3" maxlength="1000" />
      <span v-if="error" :class="cls.fieldError">{{ error }}</span>
    </div>

    <template #footer>
      <button v-if="submission.mine" type="button" :class="cls.btnOutline" :disabled="busy" @click="cancel">Annuler la soumission</button>
      <template v-if="submission.canDecide">
        <button type="button" :class="cls.btnDestructive" :disabled="busy" @click="decide('refused')">Refuser</button>
        <button type="button" :class="cls.btnOutline" :disabled="busy" @click="decide('returned')">Retourner</button>
        <button type="button" :class="cls.btnPrimary" :disabled="busy" @click="decide('approved')">Approuver</button>
      </template>
    </template>
  </ModalShell>
</template>
