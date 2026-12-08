<script setup lang="ts">
/** Fiche d'une competence : consultation, modification, obsolescence, suppression.
 *  En validation elle est figee ; approuvee, elle se modifie apres remise en brouillon. */
import { ref, computed, watch } from 'vue'
import CardModalShell from '../shared/CardModalShell.vue'
import StatusPill from '../ui/StatusPill.vue'
import FormSection from '../ui/form-field/FormSection.vue'
import CompetencyFields from './CompetencyFields.vue'
import { competencyFormError, competencyToForm, emptyCompetencyForm } from './competencyForm'
import * as cls from '../../lib/formClasses'
import { getApiErrorMessage } from '../../lib/api'
import { confirmDialog } from '../../lib/confirm'
import { runAction } from '../../lib/runAction'
import { useCompetencyStore, type Competency } from '../../stores/competencies'
import { useAuthStore } from '../../stores/auth'

const props = defineProps<{ items: Competency[]; itemId: string }>()
const emit = defineEmits<{ close: [] }>()
const store = useCompetencyStore()
const auth = useAuthStore()
const canValidate = computed(() => auth.hasPermission('COMPETENCE_VALIDER'))

const readBox = 'text-[13px] text-foreground bg-background border border-border rounded-md px-2.5 min-h-[38px] py-2 flex items-center'

const currentId = ref(props.itemId)
watch(() => props.itemId, (v) => { currentId.value = v })

// Lue dans le store : la fiche reste ouverte si la competence sort du filtre
// courant (ex : rendue obsolete alors que la liste n'affiche que les actives).
const current = computed<Competency | null>(() => store.items.find(c => c.id === currentId.value) ?? null)
// Liste de navigation : la competence affichee y reste meme hors du filtre.
const list = computed(() => (!current.value || props.items.some(c => c.id === currentId.value)
  ? props.items : [current.value, ...props.items]))
const currentIndex = computed(() => list.value.findIndex(c => c.id === currentId.value))
const hasPrev = computed(() => currentIndex.value > 0)
const hasNext = computed(() => currentIndex.value >= 0 && currentIndex.value < list.value.length - 1)
const isPending = computed(() => current.value?.status === 'pending')
const isApproved = computed(() => current.value?.status === 'active' || current.value?.status === 'obsolete')
const canEdit = computed(() => !isPending.value && (!isApproved.value || canValidate.value))
const canDelete = computed(() => !isPending.value && (!isApproved.value || canValidate.value))
const sidebarItems = computed(() => list.value.map(c => ({ no: c.code, label: c.name })))

const editing = ref(false)
const saving = ref(false)
const saveError = ref<string | null>(null)
const form = ref(emptyCompetencyForm())

function show(id: string | undefined) {
  if (!id) return
  currentId.value = id
  editing.value = false
  saveError.value = null
}
function enterEdit() {
  if (!current.value) return
  form.value = competencyToForm(current.value)
  saveError.value = null
  editing.value = true
}
async function save() {
  if (!current.value) return
  saveError.value = competencyFormError(form.value)
  if (saveError.value) return
  saving.value = true
  try {
    await store.update(current.value.id, { ...form.value, code: form.value.code?.trim() || current.value.code })
    editing.value = false
  } catch (e) {
    saveError.value = getApiErrorMessage(e, 'Enregistrement impossible')
  } finally {
    saving.value = false
  }
}

function toggleStatus() {
  if (!current.value) return
  const id = current.value.id
  const status = current.value.status === 'active' ? 'obsolete' : 'active'
  return runAction('Mise à jour…', () => store.update(id, { status }), 'Mise à jour impossible')
}

async function backToDraft() {
  if (!current.value) return
  const { id, name } = current.value
  if (!(await confirmDialog(`Remettre « ${name} » en brouillon ? Elle devra être validée à nouveau.`))) return
  await runAction('Mise à jour…', () => store.update(id, { status: 'draft' }), 'Mise à jour impossible')
}

async function remove() {
  if (!current.value) return
  const { id, name } = current.value
  if (!(await confirmDialog(`Supprimer définitivement la compétence « ${name} » ?`))) return
  if (await runAction('Suppression…', () => store.remove(id), 'Suppression impossible')) emit('close')
}
</script>

<template>
  <CardModalShell
    v-if="current"
    :page-title="current.name"
    banner-label="Compétence"
    :is-edit-mode="editing"
    :is-saving="saving"
    :save-error="saveError"
    :has-unsaved-changes="editing"
    :show-title-new-button="false"
    :show-edit="canEdit"
    :sidebar-items="sidebarItems"
    :current-no="current.code"
    :has-prev="hasPrev"
    :has-next="hasNext"
    @close="emit('close')"
    @enter-edit="enterEdit"
    @cancel-edit="editing = false"
    @save="save"
    @clear-save-error="saveError = null"
    @go-prev="show(list[currentIndex - 1]?.id)"
    @go-next="show(list[currentIndex + 1]?.id)"
    @select-sidebar="(no: string) => show(list.find(c => c.code === no)?.id)"
  >
    <template #title-badges>
      <StatusPill :status="current.status" />
    </template>

    <template #action-buttons>
      <button v-if="!editing && isApproved" type="button" :class="cls.btnOutline" @click="backToDraft">Remettre en brouillon</button>
      <button v-if="!editing && isApproved" type="button" :class="cls.btnOutline" @click="toggleStatus">
        {{ current.status === 'active' ? 'Rendre obsolète' : 'Réactiver' }}
      </button>
      <button v-if="!editing && canDelete" type="button" :class="cls.btnOutline" @click="remove">Supprimer</button>
    </template>

    <template #form>
      <div class="px-6 py-5 max-w-4xl">
        <CompetencyFields v-if="editing" v-model="form" />
        <template v-else>
          <p v-if="current.review" :class="cls.fieldWarningBlock" class="mb-4">
            {{ current.review.decision === 'refused' ? 'Refusée' : 'Retournée pour correction' }} : {{ current.review.reason }}
          </p>
          <p v-else-if="isPending" :class="cls.fieldWarningBlock" class="mb-4">
            En attente de validation : la compétence n'est pas modifiable.
          </p>
          <FormSection title="Compétence" :recaps="[current.category]">
            <div class="grid grid-cols-2 gap-x-6 gap-y-4 max-sm:grid-cols-1">
              <div :class="cls.field">
                <label :class="cls.fieldLabel">Code</label>
                <div :class="readBox">{{ current.code }}</div>
              </div>
              <div :class="cls.field">
                <label :class="cls.fieldLabel">Catégorie</label>
                <div :class="readBox">{{ current.category }}</div>
              </div>
              <div :class="cls.field" class="col-span-2">
                <label :class="cls.fieldLabel">Description</label>
                <div :class="readBox" class="whitespace-pre-line">{{ current.description || '-' }}</div>
              </div>
            </div>
          </FormSection>
          <FormSection title="Niveaux de maîtrise" :recaps="[`${current.levels.length} niveau(x)`]">
            <ol class="flex flex-col gap-2">
              <li v-for="level in current.levels" :key="level.rank" :class="readBox" class="gap-3">
                <span class="text-muted-foreground w-4 shrink-0">{{ level.rank }}</span>
                <span class="font-medium shrink-0">{{ level.label }}</span>
                <span class="text-muted-foreground">{{ level.description }}</span>
              </li>
            </ol>
          </FormSection>
          <FormSection v-if="current.criteria.length" title="Grille d'évaluation" :recaps="[`${current.criteria.length} critère(s)`]">
            <ul class="flex flex-col gap-2">
              <li v-for="c in current.criteria" :key="c.label" :class="readBox" class="justify-between gap-3">
                <span>{{ c.label }}</span>
                <span class="text-muted-foreground shrink-0">coefficient {{ c.weight }}</span>
              </li>
            </ul>
          </FormSection>
        </template>
      </div>
    </template>
  </CardModalShell>
</template>
