<script setup lang="ts">
import { computed } from 'vue'
import { Plus, X, Info } from 'lucide-vue-next'
import EmployeePicker from '../ui/EmployeePicker.vue'
import type { EmployeePickerItem } from '../ui/EmployeePicker.vue'
import * as cls from '../../lib/formClasses'

// Chaine de validation des conges d'un employe (entite en mode "Validateur direct") :
// les validateurs dans l'ordre, N+1 en premier, jusqu'a quatre niveaux. La demande
// passe de l'un au suivant, comme dans un pool. Un niveau vide n'existe pas : les
// niveaux se suivent, on ajoute et on retire par la fin.
const MAX_LEVELS = 4

const props = defineProps<{
  modelValue: string[]
  employees: EmployeePickerItem[]
  disabledReasonOf?: (employeeId: string) => string
  // Id de l'employe dont on edite la chaine, pour signaler qu'il figure dans sa propre chaine.
  selfId?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [ids: string[]]; touched: [] }>()

// Toujours au moins un niveau affiche : le N+1 (vide tant que rien n'est choisi).
const levels = computed(() => (props.modelValue.length > 0 ? props.modelValue : ['']))
const canAdd = computed(() => props.modelValue.length > 0 && props.modelValue.length < MAX_LEVELS && !!props.modelValue[props.modelValue.length - 1])

function pick(index: number, id: string) {
  const next = props.modelValue.slice()
  while (next.length <= index) next.push('')
  next[index] = id
  // Un champ vide ne garde pas les niveaux au-dessus : la chaine s'arrete au premier trou.
  const firstEmpty = next.findIndex(v => !v)
  emit('update:modelValue', firstEmpty === -1 ? next : next.slice(0, firstEmpty))
  emit('touched')
}
function addLevel() { emit('update:modelValue', [...props.modelValue, '']); emit('touched') }
function removeLast() { emit('update:modelValue', props.modelValue.slice(0, -1)); emit('touched') }
const selfInChain = computed(() => !!props.selfId && props.modelValue.includes(props.selfId))
</script>

<template>
  <div class="flex flex-col gap-3">
    <div v-for="(id, i) in levels" :key="i" :class="cls.field">
      <label :class="cls.fieldLabel">Validateur N+{{ i + 1 }}</label>
      <div class="flex items-start gap-2">
        <div class="flex-1 min-w-0">
          <EmployeePicker
            :model-value="id"
            :employees="employees"
            :disabled-reason-of="disabledReasonOf"
            placeholder="Code employé"
            :modal-title="`Sélectionner le validateur N+${i + 1}`"
            @update:model-value="pick(i, $event)"
          />
        </div>
        <button
          v-if="i > 0 && i === levels.length - 1"
          type="button"
          class="mt-1 p-2 rounded-md text-muted-foreground hover:bg-muted"
          :title="`Retirer le niveau N+${i + 1}`"
          @click="removeLast"
        ><X class="w-4 h-4" /></button>
      </div>
    </div>
    <button
      v-if="canAdd"
      type="button"
      class="self-start inline-flex items-center gap-1.5 text-[12px] font-medium text-primary hover:underline"
      @click="addLevel"
    ><Plus class="w-3.5 h-3.5" /> Ajouter un niveau de validation (N+{{ modelValue.length + 1 }})</button>
    <span v-if="selfInChain" class="flex items-center gap-1 text-[11px] text-warning">
      <Info class="w-3 h-3" /> Cet employé figure dans sa propre chaîne : les niveaux jusqu'au sien sont considérés comme acquis, et sans niveau au-dessus ses demandes sont approuvées automatiquement.
    </span>
  </div>
</template>
