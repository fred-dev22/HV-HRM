<script setup lang="ts">
/**
 * Configuration des pools de validation d'une entité — un pool distinct par
 * type de demande (Congés/Missions/Notes de frais), chacun avec ses
 * validateurs N+1 à N+4 et gestion de l'intérim par niveau.
 * Nécessite une entité déjà créée (OrganizationUnitId réel) — voir
 * EntityCreate.vue qui redirige vers la fiche après création pour ça.
 *
 * Mode "même pool pour les 3 types" (voir linked ci-dessous) : pas de champ
 * dédié en base — on maintient 3 ApprovalPool physiquement synchronisés
 * (mêmes validateurs/intérims à chaque niveau) plutôt que d'ajouter un
 * schéma de pool partagé, pour ne pas complexifier le modèle pour un simple
 * raccourci d'édition. Décocher n'efface rien, les 3 pools divergent ensuite
 * librement depuis leur état synchronisé.
 */
import { ref, computed, onMounted, watch } from 'vue'
import { Plus, Trash2, UserRoundCog, Info } from 'lucide-vue-next'
import * as cls from '../../lib/formClasses'
import { useApprovalPoolStore } from '../../stores/approvalPools'
import type { ApprovalObjectType, ApprovalPoolMember } from '../../stores/approvalPools'
import { useEmployeeStore } from '../../stores/employees'
import EmployeePicker from '../ui/EmployeePicker.vue'
import { useEmployeeCategoryStore } from '../../stores/employeeCategories'
import { useEntityStore } from '../../stores/entities'
import { confirmDialog } from '../../lib/confirm'

const props = defineProps<{ entityId: string }>()

const store = useApprovalPoolStore()
const empStore = useEmployeeStore()
const categoryStore = useEmployeeCategoryStore()
const entityStore = useEntityStore()
categoryStore.fetchAll().catch(() => {})
// Les droits de validation se lisent sur la liste complete des employes : relue en
// silence a chaque ouverture, pour que quelqu'un qui vient de recevoir le droit de
// valider apparaisse tout de suite dans le choix des validateurs.
empStore.fetchAll().catch(() => {})

// ── Mode de validation des congés (retour client du 09/09) ─────────────
// Pool par entité vs validateur direct par employé — mutuellement exclusifs,
// jamais actifs en même temps (voir Entity.leaveApprovalMode, backend
// OrganizationUnit.LeaveApprovalMode et leave-request.service.ts
// routeToApproval, qui suit STRICTEMENT ce choix, jamais la simple présence
// d'un Employee.directValidatorId encore renseigné sur un employé).
const entity = computed(() => entityStore.getEntityById(props.entityId))
const isLeaveDirectValidatorMode = computed(() => entity.value?.leaveApprovalMode === 'DirectValidator')
const changingLeaveMode = ref(false)

async function setLeaveMode(mode: 'Pool' | 'DirectValidator') {
  if (!entity.value || entity.value.leaveApprovalMode === mode || changingLeaveMode.value) return
  const message = mode === 'DirectValidator'
    ? "Basculer sur « Validateurs en chaîne par employé » ? Le pool de validation des congés configuré ci-dessous pour cette entité ne s'appliquera plus : chaque employé devra avoir au moins un validateur (N+1) assigné, avec si besoin jusqu'à trois niveaux au-dessus (sinon ses demandes seront bloquées à la soumission)."
    : "Revenir au pool de validation par entité pour les congés ? Les validateurs directs déjà assignés aux employés de cette entité resteront enregistrés sur leur fiche mais ne seront plus utilisés tant que ce mode n'est pas réactivé."
  if (!(await confirmDialog(message, { danger: false }))) return
  changingLeaveMode.value = true
  try {
    await entityStore.setLeaveApprovalMode(props.entityId, mode)
  } finally {
    changingLeaveMode.value = false
  }
}

// Chaine de validation de chaque employe de l'entite (N+1 a N+4), chargee en une requete
// quand le mode est "Validateur direct". Sans entree : le N+1 connu de la fiche, ou rien.
const chains = ref<Record<string, string[]>>({})
async function loadChains() {
  try {
    chains.value = await empStore.fetchValidatorChains(props.entityId)
  } catch {
    chains.value = {}
  }
}
function chainOf(e: { id: string; directValidatorId?: string }): string[] {
  return chains.value[e.id] ?? (e.directValidatorId ? [e.directValidatorId] : [])
}

// Employés de cette entité avec leur chaîne de validateurs (noms, dans l'ordre).
const entityEmployeesWithValidator = computed(() =>
  empStore.employees
    .filter(e => e.entityId === props.entityId)
    .map(e => ({ ...e, chain: chainOf(e) })),
)

// Validateurs (a tous les niveaux) des employés de cette entité, une ligne par personne, et leur
// intérimaire. L'intérimaire appartient au validateur (Employee.validatorInterimId) : il reçoit les
// demandes en même temps que lui, à tout moment, pour tous les employés qu'il valide.
const directValidators = computed(() => {
  const counts = new Map<string, number>()
  for (const e of entityEmployeesWithValidator.value) {
    for (const id of e.chain) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return [...counts].map(([id, count]) => {
    const v = empStore.getById(id)
    return { id, name: v?.name ?? '-', count, interimId: v?.validatorInterimId ?? '' }
  })
})
function interimOptionsFor(validatorId: string, currentInterimId: string) {
  const ok = empStore.employees.filter(e => e.id !== validatorId && e.status === 'active' && e.hasAccount && e.validatorPermissions?.includes('CONGE_VALIDER'))
  const current = currentInterimId ? empStore.getById(currentInterimId) : undefined
  return current && !ok.some(e => e.id === current.id) ? [current, ...ok] : ok
}
// Validateur direct de chaque employé de l'entité, modifiable ici comme sur la fiche employé : mêmes
// conditions (compte actif avec la permission CONGE_VALIDER), le serveur vérifie aussi.
function validatorOptionsFor(currentValidatorId: string | undefined) {
  const ok = empStore.employees.filter(e => e.status === 'active' && e.hasAccount && e.validatorPermissions?.includes('CONGE_VALIDER'))
  const current = currentValidatorId ? empStore.getById(currentValidatorId) : undefined
  return current && !ok.some(e => e.id === current.id) ? [current, ...ok] : ok
}
// Change un niveau de la chaîne d'un employé. Choisir « Aucun » retire ce niveau et ceux au-dessus
// (la chaîne ne peut pas avoir de trou). Le serveur remplace toute la chaîne et vérifie chaque validateur.
async function setChainLevel(employeeId: string, level: number, validatorId: string) {
  const current = chains.value[employeeId] ?? []
  const next = validatorId ? [...current.slice(0, level), validatorId, ...current.slice(level + 1)] : current.slice(0, level)
  try {
    chains.value = { ...chains.value, [employeeId]: await empStore.saveValidatorChain(employeeId, next) }
  } catch {
    // le store affiche le message d'erreur (toast)
    await loadChains()
  }
}
async function setValidatorInterim(validatorId: string, interimId: string) {
  try {
    await empStore.updateEmployee(validatorId, { validatorInterimId: interimId })
  } catch {
    // le store affiche le message d'erreur (toast)
  }
}

// Regroupement par catégorie réelle (voir stores/employeeCategories.ts) —
// remplace les 3 optgroups figés par rôle (Directeur RH/Admin RH/
// Validateur), qui n'existent plus (voir decision du 29/07). Tout le monde
// est listé (pas seulement ceux avec un compte) — voir hasAccount sur
// chaque option pour le grisage côté template (decision du 30/07 : mieux
// vaut montrer pourquoi une option est indisponible que la cacher).
const validatorsByCategory = computed(() => {
  const groups = new Map<string, typeof empStore.employees>()
  for (const e of empStore.employees) {
    const label = categoryStore.categories.find(c => c.id === e.employeeCategoryId)?.name ?? 'Sans profil'
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label)!.push(e)
  }
  return [...groups.entries()].map(([label, employees]) => ({ label, employees }))
})

// Tous les employes sont listes ; ceux qui ne peuvent pas valider sont grises avec
// leur motif (decision du 30/07 : montrer pourquoi plutot que cacher).
const validatorItems = computed(() =>
  empStore.employees.map(e => ({ id: e.id, label: e.name, sublabel: e.entityName, code: e.code, status: e.status })),
)
function validatorBlockedReason(employeeId: string, level: 1 | 2 | 3 | 4): string {
  const e = empStore.employees.find(x => x.id === employeeId)
  if (!e) return ''
  if (e.status !== 'active') return 'compte désactivé'
  if (!e.hasAccount) return 'pas de compte'
  if (!canValidate(e)) return 'permission manquante'
  if (isAssignedAtOtherLevel(e.id, level)) return 'déjà à un autre niveau'
  return ''
}
// Intérimaire d'un niveau du pool : un compte actif de l'entité, jamais le titulaire lui-même.
function interimBlockedReason(id: string, titularId: string): string {
  const e = empStore.employees.find(x => x.id === id)
  if (!e) return ''
  if (e.id === titularId) return 'est le titulaire'
  if (e.status !== 'active') return 'compte désactivé'
  if (!e.hasAccount) return "n'a pas de compte utilisateur"
  if (e.entityId !== props.entityId) return "n'est pas dans cette entité"
  return ''
}
// Le selecteur est recree apres chaque ajout pour revenir a vide.
const pickerResets = ref(0)
async function pickValidator(level: 1 | 2 | 3 | 4, employeeId: string) {
  if (!employeeId) return
  await addValidator(level, employeeId)
  pickerResets.value++
}

function load() { store.fetchByUnit(props.entityId) }
onMounted(load)
watch(() => props.entityId, load)
// Chaînes de validateurs : seulement utiles (et chargées) en mode « Validateur direct ».
watch([() => props.entityId, isLeaveDirectValidatorMode], ([, direct]) => { if (direct) loadChains() }, { immediate: true })

const OBJECT_TYPES: { key: ApprovalObjectType; label: string }[] = [
  { key: 'Leave', label: 'Congés' },
  { key: 'Mission', label: 'Missions' },
  { key: 'ExpenseReport', label: 'Notes de frais' },
]
const activeType = ref<ApprovalObjectType>('Leave')
const activePool = computed(() => store.poolFor(activeType.value))

// Permission requise pour qu'un validateur puisse effectivement voir/traiter
// la file "À valider" de ce type de demande (voir router/index.ts
// ROUTE_PERMISSIONS['employee-to-validate']) — avoir un compte ne suffit pas,
// bug trouvé lors du test du 30/07 (un N+2 avec compte mais sans cette
// permission ne peut jamais approuver).
const VALIDER_PERMISSION: Record<ApprovalObjectType, string> = {
  Leave: 'CONGE_VALIDER',
  Mission: 'MISSION_VALIDER',
  ExpenseReport: 'FRAIS_VALIDER',
}
// Droits de validation RÉELS du compte (validatorPermissions, calculé backend
// depuis les UserPermission effectives — voir stores/employees.ts / findAll()),
// pas le gabarit de la catégorie qui peut avoir divergé : un droit accordé
// individuellement doit rendre la personne sélectionnable ici aussi (retour
// du 10/09, même correctif que le sélecteur de validateur direct).
function canValidate(e: { validatorPermissions?: string[] }): boolean {
  return !!e.validatorPermissions?.includes(VALIDER_PERMISSION[activeType.value])
}

function memberAt(level: 1 | 2 | 3 | 4, type: ApprovalObjectType = activeType.value) {
  return store.poolFor(type)?.members.find(m => m.stepOrder === level)
}

// Un même employé ne peut pas être validateur à deux niveaux du pool d'une
// même entité — il approuverait alors sa propre demande en double, ce qui
// vide le circuit N+1..N+4 de son sens.
function isAssignedAtOtherLevel(employeeId: string, level: 1 | 2 | 3 | 4): boolean {
  return ([1, 2, 3, 4] as const).some((l) => l !== level && memberAt(l)?.employeeId === employeeId)
}

async function ensurePoolFor(type: ApprovalObjectType): Promise<string | undefined> {
  const existing = store.poolFor(type)
  if (existing) return existing.id
  const label = OBJECT_TYPES.find(t => t.key === type)!.label
  const created = await store.createPool(props.entityId, type, `Validation ${label}`)
  return created.id
}

// ── Mode "même pool pour les 3 types" ──────────────────────────────
// Coché par défaut : le cas courant est un seul pool de validation pour
// tout, pas 3 configurations distinctes à saisir. Pas de confirmation au
// changement — contrairement à une suppression, rien n'est jamais perdu
// (décocher laisse les pools divergentats librement depuis leur état
// synchronisé, voir le commentaire en tête de fichier).
const linked = ref(true)
const typesToSync = computed<ApprovalObjectType[]>(() => linked.value ? OBJECT_TYPES.map(t => t.key) : [activeType.value])

async function toggleLinked(next: boolean) {
  linked.value = next
  if (next) await syncAllLevelsFrom(activeType.value)
}

// Réplique, pour chaque niveau N+1..N+4, le validateur (+ intérim) du pool
// source vers les pools des 2 autres types.
async function syncAllLevelsFrom(sourceType: ApprovalObjectType) {
  for (const level of [1, 2, 3, 4] as const) {
    const source = memberAt(level, sourceType)
    for (const type of OBJECT_TYPES.map(t => t.key).filter(t => t !== sourceType)) {
      const poolId = await ensurePoolFor(type)
      if (!poolId) continue
      const existing = memberAt(level, type)
      if (!source) {
        if (existing) await store.removeMember(existing.id)
        continue
      }
      if (existing && existing.employeeId === source.employeeId) {
        await store.updateMember(existing.id, {
          interimEmployeeId: source.interimEmployeeId, interimStartDate: source.interimStartDate, interimEndDate: source.interimEndDate,
        })
      } else {
        if (existing) await store.removeMember(existing.id)
        const created = await store.addMember({ approvalPoolId: poolId, stepOrder: level, employeeId: source.employeeId })
        if (source.interimEmployeeId) {
          await store.updateMember(created.id, {
            interimEmployeeId: source.interimEmployeeId, interimStartDate: source.interimStartDate, interimEndDate: source.interimEndDate,
          })
        }
      }
    }
  }
}

async function addValidator(level: 1 | 2 | 3 | 4, employeeId: string) {
  if (!employeeId) return
  for (const type of typesToSync.value) {
    const poolId = await ensurePoolFor(type)
    if (!poolId) continue
    await store.addMember({ approvalPoolId: poolId, stepOrder: level, employeeId })
  }
}

async function removeValidator(level: 1 | 2 | 3 | 4) {
  if (!(await confirmDialog('Retirer ce validateur ?', { danger: false }))) return
  for (const type of typesToSync.value) {
    const member = memberAt(level, type)
    if (member) await store.removeMember(member.id)
  }
}

// ── Intérim ─────────────────────────────────────────────────────
// La personne substitute voit chaque demande en même temps que le titulaire, à tout
// moment, avec la mention « en tant qu'intérimaire » : le premier qui décide la traite
// (voir approver-resolution.util côté backend). Elle n'est prévenue (notification dans
// l'application, jamais d'email) que si le titulaire est en congé approuvé.
const interimOpenFor = ref<number | null>(null)
const interimForm = ref({ interimEmployeeId: '' })

function openInterim(level: 1 | 2 | 3 | 4) {
  const m = memberAt(level)
  interimForm.value = { interimEmployeeId: m?.interimEmployeeId ?? '' }
  interimOpenFor.value = level
}
async function saveInterim(level: 1 | 2 | 3 | 4) {
  for (const type of typesToSync.value) {
    const member = memberAt(level, type)
    if (!member) continue
    await store.updateMember(member.id, { interimEmployeeId: interimForm.value.interimEmployeeId || undefined })
  }
  interimOpenFor.value = null
}
async function clearInterim(level: 1 | 2 | 3 | 4) {
  for (const type of typesToSync.value) {
    const member = memberAt(level, type)
    if (member) await store.updateMember(member.id, { interimEmployeeId: undefined })
  }
  interimOpenFor.value = null
}

function employeeLabel(id?: string): string {
  if (!id) return '-'
  const e = empStore.getById(id)
  return e ? `${e.name} · ${e.jobTitle || 'Employé'}` : '-'
}

// Employés éligibles comme intérimaire : même entité que celle configurée
// ici (decision du 30/07) — un intérimaire d'une autre entité n'a pas de
// sens dans ce contexte de validation.
</script>

<template>
  <div class="flex flex-col gap-3">
    <!-- Mode de validation des congés (retour du 09/09) — spécifique à
         Congés, mutuellement exclusif avec le pool ci-dessous. -->
    <div class="flex flex-col gap-2 px-3 py-2.5 bg-background rounded-lg border border-border">
      <div class="text-[13px] font-semibold text-foreground">Validation des congés</div>
      <p class="text-[11px] text-muted-foreground">
        Les deux mécanismes ci-dessous sont mutuellement exclusifs pour cette entité, jamais actifs en même temps.
      </p>
      <div class="flex gap-4">
        <label class="flex items-center gap-1.5 text-[13px] text-foreground cursor-pointer">
          <input type="radio" value="Pool" :checked="!isLeaveDirectValidatorMode" :disabled="changingLeaveMode" @change="setLeaveMode('Pool')" />
          Pool de l'entité (par défaut)
        </label>
        <label class="flex items-center gap-1.5 text-[13px] text-foreground cursor-pointer">
          <input type="radio" value="DirectValidator" :checked="isLeaveDirectValidatorMode" :disabled="changingLeaveMode" @change="setLeaveMode('DirectValidator')" />
          Validateurs en chaîne par employé
        </label>
      </div>
    </div>

    <!-- Congés en mode validateur direct : Missions et Notes de frais ne
         sont pas configurables ici tant que ce mode est actif (retour
         client du 09/09 — les deux mécanismes ne doivent jamais s'afficher
         ensemble, y compris pour les 2 autres types de demande). Repasser
         en « Pool de l'entité » ci-dessus pour les éditer, puis rebasculer
         sans perte : rien n'est jamais effacé, voir toggleLinked/linked. -->
    <template v-if="isLeaveDirectValidatorMode">
      <p class="text-xs text-muted-foreground -mt-1">
        Chaque employé de cette entité a sa propre chaîne de validateurs (jusqu'à quatre niveaux), assignée ici ou sur sa fiche. La configuration Missions et Notes de frais n'est pas accessible ici tant que ce mode est actif : repassez sur « Pool de l'entité » ci-dessus pour les configurer.
      </p>
      <div class="flex flex-col gap-1.5">
        <div class="text-[13px] font-medium text-foreground">Validateurs de cette entité et leur intérimaire</div>
        <div v-if="directValidators.length === 0" class="text-xs text-muted-foreground italic px-1">Aucun validateur assigné pour l'instant.</div>
        <div
          v-for="v in directValidators" :key="v.id"
          class="flex items-center gap-2.5 px-3 py-2 bg-background rounded-lg border border-border flex-wrap"
        >
          <span class="flex-1 min-w-[160px] text-[13px]">{{ v.name }} <span class="text-[11px] text-muted-foreground">· {{ v.count }} employé(s)</span></span>
          <label class="text-[11px] text-muted-foreground">Intérimaire</label>
          <select :class="cls.fieldSelect" class="!w-auto min-w-[200px]" :value="v.interimId" @change="setValidatorInterim(v.id, ($event.target as HTMLSelectElement).value)">
            <option value="">-- Aucun --</option>
            <option v-for="c in interimOptionsFor(v.id, v.interimId)" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
        </div>
        <p v-if="directValidators.length > 0" class="text-[11px] text-muted-foreground">
          Chaque validateur a son propre intérimaire. Il voit les demandes en même temps que le validateur et peut les valider, avec la mention « en tant qu'intérimaire ». Il n'est prévenu par notification que si le validateur est en congé (jamais par email).
        </p>
        <div class="text-[13px] font-medium text-foreground mt-2">Employés et leur chaîne de validation</div>
        <div v-if="entityEmployeesWithValidator.length === 0" class="text-xs text-muted-foreground italic px-1">Aucun employé rattaché à cette entité.</div>
        <div
          v-for="e in entityEmployeesWithValidator" :key="e.id"
          class="flex items-center gap-2.5 px-3 py-2 bg-background rounded-lg border border-border flex-wrap"
        >
          <span class="flex-1 min-w-[160px] text-[13px]">{{ e.name }} · {{ e.jobTitle || 'Employé' }}</span>
          <span v-if="e.chain.length === 0" class="flex items-center gap-1 text-[11px] text-danger bg-danger-bg px-2 py-0.5 rounded-full">
            <Info class="w-3 h-3" /> Aucun validateur : demandes bloquées
          </span>
          <template v-for="level in Math.min(e.chain.length + 1, 4)" :key="level">
            <label class="text-[11px] text-muted-foreground">N+{{ level }}</label>
            <select :class="cls.fieldSelect" class="!w-auto min-w-[170px]" :value="e.chain[level - 1] ?? ''" @change="setChainLevel(e.id, level - 1, ($event.target as HTMLSelectElement).value)">
              <option value="">{{ level === 1 ? '-- Aucun validateur --' : '-- Aucun --' }}</option>
              <option v-for="c in validatorOptionsFor(e.chain[level - 1])" :key="c.id" :value="c.id">{{ c.name }}</option>
            </select>
          </template>
        </div>
        <p class="text-[11px] text-muted-foreground mt-1">
          Chaque employé a sa propre chaîne de validateurs, jusqu'à quatre niveaux : la demande passe du N+1 au suivant, comme dans un pool. Réglez-la ici ou depuis sa fiche (section « Validation des congés »). L'intérimaire se règle uniquement ici, validateur par validateur.
        </p>
      </div>
    </template>

    <template v-else>
      <label class="flex items-center gap-2 text-[13px] text-foreground cursor-pointer select-none">
        <input type="checkbox" class="accent-primary" :checked="linked" @change="toggleLinked(($event.target as HTMLInputElement).checked)" />
        Utiliser le même pool de validation pour les 3 types
      </label>

      <!-- Un seul onglet tant que "même pool" est coché — les 3 types partagent
           la même configuration, pas besoin de naviguer entre 3 onglets
           identiques. Décocher fait réapparaître les 3 onglets pour diverger. -->
      <div v-if="linked" class="px-3 py-2 text-[13px] font-medium text-primary border-b-2 border-primary w-fit">
        Validation (Congés, Missions, Notes de frais)
      </div>
      <div v-else class="flex gap-1.5 border-b border-border">
        <button
          v-for="t in OBJECT_TYPES" :key="t.key"
          class="px-3 py-2 text-[13px] font-medium border-b-2 -mb-px transition-colors"
          :class="activeType === t.key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'"
          @click="activeType = t.key"
        >{{ t.label }}</button>
      </div>

      <p class="text-xs text-muted-foreground -mt-1">
        <template v-if="linked">Même configuration appliquée aux 3 types. Modifier un niveau ici le modifie partout.</template>
        <template v-else>Définit qui approuve les demandes de ce type pour cette entité. Les niveaux non configurés sont ignorés dans le circuit de validation.</template>
      </p>

      <div v-if="store.loading" class="text-xs text-muted-foreground italic">Chargement…</div>
      <div v-else class="flex flex-col gap-2">
        <div v-for="level in ([1, 2, 3, 4] as const)" :key="level" class="flex flex-col gap-1.5 px-3 py-2 bg-background rounded-lg border border-border">
          <div class="flex items-center gap-2.5">
            <span class="text-[11px] font-bold px-2.5 py-[3px] rounded-full bg-tint text-primary shrink-0">N+{{ level }}</span>

            <template v-if="memberAt(level)">
              <span class="flex-1 text-[13px]">{{ employeeLabel(memberAt(level)!.employeeId) }}</span>
              <button type="button" :class="[cls.btnOutline, '!px-2 !py-1 !text-xs']" title="Intérim" @click="openInterim(level)">
                <UserRoundCog class="w-3.5 h-3.5" />
              </button>
              <button type="button" class="w-7 h-7 rounded-md flex items-center justify-center bg-danger-bg text-danger shrink-0 hover:opacity-75" title="Retirer" @click="removeValidator(level)">
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </template>
            <template v-else>
              <div class="flex-1">
                <EmployeePicker
                  :key="`${level}-${pickerResets}`"
                  :employees="validatorItems"
                  :disabled-reason-of="(id) => validatorBlockedReason(id, level)"
                  placeholder="Choisir un validateur"
                  modal-title="Choisir un validateur"
                  @update:model-value="(id) => pickValidator(level, id)"
                />
              </div>
            </template>
          </div>

          <!-- Intérim -->
          <div v-if="interimOpenFor === level" class="flex flex-col gap-2 mt-1 pt-2 border-t border-border">
            <div :class="cls.field">
              <label :class="cls.fieldLabel">Intérimaire</label>
              <EmployeePicker
                v-model="interimForm.interimEmployeeId"
                :employees="validatorItems"
                :disabled-reason-of="(id) => interimBlockedReason(id, memberAt(level)!.employeeId)"
                placeholder="Code employé"
                modal-title="Sélectionner un intérimaire"
              />
              <p class="text-[11px] text-muted-foreground mt-1">
                L'intérimaire voit chaque demande en même temps que le titulaire, avec la mention « en tant qu'intérimaire ». Le premier qui décide la traite, elle disparaît de la liste de l'autre. Il n'est prévenu par notification que si le titulaire est en congé (jamais par email).
              </p>
            </div>
            <div class="flex gap-2 justify-end">
              <button type="button" :class="[cls.btnOutline, '!px-2.5 !py-1 !text-xs']" @click="clearInterim(level)">Retirer l'intérim</button>
              <button type="button" :class="[cls.btnPrimary, '!px-2.5 !py-1 !text-xs']" @click="saveInterim(level)">Enregistrer</button>
            </div>
          </div>
          <div v-else-if="memberAt(level)?.interimEmployeeId" class="text-[11px] text-muted-foreground pl-[calc(2.5rem+8px)]">
            Intérim : {{ employeeLabel(memberAt(level)!.interimEmployeeId) }} (voit les demandes en même temps que le titulaire)
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
