<script setup lang="ts">
/** Campagne d'evaluation : saisie tant qu'elle est en preparation, puis suivi
 *  de la participation. */
import { ref, reactive, computed, watch, onMounted } from 'vue'
import ModalShell from '../ui/ModalShell.vue'
import EvaluationModal from './EvaluationModal.vue'
import * as cls from '../../lib/formClasses'
import { api, getApiErrorMessage } from '../../lib/api'
import { confirmDialog } from '../../lib/confirm'
import { withToast } from '../../lib/withToast'
import { runAction } from '../../lib/runAction'
import { useToastStore } from '../../stores/toast'
import { useCompetencyStore } from '../../stores/competencies'
import { useSkillStore, EVALUATION_STATUS_LABELS, type CampaignDetail, type CampaignInput } from '../../stores/skills'

const props = defineProps<{ campaignId: string | null }>()
const emit = defineEmits<{ close: [] }>()
const store = useSkillStore()
const competencies = useCompetencyStore()

const id = ref(props.campaignId)
const detail = ref<CampaignDetail | null>(null)
const form = reactive<CampaignInput>({
  name: '', startDate: '', endDate: '', scopeType: 'all', scopeIds: [], usePositionRequirements: true, extraCompetencyIds: [], instructions: '',
})
const scopes = ref<{ units: { id: string; name: string }[]; jobs: { id: string; name: string }[] }>({ units: [], jobs: [] })
const error = ref('')
const busy = ref(false)
const evaluating = ref<string | null>(null)

const isDraft = computed(() => !detail.value || detail.value.status === 'draft')
const scopeChoices = computed(() => (form.scopeType === 'units' ? scopes.value.units : scopes.value.jobs))
const activeCompetencies = computed(() => competencies.items.filter(c => c.status === 'active'))
const rate = computed(() => (detail.value?.participants ? Math.round((detail.value.done / detail.value.participants) * 100) : 0))

async function read() {
  if (!id.value) return
  const data = await store.campaign(id.value)
  detail.value = data
  Object.assign(form, {
    name: data.name, startDate: data.startDate, endDate: data.endDate, scopeType: data.scopeType, scopeIds: [...data.scopeIds],
    usePositionRequirements: data.usePositionRequirements, extraCompetencyIds: [...data.extraCompetencyIds], instructions: data.instructions,
  })
}

onMounted(async () => {
  try {
    scopes.value = (await api.get<typeof scopes.value>('/competencies/campaigns/scopes')).data
    await Promise.all([competencies.fetchAll(), read()])
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Lecture impossible')
  }
})
// Participation en temps reel (une saisie en cours n'est pas ecrasee).
watch(() => store.revision, () => { if (!isDraft.value) read().catch(() => {}) })

async function save(): Promise<boolean> {
  error.value = !form.name.trim() ? 'Le nom est requis' : !form.startDate || !form.endDate ? 'Indiquez la période' : ''
  if (error.value) return false
  busy.value = true
  try {
    id.value = await withToast('Enregistrement…', () => store.saveCampaign(id.value, { ...form }), () => 'Enregistrement impossible')
    await read()
    return true
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Enregistrement impossible')
    return false
  } finally {
    busy.value = false
  }
}

async function saveAndClose() {
  if (await save()) emit('close')
}

async function launch() {
  if (!(await save()) || !id.value) return
  if (!(await confirmDialog('Lancer la campagne ? Une évaluation est créée pour chaque participant, qui est prévenu.'))) return
  const target = id.value
  const result = await runAction('Lancement…', () => store.campaignAction(target, 'launch'), 'Lancement impossible')
  if (!result) return
  useToastStore().success(`${result.participants} participant(s)${result.withoutCompetency ? `, ${result.withoutCompetency} sans compétence à évaluer` : ''}`)
  await read()
}

async function remind() {
  const target = id.value!
  const result = await runAction('Relance…', () => store.campaignAction(target, 'remind'), 'Relance impossible')
  if (result) useToastStore().success(`${result.reminded} personne(s) relancée(s)`)
}

async function close() {
  if (!(await confirmDialog('Clôturer la campagne ? Les auto-évaluations non transmises ne pourront plus l’être.'))) return
  const target = id.value!
  if (await runAction('Clôture…', () => store.campaignAction(target, 'close'), 'Clôture impossible')) await read()
}

async function remove() {
  if (!(await confirmDialog(`Supprimer la campagne « ${form.name} » ?`))) return
  const target = id.value!
  if (await runAction('Suppression…', () => store.removeCampaign(target), 'Suppression impossible')) emit('close')
}
</script>

<template>
  <ModalShell :open="true" :title="detail ? detail.name : 'Nouvelle campagne'" max-width="max-w-[760px]" @close="emit('close')">
    <template v-if="isDraft">
      <div :class="cls.field">
        <label :class="cls.fieldLabel">Nom <span class="text-danger">*</span></label>
        <input v-model="form.name" :class="cls.fieldInput" maxlength="150" placeholder="ex : Évaluation annuelle 2027" />
      </div>
      <div :class="cls.fieldRow">
        <div :class="cls.field">
          <label :class="cls.fieldLabel">Début <span class="text-danger">*</span></label>
          <input v-model="form.startDate" type="date" :class="cls.fieldInput" />
        </div>
        <div :class="cls.field">
          <label :class="cls.fieldLabel">Fin <span class="text-danger">*</span></label>
          <input v-model="form.endDate" type="date" :class="cls.fieldInput" />
        </div>
      </div>
      <div :class="cls.field">
        <label :class="cls.fieldLabel">Population concernée</label>
        <select v-model="form.scopeType" :class="cls.fieldSelect" @change="form.scopeIds = []">
          <option value="all">Tous les collaborateurs</option>
          <option value="units">Des entités (sous-entités comprises)</option>
          <option value="jobs">Des métiers</option>
        </select>
        <div v-if="form.scopeType !== 'all'" class="border border-border rounded-md px-3 py-2 max-h-32 overflow-y-auto flex flex-col gap-1">
          <label v-for="s in scopeChoices" :key="s.id" class="flex items-center gap-2 text-[12px]">
            <input v-model="form.scopeIds" type="checkbox" :value="s.id" /> {{ s.name }}
          </label>
          <span v-if="!scopeChoices.length" class="text-[12px] text-muted-foreground">Aucun choix disponible</span>
        </div>
      </div>
      <div :class="cls.field">
        <label :class="cls.fieldLabel">Modèle d'évaluation</label>
        <label class="flex items-center gap-2 text-[12px]">
          <input v-model="form.usePositionRequirements" type="checkbox" /> Les compétences exigées par le poste de chacun
        </label>
        <span class="text-[12px] text-muted-foreground">Compétences évaluées par tous, en plus :</span>
        <div class="border border-border rounded-md px-3 py-2 max-h-32 overflow-y-auto flex flex-col gap-1">
          <label v-for="c in activeCompetencies" :key="c.id" class="flex items-center gap-2 text-[12px]">
            <input v-model="form.extraCompetencyIds" type="checkbox" :value="c.id" /> {{ c.name }}
          </label>
          <span v-if="!activeCompetencies.length" class="text-[12px] text-muted-foreground">Aucune compétence active</span>
        </div>
      </div>
      <div :class="cls.field">
        <label :class="cls.fieldLabel">Consignes aux participants <span :class="cls.fieldOptional">(facultatif)</span></label>
        <textarea v-model="form.instructions" :class="cls.fieldTextarea" rows="2" maxlength="1000"></textarea>
      </div>
    </template>

    <template v-else-if="detail">
      <p class="text-[13px] text-foreground">
        Participation : <strong>{{ rate }} %</strong> ({{ detail.done }} sur {{ detail.participants }}), dont {{ detail.confirmed }} confirmée(s)
      </p>
      <div class="h-2 rounded-full bg-border overflow-hidden shrink-0"><div class="h-full bg-primary" :style="{ width: rate + '%' }"></div></div>
      <div class="border border-border rounded-md divide-y divide-border max-h-[45vh] overflow-y-auto shrink-0">
        <button v-for="e in detail.evaluations" :key="e.id" type="button" class="w-full flex items-center justify-between gap-3 px-3 py-2 text-[12px] text-left hover:bg-background" @click="evaluating = e.id">
          <span class="text-foreground">{{ e.employee }}</span>
          <span :class="e.status === 'confirmed' ? 'text-success' : e.status === 'submitted' ? 'text-warning' : 'text-muted-foreground'">{{ EVALUATION_STATUS_LABELS[e.status] }}</span>
        </button>
      </div>
    </template>

    <span v-if="error" :class="cls.fieldError">{{ error }}</span>

    <template #footer>
      <template v-if="isDraft">
        <button v-if="id" type="button" :class="cls.btnOutline" @click="remove">Supprimer</button>
        <button type="button" :class="cls.btnOutline" :disabled="busy" @click="saveAndClose">Enregistrer</button>
        <button type="button" :class="cls.btnPrimary" :disabled="busy" @click="launch">Lancer</button>
      </template>
      <template v-else>
        <button type="button" :class="cls.btnOutline" @click="emit('close')">Fermer</button>
        <template v-if="detail?.status === 'open'">
          <button type="button" :class="cls.btnOutline" @click="close">Clôturer</button>
          <button type="button" :class="cls.btnPrimary" :disabled="detail.done === detail.participants" @click="remind">Relancer les retardataires</button>
        </template>
      </template>
    </template>

    <EvaluationModal v-if="evaluating" :evaluation-id="evaluating" @close="evaluating = null" />
  </ModalShell>
</template>
