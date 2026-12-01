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
import { Trash2, UserRoundCog, Info, Pencil } from 'lucide-vue-next'
import * as cls from '../../lib/formClasses'
import { useApprovalPoolStore } from '../../stores/approvalPools'
import type { ApprovalObjectType, ApprovalPoolMember } from '../../stores/approvalPools'
import { useEmployeeStore } from '../../stores/employees'
import EmployeePicker from '../ui/EmployeePicker.vue'
import ValidatorChainEditor from '../employees/ValidatorChainEditor.vue'
import { MISSIONS_EXPENSES_ENABLED } from '../../config/features'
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
    ? "Passer à « Un circuit propre à chaque employé » ? Le circuit commun de l'entité ne s'appliquera plus : chaque employé devra avoir au moins un validateur (N+1), avec si besoin jusqu'à trois niveaux au-dessus. Sans validateur, ses demandes seront bloquées à la soumission."
    : "Revenir au « Circuit commun à toute l'entité » ? Les validateurs déjà choisis employé par employé restent enregistrés, mais ne servent plus tant que ce mode n'est pas réactivé."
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
const nameOf = (id: string) => empStore.validatorName(id)

// Validateurs (à tous les niveaux) des employés de cette entité, une ligne par personne, avec
// leur intérimaire. L'intérimaire appartient au validateur (Employee.validatorInterimId) : il reçoit
// les demandes en même temps que lui, à tout moment, pour tous les employés qu'il valide.
const directValidators = computed(() => {
  const counts = new Map<string, number>()
  for (const e of entityEmployeesWithValidator.value) {
    for (const id of e.chain) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return [...counts].map(([id, count]) => ({
    id,
    name: nameOf(id),
    count,
    interimId: empStore.getById(id)?.validatorInterimId ?? '',
  }))
})

// Tous les employés sont proposés ; ceux qui ne peuvent pas valider sont grisés avec leur motif.
function validatorReason(employeeId: string): string {
  const e = empStore.employees.find(x => x.id === employeeId)
  if (!e) return ''
  if (e.status !== 'active') return 'compte désactivé'
  if (!e.hasAccount) return "n'a pas de compte utilisateur"
  if (!e.validatorPermissions?.includes('CONGE_VALIDER')) return 'permission de validation des congés manquante'
  return ''
}
// Intérimaire d'un validateur : mêmes conditions qu'un validateur, et jamais lui-même.
function interimReason(employeeId: string, validatorId: string): string {
  if (employeeId === validatorId) return 'est le validateur lui-même'
  return validatorReason(employeeId)
}

// Modification de la chaîne d'un employé : un seul employé en cours à la fois, brouillon
// enregistré d'un coup (le serveur remplace toute la chaîne et vérifie chaque validateur).
const editingChainFor = ref<string | null>(null)
const chainDraft = ref<string[]>([])
const savingChain = ref(false)
function startChainEdit(employeeId: string, chain: string[]) {
  editingChainFor.value = employeeId
  chainDraft.value = [...chain]
}
function cancelChainEdit() { editingChainFor.value = null }
async function saveChainEdit() {
  const id = editingChainFor.value
  if (!id || savingChain.value) return
  savingChain.value = true
  try {
    chains.value = { ...chains.value, [id]: await empStore.saveValidatorChain(id, chainDraft.value.filter(Boolean)) }
    editingChainFor.value = null
  } catch {
    // le store affiche le message d'erreur (toast) ; on garde le brouillon pour corriger
  } finally {
    savingChain.value = false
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
const validatorItems = computed(() => empStore.validatorPickerItems())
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
// Missions et notes de frais n'existent que si leur module est actif sur cette instance :
// sinon seul le circuit des congés est proposé, sans mention des deux autres.
const objectTypes = computed(() => (MISSIONS_EXPENSES_ENABLED ? OBJECT_TYPES : OBJECT_TYPES.filter(t => t.key === 'Leave')))
const showTypeChoice = computed(() => objectTypes.value.length > 1)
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
const typesToSync = computed<ApprovalObjectType[]>(() => (linked.value && showTypeChoice.value ? objectTypes.value.map(t => t.key) : [activeType.value]))

async function toggleLinked(next: boolean) {
  linked.value = next
  if (next) await syncAllLevelsFrom(activeType.value)
}

// Réplique, pour chaque niveau N+1..N+4, le validateur (+ intérim) du pool
// source vers les pools des 2 autres types.
async function syncAllLevelsFrom(sourceType: ApprovalObjectType) {
  for (const level of [1, 2, 3, 4] as const) {
    const source = memberAt(level, sourceType)
    for (const type of objectTypes.value.map(t => t.key).filter(t => t !== sourceType)) {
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
  <div class="flex flex-col gap-4">
    <!-- Choix du mode de validation des congés : deux circuits qui s'excluent. -->
    <div class="flex flex-col gap-2.5 px-4 py-3 bg-background rounded-lg border border-border">
      <div>
        <div class="text-[13px] font-semibold text-foreground">Validation des congés</div>
        <p class="text-[11px] text-muted-foreground mt-0.5">
          Choisissez comment sont désignés les validateurs des demandes de congé des employés de cette entité. Un seul choix à la fois.
        </p>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
        <label
          class="flex items-start gap-2.5 px-3 py-2.5 rounded-lg border cursor-pointer transition-colors"
          :class="!isLeaveDirectValidatorMode ? 'border-primary bg-tint' : 'border-border hover:bg-muted'"
        >
          <input type="radio" class="mt-1 accent-primary" value="Pool" :checked="!isLeaveDirectValidatorMode" :disabled="changingLeaveMode" @change="setLeaveMode('Pool')" />
          <span>
            <span class="block text-[13px] font-medium text-foreground">Un circuit commun à toute l'entité</span>
            <span class="block text-[11px] text-muted-foreground mt-0.5">Les mêmes validateurs (N+1 à N+4) pour tous les employés de l'entité. Le plus simple quand tout le monde a les mêmes validateurs.</span>
          </span>
        </label>
        <label
          class="flex items-start gap-2.5 px-3 py-2.5 rounded-lg border cursor-pointer transition-colors"
          :class="isLeaveDirectValidatorMode ? 'border-primary bg-tint' : 'border-border hover:bg-muted'"
        >
          <input type="radio" class="mt-1 accent-primary" value="DirectValidator" :checked="isLeaveDirectValidatorMode" :disabled="changingLeaveMode" @change="setLeaveMode('DirectValidator')" />
          <span>
            <span class="block text-[13px] font-medium text-foreground">Un circuit propre à chaque employé</span>
            <span class="block text-[11px] text-muted-foreground mt-0.5">Chaque employé a ses propres validateurs (N+1 à N+4). Utile quand le validateur change d'une personne à l'autre : cadres, directeurs, responsables hors entité.</span>
          </span>
        </label>
      </div>
    </div>

    <!-- Circuit propre à chaque employé -->
    <template v-if="isLeaveDirectValidatorMode">
      <section class="flex flex-col gap-2">
        <div class="flex items-baseline justify-between gap-2">
          <h3 class="text-[13px] font-semibold text-foreground">Validateurs de chaque employé</h3>
          <span class="text-[11px] text-muted-foreground">{{ entityEmployeesWithValidator.length }} employé(s)</span>
        </div>
        <p class="text-[11px] text-muted-foreground">
          Le N+1 valide en premier, puis la demande passe au N+2, et ainsi de suite jusqu'au N+4. Sans validateur, les demandes de l'employé sont bloquées. Vous pouvez aussi régler la chaîne depuis la fiche de l'employé.
        </p>
        <div v-if="entityEmployeesWithValidator.length === 0" class="text-xs text-muted-foreground italic px-1">Aucun employé rattaché à cette entité.</div>
        <div
          v-for="e in entityEmployeesWithValidator" :key="e.id"
          class="px-3 py-2.5 bg-background rounded-lg border"
          :class="editingChainFor === e.id ? 'border-primary' : 'border-border'"
        >
          <div class="flex items-center gap-3 flex-wrap">
            <div class="min-w-[170px] flex-1">
              <div class="text-[13px] font-medium text-foreground">{{ e.name }}</div>
              <div class="text-[11px] text-muted-foreground">{{ e.jobTitle || 'Employé' }}</div>
            </div>
            <div class="flex items-center gap-1.5 flex-wrap flex-[2] min-w-[220px]">
              <template v-if="e.chain.length > 0">
                <template v-for="(vid, i) in e.chain" :key="vid">
                  <span v-if="i > 0" class="text-muted-foreground text-[12px]">→</span>
                  <span class="inline-flex items-center gap-1 rounded-full bg-tint text-primary text-[11px] px-2 py-0.5">
                    <span class="font-bold">N+{{ i + 1 }}</span> {{ nameOf(vid) }}
                  </span>
                </template>
              </template>
              <span v-else class="inline-flex items-center gap-1 text-[11px] text-danger bg-danger-bg px-2 py-0.5 rounded-full">
                <Info class="w-3 h-3" /> Aucun validateur : demandes bloquées
              </span>
            </div>
            <button v-if="editingChainFor !== e.id" type="button" :class="[cls.btnOutline, '!px-2.5 !py-1 !text-xs']" @click="startChainEdit(e.id, e.chain)">
              <Pencil class="w-3.5 h-3.5" /> Modifier
            </button>
          </div>
          <div v-if="editingChainFor === e.id" class="mt-3 pt-3 border-t border-border flex flex-col gap-3">
            <ValidatorChainEditor
              v-model="chainDraft"
              :employees="validatorItems"
              :disabled-reason-of="validatorReason"
              :self-id="e.id"
            />
            <div class="flex gap-2 justify-end">
              <button type="button" :class="[cls.btnOutline, '!px-2.5 !py-1 !text-xs']" :disabled="savingChain" @click="cancelChainEdit">Annuler</button>
              <button type="button" :class="[cls.btnPrimary, '!px-2.5 !py-1 !text-xs']" :disabled="savingChain" @click="saveChainEdit">Enregistrer</button>
            </div>
          </div>
        </div>
      </section>

      <section class="flex flex-col gap-2">
        <h3 class="text-[13px] font-semibold text-foreground">Intérimaires des validateurs <span class="font-normal text-muted-foreground">(facultatif)</span></h3>
        <p class="text-[11px] text-muted-foreground">
          Quand un validateur est absent, son intérimaire reçoit les mêmes demandes et peut les valider, avec la mention « en tant qu'intérimaire ». Il n'est prévenu par notification que si le validateur est en congé (jamais par email).
        </p>
        <div v-if="directValidators.length === 0" class="text-xs text-muted-foreground italic px-1">Aucun validateur choisi pour l'instant.</div>
        <div
          v-for="v in directValidators" :key="v.id"
          class="flex items-center gap-3 px-3 py-2 bg-background rounded-lg border border-border flex-wrap"
        >
          <div class="min-w-[170px] flex-1">
            <div class="text-[13px] font-medium text-foreground">{{ v.name }}</div>
            <div class="text-[11px] text-muted-foreground">valide {{ v.count }} employé(s) de cette entité</div>
          </div>
          <div class="flex items-center gap-2 flex-1 min-w-[240px]">
            <label class="text-[11px] text-muted-foreground shrink-0">Intérimaire</label>
            <div class="flex-1">
              <EmployeePicker
                :model-value="v.interimId"
                :employees="validatorItems"
                :disabled-reason-of="(id) => interimReason(id, v.id)"
                placeholder="Aucun intérimaire"
                modal-title="Sélectionner un intérimaire"
                @update:model-value="(id) => setValidatorInterim(v.id, id)"
              />
            </div>
            <button v-if="v.interimId" type="button" :class="[cls.btnOutline, '!px-2.5 !py-1 !text-xs']" @click="setValidatorInterim(v.id, '')">Retirer</button>
          </div>
        </div>
      </section>
    </template>

    <!-- Circuit commun à toute l'entité -->
    <template v-else>
      <label v-if="showTypeChoice" class="flex items-center gap-2 text-[13px] text-foreground cursor-pointer select-none">
        <input type="checkbox" class="accent-primary" :checked="linked" @change="toggleLinked(($event.target as HTMLInputElement).checked)" />
        Utiliser le même circuit pour les congés, les missions et les notes de frais
      </label>

      <!-- Un seul onglet tant que "même circuit" est coché : les types partagent la même
           configuration. Décocher fait réapparaître un onglet par type pour diverger. -->
      <div v-if="showTypeChoice && linked" class="px-3 py-2 text-[13px] font-medium text-primary border-b-2 border-primary w-fit">
        Validation (Congés, Missions, Notes de frais)
      </div>
      <div v-else-if="showTypeChoice" class="flex gap-1.5 border-b border-border">
        <button
          v-for="t in objectTypes" :key="t.key"
          class="px-3 py-2 text-[13px] font-medium border-b-2 -mb-px transition-colors"
          :class="activeType === t.key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'"
          @click="activeType = t.key"
        >{{ t.label }}</button>
      </div>
      <h3 v-else class="text-[13px] font-semibold text-foreground">Validateurs des congés</h3>

      <p class="text-xs text-muted-foreground -mt-1">
        <template v-if="showTypeChoice && linked">Même configuration appliquée aux 3 types. Modifier un niveau ici le modifie partout.</template>
        <template v-else-if="showTypeChoice">Définit qui approuve les demandes de ce type pour cette entité. Les niveaux non configurés sont ignorés.</template>
        <template v-else>Les mêmes validateurs pour tous les employés de l'entité. La demande passe du N+1 au N+4, dans l'ordre ; un niveau laissé vide est ignoré.</template>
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
