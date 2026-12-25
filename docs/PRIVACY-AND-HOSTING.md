# Privacy, model access, and hosting

What the design thread found about data protection law, the model provider's terms, and hosting. Read this before you touch consent, export, delete, hosting, or the model provider.

**This is a feasibility read, not legal advice.** Research agents wrote it on 2026-12-04 from the sources listed. The design agent did not read those sources, except Anthropic's credits page. Prices and terms will be stale by milestone 6. Read the sources again then.

| Tag | Meaning |
|---|---|
| P | The research agent read the primary source that day. |
| S | Secondary source only. |
| U | Not verified. |
| I | The research agent's inference. |

## Data protection (France and the EU)

- **The dataset is health data.** CNIL says weight crossed with calorie intake or with effort becomes health data [P]. Treat rally's data as Article 9 data [I].
- **Consent.** For wellness apps, CNIL requires express agreement, given after the user is told that health data is collected, and not bundled into the terms-of-use checkbox [P].
- **The user alone.** The household exemption exists (GDPR Art. 2(2)(c)) [P]. CNIL confirms it only for data kept locally with no outside connection [P]. A hosted app used only by its owner is probably still exempt [I].
- **Invited users.** GDPR applies to those who "provide the means" for others' personal activities (Recital 18) [P]. The user is then the controller of the invited users' data [I].
- **Transfers to the United States** are lawful under the 2023 adequacy decision. The General Court dismissed the Latombe challenge on 2025-09-03 [P]. An appeal (C-703/25 P) is reported pending [S]. If the decision falls, rally needs an EU endpoint, which is why the model sits behind one interface.
- **Not checked.** EDPB guidance [U].

### Certified health-data hosting (HDS)

HDS is very likely not required. The rule (CSP art. L.1111-8) covers health data collected during prevention, diagnosis, care, or social and medico-social follow-up, hosted on behalf of whoever collected it [P]. The ANS FAQ says the two conditions are cumulative, and the second refers to health professionals or bodies with prevention or care missions [P]. CNIL says the publisher of a wellness app need not follow HDS rules when the data is not collected during such activities [P].

"Prevention" is undefined. A doctor, a dietitian, or a physiotherapist in the product, prescribed exercise, or marketing as health prevention could bring rally into scope [I]. That is the reason for D6: no features for health professionals.

## Checklist before the first invite

Milestone 6 is done when each of these exists.

- Sign-in, with sign-up closed.
- Separate, explicit consent for health data. The consent text names nutrition data.
- A short privacy notice. It says that requests run on Anthropic's API in the United States.
- A notice that proposals are AI-generated and are not medical advice.
- A one-page processing record. The exemption for organisations under 250 staff does not cover sensitive data [P].
- A light impact assessment. Sensitive data plus an innovative use arguably meets two of CNIL's nine criteria [I].
- Data agreements with the host and with the model provider. Most are click-through.
- Export in a machine-readable format, and delete. Wellness data is not kept past account deletion [P]. A log that the user deletes leaves its id and nothing else (D90). Those ids go with the account.
- Only summaries with no name and no email go to the model.
- TLS, an encrypted database, and access control.
- A cloud host. The laptop is not the home for other people's health data.
- The credit program terms read (T10).

## Model access

**Decision (D31, D33).** Claude through one API key funded by the user's plan credits, on Anthropic's direct API.

- **Plan credits.** Max includes $100 a month of API credit and Ultra $200. Pro has none. The credits land in an ordinary API organisation and are for "build and run your own applications and agents". The design agent read [Anthropic's credits page](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers) itself. The user is on Ultra.
- **Serving invited users on those credits** is probably allowed. Nothing on the credits page restricts who the application serves, and the Commercial Terms permit powering "products and services Customer makes available to its own customers and end users" [P]. **The [credit program terms](https://www.anthropic.com/legal/credit-terms) are unread.** Read them at milestone 6 (T10).
- **The credits work only on Anthropic's own API**, not through AWS or Google. Free credits and EU processing cannot be had together.
- **A subscription login must never serve other people.** Anthropic "does not permit third-party developers… to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users" [P]. Rally has no subscription-login backend.

Anthropic API terms, as read on 2026-12-04:

| Topic | Finding |
|---|---|
| Training | API data is not used for training unless the customer opts in [P]. |
| Retention | 30 days. Zero retention is through sales only [P]. |
| Data agreement | The DPA with standard contractual clauses is incorporated in the Commercial Terms [P]. |
| EU processing | None on the direct API. `inference_geo` is `global` or `us` only [P]. |
| Health policy | The "Medical" high-risk area (diagnosis, treatment, symptom interpretation) needs a qualified human reviewer and AI disclosure [P]. Observations and schedule changes are outside it. Limit L5 keeps rally there: the model reports what the note mentions and never interprets a symptom, and the user picks the week (D64). |

EU routes, if rally ever needs one: Claude through an AWS Bedrock EU inference profile keeps requests in the EU [P], and Vertex AI has regional EU endpoints [P]. Whether a new small account gets immediate access to either is unchecked [U].

Cost estimate, from the prices read on 2026-12-04 [P]: 200 requests a month is about 1.2M input and 0.3M output tokens. That is about $5.40 a month on a mid-tier model (Claude Sonnet 5.5 at $2 and $10 per million tokens) and $0.27 on a small one (Claude Haiku 5.5). One run of 30 scenarios costs about $0.81 on a mid-tier model. Reasoning tokens and schema retries add to the output.

Sources: [API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention), [data residency](https://platform.claude.com/docs/en/build-with-claude/data-residency), [training](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training), [DPA](https://privacy.claude.com/en/articles/7996862-how-do-i-view-and-sign-your-data-processing-addendum-dpa), [usage policy](https://www.anthropic.com/legal/aup), [Commercial Terms](https://www.anthropic.com/legal/commercial-terms), [Claude Code legal page](https://code.claude.com/docs/en/legal-and-compliance), [pricing](https://platform.claude.com/docs/en/about-claude/pricing), [Bedrock geographic inference](https://docs.aws.amazon.com/bedrock/latest/userguide/geographic-cross-region-inference.html).

## Hosting

**Decision (D32, T9).** The laptop while the user is the only user. The cloud host is chosen at milestone 6 with fresh prices. The app uses nothing specific to one host. It ships as a container, which D80 postpones past milestone 2.

Conditions for the laptop phase:

- **Private access only.** The phone reaches the laptop over a private network. The laptop is not exposed to the internet. The user chose Tailscale at milestone 1 (D44).
- **Backups leave the machine.** One encrypted database backup each night, stored on another machine.
- **A container.** The app and PostgreSQL run under Docker Compose. Until that is built, they run from a checkout and a separate PostgreSQL server (D80).

Options as read on 2026-12-04. The figures are for orientation only.

| Host | Cost and EU controls | HDS |
|---|---|---|
| Cloud Run in Paris | Free tier of 180k vCPU-seconds, 360k GiB-seconds, and 2M requests a month [P]. Cloud SQL price unchecked [U]. | Google holds HDS v2.0, with Cloud Run and Cloud SQL in scope [P]. |
| Scaleway | Serverless Containers free tier. Managed PostgreSQL from about €11 a month [P]. | Listed on its security page [P]. Product scope unchecked [U]. |
| Vercel with Neon | About €0. Vercel Hobby with a Paris function region, where routing middleware still runs globally [P]. Neon free plan in Frankfurt, where idle free projects are deleted after 90 days [P]. | None found [U]. |
| Hetzner | A shared server at about €5 to €6 a month [U]. | ISO 27001 only [P]. |
| Supabase | Free plan paused after a week idle. Paris and Frankfurt regions [P]. | None found [U]. |

Sources: [CNIL on health data](https://www.cnil.fr/fr/quest-ce-ce-quune-donnee-de-sante), [CNIL on health and wellness apps](https://www.cnil.fr/fr/applications-mobiles-en-sante-et-protection-des-donnees-personnelles-les-questions-se-poser), [CNIL on impact assessments](https://www.cnil.fr/fr/ce-quil-faut-savoir-sur-lanalyse-dimpact-relative-la-protection-des-donnees-aipd), [CNIL on the processing record](https://www.cnil.fr/fr/RGPD-le-registre-des-activites-de-traitement), [CNIL on transfers](https://www.cnil.fr/fr/les-outils-de-la-conformite/transferer-des-donnees-hors-de-lue), [CNIL developer guide](https://www.cnil.fr/fr/guide-rgpd-du-developpeur), [CSP art. L.1111-8](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000049577902), [ANS HDS FAQ](https://esante.gouv.fr/faq/quel-est-le-champ-dapplication-de-la-legislation-relative-lhebergement-de-donnees-de-sante-caractere-personnel), [CJEU press release on Latombe](https://curia.europa.eu/jcms/upload/docs/application/pdf/2025-09/cp250106en.pdf), [Google Cloud HDS](https://cloud.google.com/security/compliance/hds), [Cloud Run pricing](https://cloud.google.com/run/pricing), [Scaleway serverless pricing](https://www.scaleway.com/en/pricing/serverless/), [Scaleway database pricing](https://www.scaleway.com/en/pricing/managed-databases/), [Vercel function regions](https://vercel.com/docs/functions/configuring-functions/region), [Neon pricing](https://neon.com/pricing), [Hetzner certification](https://www.hetzner.com/unternehmen/zertifizierung/), [Supabase pricing](https://supabase.com/pricing).
