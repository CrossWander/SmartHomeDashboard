# SmartHomeDashboard v1 — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PWA-панель, которая по Web Bluetooth читает FOSSiBOT F2400 и отвечает «вистачить до HH:MM», с режимами «Простий / Детальний», историей за 24 ч и уведомлениями — без единой записи в станцию.

**Architecture:** Vue 3 SPA без роутера и стора. Всё про станцию — в `src/devices/fossibot/`: чистые TS-модули (протокол, расчёты, история, алерты) покрыты Vitest; Web Bluetooth спрятан за интерфейсом `Transport`, который умеет отправить только два вида чтения; состояние подключения — фабрика `createStation(transport)`, синглтон отдаёт `useStation()`. Компоненты только отображают.

**Tech Stack:** Vue 3 · Vite · TypeScript · vue-tsc · Vitest · vite-plugin-pwa · @vite-pwa/assets-generator · GitHub Actions → GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-11-30-smart-home-dashboard-design.md`

## Global Constraints

- Корень проекта: `C:\Users\CrossWander\Desktop\Github\SmartHomeDashboard`. Node 24, npm 11 — уже стоят.
- Vite `base: '/SmartHomeDashboard/'`; сайт: `https://crosswander.github.io/SmartHomeDashboard/`.
- Зависимости только из списка в Tech Stack (+ `vue`). Без Pinia, vue-router, UI-китов, chart-библиотек, `idb`.
- **Только чтение:** в станцию уходят ровно две команды — `11 04 00 00 00 50 A6 F2` (статус) и `11 03 00 00 00 50 66 47` (настройки). Функций, собирающих `0x06`/`0x07`, в коде нет; `Transport` не принимает произвольные байты.
- CRC-16/Modbus (init `0xFFFF`, poly `0xA001`), **старший байт первым**.
- Интерфейс на украинском; идентификаторы и комментарии в коде — на английском; комментарии только где неочевидно.
- Шрифт — системный стек `system-ui, "Segoe UI", Roboto, sans-serif` (работает офлайн, без загрузки шрифтов).
- Цвета — из макетов: фон `#0E1013`, поверхность `#16191E`, линия `#262A31`, текст `#ECEEF1`/`#C9CED6`/`#9AA1AD`, ok `#4CC38A`, warn `#F2B84B`, err `#F2645A`, info `#6AA8FF`.
- **Git:** `git init` можно; `git commit` и `git push` — только после явного «да» пользователя (одно согласование в Task 8). Промежуточных коммитов нет.

## Review Focus

1. **Ответ станции приходит кусками** (MTU 20 байт → 168 байт в 9 нотификациях, иногда с мусором между) — кадр собирается, мусор отбрасывается, кадр с битым CRC игнорируется. → тесты в Task 2.
2. **Станция не разряжается и не заряжается** (`minutesLeft = 0`, `minutesToFull = 0`) — пишем «Не розряджається», а не «вистачить до зараз». → тест в Task 4.
3. **«Світло дадуть о 01:00», а сейчас 22:00** — это завтра, а не прошлое. → тест в Task 4.
4. **Браузер без Bluetooth** (Firefox, Safari на iPhone) или сайт открыт не по https — понятная подсказка, а не ошибка в консоли. → тест в Task 3.
5. **Станцию выключили или унесли** — «Зв’язок втрачено — перепідключаюсь», данные помечены «оновлено N с тому», переподключение с паузами 1→2→4…30 с, пока пользователь сам не отключит. → тесты в Task 3.

---

### Task 1: Каркас проекта и оболочка приложения

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `.gitignore`, `src/env.d.ts`, `src/main.ts`, `src/App.vue`, `src/styles.css`, `src/smoke.test.ts`

**Interfaces:**
- Produces: `App.vue` с тремя вкладками (`'station' | 'history' | 'settings'`) и переключателем режима; `src/styles.css` с CSS-переменными цветов; скрипты `npm run dev | build | preview | test`.

- [ ] **Step 1:** Создать файлы вручную (не через `npm create vite` — папка уже не пустая). `package.json`: `"type": "module"`, скрипты `dev: vite`, `build: vue-tsc --noEmit && vite build`, `preview: vite preview`, `test: vitest run`. `vite.config.ts`: `base: '/SmartHomeDashboard/'`, `plugins: [vue()]`, `test: { environment: 'node' }`. `.gitignore`: `node_modules`, `dist`.
- [ ] **Step 2:** `npm install vue` и `npm install -D vite @vitejs/plugin-vue typescript vue-tsc vitest`.
- [ ] **Step 3: Тест-заглушка** `src/smoke.test.ts`: `expect(1 + 1).toBe(2)` — проверяет, что Vitest запускается.
- [ ] **Step 4:** `App.vue`: шапка «Дім» + вкладки «Станція · Історія · Налаштування» (кнопки `aria-pressed`) + сегмент «Простий / Детальний» (значение `mode: 'simple' | 'detail'`, хранится в `localStorage['smd-mode']`); под вкладками — заглушки-заголовки экранов. Стили — из Global Constraints, кнопки ≥44 px.
- [ ] **Step 5: Проверка:** `npm test` → 1 passed; `npm run build` → без ошибок, есть `dist/index.html`; `npm run dev` → вкладки и режим переключаются.
- [ ] **Step 6:** `git init` (без коммита).

### Task 2: Протокол F2400 (чтение и разбор)

**Files:**
- Create: `src/devices/fossibot/protocol.ts`, `src/devices/fossibot/protocol.test.ts`, `src/devices/fossibot/readonly.guard.test.ts`

**Interfaces:**
- Produces:
  - `SERVICE_UUID = '0000a002-0000-1000-8000-00805f9b34fb'`, `WRITE_UUID = '0000c304-…'`, `NOTIFY_UUID = '0000c305-…'`
  - `crc16modbus(bytes: Uint8Array): number`
  - `READ_STATUS: Uint8Array`, `READ_SETTINGS: Uint8Array`
  - `type Frame = { fn: 0x03 | 0x04; regs: number[] }` (80 регистров)
  - `class FrameAssembler { push(chunk: Uint8Array): Frame[] }`
  - `interface Status { acIn; dcIn; inTotal; acOutV; acOutHz; systemW; gridHz; usbA: [number, number]; usbC: [number, number, number, number]; outTotal; outputs: { usb; dc; ac; light: boolean }; soc; extra: [number | null, number | null]; minutesToFull; minutesLeft; raw: number[] }` (числа — `number`)
  - `decodeStatus(regs: number[]): Status`
  - `interface Settings { acChargeLevel: number; acChargeW: number; lightMode: 'off' | 'on' | 'sos' | 'flash'; keySound: boolean; silentCharge: boolean; dischargeLimit: number; chargeLimit: number; raw: number[] }`
  - `decodeSettings(regs: number[]): Settings`

- [ ] **Step 1: Написать тесты** (`protocol.test.ts`), хелпер `frame(fn, regs)` собирает 168 байт: заголовок `[0x11, fn, 0, 0, 0, 0x50]` + регистры big-endian + CRC старшим байтом.
  - `crc16modbus` для `11 04 00 00 00 50` → `0xA6F2`; для `11 03 00 00 00 50` → `0x6647`.
  - `READ_STATUS` байт в байт `[0x11,0x04,0,0,0,0x50,0xA6,0xF2]`; `READ_SETTINGS` → `[…,0x03,…,0x66,0x47]`.
  - `FrameAssembler`: целый кадр одним куском → 1 кадр; тот же кадр кусками по 20 байт → 1 кадр только после последнего куска; `[0xFF, 0x00]` + кадр → 1 кадр; кадр с испорченным байтом данных → 0 кадров, а следующий целый кадр → 1.
  - `decodeStatus`: регистры `{3:0, 4:120, 6:120, 18:2301, 19:500, 21:9, 22:0, 30:75, 34:75, 39:420, 41:0x0A00, 53:0, 55:810, 56:410, 58:0, 59:170}` → `acOutV 230.1`, `acOutHz 50`, `usbA[0] 7.5`, `outTotal 420`, `outputs {usb:true, dc:false, ac:true, light:false}`, `soc 41`, `extra [null, 80]`, `minutesLeft 170`.
  - `decodeSettings`: `{13:5, 27:2, 56:1, 57:0, 66:100, 67:1000}` → `acChargeW 1100`, `lightMode 'sos'`, `keySound true`, `silentCharge false`, `dischargeLimit 10`, `chargeLimit 100`.
- [ ] **Step 2:** `npx vitest run src/devices/fossibot/protocol.test.ts` → FAIL (модуля нет).
- [ ] **Step 3: Реализовать** `protocol.ts` по сигнатурам и масштабам из спеки (раздел «Протокол»). Уровни лимита заряда: `[300, 500, 700, 900, 1100]`. `FrameAssembler` держит буфер, ищет заголовок `11 (03|04) 00 00 00 50`, отрезает мусор до него; набрав 168 байт, проверяет CRC по первым 166 — совпал → кадр, нет → выкинуть один байт и искать заново.
- [ ] **Step 4:** тот же запуск → PASS.
- [ ] **Step 5: Тест-страж** `readonly.guard.test.ts`: читает все `src/**/*.{ts,vue}` (через `node:fs`, кроме `*.test.ts`) и проверяет: нет `0x06`, `0x07`, `writeValueWithoutResponse`; `writeValue` встречается ровно в одном файле — `ble.ts`. До Task 3 `ble.ts` нет → тест ожидает 0 или 1 вхождение и только в `ble.ts`.
- [ ] **Step 6:** `npm test` → всё PASS.

### Task 3: Подключение по Web Bluetooth и состояние станции

**Files:**
- Create: `src/devices/fossibot/ble.ts`, `src/devices/fossibot/station.ts`, `src/devices/fossibot/station.test.ts`, `src/components/ConnectionBar.vue`
- Modify: `src/App.vue` (вставить `ConnectionBar` под шапку)

**Interfaces:**
- Consumes: `READ_STATUS`, `READ_SETTINGS`, `FrameAssembler`, `decodeStatus`, `decodeSettings`, UUID из Task 2.
- Produces:
  - `interface Transport { connect(): Promise<string>; reconnect(): Promise<void>; read(kind: 'status' | 'settings'): Promise<void>; onData(cb: (chunk: Uint8Array) => void): void; onDisconnect(cb: () => void): void; disconnect(): void }` — `connect` возвращает имя устройства; произвольных байтов интерфейс не принимает.
  - `bluetoothSupport(): 'ok' | 'no-api' | 'insecure'`
  - `createWebBluetoothTransport(): Transport` — `requestDevice({ filters: [{ namePrefix: 'FOSSIBOT' }, { namePrefix: 'POWER' }], optionalServices: [SERVICE_UUID] })`, `startNotifications()` на `NOTIFY_UUID`, `read()` пишет нужную константу в `WRITE_UUID`.
  - `type ConnState = 'unsupported' | 'idle' | 'connecting' | 'connected' | 'reconnecting'`
  - `createStation(t: Transport, o?: { pollMs?: number; settingsMs?: number; staleMs?: number; support?: () => ReturnType<typeof bluetoothSupport> })` → `{ state, deviceName, status, settings, lastUpdate, support, connect(), disconnect() }` (первые шесть — `Ref`). По умолчанию `pollMs 3000`, `settingsMs 60000`, `staleMs 15000`.
  - `useStation()` — синглтон поверх `createWebBluetoothTransport()`.

- [ ] **Step 1: Тесты** `station.test.ts` с фейковым транспортом и `vi.useFakeTimers()`:
  - `support: () => 'no-api'` → `state 'unsupported'`, `connect()` ничего не делает.
  - `connect()` → `'connecting'` → после успеха `'connected'`, `deviceName` выставлен, сразу вызваны `read('status')` и `read('settings')`; через 3 с — ещё один `read('status')`.
  - кадр статуса из фейка → `status.soc` обновился, `lastUpdate` = текущее время.
  - `connect()` отклонён с `NotFoundError` (пользователь закрыл выбор) → `'idle'`, без повторных попыток.
  - `onDisconnect` от фейка → `'reconnecting'`; `reconnect` падает дважды → повторы через 1 с, затем 2 с; на третьей успешен → `'connected'`.
  - 15 с без кадров при `'connected'` → `'reconnecting'`.
  - `disconnect()` пользователем → `'idle'`, таймеры остановлены, переподключения нет.
- [ ] **Step 2:** запуск → FAIL.
- [ ] **Step 3: Реализовать** `station.ts` (паузы переподключения 1, 2, 4, 8, 16, 30, 30… с) и `ble.ts`.
- [ ] **Step 4:** запуск → PASS; `readonly.guard.test.ts` → PASS (`writeValue` только в `ble.ts`).
- [ ] **Step 5:** `ConnectionBar.vue` по состояниям: `unsupported` — «Цей браузер не вміє Bluetooth. Відкрийте сайт у Chrome або Edge (комп’ютер, Android) чи в Bluefy (iPhone).» (для `'insecure'` — «Bluetooth працює лише через https.»); `idle` — кнопка «Підключити станцію» и подсказка «Закрийте застосунок BrightEMS — станція тримає лише одне підключення»; `connecting` — «Підключення…»; `connected` — «● {deviceName} · оновлено N с тому» + «Відключити»; `reconnecting` — «Зв’язок втрачено — перепідключаюсь».
- [ ] **Step 6: Проверка:** `npm test` PASS; `npm run dev`, Chrome на `localhost` → кнопка открывает системный выбор Bluetooth.

### Task 4: Экран «Станція», простой режим

**Files:**
- Create: `src/devices/fossibot/runway.ts`, `src/devices/fossibot/runway.test.ts`, `src/components/StationView.vue`, `src/components/RunwayCard.vue`, `src/components/ChargeCard.vue`, `src/components/FlowCard.vue`
- Modify: `src/App.vue` (вкладка «Станція» → `StationView`)

**Interfaces:**
- Consumes: `Status`, `Settings`, `useStation()`.
- Produces:
  - `type Runway = { kind: 'discharging'; minutesLeft: number; until: Date } | { kind: 'charging'; minutesToFull: number; fullAt: Date } | { kind: 'idle' }`
  - `runwayOf(s: Status, nowMs: number): Runway` — `minutesLeft > 0` и `outTotal > inTotal` → discharging; `minutesToFull > 0` и `inTotal > outTotal` → charging; иначе idle.
  - `parseClock(hhmm: string, nowMs: number): Date` — ближайшее будущее «HH:MM» (сегодня или завтра).
  - `vsPowerReturn(minutesLeft: number, outW: number, nowMs: number, returnAt: Date): { reaches: boolean; marginMin: number; maxLoadW: number }` — запас энергии `minutesLeft / 60 × outW` Вт·ч, `maxLoadW` = эта энергия / часы до возврата, вниз до десятков.
  - `formatDuration(min: number): string` — `170 → '2 год 50 хв'`, `40 → '40 хв'`.

- [ ] **Step 1: Тесты** `runway.test.ts` (now = 2026-11-30 12:30 местного):
  - `soc 41, out 420, in 0, minutesLeft 170` → discharging, `until` 15:20.
  - `minutesLeft 0, minutesToFull 0, in 0, out 0` → `{ kind: 'idle' }`.
  - `in 500, out 0, minutesToFull 90` → charging, `fullAt` 14:00.
  - `parseClock('16:00')` → сегодня 16:00; при now 22:00 `parseClock('01:00')` → завтра 01:00.
  - `vsPowerReturn(170, 420, now 12:30, 16:00)` → `{ reaches: false, marginMin: -40, maxLoadW: 340 }`; до 15:00 → `{ reaches: true, marginMin: 20, … }`.
  - `formatDuration(170) === '2 год 50 хв'`, `formatDuration(40) === '40 хв'`.
- [ ] **Step 2:** запуск → FAIL. **Step 3:** реализовать `runway.ts`. **Step 4:** → PASS.
- [ ] **Step 5: Компоненты** (простой режим, по макету «Пристрій — простий режим»):
  - `RunwayCard` — discharging: «Вистачить до {HH:MM}» крупно + «ще {formatDuration} при {out} W»; charging: «Заряджається — повна о {HH:MM}»; idle: «Не розряджається». Поле `<input type="time">` с подписью «Світло дадуть о» (значение в `localStorage['smd-return']`); при заполненном и discharging: «Дотягне із запасом {N}» или «Не вистачить {N} — тримайте навантаження до {maxLoadW} W».
  - `ChargeCard` — «{soc} %», полоса с отметкой порога разряда (`settings.dischargeLimit`), подпись «Позначка — поріг розряду: на ньому станція сама вимкне розетки»; доп. батареи S1/S2, если не `null`.
  - `FlowCard` — «Віддає зараз {outTotal} W»: «Розетки 230 V» (AC, если `outputs.ac`), «USB» (сумма `usbA` + `usbC`), «12 V» (вкл/викл); «Заряджання»: `inTotal` W, AC/DC раздельно.
  - Без данных (`status === null`) — серые карточки с текстом «Підключіть станцію».
- [ ] **Step 6: Проверка:** `npm test` PASS; `npm run build` без ошибок.

### Task 5: Детальный режим

**Files:**
- Create: `src/components/DetailPanel.vue`, `src/components/RawRegisters.vue`
- Modify: `src/components/StationView.vue` (при `mode === 'detail'` показывать `DetailPanel` под карточками)

**Interfaces:**
- Consumes: `Status`, `Settings` (включая `raw`), `mode` из `App.vue` (prop).

- [ ] **Step 1:** `DetailPanel` — плотная сетка всех полей `Status` с единицами (AC-вход/выход W, V, Hz; частота сети; собственное потребление; каждый USB-порт; флаги выходов; минуты до полного/до разряда) и блок «Налаштування станції · лише перегляд» из `Settings` (межа заряду, поріг розряду, заряд від мережі W, тихий заряд, звук кнопок, лампа).
- [ ] **Step 2:** `RawRegisters` — таблица 80 регистров статуса и 80 настроек: номер, dec, hex; регистры, которые разбираются, подписаны названием поля.
- [ ] **Step 3: Проверка:** `npm run build` без ошибок; в `dev` переключатель «Детальний» показывает панель, «Простий» прячет.

### Task 6: История за 24 часа

**Files:**
- Create: `src/devices/fossibot/history.ts`, `src/devices/fossibot/history.test.ts`, `src/components/HistoryView.vue`, `src/components/LineChart.vue`
- Modify: `src/devices/fossibot/station.ts` (на каждый `status` → агрегатор; завершённая минута → в историю и сохранение), `src/App.vue` (вкладка «Історія»)

**Interfaces:**
- Consumes: `Status`, `useStation()`.
- Produces:
  - `type Point = { t: number; soc: number; inW: number; outW: number }` (`t` — начало минуты, мс)
  - `class MinuteAggregator { add(s: Status, nowMs: number): Point | null }` — возвращает среднее за минуту, когда началась следующая.
  - `trim24h(points: Point[], nowMs: number): Point[]`
  - `splitGaps(points: Point[], maxGapMs = 120_000): Point[][]` — отрезки для графика.
  - `loadHistory(): Promise<Point[]>`, `saveHistory(p: Point[]): Promise<void>` — IndexedDB без библиотек: БД `smd`, хранилище `kv`, ключ `fossibot-history`.
  - `history: Ref<Point[]>` в объекте из `createStation` (загружается при старте).

- [ ] **Step 1: Тесты:** три статуса в одной минуте (`soc` 42, 41, 40; out 400, 420, 440) + один в следующей → `add` вернул `{ soc: 41, outW: 420 }` с `t` первой минуты; `trim24h` выкидывает точку старше 24 ч; `splitGaps` на точках 12:00, 12:01, 12:05 → два отрезка.
- [ ] **Step 2:** → FAIL. **Step 3:** реализовать. **Step 4:** → PASS.
- [ ] **Step 5:** `LineChart.vue` — SVG без библиотек: ось 24 ч, заряд % (линия), выход и вход W (тонкие линии/заливка), разрывы по `splitGaps`, подписи времени каждые 4 ч, `role="img"` с `aria-label`. `HistoryView` — график + «Дані пишуться, лише поки сайт відкритий» + итоги: разряд и заряд за сутки в кВт·год (сумма `W × 1/60`).
- [ ] **Step 6: Проверка:** `npm test` PASS; `npm run build` без ошибок.

### Task 7: Уведомления и экран «Налаштування»

**Files:**
- Create: `src/devices/fossibot/alerts.ts`, `src/devices/fossibot/alerts.test.ts`, `src/components/SettingsView.vue`
- Modify: `src/devices/fossibot/station.ts` (на каждый новый статус → `alertsBetween` → `new Notification(...)`, если разрешено), `src/App.vue` (вкладка «Налаштування»)

**Interfaces:**
- Consumes: `Status`, `Settings`, `useStation()`.
- Produces:
  - `interface AlertPrefs { low: boolean; lowAt: number; gridLost: boolean; full: boolean }` — по умолчанию `{ low: true, lowAt: 20, gridLost: true, full: false }`, хранится в `localStorage['smd-alerts']`.
  - `type AlertKind = 'low' | 'gridLost' | 'full'`
  - `alertsBetween(prev: Status | null, next: Status, prefs: AlertPrefs, chargeLimit: number): AlertKind[]` — `low`: soc пересёк `lowAt` сверху вниз; `gridLost`: `gridHz` было > 0, стало 0; `full`: soc пересёк `chargeLimit` снизу вверх. `prev === null` → `[]`.

- [ ] **Step 1: Тесты:** soc 21→20 при `lowAt 20` → `['low']`; 20→19 → `[]` (уже сообщали); `gridHz` 50→0 → `['gridLost']`; 0→0 → `[]`; soc 99→100 при `chargeLimit 100` и `full: true` → `['full']`; при `full: false` → `[]`; `prev null` → `[]`.
- [ ] **Step 2:** → FAIL. **Step 3:** реализовать. **Step 4:** → PASS.
- [ ] **Step 5:** `SettingsView` — блок «Підключення» (кнопка как в `ConnectionBar`, имя устройства); «Сповіщення» (`Notification.requestPermission()` по кнопке, три переключателя, порог `lowAt`; подпись «Працюють, лише поки сайт відкритий»); «Налаштування станції · лише перегляд» (те же поля, что в `DetailPanel`); «Про застосунок» (версия из `package.json`, ссылка на репозиторий, строка «Сайт лише читає дані й нічого не надсилає станції»). Тексты уведомлений: `low` — «Заряд станції {soc} %»; `gridLost` — «Зникла мережа — станція працює від батареї»; `full` — «Станцію заряджено».
- [ ] **Step 6: Проверка:** `npm test` PASS; `npm run build` без ошибок.

### Task 8: PWA, публикация и живая проверка

**Files:**
- Create: `public/icon.svg`, `.github/workflows/deploy.yml`, `README.md`
- Modify: `vite.config.ts` (плагин PWA), `index.html` (`theme-color`, `apple-touch-icon`), `package.json` (скрипт `icons`)

**Interfaces:**
- Consumes: всё приложение.

- [ ] **Step 1:** `npm install -D vite-plugin-pwa @vite-pwa/assets-generator`. `public/icon.svg` — силуэт дома с молнией на `#0E1013`, акцент `#6AA8FF`. Скрипт `"icons": "pwa-assets-generator --preset minimal-2023 public/icon.svg"` → `npm run icons` создаёт PNG в `public/`.
- [ ] **Step 2:** `VitePWA({ registerType: 'autoUpdate', manifest: { name: 'SmartHomeDashboard', short_name: 'Дім', lang: 'uk', theme_color: '#0E1013', background_color: '#0E1013', display: 'standalone', start_url: '/SmartHomeDashboard/', scope: '/SmartHomeDashboard/', icons: [64/192/512 + maskable из генератора] } })`.
- [ ] **Step 3:** `deploy.yml`: on push в `main` + `workflow_dispatch`; `actions/checkout`, `actions/setup-node` (node 24, cache npm), `npm ci`, `npm test`, `npm run build`, `actions/configure-pages`, `actions/upload-page-artifact` (`dist`), `actions/deploy-pages`; `permissions: pages: write, id-token: write`.
- [ ] **Step 4:** `README.md` (укр.): что это; что нужно (Chrome/Edge, Android Chrome, iPhone — Bluefy); «закрийте BrightEMS»; сайт лише читає; как запустить локально (`npm i`, `npm run dev`); ссылка на сайт.
- [ ] **Step 5: Проверка:** `npm test` PASS; `npm run build` → в `dist` есть `manifest.webmanifest` и `sw.js`; `npm run preview` → Chrome на `http://localhost:4173/SmartHomeDashboard/` предлагает «Встановити застосунок».
- [ ] **Step 6: Согласование с пользователем:** показать итог (что сделано, скриншоты экранов, вывод тестов). Попросить: создать пустой публичный репозиторий `CrossWander/SmartHomeDashboard` и в Settings → Pages выбрать «GitHub Actions». Только после явного «да» — `git add -A`, `git commit -m "feat: SmartHomeDashboard v1 — FOSSiBOT F2400 read-only dashboard"` (без строки Co-Authored-By), `git branch -M main`, `git remote add origin https://github.com/CrossWander/SmartHomeDashboard.git`, `git push -u origin main`.
- [ ] **Step 7: Живая проверка пользователем** с F2400: компьютер (Chrome/Edge), Android-планшет (Chrome), iPhone (Bluefy) — подключение, «вистачить до», детальный режим, история пишется, переподключение после выключения/включения станции. Найденные расхождения в регистрах — отдельными задачами.
