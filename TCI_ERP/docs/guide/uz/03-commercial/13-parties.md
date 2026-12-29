---
id: commercial-parties
title: Naf oluvchi bank va broker
roles: [commercial_underwriter, sales, claims]
order: 13
---

## Qachon ishlatiladi

Sug‘urtalanuvchi to‘lov huquqini bankka bergan yoki broker orqali kelgan bo‘lsa.

Polisni oching → {{ui:policies.tabs.parties}}. Tijorat anderrayteri kiritadi va o‘zgartiradi, boshqalar ko‘radi.

## Naf oluvchini belgilash

1. {{ui:parties.payee.add}} → bankni reyestrdan tanlang.
2. U nimaga haqli ekanini ko‘rsating: {{ui:parties.payee.all}} yoki {{ui:parties.payee.some}}.
3. Huquqni berish hujjatini va u amal qiladigan kunni kiriting.

Shu kundan boshlab bu yetkazib berishlar bo‘yicha to‘lov bankka beriladi. Tugatish uchun {{ui:parties.payee.end}} tugmasini bosing va asosini yozing: oxirgi kundan keyin to‘lovni yana sug‘urtalanuvchi oladi.

## Brokerni ko‘rsatish

1. {{ui:parties.broker.add}} → tashkilot va komissiya foizi. Polis hali bo‘lmasa, broker arizada ko‘rsatiladi, buni sotuv ham qila oladi. Polis chiqarilganda va uzaytirilganda broker unga o‘zi o‘tadi.
2. Komissiya mukofotning har bir olingan to‘lovidan hisoblanadi. Mukofot qaytarilsa, komissiya kamayadi.
3. Mukofot tushib bo‘lgan bo‘lsa, o‘zgarish boshlanadigan kun kerak: avvalgi komissiya avvalgi davrda qoladi.

## Brokerga to‘lash

Mukofot hisob-kitoblari → {{ui:receivables.views.brokers}} → qatorni bosing. Komissiya qaysi to‘lovlardan hisoblangani va nima to‘langani ko‘rinadi. {{ui:parties.pay.open}}: to‘lanishi kerak bo‘lgandan ko‘p emas. Xato to‘lov storno qilinadi va tarixda qoladi.

## Ko‘p uchraydigan xatolar

- **Tashkilot qabul qilinmayapti.** U sanksiya ostida yoki sanksiya ro‘yxatidagi moslikni kredit tahlilchi hali ko‘rib chiqmagan.
- **Shu yetkazib berishlarga bank allaqachon belgilangan.** Avval oldingi naf oluvchini yakunlang.
