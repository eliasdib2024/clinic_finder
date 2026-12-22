// prescription-pdf.js – the prescription as a PDF file, built on the server from the database.
// Used to email a prescription to the patient (POST /prescriptions/:id/email).
// Same content as the page the website prints: doctor, patient, diagnosis, medications,
// instructions, follow-up, verification code and signature.
//
// Text uses DejaVu Sans (assets/fonts), which covers Latin and Arabic. PDFKit shapes Arabic letters
// but does not order mixed right-to-left / left-to-right text, so writeText() below places words itself.
import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';
import { config } from '../config/env.js';

const FONT_DIR = fileURLToPath(new URL('../../assets/fonts/', import.meta.url));
const FONTS = { regular: `${FONT_DIR}DejaVuSans.ttf`, bold: `${FONT_DIR}DejaVuSans-Bold.ttf` };

const C = { ink: '#1f2a2e', muted: '#66767a', teal: '#0f5e57', tealLight: '#2fb7a6', line: '#dfe7e5', soft: '#f2f7f6', rose: '#b4233a' };

// Labels in the chosen language (en, fr, ar). The layout stays left-to-right; Arabic words are shaped and ordered by writeText.
const LABELS = {
  en: {
    locale: 'en-GB', title: 'Prescription', order: 'Order of Physicians no.', tel: 'Tel.', patient: 'Patient', allergies: 'Known allergies',
    none: 'None reported', years: '{0} years', female: 'Female', male: 'Male', blood: 'Blood {0}', insurance: 'Insurance:', diagnosis: 'Diagnosis',
    notRecorded: 'Not recorded', medication: 'Medication', dose: 'Dose', frequency: 'Frequency', duration: 'Duration',
    instructions: 'Instructions:', followUp: 'Follow-up visit', code: 'Verification code', verify: 'Verify at {0}', signed: 'Digitally signed',
    footer: 'Issued with ClinicFinder · {0} · page {1} of {2}',
  },
  fr: {
    locale: 'fr-FR', title: 'Ordonnance', order: 'Ordre des médecins n°', tel: 'Tél.', patient: 'Patient', allergies: 'Allergies connues',
    none: 'Aucune signalée', years: '{0} ans', female: 'Femme', male: 'Homme', blood: 'Groupe {0}', insurance: 'Assurance :', diagnosis: 'Diagnostic',
    notRecorded: 'Non renseigné', medication: 'Médicament', dose: 'Dose', frequency: 'Fréquence', duration: 'Durée',
    instructions: 'Instructions :', followUp: 'Visite de suivi', code: 'Code de vérification', verify: 'Vérifier sur {0}', signed: 'Signé électroniquement',
    footer: 'Émise avec ClinicFinder · {0} · page {1} sur {2}',
  },
  ar: {
    locale: 'ar-LB-u-nu-latn', title: 'وصفة طبية', order: 'رقم نقابة الأطباء', tel: 'هاتف', patient: 'المريض', allergies: 'الحساسية المعروفة',
    none: 'لا توجد', years: '{0} سنة', female: 'أنثى', male: 'ذكر', blood: 'فئة الدم {0}', insurance: 'التأمين:', diagnosis: 'التشخيص',
    notRecorded: 'غير مسجّل', medication: 'الدواء', dose: 'الجرعة', frequency: 'عدد المرات', duration: 'المدة',
    instructions: 'التعليمات:', followUp: 'زيارة المتابعة', code: 'رمز التحقق', verify: 'تحقق على {0}', signed: 'موقّعة إلكترونيًا',
    footer: 'صادرة عبر ClinicFinder · {0} · صفحة {1} من {2}',
  },
};

// The usual frequencies and durations are stored in English: show them in the PDF's language
const STANDARD = {
  fr: {
    'Once daily': 'Une fois par jour', 'Twice daily': 'Deux fois par jour', 'Three times daily': 'Trois fois par jour',
    'Four times daily': 'Quatre fois par jour', 'Every 8 hours': 'Toutes les 8 heures', 'Every 12 hours': 'Toutes les 12 heures',
    'At bedtime': 'Au coucher', 'As needed': 'Au besoin', 'Once weekly': 'Une fois par semaine',
    '3 days': '3 jours', '5 days': '5 jours', '7 days': '7 jours', '10 days': '10 jours', '14 days': '14 jours',
    '1 month': '1 mois', '3 months': '3 mois', Ongoing: 'Au long cours',
  },
  ar: {
    'Once daily': 'مرة يوميًا', 'Twice daily': 'مرتين يوميًا', 'Three times daily': 'ثلاث مرات يوميًا',
    'Four times daily': 'أربع مرات يوميًا', 'Every 8 hours': 'كل 8 ساعات', 'Every 12 hours': 'كل 12 ساعة',
    'At bedtime': 'عند النوم', 'As needed': 'عند الحاجة', 'Once weekly': 'مرة أسبوعيًا',
    '3 days': '3 أيام', '5 days': '5 أيام', '7 days': '7 أيام', '10 days': '10 أيام', '14 days': '14 يومًا',
    '1 month': 'شهر واحد', '3 months': '3 أشهر', Ongoing: 'مستمر',
  },
};
export const PDF_LANGUAGES = Object.keys(LABELS);
const fill = (s, vars) => String(s).replace(/\{(\d)\}/g, (_, k) => vars[k] ?? '');

// ---------------------------------------------------------------- right-to-left aware text

const ARABIC = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;   // Hebrew + Arabic blocks
const LATIN = /[A-Za-z\u00C0-\u024F]/;
const DIGIT = /[0-9\u0660-\u0669\u06F0-\u06F9]/;
// Numbers read left-to-right (a phone number or "500 mg" keeps its order inside an Arabic line);
// a word with no letters or digits ("·", "—") has no direction of its own
const strongDir = (w) => (ARABIC.test(w) ? 'rtl' : LATIN.test(w) || DIGIT.test(w) ? 'ltr' : null);

/**
 * Writes text that may contain Arabic, wrapped to `width`. Returns the height used.
 * Latin-only text goes through PDFKit as usual. Text with Arabic is split into words, wrapped,
 * and each line is ordered like a browser would (simple bidi: runs of right-to-left words are reversed,
 * and a line that starts in Arabic reads from the right).
 */
function writeText(doc, text, x, y, { width, font = 'regular', size = 10, color = C.ink, align = 'left', lineGap = 2 } = {}) {
  const s = String(text ?? '');
  doc.font(font).fontSize(size).fillColor(color);
  if (!ARABIC.test(s)) {
    const h = doc.heightOfString(s, { width, lineGap });
    doc.text(s, x, y, { width, align, lineGap });
    return h;
  }
  const space = doc.widthOfString(' ');
  const words = s.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = [];
  let lineWidth = 0;
  for (const w of words) {
    const ww = doc.widthOfString(w);
    if (line.length && lineWidth + space + ww > width) { lines.push(line); line = []; lineWidth = 0; }
    line.push(w);
    lineWidth += (line.length > 1 ? space : 0) + ww;
  }
  if (line.length) lines.push(line);

  // the line's direction comes from its first letter (Arabic or Latin) – a leading number ("22 كانون الأول") doesn't decide it
  const letterDir = (w) => (ARABIC.test(w) ? 'rtl' : LATIN.test(w) ? 'ltr' : null);
  const paragraphDir = letterDir(words.find((w) => letterDir(w)) ?? '') ?? 'ltr';
  const lineHeight = doc.currentLineHeight(true) + lineGap;
  lines.forEach((ws, i) => {
    // group words into runs of the same direction (words without letters join the run they are in)
    // a word without direction takes the direction of its neighbours when they agree, else the paragraph's
    const dirs = ws.map(strongDir);
    const near = (k, step) => { for (let j = k + step; j >= 0 && j < dirs.length; j += step) if (dirs[j]) return dirs[j]; return null; };
    const runs = [];
    ws.forEach((w, k) => {
      const before = near(k, -1); const after = near(k, 1);
      const dir = dirs[k] ?? (before && before === after ? before : paragraphDir);
      if (runs.at(-1)?.dir === dir) runs.at(-1).words.push(w); else runs.push({ dir, words: [w] });
    });
    const ordered = (paragraphDir === 'rtl' ? runs.reverse() : runs).flatMap((r) => (r.dir === 'rtl' ? [...r.words].reverse() : r.words));
    const total = ordered.reduce((sum, w, k) => sum + doc.widthOfString(w) + (k ? space : 0), 0);
    let cx = align === 'right' ? x + width - total : align === 'center' ? x + (width - total) / 2 : x;
    for (const w of ordered) {
      doc.text(w, cx, y + i * lineHeight, { lineBreak: false });
      cx += doc.widthOfString(w) + space;
    }
  });
  return lines.length * lineHeight;
}

// ---------------------------------------------------------------- pieces

/** The ClinicFinder mark: teal rounded tile with a white heartbeat (the website's logo) */
function logo(doc, x, y, size) {
  const g = doc.linearGradient(x, y, x + size, y + size);
  g.stop(0, C.tealLight).stop(1, '#0d5f59');
  doc.roundedRect(x, y, size, size, size * 0.29).fill(g);
  const k = (size * 22 / 34) / 24;   // the 24-unit icon drawn 22/34 of the tile, centred
  doc.save().translate(x + size * 6 / 34, y + size * 6 / 34).scale(k)
    .path('M2.5 12.5h4l2-4.5 3.2 9 2.6-6.5 1.4 2h5.8')
    .lineWidth(2.1).lineCap('round').lineJoin('round').stroke('#ffffff')
    .restore();
}

const ageOf = (dob) => (dob ? Math.floor((Date.now() - new Date(dob)) / (365.25 * 86400000)) : null);
const dateText = (iso, locale, long = false) => new Intl.DateTimeFormat(locale, {
  ...(long && { weekday: 'long' }), day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
}).format(new Date(`${iso}T00:00:00Z`));
const phoneText = (p) => {
  const m = /^\+961(\d{1,2})(\d{3})(\d{3})$/.exec(String(p || ''));
  return m ? `+961 ${m[1]} ${m[2]} ${m[3]}` : (p || '');
};

/**
 * Builds the PDF of a prescription (toPrescriptionDto shape) and resolves with its bytes.
 * language: 'en' | 'fr' | 'ar' (anything else → English labels)
 */
export function prescriptionPdf(rx, { language = 'en' } = {}) {
  const t = LABELS[language] ?? LABELS.en;
  const std = (v) => STANDARD[language]?.[v] ?? v;
  const doc = new PDFDocument({
    size: 'A4', margin: 48, bufferPages: true,
    info: { Title: `${t.title} ${rx.code}`, Author: rx.doctor.name, Subject: rx.diagnosis, Creator: 'ClinicFinder' },
  });
  doc.registerFont('regular', FONTS.regular);
  doc.registerFont('bold', FONTS.bold);
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve, reject) => { doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject); });

  const L = 48;
  const W = doc.page.width - 2 * L;
  const bottom = doc.page.height - 70;
  const d = rx.doctor;
  const p = rx.patient;
  const rule = (yy) => doc.moveTo(L, yy).lineTo(L + W, yy).lineWidth(0.7).strokeColor(C.line).stroke();
  const label = (s, x, yy, w = 200) => writeText(doc, s.toUpperCase(), x, yy, { width: w, font: 'bold', size: 7.5, color: C.muted });

  // ---- header: logo + doctor | ℞ + date
  let y = L;
  logo(doc, L, y, 40);
  const hx = L + 54;
  const hw = W - 54 - 140;
  y += writeText(doc, d.name, hx, y - 2, { width: hw, font: 'bold', size: 15 });
  y += writeText(doc, [d.specialty, `${t.order} ${d.licenseNumber}`].filter(Boolean).join(' · '), hx, y + 1, { width: hw, size: 9, color: C.muted });
  y += writeText(doc, [d.clinic, d.address].filter(Boolean).join(' — '), hx, y + 1, { width: hw, size: 9, color: C.muted });
  if (d.phone) y += writeText(doc, `${t.tel} ${phoneText(d.phone)}`, hx, y + 1, { width: hw, size: 9, color: C.muted });
  doc.font('bold').fontSize(30).fillColor(C.teal).text('℞', L + W - 140, L - 6, { width: 140, align: 'right' });
  writeText(doc, dateText(rx.date, t.locale), L + W - 140, L + 34, { width: 140, size: 9, color: C.muted, align: 'right' });
  y = Math.max(y, L + 52) + 14;
  rule(y);
  y += 16;

  // ---- patient | allergies
  const half = W / 2 - 10;
  label(t.patient, L, y);
  label(t.allergies, L + W / 2 + 10, y);
  let yl = y + 13;
  let yr = y + 13;
  yl += writeText(doc, p.name, L, yl, { width: half, font: 'bold', size: 11 });
  const facts = [
    p.dob && fill(t.years, { 0: ageOf(p.dob) }),
    p.gender === 'Female' ? t.female : p.gender === 'Male' ? t.male : null,
    p.bloodType && fill(t.blood, { 0: p.bloodType }),
  ].filter(Boolean).join(' · ');
  if (facts) yl += writeText(doc, facts, L, yl + 2, { width: half, size: 9, color: C.muted });
  if (p.insurance) yl += writeText(doc, `${t.insurance} ${p.insurance}`, L, yl + 2, { width: half, size: 9, color: C.muted });
  yr += writeText(doc, p.allergies?.length ? p.allergies.join(', ') : t.none, L + W / 2 + 10, yr, {
    width: half, size: 10, color: p.allergies?.length ? C.rose : C.muted, font: p.allergies?.length ? 'bold' : 'regular',
  });
  y = Math.max(yl, yr) + 14;
  rule(y);
  y += 16;

  // ---- diagnosis
  label(t.diagnosis, L, y);
  y += 13;
  y += writeText(doc, rx.diagnosis || t.notRecorded, L, y, { width: W, font: 'bold', size: 12, color: rx.diagnosis ? C.ink : C.muted });
  y += 16;

  // ---- medications table
  const cols = [
    { key: 'name', title: t.medication, w: W * 0.42 },
    { key: 'dose', title: t.dose, w: W * 0.16 },
    { key: 'frequency', title: t.frequency, w: W * 0.22 },
    { key: 'duration', title: t.duration, w: W * 0.20 },
  ];
  const header = () => {
    doc.rect(L, y, W, 22).fill(C.soft);
    let cx = L + 8;
    for (const c of cols) { label(c.title, cx, y + 7, c.w - 12); cx += c.w; }
    y += 26;
  };
  header();
  for (const m of rx.medications) {
    // height of the row = the tallest cell
    doc.font('bold').fontSize(10);
    const nameH = doc.heightOfString(m.name, { width: cols[0].w - 16 }) + (m.notes ? doc.font('regular').fontSize(8.5).heightOfString(m.notes, { width: cols[0].w - 16 }) + 3 : 0);
    const rowH = Math.max(nameH, 14) + 12;
    if (y + rowH > bottom) { doc.addPage(); y = L; header(); }
    let cx = L + 8;
    let h = writeText(doc, m.name, cx, y, { width: cols[0].w - 16, font: 'bold', size: 10 });
    if (m.notes) writeText(doc, m.notes, cx, y + h + 3, { width: cols[0].w - 16, size: 8.5, color: C.muted });
    cx += cols[0].w;
    for (const c of cols.slice(1)) { writeText(doc, std(m[c.key]) || '—', cx, y, { width: c.w - 12, size: 10 }); cx += c.w; }
    y += rowH;
    rule(y - 6);
  }
  y += 8;

  // ---- instructions, follow-up
  const need = (h) => { if (y + h > bottom) { doc.addPage(); y = L; } };
  if (rx.notes) {
    need(40);
    writeText(doc, t.instructions, L, y, { width: W, font: 'bold', size: 9.5 });
    y += 13;
    y += writeText(doc, rx.notes, L, y, { width: W, size: 9.5 }) + 10;
  }
  if (rx.followUp?.date) {
    const noteH = rx.followUp.note ? doc.font('regular').fontSize(9).heightOfString(rx.followUp.note, { width: W - 28 }) + 4 : 0;
    const boxH = 44 + noteH;
    need(boxH + 6);
    doc.roundedRect(L, y, W, boxH, 8).fill(C.soft);
    label(t.followUp, L + 14, y + 10, W - 28);
    writeText(doc, dateText(rx.followUp.date, t.locale, true), L + 14, y + 23, { width: W - 28, font: 'bold', size: 11, color: C.teal });
    if (rx.followUp.note) writeText(doc, rx.followUp.note, L + 14, y + 40, { width: W - 28, size: 9 });
    y += boxH + 14;
  }

  // ---- verification code | signature
  need(90);
  y = Math.max(y + 10, Math.min(bottom - 70, y + 30));
  rule(y);
  y += 16;
  label(t.code, L, y);
  doc.font('Courier-Bold').fontSize(16).fillColor(C.teal).text(rx.code, L, y + 13, { characterSpacing: 1.5, lineBreak: false });
  const verifyUrl = `${config.appUrl.replace(/^https?:\/\//, '')}/verify`;
  writeText(doc, fill(t.verify, { 0: verifyUrl }), L, y + 34, { width: W / 2, size: 8.5, color: C.muted });
  const sx = L + W - 200;
  writeText(doc, d.name, sx, y + 6, { width: 200, font: 'bold', size: 13, color: C.teal, align: 'right' });
  doc.moveTo(sx + 40, y + 26).lineTo(sx + 200, y + 26).lineWidth(0.8).strokeColor(C.teal).stroke();
  writeText(doc, t.signed, sx, y + 31, { width: 200, size: 8.5, color: C.muted, align: 'right' });

  // ---- footer on every page
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    doc.page.margins.bottom = 0;   // the footer sits inside the bottom margin: no new page for it
    const fy = doc.page.height - 40;
    writeText(doc, fill(t.footer, { 0: rx.code, 1: i + 1, 2: range.count }), L, fy, { width: W, size: 7.5, color: C.muted, align: 'center' });
  }
  doc.end();
  return done;
}

/** "PatientName_diagnosis.pdf" – the same name the website gives a saved prescription */
export function prescriptionFileName(rx) {
  const clean = (v) => String(v || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();
  const name = clean(rx.patient?.name) || 'Patient';
  const description = clean(rx.diagnosis) || clean(rx.code) || 'Prescription';
  return `${`${name}_${description}`.slice(0, 150)}.pdf`;
}
