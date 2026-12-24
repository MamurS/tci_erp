---
id: analysis-statements
title: Moliyaviy hisobot: kiritish va tahlil
roles: [credit_analyst, information_manager]
pages: ["/entities/:id/statements/new", "/entities/:id/statements/:statementId/edit"]
order: 2
---

## Qachon foydalaniladi

Bayerning yillik yoki oraliq hisoboti kelib tushdi.

## Qadamlar

1. Tashkilot kartochkasi › {{ui:entities.tabs.financials}} › hisobot qo‘shish.
2. Shakl **bayer mamlakatiga** qarab tanlanadi: qator kodlari bilan milliy shakllar (O‘zbekiston, Rossiya, Qozog‘iston, Germaniya va boshqalar) yoki MHXS. Saqlangan hisobot qaysi shaklda kiritilgan bo‘lsa, o‘shanda qoladi.
3. Davr, valyuta va birliklarni (birlik, ming, million) ko‘rsating. Qatorlarni kiriting — yonida o‘tgan davr raqamlari turadi, Enter keyingi qatorga o‘tkazadi — yoki {{ui:fin.entry.paste}} tugmasini bosing: jadval yoki Excel fayli qator kodi va nomi bo‘yicha joylashtiriladi, kiritishdan oldin tekshirasiz. {{ui:fin.entry.totals}} kiritilmagan jamlarni to‘ldiradi.
4. Pastda nechta qator to‘ldirilgani va balans mosligi doim ko‘rinadi. Saqlang: tizim hisobotni MHXS ga o‘tkazadi va solishtiradi, mos kelmagan jami ogohlantirish sifatida ko‘rsatiladi.
5. Tahlil o‘sha varaqda: vertikal va gorizontal tahlil, koeffitsiyentlar, pul oqimi, Altman Z-hisobi.

## Natija

Hisobot reyting uchun tayyor; agar bayer bo‘yicha limit so‘rovi ma’lumot yig‘ishda kutib turgan bo‘lsa, u navbatga o‘zi qaytadi.

## Ko‘p uchraydigan xatolar

- **Birliklarni chalkashtirish.** Ming birlikdagi hisobotni birlikda kiritish reytingni ham, {{term:recommended-limit|tavsiya etilgan limitni}} ham buzadi.
