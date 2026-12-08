<script setup lang="ts">
/** Grille d'evaluation : criteres et coefficients. */
import { Plus, Trash2 } from 'lucide-vue-next'
import * as cls from '../../lib/formClasses'
import type { Criterion } from '../../stores/competencies'

const criteria = defineModel<Criterion[]>({ required: true })
</script>

<template>
  <p class="text-[12px] text-muted-foreground mb-2">Ce qu'on observe lors d'une évaluation, avec son coefficient (facultatif).</p>
  <div v-for="(criterion, i) in criteria" :key="i" class="flex items-center gap-2 mb-2">
    <input v-model="criterion.label" :class="cls.fieldInput" class="flex-1" :aria-label="`Critère ${i + 1}`" placeholder="Critère observé" maxlength="150" />
    <input v-model.number="criterion.weight" type="number" min="1" max="100" :class="cls.fieldInput" class="!w-24 shrink-0" :aria-label="`Coefficient du critère ${i + 1}`" />
    <button type="button" class="h-[38px] px-2 text-muted-foreground hover:text-danger" :aria-label="`Retirer le critère ${i + 1}`" @click="criteria.splice(i, 1)">
      <Trash2 class="w-4 h-4" />
    </button>
  </div>
  <button type="button" :class="cls.btnOutline" class="self-start" :disabled="criteria.length >= 30" @click="criteria.push({ label: '', weight: 1 })">
    <Plus class="w-4 h-4" /> Ajouter un critère
  </button>
</template>
