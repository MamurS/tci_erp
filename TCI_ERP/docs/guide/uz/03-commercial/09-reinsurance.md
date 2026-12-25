---
id: commercial-reinsurance
title: Qayta sug‘urtalash
roles: [commercial_underwriter, credit_underwriter, claims, admin]
pages: ["/reinsurance", "/reinsurance/:treatyId"]
order: 9
---

## Qachon kerak

Qayta sug‘urtalovchilar bilan shartnomani yozish, har bir bayer bo‘yicha kompaniyada qancha qaltislik qolishini ko‘rish va shartnomadan tashqarida qolganini berish uchun.

## Ekranda nima bor

| Bo‘lim | Nimani ko‘rsatadi |
|---|---|
| {{ui:reinsurance.views.treaties}} | amaldagi, o‘tgan va tayyorlanayotgan shartnomalar, qayta sug‘urtalovchilar mukofoti va ularning zararlardagi ulushi |
| {{ui:reinsurance.views.buyers}} | har bir bayer bo‘yicha qaltislik: qayta sug‘urtalovchilar qanchasini oladi, biz qanchasini ko‘taramiz |
| {{ui:reinsurance.views.claims}} | har bir da‘vo zararini kim ko‘taradi |

## Yangi shartnoma

Shartnomalarni tijorat anderrayteri yuritadi. Kredit anderrayteri, da‘volar bo‘yicha xodim va administrator ularni ko‘radi.

1. {{ui:nav.reinsurance}} → {{ui:reinsurance.actions.new}}.
2. Shartnoma turini tanlang.
3. Shartlarni to‘ldiring. O‘ngda shartnoma bitta bayer bo‘yicha nimani olishi ko‘rinadi.
4. Qayta sug‘urtalovchilarni ko‘rsating: ulushlar jami 100%, ulardan biri yetakchi.
5. {{ui:reinsurance.form.save}}. Qoralamani keyin ham to‘ldirish mumkin.
6. Shartnoma imzolangach, uning sahifasida {{ui:reinsurance.actions.activate}} tugmasini bosing va imzolangan shartnoma raqamini kiriting.

| Turi | Qayta sug‘urtalovchilar nimani oladi |
|---|---|
| {{ui:reinsurance.kinds.quota_share}} | har bir qaltislikning bir xil foizi, bir bayerga sig‘imdan oshmasdan |
| {{ui:reinsurance.kinds.excess_of_loss}} | bayer bo‘yicha prioritetdan ortiq zarar, qatlamlar doirasida |
| {{ui:reinsurance.kinds.stop_loss}} | yillik zararlarning zararlilik chegarasidan ortig‘i |

Avval kvota, keyin qolgan qismga ekssedent qo‘llanadi.

## Dasturdan tashqaridagi bayer

{{ui:reinsurance.views.buyers}} bo‘limida birinchi bo‘lib qaltisligi bizda qoladigan bayerlar turadi: summa sig‘imdan ortiq, mamlakat istisno yoki to‘lov muddati uzun. Qayta sug‘urtalovchilar bunday bayerni olishga rozi bo‘lsa, {{ui:reinsurance.actions.accept}} tugmasini bosing va summa, muddat hamda ularning xati raqamini yozing.

Limit bo‘yicha qaror qabul qilishda guruh chizig‘i ostida {{ui:reinsurance.note.title}} ko‘rsatiladi. Bu maslahat: u qarorni to‘xtatmaydi.

## Ko‘p uchraydigan xatolar

- **Amaldagi shartnomani o‘zgartirish.** U tahrirlanmaydi: to‘xtating va yangisini kiriting.
- **Bir davrga bir turdagi ikki shartnoma.** Tizim ikkinchisini amalga kiritmaydi.
- **Sanksiya ostidagi qayta sug‘urtalovchi.** U bilan shartnomani amalga kiritib bo‘lmaydi.
