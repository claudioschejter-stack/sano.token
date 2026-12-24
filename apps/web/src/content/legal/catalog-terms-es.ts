import { LEGAL_CONTACT_PATH, LEGAL_SITE_URL, LEGAL_TERMS_LAST_UPDATED_ES } from '../../lib/legal/legalConfig';
import type { LegalTermsDocument } from './types';

export const legalTermsEs: LegalTermsDocument = {
  title: 'Términos Legales y Condiciones de Uso',
  subtitle: 'Plataforma tecnológica sanovacapital.com · Sanova Global S.A.S.',
  lastUpdatedLabel: 'Última actualización:',
  lastUpdated: LEGAL_TERMS_LAST_UPDATED_ES,
  intro: `Los presentes Términos Legales y Condiciones de Uso (en adelante, los "**Términos**") regulan el acceso y la utilización del sitio web ${LEGAL_SITE_URL} (sanovacapital.com) y de los servicios digitales de información, originación y tokenización de activos inmobiliarios del mundo real (RWA) operados por **Sanova Global S.A.S.** (en adelante, "**Sanova**", la "**Empresa**" o la "**Plataforma**").

**Sanova Global S.A.S. brinda infraestructura tecnológica y de información** como originador/desarrollador de proyectos. **No actúa como banco, Agente de Liquidación y Compensación (ALyC), Fiduciario Financiero ni Proveedor de Servicios de Activos Virtuales (PSAV).** La representación digital (tokenización), custodia, verificación de identidad (KYC/AML) y liquidación de los tokens se realizan a través de un **PSAV** inscripto en el Registro de la **Comisión Nacional de Valores (CNV)**, bajo administración de un **Fiduciario Financiero** registrado.

Al registrarse, conectar una billetera digital, completar el proceso KYC/AML, suscribir valores de una emisión o utilizar cualquier funcionalidad de la Plataforma, el Usuario declara haber leído, comprendido y aceptado íntegramente estos Términos, la documentación de cada emisión (suplemento/prospecto informativo) y la [Política de Privacidad](/privacidad). Si no está de acuerdo, deberá abstenerse de utilizar la Plataforma.`,
  indexTitle: 'Índice',
  sections: [
    {
      id: 'vehiculo-legal',
      title: '1. Naturaleza de la Plataforma y Fideicomisos Financieros Independientes',
      summary:
        'Sanova como infraestructura tecnológica; un Fideicomiso Financiero por propiedad; patrimonio separado.',
      paragraphs: [
        'La Plataforma es una **infraestructura tecnológica y de información** operada por **Sanova Global S.A.S.**, sociedad constituida bajo las leyes de la **Provincia de Tierra del Fuego, Antártida e Islas del Atlántico Sur**. Sanova actúa como **originador/desarrollador** de proyectos inmobiliarios tokenizados y **no custodia fondos ni valores** directamente.',
        'Cada activo, proyecto o inmueble se instrumenta en un **Fideicomiso Financiero** distinto e independiente (art. **1685** del **Código Civil y Comercial de la Nación — CCyCN** y **Ley N° 26.831**), con su propio patrimonio de afectación, términos de emisión y riesgos. Ese patrimonio separado implica que las contingencias, resultados o acreedores de una propiedad **no afectan** a las demás emisiones ni al patrimonio social de Sanova Global S.A.S.',
        'Los valores negociables de cada Fideicomiso Financiero —típicamente **Certificados de Participación** y/o **Valores Representativos de Deuda**— se emiten bajo el régimen de **Oferta Pública con Autorización Automática** de la CNV (límite de hasta **100 millones de UVAs** por emisor) y se representan digitalmente (tokenizan) conforme a la normativa CNV vigente (**RG 1069/25**, **1081/25**, **1150/26** y **1172/26**).',
        'La administración fiduciaria de cada emisión corresponde a un **Fiduciario Financiero registrado** ante la CNV. Sanova **no** es el Fiduciario Financiero, ni ALyC, ni PSAV.',
        'Los Usuarios que suscriben valores adquieren derechos económicos vinculados al **Fideicomiso Financiero** de la emisión correspondiente, sin transferencia de dominio directo sobre el inmueble ni adquisición de acciones o cuotas sociales de Sanova Global S.A.S.',
        'Cada emisión cuenta con su propio **suplemento o prospecto informativo**. El Usuario debe leer esa documentación antes de invertir. La autorización automática de oferta pública **no implica opinión de la CNV** sobre la conveniencia o rentabilidad del activo.'
      ]
    },
    {
      id: 'token-vault',
      title: '2. Valores Fiduciarios, Tokens y Representación Digital',
      summary: 'Tokenización vía PSAV; custodia y liquidación externas a Sanova; Vault ERC-4626 cuando aplique.',
      paragraphs: [
        'La **emisión digital, custodia y transferencia** de los tokens representativos de valores fiduciarios se ejecuta a través de un **PSAV registrado ante la CNV** (**RG 1172/26**), sujeto al cumplimiento obligatorio de procesos **KYC/KYB/AML** (**Ley 25.246** y normativa **UIF**).',
        'La Plataforma puede mostrar o integrar contratos inteligentes en la **red Base** (Layer 2 de Ethereum) que cumplan el estándar **ERC-4626** (*Tokenized Vault Standard*), cuando la documentación de la emisión así lo prevea. Ello no implica que Sanova custodie los valores o los fondos.',
        'Los **Tokens** representan derechos económicos y posición contractual vinculados exclusivamente al **Fideicomiso Financiero** de origen. **NO constituyen** acciones de Sanova Global S.A.S., criptoactivos de libre comercialización desvinculados de activos reales, ni garantía de rendimientos futuros.',
        'Según el suplemento de cada emisión, los rendimientos podrán acumularse incrementando el **NAV** por unidad, o distribuirse en modalidad **Cash Yield** a wallets autorizadas, preferentemente en **USDC**, conforme a los procedimientos del Fiduciario Financiero y del PSAV.',
        'Las transferencias de Tokens están sujetas a las reglas de la emisión, whitelist, KYC/AML del PSAV y autorizaciones del Fiduciario Financiero cuando correspondan.',
        'La relación entre la participación off-chain, el contrato de suscripción de la emisión y la wallet on-chain del Usuario queda registrada conforme a los procesos del PSAV y de la Plataforma, vinculando identidad legal verificada con la dirección pública autorizada.'
      ],
      bullets: [
        '**Certificado de Participación / Valor Representativo de Deuda:** valor negociable del Fideicomiso Financiero de la emisión.',
        '**Token:** representación digital del valor fiduciario, emitida y custodiada vía PSAV.',
        '**Vault (ERC-4626):** contrato inteligente que, cuando aplique, refleja NAV o flujos en USDC conforme al suplemento.'
      ]
    },
    {
      id: 'colocacion-privada',
      title: '3. Régimen CNV · Oferta Pública con Autorización Automática · Tokenización',
      summary:
        'Autorización automática hasta 100 millones de UVAs; RG de tokenización; sin garantía de rendimientos.',
      paragraphs: [
        'Las emisiones publicadas en la Plataforma se encuadran en los regímenes de **Oferta Pública con Autorización Automática** de la CNV (hasta **100 millones de UVAs** por emisor) y de **tokenización** de valores (**RG 1150/26** y normas concordantes, incluyendo **RG 1069/25**, **1081/25** y **1172/26**), sin que ello **garantice rendimientos futuros** ni constituya recomendación personalizada de inversión.',
        'La **autorización automática** de oferta pública **no implica** aprobación, fiscalización ni **opinión de la CNV** sobre la conveniencia, calidad o rentabilidad del activo, del emisor o de la estructura fiduciaria.',
        '**Sanova Global S.A.S. no actúa** como banco, ALyC, Fiduciario Financiero, PSAV, agente de bolsa ni asesor de inversión registrado ante la CNV. Su rol se limita a la **infraestructura tecnológica y de información** y a la originación/desarrollo de proyectos.',
        'Cada emisión es **independiente**: tiene sus propios términos, riesgos, suplemento/prospecto y Fiduciario Financiero. La inversión implica riesgos propios de cada proyecto fiduciario, incluyendo riesgo inmobiliario, de contraparte, tecnológico, regulatorio, cambiario y de liquidez.',
        'El Usuario declara contar con conocimiento, experiencia y patrimonio suficientes para evaluar dichos riesgos y haber leído la documentación informativa de la emisión antes de suscribir.',
        'Ninguna disposición de estos Términos implica que Sanova garantice capital, rentabilidad, liquidez inmediata o continuidad ininterrumpida de servicios de terceros (PSAV, fiduciario, redes blockchain, exchanges).'
      ]
    },
    {
      id: 'aml-kyc',
      title: '4. AML/KYC, Billeteras Autorizadas y Transferencias',
      summary: 'KYC/KYB/AML vía PSAV; whitelist; mercado secundario sujeto a reglas de la emisión.',
      paragraphs: [
        'En cumplimiento de la **Ley 25.246**, normativa **UIF** y estándares internacionales sobre **Prevención del Lavado de Activos y Financiamiento del Terrorismo (AML/CFT)**, **únicamente** podrán adquirir, recibir, transferir, rescatar o utilizar Tokens como colateral las **wallets** cuyos titulares hayan superado el proceso **KYC/KYB/AML** ejecutado a través del **PSAV** (y proveedores de verificación que éste utilice, pudiendo incluir Didit u otros), incluyendo verificación documental, prueba de vida y control contra listas de sanciones, PEP y equivalentes.',
        'Toda wallet operativa debe encontrarse incluida en la **Whitelist** del Smart Contract de la emisión, cuando exista representación digital. Las transacciones desde direcciones no autorizadas serán **revertidas o rechazadas** on-chain.',
        'Toda cesión o transferencia off-chain también requiere las **autorizaciones** previstas en el suplemento de la emisión y/o del Fiduciario Financiero, aun cuando exista registro blockchain. El mercado secundario interno de la Plataforma está restringido a Usuarios previamente aprobados.',
        'El PSAV y/o el Fiduciario Financiero podrán suspender, revocar o no renovar la autorización de cualquier wallet ante incumplimiento normativo, alertas UIF/AML, información falsa o requerimiento de autoridad competente. Sanova podrá reflejar esas restricciones en la Plataforma.',
        'Ante extravío de claves, compromiso de seguridad o fallecimiento del titular debidamente acreditado, podrán ejecutarse procedimientos de **Burn & Mint** hacia una nueva wallet legitimada, previa verificación KYC/AML, conforme a las reglas del PSAV y del Fiduciario Financiero.',
        'El Usuario se obliga a mantener actualizada su información personal, fiscal y de origen de fondos.'
      ]
    },
    {
      id: 'moneda-pagos',
      title: '5. Moneda, Pagos, Cuentas de la Emisión y Tesorería',
      summary: 'USDC en Base; cuentas segregadas por Fideicomiso Financiero; sin mezcla entre emisiones.',
      paragraphs: [
        'Salvo disposición distinta del suplemento de la emisión, los flujos económicos se denominan preferentemente en **USD Coin (USDC)** sobre la **red Base**, en modalidad Vault (NAV) o Cash Yield según corresponda.',
        'Las suscripciones primarias deben ingresar —directamente o sin demora— a cuentas bancarias (CBU/CVU) y/o **wallets del Fideicomiso Financiero** de la emisión, identificadas como patrimonio fiduciario y **no** como patrimonio social de Sanova Global S.A.S.',
        'Queda prohibida la mezcla o compensación de fondos entre Fideicomisos Financieros distintos o entre fondos fiduciarios y fondos propios de Sanova, salvo honorarios o comisiones de originación/administración tecnológica debidamente documentados.',
        'El Usuario es responsable de contar con wallet compatible con Base, comisiones de gas, spreads de conversión fiat/on-ramp e impuestos en su jurisdicción.',
        'Las rentas pueden registrarse inicialmente en moneda fiat en cuentas operativas segregadas por emisión; su conversión a USDC y acreditación al vault o distribución cash se realizará conforme a procedimientos de tesorería del Fiduciario Financiero y del PSAV.',
        'Sanova no garantiza paridad fiat de USDC ni disponibilidad ininterrumpida de puentes o exchanges externos.'
      ]
    },
    {
      id: 'incorporacion-inmuebles',
      title: '6. Incorporación de Inmuebles · Procedimiento Notarial-Registral',
      summary: 'Documentación notarial y registral por emisión; dominio fiduciario del Fideicomiso Financiero.',
      paragraphs: [
        'Los inmuebles argentinos —terminados, en construcción o terrenos en desarrollo— se integran al **Fideicomiso Financiero** de la emisión correspondiente mediante los actos notariales y registrales que exija la normativa aplicable y la documentación de esa emisión.',
        'La tokenización y la publicación en la Plataforma **no sustituyen** las formalidades notariales y registrales exigidas por la ley local de la propiedad inmueble. No se habilitará colocación primaria vinculada a un inmueble argentino hasta contar con la documentación notarial y registral indicada para esa emisión, salvo reservas condicionadas autorizadas por el Fiduciario Financiero.',
        'El procedimiento típico consta de: **(1)** instrumentación del Fideicomiso Financiero / adenda de afectación; **(2)** aporte o compraventa en propiedad fiduciaria a favor del patrimonio del Fideicomiso Financiero; **(3)** inscripción en el **Registro de la Propiedad Inmueble (RPI)** con leyenda de afectación fiduciaria oponible a terceros.',
        'La separación patrimonial será oponible frente a jueces, acreedores y terceros cuando conste en el RPI y en la documentación de la emisión, fundada en el art. **1685** CCyCN y la **Ley 26.831**.'
      ],
      orderedBullets: [
        '**Paso 1 — Instrumentación:** individualización del bien, afectación exclusiva al Fideicomiso Financiero de la emisión y remisión al suplemento económico.',
        '**Paso 2 — Dominio fiduciario:** aporte o compraventa a favor del patrimonio del Fideicomiso Financiero, con intervención del Fiduciario Financiero registrado.',
        '**Paso 3 — RPI:** inscripción con leyenda de titular fiduciario, identificación de la emisión y limitación de responsabilidad patrimonial.',
        '**Terrenos en desarrollo:** el suplemento debe detallar fases, presupuesto, financiamiento, contratistas y prohibición de mezcla de costos entre emisiones.'
      ]
    },
    {
      id: 'activos-internacionales',
      title: '7. Emisiones con Componentes Internacionales y Activos en el Exterior',
      summary: 'Activos globales vía vehículos locales afectados a un Fideicomiso Financiero específico.',
      paragraphs: [
        'Una emisión puede integrar activos, participaciones societarias o derechos vinculados al exterior, conforme al suplemento internacional correspondiente.',
        'Los activos ubicados fuera de la República Argentina podrán titularizarse mediante vehículos locales (*LLC*, *Ltd*, *SL*, *trust* u otros lícitos), cuya participación se afecta exclusivamente al Fideicomiso Financiero de esa emisión.',
        'Cada emisión con componente internacional identificará ley aplicable, jurisdicción, moneda operativa, custodios y obligaciones fiscales y cambiarias pertinentes. Se cumplirá la normativa argentina aplicable a operatoria transfronteriza.',
        'La Plataforma podrá mostrar información, documentación y flujos diferenciados por jurisdicción de la emisión, sin alterar el encuadre CNV de la emisión argentina ni implicar oferta en jurisdicciones donde no esté autorizada.'
      ]
    },
    {
      id: 'migracion-regulatoria',
      title: '8. Alcance del Régimen CNV y Limitaciones',
      summary:
        'Autorización automática y tokenización no garantizan rendimientos; independencia entre emisiones.',
      paragraphs: [
        'Las emisiones encuadran en los regímenes de **autorización automática** (hasta **100 millones de UVAs** por emisor) y **tokenización** (**RG 1150/26** y concordantes). Ese encuadre **no garantiza** capital, rentabilidad, liquidez ni resultados futuros.',
        'La independencia de cada Fideicomiso Financiero implica que la evolución regulatoria, contable o de mercado de una emisión **no contamina** automáticamente a las demás, salvo obligación legal o pacto expreso en contrario.',
        'Sanova podrá actualizar la información mostrada en la Plataforma cuando cambien normas CNV, requisitos del PSAV o documentación de una emisión. El uso continuado tras la publicación de Términos actualizados implicará aceptación, salvo que la normativa exija consentimiento expreso adicional.',
        'Los costos de registro, mantenimiento, auditoría e informes regulatorios de cada emisión serán soportados por el **patrimonio del Fideicomiso Financiero** correspondiente o conforme al suplemento, salvo pacto expreso en contrario.'
      ]
    },
    {
      id: 'prestamos-colateral',
      title: '9. Préstamos Colateralizados y Riesgos',
      summary: 'Morpho y protocolos DeFi; límites de LTV y riesgos tecnológicos.',
      paragraphs: [
        'La Plataforma puede habilitar funcionalidades de **préstamo colateralizado** mediante protocolos DeFi compatibles (incluyendo, sin limitarse a, **Morpho**), utilizando tokens o cuotapartes de bóveda como garantía, siempre dentro de los límites de *Loan-to-Value* (LTV), listas blancas y circuit breakers configurados para la emisión y por los proveedores involucrados.',
        'El Usuario reconoce que los smart contracts, oráculos de precios, mercados de préstamos y puentes cross-chain pueden presentar vulnerabilidades, fallas técnicas o cambios regulatorios imprevistos. **Toda inversión y operación de crédito conlleva riesgo de pérdida parcial o total del capital.**',
        'Sanova no presta asesoramiento financiero, legal ni impositivo. El Usuario debe consultar a sus propios profesionales antes de tomar decisiones de inversión.'
      ]
    },
    {
      id: 'limitacion-responsabilidad',
      title: '10. Limitación de Responsabilidad, Arbitraje y Ley Aplicable',
      summary: 'Ley argentina; arbitraje CAC; prevalencia de la documentación de cada emisión.',
      paragraphs: [
        'En la máxima medida permitida por la ley aplicable, Sanova Global S.A.S. no será responsable por daños indirectos, lucro cesante, pérdida de datos, fallas de terceros proveedores (PSAV, Fiduciario Financiero, KYC, hosting, RPC, exchanges) ni por hechos de fuerza mayor.',
        'Estos Términos se rigen por las **leyes de la República Argentina** y se interpretan en conjunto con el **contrato de Fideicomiso Financiero**, el suplemento/prospecto y demás documentos de cada emisión. Ante conflicto entre estos Términos y la documentación de una emisión respecto de derechos económicos fiduciarios, prevalecerá la documentación de esa emisión.',
        'Toda controversia derivada de estos Términos o del uso de la Plataforma será resuelta por **arbitraje de derecho** ante el **Tribunal Arbitral de la Cámara Argentina de Comercio**, salvo norma imperativa en contrario o pacto distinto en la documentación de una emisión con componente internacional.',
        'Sanova podrá modificar estos Términos publicando una versión actualizada en la Plataforma. El uso continuado tras la publicación implicará aceptación de las modificaciones, salvo que la normativa exija consentimiento expreso adicional.'
      ]
    }
  ],
  closingNote: `Para consultas legales, reclamos o ejercicio de derechos relacionados con estos Términos, utilice el formulario de [Contacto](${LEGAL_CONTACT_PATH}).

*Documento informativo de carácter contractual. Sanova Global S.A.S. brinda infraestructura tecnológica y de información; no actúa como banco, ALyC, Fiduciario Financiero ni PSAV. Las emisiones se estructuran en Fideicomisos Financieros independientes bajo Oferta Pública con Autorización Automática de la CNV (hasta 100 millones de UVAs por emisor) y tokenización conforme a RG 1069/25, 1081/25, 1150/26 y 1172/26. La autorización automática no implica opinión de la CNV sobre la conveniencia o rentabilidad del activo ni garantiza rendimientos futuros. No constituye recomendación personalizada de inversión.*`,
  backHome: 'Volver al inicio',
  privacyLinkLabel: 'Política de Privacidad',
  contactFormPath: LEGAL_CONTACT_PATH
};
