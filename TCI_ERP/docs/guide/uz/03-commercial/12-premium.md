---
id: commercial-premium
title: Mukofot hisob-kitoblari
roles: [commercial_underwriter, sales, admin]
pages: ["/premium", "/premium/statements/:statementId", "/premium/statements/:statementId/print"]
order: 12
---

## Qachon ishlatiladi

Mukofot bo‘yicha kim qancha qarzdorligini bilish, qo‘shimcha mukofotga hisob berish, sug‘urtalanuvchi bilan hisob-kitobni solishtirish uchun.

## Ekranda nima bor

| Bo‘lim | Nimani ko‘rsatadi |
|---|---|
| {{ui:receivables.views.debtors}} | har bir sug‘urtalanuvchining qarzi va u necha kun kechikkani |
| {{ui:receivables.views.bills}} | barcha to‘lanmagan hisoblar, eng eskisi yuqorida |
| {{ui:receivables.views.additional}} | hisob berilganidan ortiq ishlab topilgan mukofot |
| {{ui:receivables.views.statements}} | solishtirma dalolatnomalar va ularga javoblar |
| {{ui:receivables.views.payments}} | bank ko‘chirmalarini yuklash; uni tijorat anderrayteri ko‘radi |

Hisoblarni tijorat anderrayteri beradi, to‘lovlarni ham u kiritadi. Sotuv qarzlarni ko‘radi, sug‘urtalanuvchi bilan aloqani va uning qog‘ozdagi javobini yozadi.

## Qarzni eslatish

1. {{ui:receivables.views.debtors}} → sug‘urtalanuvchi satrini bosing.
2. {{ui:receivables.followup.open}}: qanday bog‘landingiz, nimaga kelishildi, qaysi kungacha to‘lashni va’da qildi.
3. Shu kuni to‘lov bo‘lmasa, kun tartibida vazifa paydo bo‘ladi.

## Qo‘shimcha mukofotga hisob berish

Minimal mukofot jadval bo‘yicha to‘lanadi. Deklaratsiyalar ko‘proq bersa, farq {{ui:receivables.views.additional}} bo‘limida chiqadi. {{ui:premium.actions.invoice}} tugmasini bosing, hisob raqami va to‘lov muddatini kiriting.

## Hisob-kitobni solishtirish

1. {{ui:receivables.views.statements}} → {{ui:receivables.statements.prepare}}.
2. Sug‘urtalanuvchi va davrni tanlang. Barcha hisoblar, to‘lovlar va qoldiq darhol ko‘rinadi.
3. {{ui:receivables.issue.submit}}. Dalolatnoma sug‘urtalanuvchining shaxsiy kabinetida chiqadi, uni chop etish ham mumkin.

Sug‘urtalanuvchi rozi bo‘lmasa, farqni ko‘rsatadi va sizga vazifa keladi. Aniqlang, dalolatnomani qaytarib oling va yangisini tayyorlang.

## Ko‘p uchraydigan xatolar

- **Minimal mukofotdan past qaytarish izlash.** Minimal mukofot qaytarilmaydi. Annulyatsiya qilingan polis mukofoti va hisob qaytarib olingach ortib qolgan pul qaytariladi.
- **Birinchisi yopilmay ikkinchi dalolatnoma tayyorlash.** Bir valyutada faqat bitta dalolatnoma javob kutishi mumkin.
