// The reference lists every form and filter uses – all from the database (GET /lookups):
// specialties, insurers, languages, governorates and cities, clinics, clinic types, blood types, genders,
// medicines, frequencies and the allowed appointment lengths.
// The website waits for them before showing any page, so no page ever falls back to a list written in the code.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getCatalog } from '../services/catalogService';
import { isApiConfigured } from '../services/http';
import { tx } from '../lib/i18n';
import { txApi } from '../services/api/authApi';

const CatalogCtx = createContext(null);

function Blocking({ title, body, onRetry }) {
  return (
    <main className="catalog-gate" role={onRetry ? 'alert' : 'status'}>
      <div className="catalog-gate-card">
        <h1>{title}</h1>
        {body && <p>{body}</p>}
        {onRetry && <button type="button" className="btn btn-primary" onClick={onRetry}>{tx('Try again')}</button>}
      </div>
    </main>
  );
}

export function CatalogProvider({ children }) {
  const [catalog, setCatalog] = useState(null);
  const [error, setError] = useState(null);
  const reload = useCallback(async () => {
    const c = await getCatalog({ fresh: true });
    setCatalog(c); setError(null);
    return c;
  }, []);
  const load = useCallback(() => { setError(null); reload().catch(setError); }, [reload]);
  useEffect(() => { if (isApiConfigured()) load(); }, [load]);

  const value = useMemo(() => {
    if (!catalog) return null;
    const by = (list) => Object.fromEntries(list.map((x) => [x.id, x]));
    const govs = catalog.governorates;
    return {
      ...catalog, loaded: true, reload,
      citiesOf: (gid) => govs.find((g) => g.id === gid)?.cities ?? [],
      // The centre of a town (from the database), to open a map there
      cityCentre: (gid, city) => govs.find((g) => g.id === gid)?.cityCentres?.[city] ?? null,
      governorateName: (gid) => govs.find((g) => g.id === gid)?.name ?? gid,
      // Genders table: the website stores a person's gender as the first letter of its name ('f', 'm')
      genderOptions: catalog.genders.map((g) => ({ value: g.name.charAt(0).toLowerCase(), label: g.name })),
      genderName: (letter) => { const g = catalog.genders.find((x) => x.name.charAt(0).toLowerCase() === letter); return g ? tx(g.name) : null; },
      specialtyById: by(catalog.specialties), insurerById: by(catalog.insurers), languageById: by(catalog.languages),
      // Display names in the active language (stored values stay as ids).
      specialtyName: (id) => tx(catalog.specialties.find((s) => s.id === id)?.name || id),
      insurerName: (id) => tx(catalog.insurers.find((s) => s.id === id)?.name || id),
      languageName: (id) => tx(catalog.languages.find((s) => s.id === id)?.name || id),
    };
  }, [catalog, reload]);

  if (!isApiConfigured()) {
    return <Blocking title={tx('The ClinicFinder server is not configured')} body={tx('Set VITE_API_URL in the website’s .env file (for example http://localhost:3000/api/v1) and restart it.')} />;
  }
  if (error) return <Blocking title={tx('Can’t reach the ClinicFinder server')} body={txApi(error.message || 'Check that the API is running, then try again.')} onRetry={load} />;
  if (!value) return <Blocking title={tx('Loading…')} />;
  return <CatalogCtx.Provider value={value}>{children}</CatalogCtx.Provider>;
}

export const useCatalog = () => useContext(CatalogCtx);
