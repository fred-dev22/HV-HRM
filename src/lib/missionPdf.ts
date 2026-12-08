// Ordre de mission en PDF (vrai fichier, telechargeable) pour une mission approuvee :
// en-tete aux couleurs du client, employe, deplacement, indemnites, historique de
// validation dans l'ordre chronologique et cadres de signature.
import { brand } from '../config/appConfig'
import type { MissionOrder, TransportMode, MissionCategory } from '../types'

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const TRANSPORT: Record<TransportMode, string> = {
  PersonalCar: 'Voiture personnelle', CompanyCar: 'Voiture société',
  PublicTransport: 'Transport en commun', Plane: 'Avion', Other: 'Autre',
}
const CATEGORY: Record<MissionCategory, string> = { National: 'Nationale', International: 'Internationale' }
const LEVEL: Record<string, string> = { employee: 'Demandeur', n1: 'Validateur N+1', n2: 'Validateur N+2', n3: 'Validateur N+3', n4: 'Validateur N+4', rh: 'RH', system: 'Système' }
const ACTION: Record<string, string> = { submitted: 'Soumis', approved: 'Approuvé', rejected: 'Refusé', returned: 'Retourné pour correction', pending: 'En attente' }

// Dates 'AAAA-MM-JJ' lues a la main : pas de decalage de fuseau.
function day(iso: string): string {
  if (!iso) return '-'
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number) as [number, number, number]
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`
}
function when(iso: string): string {
  return iso ? new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'
}
function money(n: number, currency: string): string {
  // Espace insecable remplacee : jsPDF (police standard) n'affiche pas l'espace fine de toLocaleString.
  return `${Math.round(n).toLocaleString('fr-FR').replace(/[  ]/g, ' ')} ${currency}`
}
function brandRgb(): [number, number, number] {
  const hex = (brand.primaryColor ?? '').replace('#', '')
  if (/^[0-9a-fA-F]{6}$/.test(hex)) return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)]
  return [239, 70, 59]
}

export async function generateMissionPdf(m: MissionOrder, opts: { categoryName?: string } = {}): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const appName = brand.name || brand.productName || 'HRM'
  const color = brandRgb()
  const doc = new jsPDF()
  const W = doc.internal.pageSize.width
  const H = doc.internal.pageSize.height
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const lastY = () => (doc as any).lastAutoTable.finalY as number

  // ── En-tete ──
  doc.setFillColor(...color)
  doc.rect(0, 0, W, 30, 'F')
  doc.setTextColor(255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(20)
  doc.text('ORDRE DE MISSION', 14, 14)
  doc.setFontSize(11)
  doc.setFont('helvetica', 'normal')
  doc.text(appName, 14, 22)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text(m.referenceCode, W - 14, 14, { align: 'right' })
  doc.setFontSize(10)
  doc.text('APPROUVÉ', W - 14, 22, { align: 'right' })
  doc.setTextColor(0)

  // ── Employe ──
  doc.setFillColor(245, 245, 245)
  doc.rect(14, 38, W - 28, 20, 'F')
  doc.setFontSize(13)
  doc.setFont('helvetica', 'bold')
  doc.text(m.employeeName, 20, 47)
  doc.setFontSize(10)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(90)
  doc.text(`Profil : ${opts.categoryName || '-'}`, 20, 54)
  doc.text(`Demande créée le ${day(m.createdAt)}`, W - 20, 54, { align: 'right' })
  doc.setTextColor(0)

  // ── Deplacement ──
  autoTable(doc, {
    startY: 66,
    body: [
      ['Destination', m.destination],
      ['Portée', CATEGORY[m.missionCategory] ?? m.missionCategory],
      ['Objet de la mission', m.purpose || '-'],
      ['Départ', day(m.departureDate)],
      ['Retour', day(m.returnDate)],
      ['Durée', `${m.daysCount} jour(s)`],
      ['Transport aller', TRANSPORT[m.transportModeGo] ?? m.transportModeGo],
      ['Transport retour', TRANSPORT[m.transportModeReturn] ?? m.transportModeReturn],
    ],
    theme: 'grid',
    styles: { fontSize: 10, cellPadding: 3 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 50, fillColor: [248, 248, 248] } },
  })

  // ── Indemnites ──
  const cur = m.currency || 'MGA'
  const lines = m.allowance?.lines ?? []
  if (lines.length > 0) {
    doc.setFontSize(11)
    doc.setFont('helvetica', 'bold')
    doc.text('Indemnités prévues', 14, lastY() + 10)
    autoTable(doc, {
      startY: lastY() + 13,
      head: [['Type de frais', 'Unité', 'Taux', 'Jours', 'Montant']],
      body: lines.map((l) => [l.expenseTypeName, l.unit === 'PerDay' ? 'Par jour' : l.unit === 'PerTrip' ? 'Par trajet' : 'Par unité', money(l.rate, l.currency || cur), l.unit === 'PerDay' ? String(l.days) : '-', money(l.amount, l.currency || cur)]),
      foot: [['Total des indemnités', '', '', '', money(m.allowance?.total ?? lines.reduce((s, l) => s + l.amount, 0), cur)]],
      theme: 'striped',
      headStyles: { fillColor: color, textColor: 255 },
      footStyles: { fillColor: [235, 235, 235], textColor: 0, fontStyle: 'bold' },
      styles: { fontSize: 10, cellPadding: 3 },
      columnStyles: { 2: { halign: 'right' }, 3: { halign: 'center' }, 4: { halign: 'right' } },
    })
  }
  if (m.expenseLines.length > 0) {
    doc.setFontSize(11)
    doc.setFont('helvetica', 'bold')
    doc.text('Frais complémentaires', 14, lastY() + 10)
    autoTable(doc, {
      startY: lastY() + 13,
      head: [['Frais', 'Description', 'Montant']],
      body: m.expenseLines.map((l) => [l.expenseTypeName, l.description || '-', money(l.amount, cur)]),
      theme: 'striped',
      headStyles: { fillColor: color, textColor: 255 },
      styles: { fontSize: 10, cellPadding: 3 },
      columnStyles: { 2: { halign: 'right' } },
    })
  }
  if (m.advanceRequested > 0) {
    doc.setFontSize(10)
    doc.setFont('helvetica', 'bold')
    doc.text(`Avance demandée : ${money(m.advanceRequested, cur)}`, 14, lastY() + 10)
  }

  // ── Historique de validation (chronologique) ──
  const history = [...(m.validationHistory ?? [])]
    .filter((s) => s.date)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
  if (history.length > 0) {
    doc.setFontSize(11)
    doc.setFont('helvetica', 'bold')
    doc.text('Validation', 14, lastY() + 18)
    autoTable(doc, {
      startY: lastY() + 21,
      head: [['Date', 'Intervenant', 'Rôle', 'Décision', 'Commentaire']],
      body: history.map((s) => [when(s.date), s.actorName || '-', LEVEL[s.level] ?? s.level, ACTION[s.action] ?? s.action, s.comment || '']),
      theme: 'striped',
      headStyles: { fillColor: color, textColor: 255 },
      styles: { fontSize: 9, cellPadding: 3 },
    })
  }

  // ── Signatures ──
  let signY = lastY() + 22
  if (signY > H - 35) { doc.addPage(); signY = 40 }
  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(0)
  doc.text('Signature du collaborateur', 14, signY)
  doc.line(14, signY + 14, 80, signY + 14)
  doc.text('Cachet et signature de la Direction', W - 80, signY)
  doc.line(W - 80, signY + 14, W - 14, signY + 14)

  // ── Pied de page ──
  const generated = new Date().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  const pages = doc.getNumberOfPages()
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p)
    doc.setFontSize(8)
    doc.setTextColor(128)
    doc.text(`${appName} · Ordre de mission ${m.referenceCode} · généré le ${generated}`, 14, H - 8)
    doc.text(`Page ${p} / ${pages}`, W - 14, H - 8, { align: 'right' })
  }

  doc.save(`Ordre-de-mission-${m.referenceCode}.pdf`)
}
