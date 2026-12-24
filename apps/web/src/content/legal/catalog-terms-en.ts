import { LEGAL_CONTACT_PATH, LEGAL_SITE_URL, LEGAL_TERMS_LAST_UPDATED_EN } from '../../lib/legal/legalConfig';
import type { LegalTermsDocument } from './types';

export const legalTermsEn: LegalTermsDocument = {
  title: 'Legal Terms and Conditions of Use',
  subtitle: 'sanovacapital.com technology platform · Sanova Global S.A.S.',
  lastUpdatedLabel: 'Last updated:',
  lastUpdated: LEGAL_TERMS_LAST_UPDATED_EN,
  intro: `These Legal Terms and Conditions of Use (the "**Terms**") govern access to and use of the website ${LEGAL_SITE_URL} (sanovacapital.com) and the digital information, origination and tokenization services for real-world real-estate assets (RWA) operated by **Sanova Global S.A.S.** ("**Sanova**", the "**Company**" or the "**Platform**").

**Sanova Global S.A.S. provides technology and information infrastructure** as project originator/developer. **It does not act as a bank, Clearing and Settlement Agent (ALyC), Financial Trustee or Virtual Asset Service Provider (PSAV).** Digital representation (tokenization), custody, identity verification (KYC/AML) and settlement of tokens are performed through a **PSAV** registered with the **National Securities Commission (CNV)**, under administration by a registered **Financial Trustee**.

By registering, connecting a digital wallet, completing KYC/AML, subscribing to an issuance's securities or using any Platform feature, the User declares that they have read, understood and fully accepted these Terms, each issuance's documentation (information supplement/prospectus) and the [Privacy Policy](/privacidad). If you do not agree, you must refrain from using the Platform.`,
  indexTitle: 'Index',
  sections: [
    {
      id: 'vehiculo-legal',
      title: '1. Nature of the Platform and Independent Financial Trusts',
      summary:
        'Sanova as technology infrastructure; one Financial Trust per property; separate patrimony.',
      paragraphs: [
        'The Platform is a **technology and information infrastructure** operated by **Sanova Global S.A.S.**, incorporated under the laws of the **Province of Tierra del Fuego, Antarctica and South Atlantic Islands**. Sanova acts as **originator/developer** of tokenized real-estate projects and **does not custody funds or securities** directly.',
        'Each asset, project or property is instrumented in a distinct and independent **Financial Trust** (art. **1685** of the **Argentine Civil and Commercial Code — CCyCN** and **Law No. 26,831**), with its own affected patrimony, issuance terms and risks. That separate patrimony means contingencies, results or creditors of one property **do not affect** other issuances or the corporate patrimony of Sanova Global S.A.S.',
        'Negotiable securities of each Financial Trust — typically **Participation Certificates** and/or **Debt Securities** — are issued under the CNV **Automatic Public Offering** regime (up to **100 million UVAs** per issuer) and digitally represented (tokenized) under applicable CNV regulations (**RG 1069/25**, **1081/25**, **1150/26** and **1172/26**).',
        'Fiduciary administration of each issuance corresponds to a **Financial Trustee registered** with the CNV. Sanova **is not** the Financial Trustee, nor an ALyC, nor a PSAV.',
        'Users subscribing securities acquire economic rights linked to the **Financial Trust** of the relevant issuance, without direct transfer of property ownership or acquisition of shares in Sanova Global S.A.S.',
        'Each issuance has its own **information supplement or prospectus**. The User must read that documentation before investing. Automatic public-offering authorization **does not imply a CNV opinion** on the suitability or profitability of the asset.'
      ]
    },
    {
      id: 'token-vault',
      title: '2. Trust Securities, Tokens and Digital Representation',
      summary: 'Tokenization via PSAV; custody and settlement external to Sanova; ERC-4626 Vault where applicable.',
      paragraphs: [
        '**Digital issuance, custody and transfer** of tokens representing trust securities are executed through a **PSAV registered with the CNV** (**RG 1172/26**), subject to mandatory **KYC/KYB/AML** processes (**Law 25,246** and **UIF** rules).',
        'The Platform may display or integrate smart contracts on the **Base network** (Ethereum Layer 2) complying with the **ERC-4626** standard when the issuance documentation so provides. That does not mean Sanova custodies the securities or funds.',
        '**Tokens** represent economic rights and contractual position linked exclusively to the originating **Financial Trust**. They **are NOT** shares of Sanova Global S.A.S., freely tradable cryptoassets detached from real assets, or a guarantee of future yields.',
        'Depending on each issuance\'s supplement, yields may accumulate increasing **NAV** per unit, or be distributed as **Cash Yield** to authorized wallets, preferably in **USDC**, under procedures of the Financial Trustee and the PSAV.',
        'Token transfers are subject to the issuance rules, whitelist, PSAV KYC/AML and Financial Trustee authorizations where applicable.',
        'The relationship between off-chain participation, the issuance subscription agreement and the User\'s on-chain wallet is recorded under PSAV and Platform processes, linking verified legal identity with the authorized public address.'
      ],
      bullets: [
        '**Participation Certificate / Debt Security:** negotiable security of the issuance\'s Financial Trust.',
        '**Token:** digital representation of the trust security, issued and custodied via PSAV.',
        '**Vault (ERC-4626):** smart contract that, where applicable, reflects NAV or USDC flows under the supplement.'
      ]
    },
    {
      id: 'colocacion-privada',
      title: '3. CNV Regime · Automatic Public Offering · Tokenization',
      summary:
        'Automatic authorization up to 100 million UVAs; tokenization RGs; no yield guarantee.',
      paragraphs: [
        'Issuances published on the Platform fall under the CNV **Automatic Public Offering** regimes (up to **100 million UVAs** per issuer) and **securities tokenization** (**RG 1150/26** and related rules, including **RG 1069/25**, **1081/25** and **1172/26**), without **guaranteeing future yields** or constituting personalized investment advice.',
        '**Automatic authorization** of a public offering **does not imply** approval, supervision or a **CNV opinion** on the suitability, quality or profitability of the asset, issuer or trust structure.',
        '**Sanova Global S.A.S. does not act** as a bank, ALyC, Financial Trustee, PSAV, stock broker or CNV-registered investment advisor. Its role is limited to **technology and information infrastructure** and project origination/development.',
        'Each issuance is **independent**: it has its own terms, risks, supplement/prospectus and Financial Trustee. Investment involves risks specific to each trust project, including real-estate, counterparty, technology, regulatory, FX and liquidity risks.',
        'The User declares sufficient knowledge, experience and assets to evaluate those risks and to have read the issuance\'s information documentation before subscribing.',
        'Nothing in these Terms implies that Sanova guarantees capital, yield, immediate liquidity or uninterrupted continuity of third-party services (PSAV, trustee, blockchain networks, exchanges).'
      ]
    },
    {
      id: 'aml-kyc',
      title: '4. AML/KYC, Authorized Wallets and Transfers',
      summary: 'KYC/KYB/AML via PSAV; whitelist; secondary market subject to issuance rules.',
      paragraphs: [
        'Under **Law 25,246**, **UIF** rules and international **AML/CFT** standards, **only** **wallets** whose holders have completed **KYC/KYB/AML** through the **PSAV** (and verification providers it uses, which may include Didit or others) may acquire, receive, transfer, redeem or use Tokens as collateral, including document verification, liveness checks and screening against sanctions, PEP and equivalent lists.',
        'Every operational wallet must be on the issuance Smart Contract **Whitelist** when digital representation exists. Transactions from unauthorized addresses will be **reverted or rejected** on-chain.',
        'Off-chain assignments or transfers also require the **authorizations** provided in the issuance supplement and/or by the Financial Trustee, even when blockchain registration exists. The Platform\'s internal secondary market is restricted to previously approved Users.',
        'The PSAV and/or Financial Trustee may suspend, revoke or not renew wallet authorization upon regulatory non-compliance, UIF/AML alerts, false information or competent authority requirement. Sanova may reflect those restrictions on the Platform.',
        'Upon loss of keys, security compromise or death of the holder duly evidenced, **Burn & Mint** procedures to a new legitimized wallet may be executed, subject to KYC/AML verification, under PSAV and Financial Trustee rules.',
        'The User undertakes to keep personal, tax and source-of-funds information updated.'
      ]
    },
    {
      id: 'moneda-pagos',
      title: '5. Currency, Payments, Issuance Accounts and Treasury',
      summary: 'USDC on Base; accounts segregated by Financial Trust; no commingling across issuances.',
      paragraphs: [
        'Unless otherwise stated in the issuance supplement, economic flows are preferably denominated in **USD Coin (USDC)** on the **Base network**, in Vault (NAV) or Cash Yield modality as applicable.',
        'Primary subscriptions must be credited —directly or without delay— to bank accounts (CBU/CVU) and/or **wallets of the issuance\'s Financial Trust**, identified as trust patrimony and **not** as corporate patrimony of Sanova Global S.A.S.',
        'Commingling or offsetting of funds between distinct Financial Trusts or between trust funds and Sanova\'s own funds is prohibited, except duly documented origination/technology administration fees or commissions.',
        'The User is responsible for maintaining a Base-compatible wallet, gas fees, fiat/on-ramp spreads and taxes in their jurisdiction.',
        'Rents may initially be recorded in fiat in operating accounts segregated by issuance; conversion to USDC and crediting to the vault or cash distribution will follow treasury procedures of the Financial Trustee and the PSAV.',
        'Sanova does not guarantee USDC fiat parity or uninterrupted availability of bridges or external exchanges.'
      ]
    },
    {
      id: 'incorporacion-inmuebles',
      title: '6. Property Incorporation · Notarial-Registry Procedure',
      summary: 'Notarial and registry documentation per issuance; fiduciary title of the Financial Trust.',
      paragraphs: [
        'Argentine properties — completed, under construction or development land — are integrated into the **Financial Trust** of the relevant issuance through the notarial and registry acts required by applicable law and that issuance\'s documentation.',
        'Tokenization and Platform publication **do not replace** notarial and registry formalities required by local real property law. Primary placement linked to an Argentine property will not be enabled until the notarial and registry documentation for that issuance is available, except conditional reservations authorized by the Financial Trustee.',
        'The typical procedure comprises: **(1)** instrumentation of the Financial Trust / allocation addendum; **(2)** contribution or purchase in fiduciary ownership for the Financial Trust\'s patrimony; **(3)** registration with the **Real Property Registry (RPI)** with a fiduciary allocation legend opposable to third parties.',
        'Patrimonial separation will be opposable to courts, creditors and third parties when recorded in the RPI and the issuance documentation, based on art. **1685** CCyCN and **Law 26,831**.'
      ],
      orderedBullets: [
        '**Step 1 — Instrumentation:** asset identification, exclusive allocation to the issuance\'s Financial Trust and reference to the economic supplement.',
        '**Step 2 — Fiduciary ownership:** contribution or purchase for the Financial Trust\'s patrimony, with intervention of the registered Financial Trustee.',
        '**Step 3 — RPI:** registration with fiduciary holder legend, issuance identification and patrimonial liability limitation.',
        '**Development land:** the supplement must detail phases, budget, financing, contractors and prohibition of cost commingling between issuances.'
      ]
    },
    {
      id: 'activos-internacionales',
      title: '7. Issuances with International Components and Foreign Assets',
      summary: 'Global assets via local vehicles allocated to a specific Financial Trust.',
      paragraphs: [
        'An issuance may integrate assets, equity participations or rights linked abroad, under the corresponding international supplement.',
        'Assets located outside the Argentine Republic may be held through local vehicles (*LLC*, *Ltd*, *SL*, *trust* or other lawful structures), whose participation is allocated exclusively to that issuance\'s Financial Trust.',
        'Each issuance with an international component will identify applicable law, jurisdiction, operating currency, custodians and relevant tax and FX obligations. Applicable Argentine cross-border regulations will be complied with.',
        'The Platform may display information, documentation and flows differentiated by issuance jurisdiction, without altering the CNV framing of the Argentine issuance or implying an offering in jurisdictions where it is not authorized.'
      ]
    },
    {
      id: 'migracion-regulatoria',
      title: '8. Scope of the CNV Regime and Limitations',
      summary:
        'Automatic authorization and tokenization do not guarantee yields; independence across issuances.',
      paragraphs: [
        'Issuances fall under **automatic authorization** regimes (up to **100 million UVAs** per issuer) and **tokenization** (**RG 1150/26** and related rules). That framing **does not guarantee** capital, yield, liquidity or future results.',
        'Independence of each Financial Trust means regulatory, accounting or market developments of one issuance **do not automatically contaminate** the others, except legal obligation or express agreement to the contrary.',
        'Sanova may update information shown on the Platform when CNV rules, PSAV requirements or an issuance\'s documentation change. Continued use after publication of updated Terms shall imply acceptance, unless regulations require additional express consent.',
        'Registration, maintenance, audit and regulatory reporting costs of each issuance will be borne by the corresponding **Financial Trust patrimony** or as stated in the supplement, unless expressly agreed otherwise.'
      ]
    },
    {
      id: 'prestamos-colateral',
      title: '9. Collateralized Loans and Risks',
      summary: 'Morpho and DeFi protocols; LTV limits and technology risks.',
      paragraphs: [
        'The Platform may enable **collateralized lending** through compatible DeFi protocols (including, without limitation, **Morpho**), using tokens or vault shares as collateral, always within Loan-to-Value (LTV) limits, whitelists and circuit breakers configured for the issuance and by the involved providers.',
        'The User acknowledges that smart contracts, price oracles, lending markets and cross-chain bridges may present vulnerabilities, technical failures or unforeseen regulatory changes. **All investment and credit operations carry risk of partial or total capital loss.**',
        'Sanova does not provide financial, legal or tax advice. The User should consult their own professionals before making investment decisions.'
      ]
    },
    {
      id: 'limitacion-responsabilidad',
      title: '10. Limitation of Liability, Arbitration and Governing Law',
      summary: 'Argentine law; CAC arbitration; issuance documentation prevails.',
      paragraphs: [
        'To the maximum extent permitted by applicable law, Sanova Global S.A.S. shall not be liable for indirect damages, lost profits, data loss, third-party provider failures (PSAV, Financial Trustee, KYC, hosting, RPC, exchanges) or force majeure events.',
        'These Terms are governed by the **laws of the Argentine Republic** and interpreted together with the **Financial Trust agreement**, the supplement/prospectus and other documents of each issuance. In case of conflict between these Terms and an issuance\'s documentation regarding fiduciary economic rights, that issuance\'s documentation shall prevail.',
        'Any dispute arising from these Terms or use of the Platform shall be resolved by **binding arbitration** before the **Argentine Chamber of Commerce Arbitral Tribunal**, except mandatory rules to the contrary or a different pact in documentation of an issuance with an international component.',
        'Sanova may amend these Terms by publishing an updated version on the Platform. Continued use after publication shall imply acceptance of amendments, unless regulations require additional express consent.'
      ]
    }
  ],
  closingNote: `For legal inquiries, claims or rights related to these Terms, use the [Contact](${LEGAL_CONTACT_PATH}) form.

*Contractual information document. Sanova Global S.A.S. provides technology and information infrastructure; it does not act as a bank, ALyC, Financial Trustee or PSAV. Issuances are structured as independent Financial Trusts under CNV Automatic Public Offering authorization (up to 100 million UVAs per issuer) and tokenization under RG 1069/25, 1081/25, 1150/26 and 1172/26. Automatic authorization does not imply a CNV opinion on suitability or profitability and does not guarantee future yields. Not personalized investment advice.*`,
  backHome: 'Back to home',
  privacyLinkLabel: 'Privacy Policy',
  contactFormPath: LEGAL_CONTACT_PATH
};
