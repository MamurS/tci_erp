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

## {{ui:admin.tabs.tiers}}

The thresholds of the bronze, silver, gold and platinum tiers by insured turnover and premium.

## Contract templates

{{ui:nav.policies}} › {{ui:policies.views.templates}}: .docx files with placeholders, per country, language and product; one active version per key; a template is never edited — a new version is uploaded.

## Demo data

{{ui:nav.admin}} › {{ui:admin.tabs.demo}}: load or remove the training set. Demo records start with "DEMO" and are seen by those who switched on demo mode in the user menu.
