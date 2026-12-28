---
id: admin-reference
title: Risk, policyholder tiers, templates and demo data
roles: [admin]
order: 4
---

## {{ui:admin.tabs.risk}}

- The OECD list: the OECD's PDF is loaded as published; before the import the screen shows which countries change category and which buyers with active limits it affects. Once the list is older than 4 months, a reminder appears in the Agenda.
- Sanctions lists: credit analysts and the administrator import them; a daily update runs automatically.
- Rating model adjustments by sector and country, the concentration threshold.

## {{ui:rates.title}}

Every day at 06:17 and 16:47 Tashkent time the application takes the Central Bank's rates by itself. The screen shows the rate in use for each currency, its change and a chart.

- {{ui:rates.refresh}} — ask the Central Bank at once and load the days missed.
- {{ui:rates.manual.open}} — a rate for a day the Central Bank has none for. Only an administrator enters the rate in use by hand; the credit department may enter one for a past date to convert statements.
- The Central Bank sets no rates on holidays: the latest ones stay in use.

## {{ui:clientEmails.title}}

What the portal tells the policyholder also reaches them by e-mail: every five minutes, one e-mail per person. Everyone is told about urgent matters — a limit withdrawn or reduced, a claim declined, information needed; each person chooses about the rest in the portal. Notifications already read in the portal, and everything from before the switch, are not sent.

1. Connect the mailbox. In Cloudflare: the `tci-analytics` service › Settings › Variables and Secrets. `SMTP_PASSWORD` has the type Secret; `SMTP_HOST`, `SMTP_PORT` (465 or 587), `SMTP_USERNAME`, `MAIL_FROM`, `MAIL_FROM_NAME`, `MAIL_REPLY_TO` have the type Text. Your mail provider gives the values. They take effect when the service restarts: after 10 minutes without requests.
2. {{ui:clientEmails.sender.test}} — it comes to your own address. If it lands in spam, ask your mail provider to set up SPF, DKIM and DMARC for the domain.
3. {{ui:clientEmails.state.turnOn}}.

{{ui:clientEmails.log.title}} shows who was written to, about what and when. An e-mail that was not delivered can be sent again. “Sent” means that the mail server accepted it; whether the person read it shows on the notification in the portal.

## {{ui:admin.tabs.tiers}}

The thresholds of the bronze, silver, gold and platinum tiers by insured turnover and premium.

## Contract templates

{{ui:nav.policies}} › {{ui:policies.views.templates}}: .docx files with placeholders, per country, language and product; one active version per key; a template is never edited — a new version is uploaded.

## Demo data

{{ui:nav.admin}} › {{ui:admin.tabs.demo}}: load or remove the training set. Demo records start with "DEMO" and are seen by those who switched on demo mode in the user menu.
