<script setup lang="ts">
/** Champs d'une competence, partages par la creation et la modification. */
import { Plus, Trash2 } from 'lucide-vue-next'
import FormSection from '../ui/form-field/FormSection.vue'
import CriteriaEditor from './CriteriaEditor.vue'
import * as cls from '../../lib/formClasses'
import { useCompetencyStore, type CompetencyInput } from '../../stores/competencies'

const form = defineModel<CompetencyInput>({ required: true })
const store = useCompetencyStore()

function addLevel() { form.value.levels.push({ label: '', description: '' }) }
function removeLevel(i: number) { form.value.levels.splice(i, 1) }
</script>

<template>
  <FormSection title="Compétence">
    <div class="grid grid-cols-2 gap-x-6 gap-y-4 max-sm:grid-cols-1">
      <div :class="cls.field">
        <label :class="cls.fieldLabel">Nom <span class="text-danger">*</span></label>
        <input v-model="form.name" :class="cls.fieldInput" placeholder="ex : Comptabilité générale" />
      </div>
      <div :class="cls.field">
        <label :class="cls.fieldLabel">Code</label>
        <input v-model="form.code" :class="cls.fieldInput" placeholder="Attribué automatiquement si vide" />
      </div>
      <div :class="cls.field" class="col-span-2">
        <label :class="cls.fieldLabel">Catégorie <span class="text-danger">*</span></label>
        <input v-model="form.category" list="competency-categories" :class="cls.fieldInput" placeholder="Choisir ou saisir une catégorie" />
        <datalist id="competency-categories">
          <option v-for="c in store.categories" :key="c" :value="c" />
        </datalist>
      </div>
      <div :class="cls.field" class="col-span-2">
        <label :class="cls.fieldLabel">Description</label>
        <textarea v-model="form.description" :class="cls.fieldTextarea" rows="3"></textarea>
      </div>
    </div>
  </FormSection>

  <FormSection title="Niveaux de maîtrise">
    <p class="text-[12px] text-muted-foreground mb-2">Du plus faible au plus élevé.</p>
    <div v-for="(level, i) in form.levels" :key="i" class="flex items-start gap-2 mb-2 max-sm:flex-wrap">
      <span class="w-6 h-[38px] flex items-center text-[12px] text-muted-foreground shrink-0">{{ i + 1 }}</span>
      <input v-model="level.label" :class="cls.fieldInput" class="!w-48 shrink-0" :aria-label="`Libellé du niveau ${i + 1}`" placeholder="Libellé" />
      <input v-model="level.description" :class="cls.fieldInput" class="flex-1" :aria-label="`Description du niveau ${i + 1}`" placeholder="Ce qui est attendu à ce niveau (facultatif)" />
      <button type="button" class="h-[38px] px-2 text-muted-foreground hover:text-danger disabled:opacity-30" :disabled="form.levels.length <= 1" :aria-label="`Retirer le niveau ${i + 1}`" @click="removeLevel(i)">
        <Trash2 class="w-4 h-4" />
      </button>
    </div>
    <button type="button" :class="cls.btnOutline" :disabled="form.levels.length >= 10" @click="addLevel">
      <Plus class="w-4 h-4" /> Ajouter un niveau
    </button>
  </FormSection>

  <FormSection title="Grille d'évaluation">
    <CriteriaEditor v-model="form.criteria" />
  </FormSection>
</template>
