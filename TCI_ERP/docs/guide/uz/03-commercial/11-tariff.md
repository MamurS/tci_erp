---
id: commercial-tariff
title: Tarif hisobi
roles: [commercial_underwriter, sales, admin]
order: 11
---

## Qachon foydalaniladi

Mukofot stavkasini mijozga taklif qilishdan oldin u kutilayotgan zararlar, xarajatlar va foydaga yetishini tekshirish uchun.

## Qayerda joylashgan

- Sug‘urta arizasi sahifasi → {{ui:tariff.title}} bloki.
- Ariza, polis loyihasi, uzaytirish va qo‘shimcha kelishuv shartlari shakli → {{ui:tariff.question}} Shartlarni kiritganingizda hisob o‘zgarib boradi.
- Polis sahifasi → {{ui:policies.tabs.terms}} varag‘i.

## Qadamlar

1. Kutilayotgan yillik aylanma, qoplash foizi va maksimal to‘lov muddatini to‘ldiring.
2. O‘z stavkangizni tavsiya etilgani bilan solishtiring.
3. Bayerlar bo‘yicha hisobni ko‘rish uchun {{ui:tariff.showHow}} tugmasini bosing.
4. Boshqa stavka taklif qilsangiz, {{ui:tariff.keep.action}} tugmasini bosing va sababini yozing.

## Natija

| Baho | Nimani anglatadi |
|---|---|
| {{ui:tariff.verdicts.enough}} | stavka zararlar, xarajatlar va foydani qoplaydi |
| {{ui:tariff.verdicts.thin}} | zararlar va xarajatlar qoplanadi, foyda to‘liq emas |
| {{ui:tariff.verdicts.short}} | stavka zararlar va xarajatlarni qoplamaydi |

Hisob o‘zi ham saqlanadi: tijorat ko‘rib chiqish tugaganda va polis boshlanganda.

## Stavka qanday hisoblanadi

1. **Qarz.** Aylanma × to‘lov muddati ÷ 365 — oddiy kunda bayerlar shuncha qarzdor. Qarzning bir qismi limitli bayerlarga, qolgani diskretsion limitdagi mayda bayerlarga to‘g‘ri keladi.
2. **Kutilayotgan zararlar.** Qarz × reyting bo‘yicha defolt ehtimoli, sektor va mamlakat ustamasi bilan. So‘ng polis shartlari qo‘llanadi: NQL chegarasi, qoplash foizi, franshizalar, javobgarlikning maksimal limiti. Qaytarishlar ayiriladi.
3. **O‘z tajribasi.** Sug‘urtalanuvchining aylanmasiga nisbatan o‘tgan zararlari. Yillar va aylanma qancha ko‘p bo‘lsa, salmog‘i shuncha katta.
4. **Ustamalar.** Tebranishlar uchun zaxira, qayta sug‘urtalash, xarajatlar, komissiya va foyda.

## Ko‘p uchraydigan xatolar

- **Tavsiya etilgan stavkani majburiy deb hisoblash.** Dastur hech narsani taqiqlamaydi, qarorni tijorat anderrayteri qabul qiladi.
- **Hisobni mijozga ko‘rsatish.** U ichki hujjat: portalda va tijorat taklifida yo‘q.
- **Taxminlarni aniqlashtirmaslik.** Boshlang‘ich ehtimolliklar kompaniya statistikasisiz olingan. Ularni administrator o‘zgartiradi: {{ui:nav.admin}} → {{ui:tariff.tab}}.
