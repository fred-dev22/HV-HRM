<script setup lang="ts">
/** Profil d'un collaborateur vu par son manager ou la RH : consultation,
 *  confirmation des evaluations transmises, revue d'entretien. */
import { ref, watch } from 'vue'
import ModalShell from '../ui/ModalShell.vue'
import ProfilePanel from './ProfilePanel.vue'
import EvaluationModal from './EvaluationModal.vue'
import * as cls from '../../lib/formClasses'
import { getApiErrorMessage } from '../../lib/api'
import { confirmDialog } from '../../lib/confirm'
import { runAction } from '../../lib/runAction'
import { useSkillStore, type EmployeeSummary, type Profile } from '../../stores/skills'

const props = defineProps<{ employee: EmployeeSummary }>()
const emit = defineEmits<{ close: [] }>()
const store = useSkillStore()

const profile = ref<Profile | null>(null)
const error = ref('')
const evaluating = ref<string | null>(null)

// Relu a l'ouverture puis a chaque changement signale.
watch(() => store.revision, async () => {
  try {
    profile.value = await store.profileOf(props.employee.employeeId)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Lecture impossible')
  }
}, { immediate: true })

async function review() {
  const ok = await confirmDialog(`Ouvrir une revue des compétences de ${props.employee.name} ? Une auto-évaluation lui sera demandée.`)
  if (ok) await runAction('Ouverture de la revue…', () => store.openReview(props.employee.employeeId), 'Ouverture impossible')
}
</script>

<template>
  <ModalShell
    :open="true"
    :title="`${employee.name}${employee.position ? ' · ' + employee.position : ''}`"
    max-width="max-w-[760px]"
    @close="emit('close')"
  >
    <button
      v-for="id in employee.toConfirm" :key="id" type="button" :class="cls.btnPrimary" class="self-start"
      @click="evaluating = id"
    >Confirmer l'évaluation transmise</button>

    <p v-if="!profile && !error" class="text-[13px] text-muted-foreground">Chargement…</p>
    <ProfilePanel v-if="profile" :profile="profile" />
    <span v-if="error" :class="cls.fieldError">{{ error }}</span>

    <template #footer>
      <button type="button" :class="cls.btnOutline" @click="emit('close')">Fermer</button>
      <button type="button" :class="cls.btnOutline" @click="review">Revue d'entretien</button>
    </template>

    <EvaluationModal v-if="evaluating" :evaluation-id="evaluating" @close="evaluating = null" />
  </ModalShell>
</template>
