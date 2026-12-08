<script setup lang="ts">
/** Exigences d'un metier ou d'un poste : competences et niveau attendu,
 *  diplomes, formations, grille d'evaluation (COM01-US03). */
import { ref, computed, onMounted } from 'vue'
import { Plus, Trash2 } from 'lucide-vue-next'
import ModalShell from '../ui/ModalShell.vue'
import CriteriaEditor from './CriteriaEditor.vue'
import { criteriaError } from './criteria'
import * as cls from '../../lib/formClasses'
import { getApiErrorMessage } from '../../lib/api'
import { withToast } from '../../lib/withToast'
import { useCompetencyStore } from '../../stores/competencies'
import { useRequirementStore, fetchRequirements, type RequirementTarget, type Requirements } from '../../stores/requirements'

const props = defineProps<{ target: RequirementTarget }>()
const emit = defineEmits<{ close: [] }>()
const competencies = useCompetencyStore()
const store = useRequirementStore()

const loading = ref(true)
const saving = ref(false)
const error = ref('')
const inherited = ref<Requirements | null>(null)
const rows = ref<{ competencyId: string; level: number }[]>([])
const diplomas = ref('')
const trainings = ref('')
const criteria = ref<Requirements['criteria']>([])
const toAdd = ref('')

onMounted(async () => {
  try {
    const [detail] = await Promise.all([fetchRequirements(props.target.type, props.target.id), competencies.fetchAll()])
    inherited.value = detail.inherited
    rows.value = detail.own.competencies.map(c => ({ competencyId: c.competencyId, level: c.level }))
    diplomas.value = detail.own.diplomas.join('\n')
    trainings.value = detail.own.trainings.join('\n')
    criteria.value = detail.own.criteria.map(c => ({ ...c }))
    loading.value = false
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Lecture impossible')
  }
})

const byId = computed(() => new Map(competencies.items.map(c => [c.id, c])))
// Seules les competences validees s'ajoutent.
const available = computed(() => competencies.items
  .filter(c => c.status === 'active' && !rows.value.some(r => r.competencyId === c.id))
  .sort((a, b) => a.name.localeCompare(b.name)))
const hasInherited = computed(() => !!inherited.value && Object.values(inherited.value).some(list => list.length > 0))

function add() {
  if (!toAdd.value) return
  rows.value.push({ competencyId: toAdd.value, level: 1 })
  toAdd.value = ''
}

async function save() {
  error.value = criteriaError(criteria.value) ?? ''
  if (error.value) return
  saving.value = true
  const lines = (text: string) => text.split('\n').map(l => l.trim()).filter(Boolean)
  try {
    await withToast('Enregistrement…', () => store.save(props.target.type, props.target.id, {
      competencies: rows.value, diplomas: lines(diplomas.value), trainings: lines(trainings.value), criteria: criteria.value,
    }), () => 'Enregistrement impossible')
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
    :title="`${target.type === 'job' ? 'Métier' : 'Poste'} : ${target.title}`"
    max-width="max-w-[760px]"
    @close="emit('close')"
  >
    <p v-if="loading && !error" class="text-[13px] text-muted-foreground">Chargement…</p>

    <template v-if="!loading">
      <div v-if="hasInherited" class="border border-border rounded-md px-3 py-2 bg-background text-[12px]">
        <div class="font-medium text-foreground mb-1">Hérité du métier {{ target.jobTitle }}</div>
        <div v-if="inherited!.competencies.length" class="text-muted-foreground">{{ inherited!.competencies.map(c => `${c.name} (${c.levelLabel})`).join(', ') }}</div>
        <div v-if="inherited!.diplomas.length" class="text-muted-foreground">Diplômes : {{ inherited!.diplomas.join(', ') }}</div>
        <div v-if="inherited!.trainings.length" class="text-muted-foreground">Formations : {{ inherited!.trainings.join(', ') }}</div>
        <div class="text-muted-foreground mt-1">Ajoutez ci-dessous ce qui est propre au poste. Reprendre une compétence permet de changer son niveau attendu.</div>
      </div>

      <div :class="cls.field">
        <label :class="cls.fieldLabel">Compétences requises</label>
        <div v-for="(row, i) in rows" :key="row.competencyId" class="flex items-center gap-2">
          <span class="flex-1 text-[13px] text-foreground truncate">
            {{ byId.get(row.competencyId)?.name }}
            <span v-if="byId.get(row.competencyId)?.status !== 'active'" class="text-[11px] text-warning">(non active)</span>
          </span>
          <select v-model.number="row.level" :class="cls.fieldSelect" class="!w-52 shrink-0" :aria-label="`Niveau attendu : ${byId.get(row.competencyId)?.name}`">
            <option v-for="l in byId.get(row.competencyId)?.levels" :key="l.rank" :value="l.rank">{{ l.rank }}. {{ l.label }}</option>
          </select>
          <button type="button" class="h-[38px] px-2 text-muted-foreground hover:text-danger" :aria-label="`Retirer ${byId.get(row.competencyId)?.name}`" @click="rows.splice(i, 1)">
            <Trash2 class="w-4 h-4" />
          </button>
        </div>
        <div class="flex items-center gap-2">
          <select v-model="toAdd" :class="cls.fieldSelect" class="flex-1" aria-label="Compétence à ajouter">
            <option value="">{{ available.length ? 'Choisir une compétence active…' : 'Aucune autre compétence active' }}</option>
            <option v-for="c in available" :key="c.id" :value="c.id">{{ c.name }} ({{ c.category }})</option>
          </select>
          <button type="button" :class="cls.btnOutline" :disabled="!toAdd" @click="add"><Plus class="w-4 h-4" /> Ajouter</button>
        </div>
      </div>

      <div :class="cls.fieldRow">
        <div :class="cls.field">
          <label :class="cls.fieldLabel">Diplômes exigés <span :class="cls.fieldOptional">(un par ligne)</span></label>
          <textarea v-model="diplomas" :class="cls.fieldTextarea" rows="3"></textarea>
        </div>
        <div :class="cls.field">
          <label :class="cls.fieldLabel">Formations exigées <span :class="cls.fieldOptional">(une par ligne)</span></label>
          <textarea v-model="trainings" :class="cls.fieldTextarea" rows="3"></textarea>
        </div>
      </div>

      <div :class="cls.field">
        <label :class="cls.fieldLabel">Grille d'évaluation</label>
        <CriteriaEditor v-model="criteria" />
      </div>
    </template>

    <span v-if="error" :class="cls.fieldError">{{ error }}</span>

    <template #footer>
      <button type="button" :class="cls.btnOutline" @click="emit('close')">Annuler</button>
      <button type="button" :class="cls.btnPrimary" :disabled="loading || saving" @click="save">Enregistrer</button>
    </template>
  </ModalShell>
</template>
