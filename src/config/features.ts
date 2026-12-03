// Fonctionnalites actives sur CETTE instance. Les valeurs ne sont plus figees a
// la compilation : le backend les expose (GET /api/config/public, variable
// ENABLED_MODULES) et applyEnabledModules() les renseigne au demarrage, avant
// l'affichage. Meme version du frontend pour tous les clients ; activer ou
// couper un module = changer ENABLED_MODULES cote serveur, sans reconstruire.
//
// `export let` : liaisons vivantes, les importeurs voient la valeur appliquee.
// Le verrou reel est cote backend (un module coupe repond 404) : ces drapeaux
// ne font que masquer navigation et ecrans.

export let MISSIONS_EXPENSES_ENABLED = false
export let RECRUITMENT_MODULE_ENABLED = false
export let FORMATION_MODULE_ENABLED = false
export let DEADLINES_MODULE_ENABLED = false
export let TIME_MODULE_ENABLED = false
export let PAYROLL_MODULE_ENABLED = false
export let REPORTS_MODULE_ENABLED = false
// Modules encore a l'etat de coquille vide (Paie, Rapports) : vrai si l'un des deux est actif.
export let PLACEHOLDER_MODULES_ENABLED = false
// Diffusion des offres (canaux, flux publics) : option, FEATURE_JOB_DISTRIBUTION_UI cote serveur.
export let JOB_DISTRIBUTION_UI_ENABLED = false

// Role de CETTE instance (GET /api/config/public, champ appRole) : "full" (tout, defaut), "core"
// (application principale : temps de travail cache et ferme) ou "ta" (application Temps de travail :
// structure, employes et conges visibles mais en lecture seule). Meme code, deux deploiements, une base.
// Le verrou reel est cote backend (404 / 403) ; ici on ne fait que masquer et desactiver.
export type AppRole = 'full' | 'core' | 'ta'
export let APP_ROLE: AppRole = 'full'
export let IS_CORE_APP = false
export let IS_TA_APP = false
// Vrai dans l'application Temps de travail : tout ce qui n'est pas du temps de travail est en lecture seule.
export let APP_READ_ONLY = false

// Droits qui ne servent qu'a MODIFIER la structure, les employes ou les conges : ils sont retires dans
// l'application Temps de travail, ce qui masque d'un coup les boutons qu'ils commandent. Les droits de
// consultation (..._VOIR_...) et ceux qui ouvrent un ecran visible en lecture (CONFIG_CALENDRIER,
// CONFIG_JOURS_FERIES, ENTITE_VOIR...) ne sont pas touches.
const WRITE_PERMISSIONS_HIDDEN_IN_TA = new Set([
  'EMPLOYE_CREER', 'EMPLOYE_MODIFIER', 'EMPLOYE_DESACTIVER', 'EMPLOYE_SUPPRIMER', 'EMPLOYE_COMPTE_CREER', 'EMPLOYE_PERMISSION_GERER',
  'ENTITE_CREER', 'ENTITE_MODIFIER', 'ENTITE_DESACTIVER', 'ENTITE_SUPPRIMER', 'ENTITE_SOUMETTRE', 'ENTITE_APPROUVER',
  'CATEGORIE_GERER', 'CONFIG_METIERS_POSTES', 'CONFIG_CATEGORIES_EMPLOYE', 'CONFIG_TYPES_CONGE',
  'CONGE_CREER_POUR_AUTRE', 'CONGE_SUPPRIMER', 'CONGE_VALIDER',
])

/** Faux si ce droit est retire dans cette application (lecture seule du temps de travail). */
export function permissionAllowedHere(code: string): boolean {
  return !(APP_READ_ONLY && WRITE_PERMISSIONS_HIDDEN_IN_TA.has(code))
}

export function applyEnabledModules(modules: readonly string[], features: { jobDistributionUi?: boolean } = {}, appRole?: string): void {
  APP_ROLE = appRole === 'core' || appRole === 'ta' ? appRole : 'full'
  IS_CORE_APP = APP_ROLE === 'core'
  IS_TA_APP = APP_ROLE === 'ta'
  APP_READ_ONLY = IS_TA_APP
  const on = new Set(modules)
  MISSIONS_EXPENSES_ENABLED = on.has('missions_expenses')
  RECRUITMENT_MODULE_ENABLED = on.has('recruitment')
  FORMATION_MODULE_ENABLED = on.has('training')
  DEADLINES_MODULE_ENABLED = on.has('deadlines')
  TIME_MODULE_ENABLED = on.has('time')
  PAYROLL_MODULE_ENABLED = on.has('payroll')
  REPORTS_MODULE_ENABLED = on.has('reports')
  PLACEHOLDER_MODULES_ENABLED = PAYROLL_MODULE_ENABLED || REPORTS_MODULE_ENABLED
  JOB_DISTRIBUTION_UI_ENABLED = RECRUITMENT_MODULE_ENABLED && features.jobDistributionUi === true
}
