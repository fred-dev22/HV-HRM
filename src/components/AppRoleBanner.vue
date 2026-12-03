<script setup lang="ts">
/**
 * Bandeau de l'application Temps de travail (APP_ROLE=ta cote serveur) : la structure, les employes et les
 * conges viennent de l'application principale (meme base de donnees) et se consultent ici sans pouvoir
 * les modifier. Absent dans l'application principale et dans une instance complete.
 *
 * Le bouton OK le masque pour la personne connectee (RH, DRH, administrateur...) : le choix est memorise
 * par personne dans ce navigateur, il ne revient plus ensuite.
 */
import { computed, ref } from 'vue'
import { Lock } from 'lucide-vue-next'
import { APP_READ_ONLY } from '../config/features'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const key = computed(() => `p247-ta-banner-ok:${auth.user?.id ?? 'anon'}`)
// Compteur local : force le recalcul apres le clic (localStorage n'est pas reactif).
const tick = ref(0)
const dismissed = computed(() => {
  void tick.value
  try {
    return localStorage.getItem(key.value) === '1'
  } catch {
    return false
  }
})

function ok() {
  try {
    localStorage.setItem(key.value, '1')
  } catch {
    /* stockage indisponible : le bandeau est simplement masque jusqu'au rechargement */
  }
  tick.value++
}
</script>

<template>
  <div v-if="APP_READ_ONLY && auth.isHRSpace && !dismissed" class="flex items-center gap-2 px-7 py-1.5 bg-tint text-[12px] text-foreground border-b border-border">
    <Lock class="w-3.5 h-3.5 text-primary shrink-0" />
    <span class="flex-1">
      Application Temps de travail : la structure, les employés, les calendriers et les congés sont en <strong>lecture seule</strong>.
      Pour les modifier, utilisez l'application Congélo.
    </span>
    <button
      type="button"
      class="shrink-0 px-3 py-0.5 rounded-md bg-primary text-white text-[12px] font-medium hover:opacity-90"
      @click="ok"
    >
      OK
    </button>
  </div>
</template>
