import { describe, expect, it } from 'vitest'
import { APP_READ_ONLY, APP_ROLE, IS_CORE_APP, IS_TA_APP, applyEnabledModules, permissionAllowedHere } from './features'

describe('role de l application', () => {
  it('sans role (ancien serveur) : application complete, rien n est masque', () => {
    applyEnabledModules(['time'], {})
    expect(APP_ROLE).toBe('full')
    expect(APP_READ_ONLY).toBe(false)
    expect(permissionAllowedHere('EMPLOYE_MODIFIER')).toBe(true)
  })

  it('core : application principale, pas de lecture seule', () => {
    applyEnabledModules([], {}, 'core')
    expect(IS_CORE_APP).toBe(true)
    expect(IS_TA_APP).toBe(false)
    expect(APP_READ_ONLY).toBe(false)
    expect(permissionAllowedHere('ENTITE_CREER')).toBe(true)
  })

  it('ta : lecture seule, les droits de modification sont retires, ceux de consultation et du temps restent', () => {
    applyEnabledModules(['time'], {}, 'ta')
    expect(IS_TA_APP).toBe(true)
    expect(APP_READ_ONLY).toBe(true)
    for (const code of ['EMPLOYE_CREER', 'EMPLOYE_MODIFIER', 'ENTITE_MODIFIER', 'CATEGORIE_GERER', 'CONGE_VALIDER', 'CONFIG_TYPES_CONGE']) {
      expect(permissionAllowedHere(code)).toBe(false)
    }
    for (const code of ['EMPLOYE_VOIR_TOUT', 'ENTITE_VOIR', 'CONFIG_CALENDRIER', 'CONFIG_JOURS_FERIES', 'TEMPS_ACCES', 'TEMPS_SAISIR', 'TEMPS_VALIDER']) {
      expect(permissionAllowedHere(code)).toBe(true)
    }
  })

  it('une valeur inconnue retombe sur l application complete', () => {
    applyEnabledModules([], {}, 'banane')
    expect(APP_ROLE).toBe('full')
    expect(APP_READ_ONLY).toBe(false)
  })
})
