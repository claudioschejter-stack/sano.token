import { resolveServerLocale } from '../../i18n/detectLocaleServer';
import { FaqBody } from './FaqBody';

export async function FaqPage() {
  const locale = await resolveServerLocale();
  return <FaqBody initialLocale={locale} />;
}
