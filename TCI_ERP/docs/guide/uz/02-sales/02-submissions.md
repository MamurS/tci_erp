---
id: sales-submissions
title: Sug‘urta arizasi: qoralamadan polisgacha
roles: [sales]
pages: ["/requests", "/requests/:id"]
order: 2
---

## Qachon foydalaniladi

Mijoz savdo kreditlarini sug‘urtalamoqchi yoki mijoz portal orqali ariza topshirgan.

## Qadamlar

1. {{ui:nav.requests}} › {{ui:requests.actions.create}}. Arizachini (yo‘q bo‘lsa, tashkilotni so‘rang) va limitlar valyutasini tanlang.

{{shot:sales-submissions}}

2. **Bayerlar to‘plamini** tuzing: har biriga limit va to‘lov muddati. Tayyor ro‘yxatni {{ui:requests.edit.paste}} qo‘yadi: jadval qatorlarini nusxalang, reyestrdagi bayerlar o‘zi topiladi. Reyestrda yo‘q bayerni nomi bilan yozing. Anderraytinggacha to‘plam {{ui:requests.edit.open}} tugmasi bilan o‘zgartiriladi, nomlar esa bir bosishda tashkilotlarga bog‘lanadi — buni siz yoki axborot menejeri qiladi.
3. Arizani yuboring. Keyin u o‘zi harakatlanadi: {{ui:requests.statuses.entity_resolution}} → {{ui:requests.statuses.underwriting}} (kredit anderraytingi: reytinglar va limitlar) → {{ui:requests.statuses.commercial_review}} (polis shartlari) → {{ui:requests.statuses.sales_confirmation}}.
4. Ariza sahifasida yuqorida bosqichlar, o‘ngda esa har bir varaqda {{ui:requests.case.title}} paneli ko‘rinadi: yillik mukofot, nima tayyor, ariza hozir kimda va qaysi qadam ochiq.
5. {{ui:requests.statuses.sales_confirmation}} bosqichida shartlar va limitlar bo‘yicha qarorlarni tekshiring va mijozga taklif yuboring — ariza {{ui:requests.statuses.client_review}} holatiga o‘tadi.
6. Mijoz portalda taklifni qabul qiladi (yoki siz uning javobini qayd etasiz). Ariza {{ui:requests.statuses.accepted}} bo‘ladi.
7. {{ui:requests.bind.action}}: raqam, boshlanish va tugash sanalarini kiriting. Tizim kelishilgan shartlarni polisga o‘tkazadi, paket limitlarini unga bog‘laydi va arizani {{ui:requests.statuses.bound}} holatiga o‘tkazadi.

## Natija

Arizaning barcha shartlari va limitlari bilan polis yaratildi; sug‘urtalanuvchi uni portalda ko‘radi.

## Ko‘p uchraydigan xatolar

- **Mijoz boshqa shartlarni so‘raydi.** Ariza {{ui:requests.statuses.client_review}} dan {{ui:requests.statuses.sales_confirmation}} ga mijoz izohi bilan qaytadi, izoh kun tartibingizda.
- **Taklif muddati tugagan.** Muddati o‘tgan taklifni na portal orqali, na «Mening arizalarim» orqali qabul qilib bo‘lmaydi; yangi versiyani tayyorlang.
