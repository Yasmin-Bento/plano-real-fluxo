import { Languages } from 'lucide-react';
import { useLanguage } from './provider';
import { translate } from './language';

export function LanguageSelector() {
  const { language, changeLanguage } = useLanguage();
  return (
    <label className="ml-auto flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
      <Languages className="h-4 w-4" aria-hidden="true" />
      <span className="sr-only">{translate('Idioma da aplicação')}</span>
      <select aria-label={translate('Idioma da aplicação')} value={language} onChange={(event) => changeLanguage(event.target.value === 'en' ? 'en' : 'pt')} className="h-8 max-w-32 rounded-md border border-input bg-background px-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <option value="pt">Português</option>
        <option value="en">English</option>
      </select>
    </label>
  );
}
