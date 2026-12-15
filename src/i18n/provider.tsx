import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { LANGUAGE_KEY, setActiveLanguage, validLanguage, type Language } from './language';

const LanguageContext = createContext<{ language: Language; changeLanguage: (value: Language) => void }>({ language: 'pt', changeLanguage: () => {} });

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>('pt');
  const changeLanguage = (value: Language) => {
    setActiveLanguage(value);
    setLanguage(value);
    try { localStorage.setItem(LANGUAGE_KEY, value); } catch { /* Session choice still works. */ }
  };
  useEffect(() => {
    let stored: Language = 'pt';
    try { stored = validLanguage(localStorage.getItem(LANGUAGE_KEY)); } catch { /* Use Portuguese. */ }
    setActiveLanguage(stored);
    setLanguage(stored);
    const onStorage = (event: StorageEvent) => {
      if (event.key !== LANGUAGE_KEY) return;
      const next = validLanguage(event.newValue);
      setActiveLanguage(next);
      setLanguage(next);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  useEffect(() => { document.documentElement.lang = language === 'pt' ? 'pt-PT' : 'en-GB'; }, [language]);
  return <LanguageContext.Provider value={{ language, changeLanguage }}>{children}</LanguageContext.Provider>;
}

export function useLanguage() { return useContext(LanguageContext); }
