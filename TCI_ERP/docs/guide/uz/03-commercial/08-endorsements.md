---
id: commercial-endorsements
title: Qo‘shimcha kelishuvlar va polisni uzaytirish
roles: [commercial_underwriter, sales]
pages: ["/policies/:id/endorsements/:endorsementId/print"]
order: 8
---

## Qachon kerak

Amaldagi polis shartlarini o‘zgartirish yoki uni yangi muddatga uzaytirish uchun.

## Qo‘shimcha kelishuv

1. Polisni oching → {{ui:policies.endorsements.change}} (yoki {{ui:policies.tabs.endorsements}} → {{ui:policies.endorsements.new}}).
2. O‘zgaradigan shartlarni bosing va yangi qiymatlarni kiriting. O‘ngda avvalgi va yangi qiymat, mukofot va zarar bo‘yicha to‘lov qanday o‘zgarishi ko‘rinadi.
3. Boshlanish sanasini (bugun yoki keyinroq) va asosni kiriting: sug‘urtalanuvchi uni ko‘radi.
4. {{ui:policies.endorsements.propose}}. Sug‘urtalanuvchi portalda javob beradi.
5. Javob qog‘ozda kelsa, boshqa xodim (sotuv yoki tijorat anderrayteri, lekin muallif emas) {{ui:policies.endorsements.recordAnswer}} tugmasini bosib, hujjatni ko‘rsatadi.

Imzolash uchun uch tilda {{ui:policies.endorsements.print}} bor.

| Nima hisoblanadi | Qaysi sanadagi shartlar bo‘yicha |
|---|---|
| Deklaratsiyadagi mukofot va diskretsion limit | deklaratsiya davrining birinchi kuni |
| Da’voda hisob-fakturaning qoplanishi va qoplash foizi | jo‘natma sanasi |
| Da’voda NQL chegarasi, franshizalar, javobgarlikning maksimal limiti | oxirgi da’vo qilingan jo‘natma |
| To‘lov kechikishi haqida xabarnoma muddati | birinchi kechikish sanasi |

Oshirilgan minimal mukofot jadvalga to‘lov qo‘shadi, kamaytirilgani hisob yuborilmagan oxirgi to‘lovlarni kamaytiradi.

## Uzaytirish

1. Tugashiga 60 kun qolganda kun tartibida vazifa paydo bo‘ladi, polisda esa davr ko‘rsatkichlari chiqadi: mukofot, zararlar, zararlilik koeffitsiyenti.
2. {{ui:policies.renewal.renew}} → davr natijalarini ko‘ring, raqam va sanalarni tekshiring → {{ui:policies.renewal.prepare}}. Amaldagi shartlar bilan qoralama yaratiladi; shart o‘zgartirilsa, avvalgi qiymati maydon ostida qoladi.
3. Qoralamani faollashtiring. Kredit limitlari o‘sha amal qilish muddati bilan yangi polisga o‘tadi, rad etilgan va bekor qilinganlari ham.
4. Polis uzaytirilmasa — sababini ko‘rsatib {{ui:policies.renewal.decline}}.

## Ko‘p uchraydigan xatolar

- **Shartlarni o‘tgan sanadan o‘zgartirish.** Qo‘shimcha kelishuv bugundan yoki keyinroq amal qiladi: avvalgi jo‘natmalar o‘z shartlarini saqlaydi.
- **Sanksiya ostidagi bayer limitini kutish.** Bunday limit yangi polisga o‘tmaydi.
