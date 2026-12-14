<script setup lang="ts">
/** Ajout ou modification d'une experience, d'un projet, d'un diplome ou d'une
 *  certification, avec son justificatif. */
import { ref, reactive, computed, onMounted } from 'vue'
import { Paperclip, Trash2 } from 'lucide-vue-next'
import ModalShell from '../ui/ModalShell.vue'
import * as cls from '../../lib/formClasses'
import { api, getApiErrorMessage } from '../../lib/api'
import { confirmDialog } from '../../lib/confirm'
import { withToast } from '../../lib/withToast'
import { runAction } from '../../lib/runAction'
import { useAttachmentStore, MAX_ATTACHMENT_BYTES, ATTACHMENT_TOO_LARGE_MESSAGE } from '../../stores/attachments'
import { useSkillStore, type Achievement, type AchievementInput } from '../../stores/skills'

const props = defineProps<{ kind: Achievement['kind']; achievement: Achievement | null }>()
const emit = defineEmits<{ close: [] }>()
const store = useSkillStore()
const attachments = useAttachmentStore()

// Renseigne apres la premiere saisie : le justificatif s'attache a un element
// enregistre.
const id = ref(props.achievement?.id ?? null)
const form = reactive({
  title: props.achievement?.title ?? '',
  organization: props.achievement?.organization ?? '',
  description: props.achievement?.description ?? '',
  startDate: props.achievement?.startDate ?? '',
  endDate: props.achievement?.endDate ?? '',
  validUntil: props.achievement?.validUntil ?? '',
  competencyId: props.achievement?.competencyId ?? '',
})
const isDiploma = computed(() => props.kind === 'diploma')
const competencies = ref<{ id: string; name: string }[]>([])
const file = ref<File | null>(null)
const error = ref('')
const saving = ref(false)

const files = computed(() => (id.value ? attachments.forEntity('EmployeeAchievement', id.value) : []))

onMounted(async () => {
  competencies.value = (await api.get<{ id: string; name: string }[]>('/competencies/my/competencies')).data
  if (id.value) attachments.fetchByEntity('EmployeeAchievement', id.value).catch(() => {})
})

function pickFile(e: Event) {
  const picked = (e.target as HTMLInputElement).files?.[0] ?? null
  error.value = picked && picked.size > MAX_ATTACHMENT_BYTES ? ATTACHMENT_TOO_LARGE_MESSAGE : ''
  file.value = error.value ? null : picked
}

async function save() {
  error.value = form.title.trim() ? '' : 'L’intitulé est requis'
  if (error.value) return
  saving.value = true
  const payload: AchievementInput = {
    kind: props.kind,
    title: form.title,
    organization: form.organization,
    description: form.description,
    startDate: form.startDate || null,
    endDate: form.endDate || null,
    validUntil: isDiploma.value ? form.validUntil || null : null,
    competencyId: form.competencyId || null,
  }
  try {
    id.value = await withToast('Enregistrement…', () => store.saveAchievement(id.value, payload), () => 'Enregistrement impossible')
    if (file.value && id.value) {
      await attachments.upload('EmployeeAchievement', id.value, file.value)
      file.value = null
    }
    emit('close')
  } catch (e) {
    error.value = attachments.error ?? getApiErrorMessage(e, 'Enregistrement impossible')
  } finally {
    saving.value = false
  }
}

async function remove() {
  if (!id.value || !(await confirmDialog(`Retirer « ${form.title} » de votre profil ?`))) return
  const target = id.value
  if (await runAction('Suppression…', () => store.removeAchievement(target), 'Suppression impossible')) emit('close')
}
</script>

<template>
  <ModalShell :open="true" :title="isDiploma ? 'Diplôme ou certification' : 'Expérience ou projet'" @close="emit('close')">
    <div :class="cls.field">
      <label :class="cls.fieldLabel">Intitulé <span class="text-danger">*</span></label>
      <input v-model="form.title" :class="cls.fieldInput" maxlength="200" />
    </div>
    <div :class="cls.field">
      <label :class="cls.fieldLabel">{{ isDiploma ? 'Délivré par' : 'Entreprise ou contexte' }}</label>
      <input v-model="form.organization" :class="cls.fieldInput" maxlength="200" />
    </div>
    <div :class="cls.fieldRow">
      <div :class="cls.field">
        <label :class="cls.fieldLabel">{{ isDiploma ? 'Date d’obtention' : 'Début' }}</label>
        <input v-model="form[isDiploma ? 'endDate' : 'startDate']" type="date" :class="cls.fieldInput" />
      </div>
      <div :class="cls.field">
        <label :class="cls.fieldLabel">{{ isDiploma ? 'Valable jusqu’au' : 'Fin' }}</label>
        <input v-model="form[isDiploma ? 'validUntil' : 'endDate']" type="date" :class="cls.fieldInput" />
      </div>
    </div>
    <div :class="cls.field">
      <label :class="cls.fieldLabel">Compétence démontrée <span :class="cls.fieldOptional">(facultatif)</span></label>
      <select v-model="form.competencyId" :class="cls.fieldSelect">
        <option value="">Aucune</option>
        <option v-for="c in competencies" :key="c.id" :value="c.id">{{ c.name }}</option>
      </select>
    </div>
    <div :class="cls.field">
      <label :class="cls.fieldLabel">Description</label>
      <textarea v-model="form.description" :class="cls.fieldTextarea" rows="2" maxlength="1000"></textarea>
    </div>
    <div :class="cls.field">
      <label :class="cls.fieldLabel">Justificatif <span :class="cls.fieldOptional">(facultatif, 10 Mo au plus)</span></label>
      <div v-for="a in files" :key="a.id" class="flex items-center gap-2 text-[12px]">
        <Paperclip class="w-3.5 h-3.5 text-muted-foreground" />
        <button type="button" class="text-primary hover:underline truncate" @click="attachments.open(a)">{{ a.fileName }}</button>
        <button type="button" class="text-muted-foreground hover:text-danger" :aria-label="`Retirer ${a.fileName}`" @click="attachments.remove(a.id, 'EmployeeAchievement', id!)">
          <Trash2 class="w-3.5 h-3.5" />
        </button>
      </div>
      <input type="file" class="text-[12px]" @change="pickFile" />
    </div>

    <span v-if="error" :class="cls.fieldError">{{ error }}</span>

    <template #footer>
      <button v-if="achievement" type="button" :class="cls.btnOutline" @click="remove">Supprimer</button>
      <button type="button" :class="cls.btnOutline" @click="emit('close')">Annuler</button>
      <button type="button" :class="cls.btnPrimary" :disabled="saving" @click="save">Enregistrer</button>
    </template>
  </ModalShell>
</template>
