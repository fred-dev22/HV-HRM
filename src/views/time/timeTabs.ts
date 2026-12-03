// Ecrans du temps de travail (saisies, validation, feuilles, export paie, configuration).
// Une seule definition pour la page (onglets, application complete) et pour le menu lateral
// (groupe "Temps de travail" de l'application Temps de travail, un element par ecran).
import type { Component } from 'vue'
import { ClipboardList, ClipboardCheck, CalendarCheck, CalendarDays, FileSpreadsheet, Settings } from 'lucide-vue-next'

export type TimeTabKey = 'entries' | 'validation' | 'weeks' | 'timesheets' | 'payroll' | 'config'

export interface TimeTab { key: TimeTabKey; label: string; icon: Component; permissions: string[] }

export const TIME_TABS: TimeTab[] = [
  { key: 'entries', icon: ClipboardList, label: 'Saisies manuelles', permissions: ['TEMPS_SAISIR', 'TEMPS_VALIDER', 'TEMPS_ACCES'] },
  { key: 'validation', icon: ClipboardCheck, label: 'Saisies à approuver', permissions: ['TEMPS_VALIDER', 'TEMPS_ACCES'] },
  { key: 'weeks', icon: CalendarCheck, label: 'Validation hebdo', permissions: ['TEMPS_VALIDER', 'TEMPS_ACCES'] },
  { key: 'timesheets', icon: CalendarDays, label: 'Feuilles de temps', permissions: ['TEMPS_SAISIR', 'TEMPS_VALIDER', 'TEMPS_ACCES'] },
  { key: 'payroll', icon: FileSpreadsheet, label: 'Export paie', permissions: ['TEMPS_ACCES'] },
  { key: 'config', icon: Settings, label: 'Configuration', permissions: ['TEMPS_ACCES'] },
]
