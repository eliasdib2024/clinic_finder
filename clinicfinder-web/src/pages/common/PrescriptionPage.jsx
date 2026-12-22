import { tx, getLang } from '../../lib/i18n';
import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import { prescriptionFileName } from '../../lib/format';
import { ArrowLeft, Printer, Copy, ShieldCheck, Mail } from 'lucide-react';
import { Button, Skeleton, ErrorState, ConfirmDialog, Field, Select } from '../../components/ui';

// Languages the email and its PDF can be written in
const EMAIL_LANGUAGES = [{ value: 'en', label: 'English' }, { value: 'fr', label: 'French' }, { value: 'ar', label: 'Arabic' }];
import { PrescriptionDocument } from '../../components/shared/PrescriptionDocument';
import { getPrescription, emailPrescription } from '../../services/prescriptionService';
import { useAsync, useDocumentTitle } from '../../hooks';
import { useToast } from '../../context/ToastContext';

export default function PrescriptionPage() {
  const { id } = useParams();
  const { pathname } = useLocation();
  const toast = useToast();
  const role = pathname.startsWith('/doctor') ? 'doctor' : 'patient';
  const { data, loading, error, reload } = useAsync(() => getPrescription(id), [id]);
  useDocumentTitle(data ? tx('Prescription {0}', {
    0: data.code
  }) : tx('Prescription'));
  // "Save as PDF" names the file after the page title: use "PatientName_diagnosis" while printing
  // (works for the button and for Ctrl+P), then put the normal title back.
  useEffect(() => {
    if (!data) return undefined;
    let previous = '';
    const before = () => { previous = document.title; document.title = prescriptionFileName(data); };
    const after = () => { if (previous) document.title = previous; };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, [data]);
  // Doctor only: send the prescription to the patient's email address as a PDF
  const [mailOpen, setMailOpen] = useState(false);
  const [mailLang, setMailLang] = useState('en');
  const openMail = () => { setMailLang(EMAIL_LANGUAGES.some((l) => l.value === getLang()) ? getLang() : 'en'); setMailOpen(true); };   // the page's language by default
  const sendEmail = async () => {
    const r = await emailPrescription(data.id, { language: mailLang });
    toast.success(tx('Prescription sent'), {
      body: r.demo ? tx('Demo mode: no email is sent. {0} was notified in the app.', { 0: data.patient.name })
        : tx('Emailed to {0} as {1}.', { 0: r.sentTo, 1: r.fileName }),
    });
  };
  const copy = async () => { try { await navigator.clipboard.writeText(data.code); toast.success(tx('Code copied'), { body: data.code }); } catch { toast.info(data.code); } };
  return (
    <div style={{ maxWidth: 880, marginInline: 'auto' }}>
      <div className="row between wrap no-print" style={{ marginBottom: 18 }}>
        <Button to={`/${role}/prescriptions`} variant="ghost" size="sm" icon={ArrowLeft}>{tx('All prescriptions')}</Button>
        {data && (
          <div className="row wrap" style={{ '--gap': '8px' }}>
            <Button variant="secondary" size="sm" icon={Copy} onClick={copy}>{tx('Copy code')}</Button>
            <Button variant="secondary" size="sm" icon={ShieldCheck} to={`/verify/${data.code}`} target="_blank">{tx('Verify')}</Button>
            {role === 'doctor' && <Button variant="secondary" size="sm" icon={Mail} onClick={openMail}>{tx('Email to patient')}</Button>}
            <Button size="sm" icon={Printer} onClick={() => window.print()}>{tx('Print or save as PDF')}</Button>
          </div>
        )}
      </div>
      {error ? <ErrorState error={error} onRetry={reload} /> : loading ? <div className="panel panel-pad stack"><Skeleton h={60} /><Skeleton h={90} /><Skeleton h={160} /></div> : <PrescriptionDocument rx={data} />}
      {role === 'doctor' && data && (
        <ConfirmDialog open={mailOpen} onClose={() => setMailOpen(false)} onConfirm={sendEmail} tone="primary"
          title={tx('Email this prescription to {0}?', { 0: data.patient.name })}
          description={tx('A PDF of prescription {0} will be sent to {1}. The patient can show it at the pharmacy or print it.', { 0: data.code, 1: data.patient.email || tx('their email address') })}
          confirmLabel={tx('Send email')} cancelLabel={tx('Cancel')}>
          <Field label={tx('Language of the email and the PDF')}>
            <Select value={mailLang} onChange={(e) => setMailLang(e.target.value)} options={EMAIL_LANGUAGES.map((l) => ({ value: l.value, label: tx(l.label) }))} />
          </Field>
        </ConfirmDialog>
      )}
      <p className="tiny muted no-print" style={{ marginTop: 12 }}>{tx('Tip: in the print dialog choose “Save as PDF” to keep a copy.')}</p>
    </div>
  );
}
