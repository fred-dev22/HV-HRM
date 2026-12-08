import type { ImportConfig } from '../importTypes'

/** « Débutant | Confirmé | Expert » : un niveau par partie, du plus faible au plus eleve. */
export function parseLevels(value: string): { label: string }[] {
  return value.split('|').map(label => label.trim()).filter(Boolean).map(label => ({ label }))
}

export function buildCompetencyImportConfig(): ImportConfig {
  return {
    title: 'Compétences',
    intro: 'Importez plusieurs compétences en une fois. La colonne Niveaux est facultative : séparez les niveaux par | (sinon Débutant, Intermédiaire, Avancé, Expert).',
    createEndpoint: '/competencies',
    dependencies: [],
    acceptExcel: true,
    columns: [
      { key: 'code', csvHeader: 'Code', label: 'Code', required: false, type: 'text', sample: 'COMPTA' },
      { key: 'name', csvHeader: 'Nom', label: 'Nom', required: true, type: 'text', sample: 'Comptabilité générale' },
      { key: 'category', csvHeader: 'Catégorie', label: 'Catégorie', required: true, type: 'text', sample: 'Technique' },
      { key: 'description', csvHeader: 'Description', label: 'Description', required: false, type: 'text', sample: '' },
      { key: 'levels', csvHeader: 'Niveaux', label: 'Niveaux', required: false, type: 'text', sample: 'Débutant | Confirmé | Expert' },
    ],
    sampleRows: [
      { Code: 'COMPTA', Nom: 'Comptabilité générale', 'Catégorie': 'Technique', Description: 'Tenue des comptes', Niveaux: '' },
      { Code: 'ANG', Nom: 'Anglais professionnel', 'Catégorie': 'Linguistique', Description: '', Niveaux: 'A2 | B1 | B2 | C1' },
    ],
    transformPayload: (_row, payload) => (
      typeof payload.levels === 'string' ? { ...payload, levels: parseLevels(payload.levels) } : payload
    ),
  }
}
