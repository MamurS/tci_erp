---
id: start-companies
title: Tashkilotlar va tashkilot kartochkasi
roles: [all]
pages: ["/entities", "/entities/:id"]
order: 6
---

{{ui:nav.entities}} — yagona reyestr: {{term:buyer|bayerlar}} ham, {{term:policyholder|sug‘urtalanuvchilar}} ham — tashkilotlar. Tashkilotning roli tayinlanmaydi, balki **hisoblanadi**: polisi bor — sug‘urtalanuvchi, unga limit so‘ralgan — bayer.

## Tashkilot kartochkasi

Yuqorida — nomi, reytingi, sanksiya belgisi va sug‘urtalanuvchi darajasi. Pastda — varaqlar:

- {{ui:entities.tabs.overview}} — risk hisobotining onlayn ko‘rinishi;
- {{ui:entities.tabs.financials}} — moliyaviy hisobot va tahlil;
- {{ui:entities.tabs.rating}} — reyting, tavsiya etilgan limit, reyting takliflari, agentlik reytinglari, ADT;
- {{ui:entities.tabs.decisions}} — barcha reytinglar, limitlar va ADT, qaror qilganlarning izohlari bilan;
- {{ui:entities.tabs.limits}}, {{ui:entities.tabs.policies}}, {{ui:entities.tabs.requests}}, {{ui:entities.tabs.claims}};
- {{ui:entities.tabs.group}} — korporativ guruh, guruh reytingi, ehtimoliy aloqalar;
- {{ui:entities.tabs.sanctions}} — benefitsiar mulkdorlar va tekshiruv natijalari.

Varaq faqat shu tashkilot va rolingiz uchun ma’noga ega bo‘lganda ko‘rsatiladi.

## Kartochka yonida qaror qilish

Reyting, limit, ADT va boshqa qarorlar o‘ngda ochiladi, kartochka esa suriladi va ishlashda davom etadi: shaklni yopmasdan hisobotni, oldingi qarorlarni va guruhni ko‘ring. Kiritilgan ma’lumot yo‘qolmaydi.

- Shakl kengligini chap chetidan tortib o‘zgartiring; ikki marta bosish odatdagisini qaytaradi.
- Strelkali tugma shaklni butun ekranga ochadi.
- Shakl tizim qoralamasi bilan ochiladi. Bu maslahat: uni tekshiring, tuzating yoki {{ui:decisions.draft.clear}} tugmasini bosing.
- Tor ekranda va telefonda shakl sahifa ustida ochiladi.

## Yangi tashkilot

Kiritishda tizim dublikatlarni tekshiradi: o‘sha mamlakatda ro‘yxatdan o‘tish raqami mos kelsa, yaratish bloklanadi; o‘xshash nomlar maslahat sifatida ko‘rsatiladi. Agar sizda tashkilot yaratish huquqi bo‘lmasa, {{ui:data.notFound.request}} dan foydalaning.
