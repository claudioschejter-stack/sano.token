'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { LandingHeader } from './LandingHeader';
import { LocaleProvider, useLocale } from '../../i18n/LocaleProvider';
import type { Locale } from '../../i18n';
import { withLocalePrefix } from '../../lib/i18n/localeRouting';

type FaqItem = {
  question: string;
  answer: string;
};

const FAQ_ITEMS_ES: FaqItem[] = [
  {
    question: '¿Qué es un token RWA?',
    answer:
      'Un token RWA (Real World Asset) es una representación digital de un activo real —como infraestructura energética o inmuebles— en una blockchain. En Sanova Global, los tokens representan cuotapartes del Fideicomiso Sanova Global RWA, con subyacente en proyectos de Vaca Muerta.'
  },
  {
    question: '¿Cómo funciona la tokenización en Sanova?',
    answer:
      'Sanova emite tokens ERC-4626 sobre la red Base (blockchain de Ethereum). Cada token representa una participación proporcional en el patrimonio del fideicomiso. Los inversores reciben rendimientos en USDC directamente en su wallet, de forma automática y transparente.'
  },
  {
    question: '¿Es legal invertir en Sanova desde Argentina?',
    answer:
      'Sí. Sanova Global SAS opera bajo el fideicomiso Sanova Global RWA, enmarcado en la Ley 24.441 de Argentina. Es una colocación privada de cuotapartes fiduciarias; no constituye oferta pública de valores negociables ni requiere registro ante la CNV (Ley 26.831, art. 2).'
  },
  {
    question: '¿Puedo invertir desde el exterior?',
    answer:
      'Sí. Aceptamos inversores de más de 15 países. El proceso de KYC es 100% digital. Los pagos se pueden realizar con tarjeta, transferencia bancaria (wire) o directamente en USDC sobre Base. Los rendimientos se distribuyen en USDC a tu wallet Privy.'
  },
  {
    question: '¿Cuál es el monto mínimo de inversión?',
    answer:
      'El monto mínimo varía según el compartimento. Consultá el marketplace para ver las condiciones vigentes de cada proyecto. En general, buscamos que la inversión sea accesible a partir de montos bajos para democratizar el acceso a activos institucionales.'
  },
  {
    question: '¿Cómo recibo los rendimientos?',
    answer:
      'Los rendimientos se distribuyen en USDC sobre la red Base directamente a tu wallet Privy (embedded wallet). No necesitás gestionar claves privadas; Privy las protege con cifrado MPC. Podés retirar los USDC a cualquier wallet externa en cualquier momento.'
  },
  {
    question: '¿Qué es Vaca Muerta y por qué invertir ahí?',
    answer:
      'Vaca Muerta es la segunda mayor reserva de gas no convencional y la cuarta de petróleo del mundo, ubicada en Neuquén, Argentina. Con más de 30.000 km² de extensión, es una de las formaciones shale más productivas del hemisferio sur, con décadas de potencial de extracción.'
  },
  {
    question: '¿Cuáles son los riesgos de invertir en tokens RWA?',
    answer:
      'Como toda inversión, existen riesgos: volatilidad del precio del petróleo/gas, riesgo regulatorio, riesgo operacional del fideicomiso, y riesgo de liquidez (los tokens son instrumentos privados). Te recomendamos leer los Términos Legales antes de invertir y consultar con un asesor financiero.'
  },
  {
    question: '¿Cómo hago el KYC?',
    answer:
      'El proceso de verificación de identidad (KYC) es 100% digital y tarda menos de 10 minutos. Necesitás documento de identidad vigente y una selfie. Una vez aprobado, quedás en la whitelist del fideicomiso y podés comenzar a invertir.'
  },
  {
    question: '¿Puedo vender mis tokens?',
    answer:
      'Los tokens de Sanova son instrumentos de colocación privada con mercado secundario habilitado dentro de la plataforma. Podés ofrecer tus posiciones a otros inversores verificados. La liquidez depende de la demanda del mercado secundario en cada momento.'
  }
];

const FAQ_ITEMS_EN: FaqItem[] = [
  {
    question: 'What is an RWA token?',
    answer:
      'An RWA (Real World Asset) token is a digital representation of a real asset — such as energy infrastructure or real estate — on a blockchain. At Sanova Global, tokens represent private fiduciary participation rights in the Sanova Global RWA Trust, backed by Vaca Muerta projects.'
  },
  {
    question: 'How does tokenization work at Sanova?',
    answer:
      'Sanova issues ERC-4626 tokens on Base (an Ethereum L2). Each token represents a proportional interest in a trust compartment. Investors receive USDC yields directly in their wallet, automatically and transparently.'
  },
  {
    question: 'Is it legal to invest in Sanova from Argentina?',
    answer:
      'Yes. Sanova Global SAS operates under the Sanova Global RWA Trust framed by Argentina’s Law 24.441. It is a private placement of fiduciary units; it is not a public offering of securities and does not require CNV registration (Law 26.831, art. 2).'
  },
  {
    question: 'Can I invest from abroad?',
    answer:
      'Yes. We accept verified investors from more than 15 countries. KYC is fully digital. Payments can be made by card, bank wire, or USDC on Base. Yields are distributed in USDC to your Privy wallet.'
  },
  {
    question: 'What is the minimum investment?',
    answer:
      'The minimum varies by compartment. Check the marketplace for each project’s current terms. In general, we aim to keep entry amounts accessible so institutional-quality assets are not limited to large tickets.'
  },
  {
    question: 'How do I receive yields?',
    answer:
      'Yields are paid in USDC on Base directly to your Privy embedded wallet. You do not manage private keys yourself; Privy protects them with MPC. You can withdraw USDC to an external wallet at any time.'
  },
  {
    question: 'What is Vaca Muerta and why invest there?',
    answer:
      'Vaca Muerta is the world’s second-largest unconventional gas reserve and fourth-largest shale oil reserve, located in Neuquén, Argentina. With more than 30,000 km², it is one of the most productive shale formations in the Southern Hemisphere, with decades of extraction potential.'
  },
  {
    question: 'What are the risks of investing in RWA tokens?',
    answer:
      'As with any investment, risks include oil/gas price volatility, regulatory risk, trust operational risk, and liquidity risk (tokens are private instruments). Read the Legal Terms before investing and consult a financial advisor.'
  },
  {
    question: 'How do I complete KYC?',
    answer:
      'Identity verification (KYC) is fully digital and usually takes under 10 minutes. You need a valid ID and a selfie. Once approved, you are whitelisted for the trust and can start investing.'
  },
  {
    question: 'Can I sell my tokens?',
    answer:
      'Sanova tokens are private-placement instruments with a secondary market inside the platform. You may offer positions to other verified investors. Liquidity depends on secondary-market demand at any given time.'
  }
];

function faqItemsForLocale(locale: Locale): FaqItem[] {
  return locale === 'es' ? FAQ_ITEMS_ES : FAQ_ITEMS_EN;
}

function FaqAccordion({ item }: { item: FaqItem }) {
  return (
    <details className="group border-b border-slate-200 open:pb-1">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-left marker:hidden">
        <span className="font-medium text-slate-900">{item.question}</span>
        <span
          className="pointer-events-none shrink-0 select-none text-slate-400 transition-transform group-open:rotate-180"
          aria-hidden
        >
          ▾
        </span>
      </summary>
      <div className="pb-5 pr-8 text-sm leading-relaxed text-slate-600">{item.answer}</div>
    </details>
  );
}


type FaqBodyProps = {
  /** SSR locale from cookie so first paint matches SEO/metadata. */
  initialLocale: Locale;
};

function FaqBodyInner({ initialLocale }: FaqBodyProps) {
  const { locale } = useLocale();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const effectiveLocale = mounted ? locale : initialLocale;
  const items = faqItemsForLocale(effectiveLocale);
  const isEs = effectiveLocale === 'es';

  return (
    <div className="min-h-screen bg-white">
      <LandingHeader showLanguageSelector />

      <main className="mx-auto max-w-3xl px-4 py-16 md:px-6 md:py-24">
        <div className="mb-12 text-center">
          <p className="mb-3 text-sm font-semibold uppercase tracking-widest text-blue-600">
            {isEs ? 'Preguntas frecuentes' : 'Frequently asked questions'}
          </p>
          <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">FAQ</h1>
          <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-slate-600">
            {isEs
              ? 'Todo lo que necesitás saber sobre la inversión en activos tokenizados con Sanova Global.'
              : 'Everything you need to know about investing in tokenized real assets with Sanova Global.'}
          </p>
        </div>

        <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white px-6">
          {items.map((item) => (
            <FaqAccordion key={item.question} item={item} />
          ))}
        </div>

        <div className="mt-12 rounded-2xl bg-slate-50 p-8 text-center">
          <p className="text-slate-700">
            {isEs ? '¿No encontraste lo que buscabas?' : 'Didn’t find what you needed?'}
          </p>
          <Link
            href={withLocalePrefix(effectiveLocale, '/contacto')}
            className="mt-4 inline-flex items-center gap-2 rounded-full bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
          >
            {isEs ? 'Contactanos' : 'Contact us'}
          </Link>
        </div>
      </main>
    </div>
  );
}

/**
 * Nested LocaleProvider seeded with the server cookie locale so header + FAQ
 * body share the same language on first paint (root provider defaults to `es`).
 */
export function FaqBody({ initialLocale }: FaqBodyProps) {
  return (
    <LocaleProvider initialLocale={initialLocale}>
      <FaqBodyInner initialLocale={initialLocale} />
    </LocaleProvider>
  );
}
