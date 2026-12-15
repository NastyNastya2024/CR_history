/* Демо-данные клиента (версия 4: поток «только метрики», без предодобрений и рыночной оценки).
   Цифры сведены с прошлой версией: долг 5,26 млн = 3,71 + 0,397 + 1,15; платёж 139 тыс = 35 + 17 + 87; ПДН 139/480 = 29 %. */
window.DEMO = {
  client: {
    firstName: "Арина",
    fullName: "Демченко Арина Сергеевна",
    city: "Москва",
    age: 42,
    passport: "99•• ••3456",
    phone: "+7 (999) •••-12-34",
    email: "arina@bidon.com",
    incomeCpg: 480000,
    rating: 948,
    ratingMax: 999,
    ratingHistory: [
      ["июн 21", 702], ["дек 21", 715], ["июн 22", 731], ["дек 22", 748], ["июл 23", 760],
      ["янв 24", 786], ["авг 24", 812], ["дек 24", 828], ["июн 25", 822], ["дек 25", 880],
      ["май 26", 930], ["окт 26", 948]
    ]
  },

  // Действующие кредиты. refi: "can" — потребительский кредит, можно рефинансировать;
  // "other" — другой тип кредита: показываем и учитываем в нагрузке, но не рефинансируем;
  // "unavailable" — потребительский, но сейчас недоступен (просрочка, слишком короткий остаток и т.п.)
  loans: [
    { id: "alfa",  kind: "Потреб. кредит",  bank: "Альфа-Банк", opened: "22.08.2024", original: 1500000, balance: 720000,  rate: 23.5, payment: 55000, refi: "can" },
    { id: "tbank", kind: "Потреб. кредит",  bank: "Т-Банк",     opened: "10.04.2024", original: 1000000, balance: 430000,  rate: 20.0, payment: 32000, refi: "can" },
    { id: "auto",  kind: "Автокредит",      bank: "СберБанк",   opened: "02.01.2024", original: 750000,  balance: 397000,  rate: 12.9, payment: 17000, refi: "other" },
    { id: "mort",  kind: "Ипотека",         bank: "ВТБ",        opened: "05.07.2023", original: 4000000, balance: 3715000, rate: 8.5,  payment: 35000, refi: "other" },
    { id: "alfacard", kind: "Кредитная карта", bank: "Альфа-Банк", opened: "17.10.2026", original: 150000, balance: 0, rate: 0, payment: 0, limit: 150000, refi: "other" },
    { id: "card",  kind: "Кредитная карта", bank: "Открытие",   opened: "05.02.2025", original: 30000,   balance: 0,       rate: 0,    payment: 0, limit: 30000, refi: "other" }
  ],
  closedLoans: [
    { kind: "Потреб. кредит", bank: "Райффайзенбанк", original: 300000,  closed: "окт 2024" },
    { kind: "Потреб. кредит", bank: "Газпромбанк",    original: 1100000, closed: "апр 2023" }
  ],
  overpayment: { total: 5820000, paid: 2290000, left: 3520000, pctOfOriginal: 80, interestShareNow: 59 },
  keyRateCb: 14.5,
  maxExtraCash: 1000000, // решение встречи 02.12: ориентир до 1 млн ₽ вместо 450 тыс (на подтверждении)

  // Набор показателей, который уходит банкам. Без ФИО, паспорта, телефона, e-mail, адреса и названий кредиторов.
  sentMetrics: [
    ["Кредитный рейтинг", "948 из 999"],
    ["Долговая нагрузка (ПДН)", "по текущим кредитам"],
    ["Действующие кредиты", "4 шт., суммарный платёж 139 тыс ₽/мес"],
    ["Просрочки за 24 месяца", "нет (по всей КИ, включая закрытые кредиты)"],
    ["Возраст кредитной истории", "6 лет (по всей КИ, включая закрытые кредиты)"],
    ["Запросы в бюро", "1 за 30 дней, 1 за 90 дней"],
    ["Рефинансируемые кредиты", "тип, остаток, ставка, платёж — без названия банка"],
    ["Параметры запроса", "цель, сумма, срок"],
    ["Профиль без имени", "возрастная группа 40–44 (по дате рождения в КИ), регион 77"]
  ],
  selfBan: { since: "12.10.2026" },
  notSent: ["ФИО", "паспорт", "телефон", "e-mail", "адрес", "названия кредиторов", "номера договоров"],

  /* Банки, подключённые к запросу по API.
     cutoff — заранее согласованный порог по одному показателю: ниже банк не рассматривает заёмщика,
     запрос ему не уходит. offer — что банк ответит; validDays — срок действия предложения. */
  banks: [
    { id: "sovcom", bank: "Совкомбанк",  mark: "С", color: "#E6371F", delay: 1600, offer: { rate: 14.9, amountMax: 1600000, termMax: 60, validDays: 7 },  improve: 0.5, ncOffer: { rate: 19.9, amountMax: 3000000, termMax: 84, validDays: 7 } },
    { id: "sber",   bank: "СберБанк",    mark: "С", color: "#21A038", delay: 2600, offer: { rate: 15.9, amountMax: 1200000, termMax: 60, validDays: 4 },  improve: 0.3, ncOffer: { rate: 18.9, amountMax: 5000000, termMax: 84, validDays: 5 } },
    { id: "gpb",    bank: "Газпромбанк", mark: "Г", color: "#1A4B9C", delay: 3700, offer: { rate: 16.4, amountMax: 1500000, termMax: 60, validDays: 10 }, improve: 0, ncOffer: { rate: 20.4, amountMax: 3000000, termMax: 84, validDays: 10 } },
    { id: "vtb",    bank: "ВТБ",         mark: "В", color: "#0A2896", delay: 0,    offer: { rate: 17.2, amountMax: 1300000, termMax: 60, validDays: 7 },  cutoff: { metric: "pdn", max: 25 }, ncOffer: { rate: 19.5, amountMax: 5000000, termMax: 84, validDays: 7 } },
    { id: "alfa",   bank: "Альфа-Банк",  mark: "А", color: "#EF3124", delay: 5400, offer: { rate: 17.9, amountMax: 1000000, termMax: 60, validDays: 6 },  improve: 0.4, ncOffer: { rate: 21.9, amountMax: 1500000, termMax: 60, validDays: 6 } },
    { id: "tbank",  bank: "Т-Банк",      mark: "Т", color: "#2B2D33", delay: 6200, offer: { rate: 18.9, amountMax: 1200000, termMax: 60, validDays: 5 },  improve: 0, ncOffer: { rate: 22.9, amountMax: 2000000, termMax: 60, validDays: 5 } }
  ],

  // Сохранённые предложения для сценария «Клиент вернулся» (даты считаются от сегодняшнего дня в app.js)
  savedOffers: [
    { bank: "sovcom", receivedAgo: 3, validIn: 5 },
    { bank: "sber",   receivedAgo: 3, validIn: 1 },
    { bank: "gpb",    receivedAgo: 3, validIn: 8 }
  ],

  // Сохранённые предложения для сценария «Новый кредит: клиент вернулся»
  ncSaved: [
    { bank: "sber",   receivedAgo: 2, validIn: 3 },
    { bank: "sovcom", receivedAgo: 2, validIn: 5 },
    { bank: "gpb",    receivedAgo: 2, validIn: 8 }
  ],
  ncDefault: { amount: 500000, term: 60 },

  // Атрибуция: клиент смотрел предложение банка у нас, а кредит в КИ появился без перехода по нашей ссылке
  attribution: {
    id: "alfa-card-2026-10-17",
    bank: "Альфа-Банк", bankIn: "Альфа-Банке", product: "кредитную карту", productShort: "Кредитная карта", limit: 150000,
    issued: "17 октября", viewed: "16 октября", viewedWhat: "предложения Альфа-Банка"
  },

  applications: [
    { bank: "Т-Банк", product: "Кредитная карта Platinum", sent: "12.10.2026",
      steps: ["Отправлена", "Банк проверяет", "Решение", "Получение"], current: 1, eta: "до 17 октября" }
  ],

  requests: [
    { date: "17.10.2026", bank: "Альфа-Банк",     product: "Кредитная карта",   detail: "Лимит 150 000 ₽", ok: true },
    { date: "22.10.2025", bank: "ВТБ",            product: "Кредит наличными",  detail: "Причина: высокая долговая нагрузка", ok: false },
    { date: "05.08.2025", bank: "Т-Банк",         product: "Кредитная линия",   detail: "", ok: false },
    { date: "14.06.2025", bank: "Альфа-Банк",     product: "Кредит наличными",  detail: "Запрошено 800 000 ₽", ok: false },
    { date: "05.02.2025", bank: "Открытие",       product: "Кредитная карта",   detail: "Лимит 30 000 ₽", ok: true },
    { date: "22.08.2024", bank: "Альфа-Банк",     product: "Кредит наличными",  detail: "1,5 млн ₽", ok: true },
    { date: "10.04.2024", bank: "Т-Банк",         product: "Кредит наличными",  detail: "1,0 млн ₽", ok: true },
    { date: "02.01.2024", bank: "СберБанк",       product: "Автокредит",        detail: "750 000 ₽", ok: true },
    { date: "05.07.2023", bank: "ВТБ",            product: "Ипотека",           detail: "4,0 млн ₽", ok: true },
    { date: "10.03.2022", bank: "Райффайзенбанк", product: "Кредит наличными",  detail: "300 000 ₽ · закрыт окт 2024", ok: true },
    { date: "05.05.2020", bank: "Газпромбанк",    product: "Кредит наличными",  detail: "1,1 млн ₽ · закрыт апр 2023", ok: true }
  ]
};
