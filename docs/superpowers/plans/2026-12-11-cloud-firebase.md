# Хмара (Firebase), этап 1 — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** вход через Google и данные сайта в Firestore: настройки и накопленное по классам ключей, дни истории всех станций; на новом устройстве после входа всё появляется, браузер больше не единственное хранилище.

**Architecture:** чистая логика синхронизации (`cloud/sync.ts`, `cloud/days.ts`) решает, что брать и что слать; оркестратор `cloud/cloud.ts` держит состояние для карточки и говорит с облаком через интерфейс `CloudBackend`; единственная реализация — `cloud/firebase.ts`, грузится динамическим импортом только у вошедшего устройства. Станция по-прежнему пишет историю в IndexedDB и дополнительно отдаёт минуту оркестратору, который копит их и отправляет пачкой раз в 5 мин.

**Tech Stack:** Vue 3 · TypeScript · Vitest · Firebase JS SDK (modular: `firebase/app`, `firebase/auth`, `firebase/firestore`).

**Spec:** `docs/superpowers/specs/2026-12-11-cloud-firebase-design.md`

## Global Constraints

- Корень: `C:\Users\CrossWander\Desktop\Github\SmartHomeDashboard`. Проверки: `npx vitest run`, `npx vue-tsc -b` (потом `rm -f tsconfig.tsbuildinfo`), `npm run build`.
- **Станцию только читать.** После сборки: ровно 1 `writeValue` и 0 `POWER-DEMO` в собранном коде сайта. Если чанк Firebase сам содержит строку `writeValue`, проверка считает по всем чанкам, кроме него, — записать это в CLAUDE.md.
- Новая зависимость — только `firebase`. Импортирует `firebase/*` только `src/devices/core/cloud/firebase.ts`, и только динамическим `import()`.
- Ключей Firebase в репозитории нет: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` — в `.env.local` (git-ignored) и в секретах GitHub Actions.
- Интерфейс на украинском, код и комментарии — на английском, комментарий объясняет «почему».
- Классы ключей — дословно из таблицы спеки; ключ не из списков — «только устройство».
- Коммит — только после «комить» пользователя, по коммиту на задачу; сообщение в файл scratchpad, `git commit -F`, без `Co-Authored-By`. Вид карточки — сначала скриншот, коммит после «ок».

## Review Focus

1. **Новый телефон с пустыми настройками входит в аккаунт** — настройки в облаке не затираются: при первом контакте побеждает облако. → тесты в Task 1 и Task 3.
2. **Устройство без подключённой станции** (телефон, настенный экран) не шлёт накопленное (`smd-days:*`, износ, ёмкость, собственный расход, факт по дням), посчитанное по неполным данным. → тесты в Task 1 и Task 3.
3. **Модуль при загрузке нормализует значение**, и каждое открытие «находит» изменение — перезагрузка не больше раза за сессию. → тест в Task 3.
4. **Нет интернета или Firebase недоступен при открытии** — сайт работает как раньше, карточка объясняет, повтор через 5 мин, перезагрузки нет. → тест в Task 3.
5. **Вкладку закрыли до отправки пачки** (или запись в облако не удалась) — эти минуты уходят при следующем открытии через обмен днями, а не теряются. → тест в Task 3.
6. **Старые точки истории без `grid`** — Firestore отвергает `undefined`, если не включить `ignoreUndefinedProperties`. → Task 4 + живая проверка в Task 7 (день до 2026-12-09).
7. **Форк без ключей** — чанк Firebase не запрашивается, карточки нет. → тесты в Task 4 и Task 6.

---

### Task 1: Классы ключей и решения «взять / послать»

**Files:**
- Create: `src/devices/core/cloud/sync.ts`, `src/devices/core/cloud/sync.test.ts`

**Interfaces:**
- Produces:
  - `type KeyClass = 'house' | 'record'`; `keyClass(key: string): KeyClass | null`
  - `fnv(s: string): string` — FNV-1a 32 bit, 8 hex-символов
  - `type Sent = Record<string, { h: string; at: number }>`; `type CloudKeys = Record<string, { v: string; at: number }>`
  - `planPull(local: Record<string, string>, sent: Sent, cloud: CloudKeys): { apply: Record<string, string>; sent: Sent }`
  - `planPush(local: Record<string, string>, sent: Sent, recording: boolean, nowMs: number): { write: { key: string; v: string; at: number }[]; sent: Sent }`

- [ ] **Step 1: Write the failing tests** (`sync.test.ts`)

```ts
test('classes by the spec; anything else stays on the device', () => {
  expect(['smd-queue', 'smd-stations', 'smd-return'].map(keyClass)).toEqual(['house', 'house', 'house'])
  expect(['smd-days:POWER-0084', 'smd-battery-wear:POWER-0084', 'smd-own-no-sockets-fossibot', 'smd-fact-days'].map(keyClass)).toEqual(['record', 'record', 'record', 'record'])
  expect(['smd-telegram', 'smd-cloud-sent', 'smd-share-link:POWER-0084', 'smd-battery-wear', 'smd-schedule', 'other'].map(keyClass)).toEqual([null, null, null, null, null, null])
})
test('first contact: the cloud wins, so a fresh device does not overwrite it', () => {
  const r = planPull({ 'smd-queue': '3.1' }, {}, { 'smd-queue': { v: '1.2', at: 5 } })
  expect(r.apply).toEqual({ 'smd-queue': '1.2' })
  expect(r.sent['smd-queue']).toEqual({ h: fnv('1.2'), at: 5 })
})
test('a house key edited here and not sent yet beats a newer cloud one; untouched here, the newer cloud one comes in', () => {
  const sent = { 'smd-queue': { h: fnv('1.2'), at: 5 } }
  expect(planPull({ 'smd-queue': '3.1' }, sent, { 'smd-queue': { v: '2.2', at: 9 } }).apply).toEqual({})
  expect(planPull({ 'smd-queue': '1.2' }, sent, { 'smd-queue': { v: '2.2', at: 9 } }).apply).toEqual({ 'smd-queue': '2.2' })
})
test('accumulated keys: a newer cloud version wins even over a local change; an older one changes nothing', () => {
  const sent = { 'smd-days:A': { h: fnv('x'), at: 5 } }
  expect(planPull({ 'smd-days:A': 'y' }, sent, { 'smd-days:A': { v: 'z', at: 9 } }).apply).toEqual({ 'smd-days:A': 'z' })
  expect(planPull({ 'smd-days:A': 'y' }, sent, { 'smd-days:A': { v: 'z', at: 5 } }).apply).toEqual({})
})
test('cloud keys of no class are never taken', () => {
  expect(planPull({}, {}, { 'smd-telegram': { v: 't', at: 9 } }).apply).toEqual({})
})
test('push: what changed here since it was sent; accumulated only while a station is connected', () => {
  const sent = { 'smd-queue': { h: fnv('1.2'), at: 5 }, 'smd-days:A': { h: fnv('x'), at: 5 } }
  const local = { 'smd-queue': '3.1', 'smd-days:A': 'y', 'smd-tariff': '4,32', 'smd-telegram': 't' }
  expect(planPush(local, sent, false, 100).write.map((w) => w.key)).toEqual(['smd-queue', 'smd-tariff'])
  const r = planPush(local, sent, true, 100)
  expect(r.write).toContainEqual({ key: 'smd-days:A', v: 'y', at: 100 })
  expect(r.sent['smd-queue']).toEqual({ h: fnv('3.1'), at: 100 })
  expect(planPush({ 'smd-queue': '1.2' }, sent, true, 100).write).toEqual([])
})
```

- [ ] **Step 2:** `npx vitest run src/devices/core/cloud/sync.test.ts` → FAIL: модуля нет.
- [ ] **Step 3: Implement `sync.ts`.** `keyClass`: два списка из спеки — точные имена и префиксы (`smd-days:`, `smd-battery-wear:`, `smd-battery-capacity:`, `smd-own-sockets-`, `smd-own-no-sockets-`). `planPull` по ключам облака: нет класса → мимо; нет `sent[k]` → облако; `cloud.at <= sent.at` → ничего; `house` и локальное отличается от `sent.h` → ничего; иначе облако. Каждое взятое значение → `sent[k] = { h: fnv(v), at: cloud.at }`.
- [ ] **Step 4:** тот же запуск → PASS.
- [ ] **Step 5: Commit** (после «комить»): `src/devices/core/cloud/sync.ts`, `sync.test.ts`.

---

### Task 2: Дни истории — обмен недостающими минутами

**Files:**
- Create: `src/devices/core/cloud/days.ts`, `src/devices/core/cloud/days.test.ts`

**Interfaces:**
- Consumes: `Point`, `mergePoints` из `history.ts`.
- Produces:
  - `type CloudDay = { key: string; points: Point[] }` — `key` = `history:<станция>:<YYYY-MM-DD>`
  - `dayKeyParts(key: string): { station: string; day: string } | null`
  - `diffDay(local: Point[], cloud: Point[]): { toLocal: Point[]; toCloud: Point[] }` — минуты (по `t`), которых нет на другой стороне
  - `exchangeDays(local: Record<string, Point[]>, cloud: CloudDay[], save: (key: string, points: Point[]) => Promise<void>, send: (key: string, points: Point[]) => Promise<void>): Promise<boolean>` — `true`, если в браузер пришло новое

- [ ] **Step 1: Write the failing tests**

```ts
const p = (m: number) => ({ t: m * 60_000, soc: 50, inW: 0, outW: 10, grid: false })
test('the key tells the station and the day', () => {
  expect(dayKeyParts('history:POWER-0084:2026-12-11')).toEqual({ station: 'POWER-0084', day: '2026-12-11' })
  expect(dayKeyParts('raw:POWER-0084:2026-12-11')).toBeNull()
})
test('minutes missing on either side', () => {
  expect(diffDay([p(1), p(2)], [p(2), p(3)])).toEqual({ toLocal: [p(3)], toCloud: [p(1)] })
})
test('exchange: a day only here goes up whole, a day only there comes down, a shared day swaps the gaps', async () => {
  const saved: Record<string, Point[]> = {}, sent: Record<string, Point[]> = {}
  const changed = await exchangeDays(
    { 'history:A:2026-12-10': [p(1)], 'history:A:2026-12-11': [p(5), p(6)] },
    [{ key: 'history:A:2026-12-11', points: [p(6), p(7)] }, { key: 'history:A:2026-12-09', points: [p(0)] }],
    async (k, ps) => void (saved[k] = ps), async (k, ps) => void (sent[k] = ps))
  expect(sent).toEqual({ 'history:A:2026-12-10': [p(1)], 'history:A:2026-12-11': [p(5)] })
  expect(saved).toEqual({ 'history:A:2026-12-11': [p(7)], 'history:A:2026-12-09': [p(0)] })
  expect(changed).toBe(true)
  expect(await exchangeDays({ 'history:A:2026-12-11': [p(5)] }, [{ key: 'history:A:2026-12-11', points: [p(5)] }], async () => {}, async () => {})).toBe(false)
})
```

- [ ] **Step 2:** `npx vitest run src/devices/core/cloud/days.test.ts` → FAIL.
- [ ] **Step 3: Implement `days.ts`** (`dayKeyParts` — по последнему `:`; пустые стороны не вызывают `save`/`send`).
- [ ] **Step 4:** тот же запуск → PASS.
- [ ] **Step 5: Commit** (после «комить»).

---

### Task 3: Оркестратор синхронизации

**Files:**
- Create: `src/devices/core/cloud/cloud.ts`, `src/devices/core/cloud/cloud.test.ts`

**Interfaces:**
- Consumes: Task 1 (`planPull`, `planPush`, `keyClass`, `Sent`, `CloudKeys`), Task 2 (`exchangeDays`, `CloudDay`), `dumpDays`, `saveHistory` из `history.ts`.
- Produces:
  - `interface CloudApi { readKeys(): Promise<CloudKeys>; writeKey(key: string, v: string, at: number): Promise<void>; readDays(fromDay: string): Promise<CloudDay[]>; addPoints(key: string, points: Point[]): Promise<void> }`
  - `type CloudUser = { uid: string; email: string }`
  - `interface CloudBackend { ready(): Promise<CloudUser | null>; signIn(): Promise<CloudUser>; signOut(): Promise<void>; api(uid: string): CloudApi }`
  - `cloud = { state: Ref<'off' | 'out' | 'syncing' | 'on' | 'error'>, email: Ref<string>, synced: Ref<number | null>, error: Ref<string> }`
  - `startCloud(load: (() => Promise<CloudBackend>) | null, deps: { recording: () => boolean; reload: () => void }): Promise<void>`
  - `signIn(): Promise<void>`, `signOut(): Promise<void>`, `pushPoint(station: string, p: Point): void` — только кладёт минуту в очередь в памяти

Поведение (значения дословно): флаг устройства `smd-cloud-on` = `'1'` после входа; учёт `smd-cloud-sent` (JSON `Sent`); перезагрузка не чаще раза за сессию — `sessionStorage['smd-cloud-reloaded']`; дни из облака — от 7 дней назад (`YYYY-MM-DD` по местному времени); раз в 5 мин и на `pagehide` — отправка: изменившиеся ключи и очередь минут, один `addPoints` на каждый день очереди; не ушедшая пачка возвращается в очередь; при неудавшейся синхронизации при открытии тот же 5-минутный таймер повторяет её целиком. Тексты ошибок: без сети (`navigator.onLine === false`) — «Немає інтернету — синхронізую, коли з’явиться.»; иначе — «Не вдалося синхронізуватися з хмарою — спробую знову за 5 хв.»

- [ ] **Step 1: Write the failing tests** — фейковый `CloudBackend` в памяти, `vi.stubGlobal` для `localStorage` / `sessionStorage` / `navigator`, `vi.useFakeTimers()`, `vi.mock('../history')` для `dumpDays`/`saveHistory`. Тесты и их проверки:
  - `no keys for Firebase: nothing is loaded, the card is off` — `startCloud(null, …)` → `state` `'off'`.
  - `never signed in here: the Firebase code is not even loaded` — без `smd-cloud-on` загрузчик не вызван, `state` `'out'`.
  - `signing in on a fresh device takes the cloud settings and reloads once a session` — облако `{ 'smd-queue': { v: '1.2', at: 5 } }`, локально `'3.1'` → после `signIn()` `localStorage['smd-queue'] === '1.2'`, `reload` вызван 1 раз; повторный `startCloud` в той же сессии с тем же расхождением → `reload` по-прежнему 1.
  - `a device with no station connected keeps accumulated keys to itself` — `smd-days:A` изменён, `recording: () => false` → через 5 мин `writeKey` не вызван для него; с `true` → вызван.
  - `missing minutes go both ways at start` — локальный день `[10:00, 10:01]`, в облаке `[10:01, 10:02]` → `addPoints(key, [10:00])`, `saveHistory` получил `10:02`, `reload` вызван.
  - `offline at start: the site goes on, the card says why, it tries again in 5 min` — `readKeys` отклоняет при `onLine false` → `state` `'error'`, текст про интернет, `reload` не вызван; через 5 мин успех → `'on'`.
  - `signing out forgets the sync here, keeps the data` — после `signOut()` нет `smd-cloud-on` и `smd-cloud-sent`, `smd-queue` на месте, `state` `'out'`.
  - `recorded minutes go up in one batch every 5 min` — при `'on'` три `pushPoint('A', …)` подряд → `addPoints` не вызван; через 5 мин → один вызов `addPoints('history:A:<день>', [три точки])`; на `pagehide` очередь уходит сразу; при `'out'` — ничего не копится.
  - `a batch that failed goes again with the next one` — `addPoints` отклоняет → точки остаются в очереди и уходят на следующем 5-минутном тике вместе с новыми.
  - `someone else's account: told the cloud is the owner's only, and signed out` — `readKeys` отклоняет `new Denied()` → `signOut` бэкенда вызван, нет `smd-cloud-on`, `state` `'out'`, `error` = «Хмара цього сайту — лише для власника.», `reload` не вызван (решение пользователя 2026-12-13).

  `Denied` — класс ошибки из `cloud.ts`; адаптер Firebase бросает его на код `permission-denied`, так оркестратор не знает про SDK.
- [ ] **Step 2:** `npx vitest run src/devices/core/cloud/cloud.test.ts` → FAIL.
- [ ] **Step 3: Implement `cloud.ts`.**
- [ ] **Step 4:** тот же запуск → PASS, затем `npx vitest run` → всё зелёное.
- [ ] **Step 5: Commit** (после «комить»).

---

### Task 4: Firebase — ключи, зависимость, адаптер

**Files:**
- Create: `src/devices/core/cloud/config.ts`, `config.test.ts`, `src/devices/core/cloud/firebase.ts`, `.env.example`
- Modify: `package.json` (+`firebase`), `.gitignore` (+`*.local`), `.github/workflows/deploy.yml` (env шага `npm run build` из `secrets.FIREBASE_*`)

**Interfaces:**
- Consumes: `CloudBackend`, `CloudApi`, `CloudUser` (Task 3).
- Produces:
  - `firebaseConfig(env?: Record<string, string | undefined>): { apiKey: string; authDomain: string; projectId: string; appId: string } | null` — по умолчанию `import.meta.env`; нет хоть одной из четырёх → `null`
  - `loadFirebase: (() => Promise<CloudBackend>) | null` — `null` без ключей, иначе `() => import('./firebase').then((m) => m.firebaseBackend(cfg))`
  - `firebaseBackend(cfg): CloudBackend` в `firebase.ts`

- [ ] **Step 1: Write the failing test** (`config.test.ts`): без `VITE_FIREBASE_APP_ID` → `null`; со всеми четырьмя → объект с этими значениями.
- [ ] **Step 2:** `npx vitest run src/devices/core/cloud/config.test.ts` → FAIL.
- [ ] **Step 3: Implement** `config.ts`; `npm i firebase` (записать версию в CLAUDE.md); `firebase.ts`:
  - `initializeApp(cfg)`; `getAuth(app)`; `initializeFirestore(app, { ignoreUndefinedProperties: true })`.
  - `ready()` → `await auth.authStateReady()`, затем пользователь или `null`; `signIn()` → `signInWithPopup(auth, new GoogleAuthProvider())` (не redirect: при `authDomain` на firebaseapp.com браузеры с закрытым сторонним хранилищем ломают redirect).
  - `api(uid)`: ключи — `users/{uid}/keys/{key}` = `{ v, at }`; дни — `getDocs(query(collection(db, 'users', uid, 'days'), where('day', '>=', from)))`; `addPoints` — `setDoc(ref, { station, day, points: arrayUnion(...points) }, { merge: true })`.
  - `.env.example` — четыре имени без значений; `.gitignore` — `*.local`; `deploy.yml` — `env: VITE_FIREBASE_API_KEY: ${{ secrets.FIREBASE_API_KEY }}` и ещё три.
- [ ] **Step 4:** тест → PASS; `npx vue-tsc -b` чисто; `npm run build` → отдельный чанк `firebase-*.js`; проверка только-чтения (Global Constraints).
- [ ] **Step 5: Commit** (после «комить»).

---

### Task 5: Подключить — запись станции, старт сайта, резервная копия

**Files:**
- Modify: `src/devices/core/station.ts` (`record`), `src/main.ts`, `src/devices/core/backup.ts`
- Test: `src/devices/core/station.test.ts`, `src/devices/core/backup.test.ts`

**Interfaces:**
- Consumes: `startCloud`, `pushPoint` (Task 3), `loadFirebase` (Task 4), `useStations` (`stations.ts`).

- [ ] **Step 1: Write the failing tests:**
  - `station.test.ts`: `vi.mock('./cloud/cloud')`; станция с `persist` записала минуту → `pushPoint('POWER-0084', точка)`; с `persist: false` (демо) — не вызван.
  - `backup.test.ts`: `makeBackup` при `smd-cloud-sent` и `smd-cloud-on` в localStorage → их нет в `local`; `parseBackup` файла с ними → `null` (как с чужими ключами).
- [ ] **Step 2:** оба файла → FAIL.
- [ ] **Step 3: Implement:** в `record()` после `saveHistory` при `persist && key` → `pushPoint(key, p)`; `own()` в `backup.ts` исключает `smd-cloud-`; в `main.ts` после `mount` — `void startCloud(loadFirebase, { recording: () => useStations().list.value.some((s) => s.state.value === 'connected'), reload: () => location.reload() })`.
- [ ] **Step 4:** `npx vitest run` → всё зелёное.
- [ ] **Step 5: Commit** (после «комить»).

---

### Task 6: Карточка «Хмара» в «Налаштування» сайта

**Files:**
- Create: `src/components/CloudCard.vue`
- Modify: `src/components/SiteSettingsView.vue` (карточка перед «Резервна копія»)
- Test: `src/components/components.test.ts`

**Interfaces:**
- Consumes: `cloud`, `signIn`, `signOut` (Task 3); `clock` (`runway.ts`).

Тексты дословно:
- `'off'` — карточки нет.
- `'out'` — `<h2>Хмара</h2>`; если `cloud.error` не пуст (чужой аккаунт) — он строкой `.warn` над текстом; «Увійдіть через Google — налаштування, історія й підсумки за місяці збережуться у вашому акаунті: браузер їх не зітре, а на іншому пристрої вони з’являться після входу.»; кнопка «Увійти через Google».
- `'syncing'` — «Синхронізую…».
- `'on'` — «Зберігається в акаунті {email}. Остання синхронізація о {HH:MM}.»; кнопка «Вийти»; под ней «Дані на цьому пристрої лишаться.»
- `'error'` — текст `cloud.error` классом `.warn`, кнопка «Вийти».

- [ ] **Step 1: Write the failing test** `CloudCard: off renders nothing; out, on and error say what to do` — по состоянию в `cloud` сверить тексты выше через `text(await render(CloudCard, {}))`; `SiteSettingsView` содержит «Хмара» раньше «Резервна копія».
- [ ] **Step 2:** → FAIL.
- [ ] **Step 3: Implement** (стили — существующие `card stack`, `.warn`, кнопки как в `TelegramCard`).
- [ ] **Step 4:** `npx vitest run` → зелёное; `npx vue-tsc -b`; сборка + проверка только-чтения.
- [ ] **Step 5:** скриншот трёх состояний (headless Chrome, один профиль `scratchpad\chrome-prof`, свободно на C: ≥ 5 ГБ) → пользователю; коммит после «ок».

---

### Task 7: Проект Firebase и живая проверка (вместе с пользователем)

**Files:**
- Modify: `CLAUDE.md` (раздел про хмару: классы, данные, правило, ключи, версия SDK; «Открытые хвосты» — секреты GitHub при публикации, ограничение ключа доменом github.io)

- [ ] **Step 1: Проект (делает пользователь, я веду по шагам):** console.firebase.google.com → новый проект с нейтральным именем, Analytics выкл.; тариф Spark; сверить лимиты Firestore на firebase.google.com/pricing.
- [ ] **Step 2:** Authentication → Sign-in method → Google вкл. Firestore → Create → `europe-central2` (Варшава) → production mode. Project settings → Web app → четыре значения в `.env.local`. Перезапустить dev-сервер (он у пользователя).
- [ ] **Step 3:** сначала правило без uid владельца (каждый — только свой раздел: `allow read, write: if request.auth != null && request.auth.uid == uid;`) → войти на сайте → Authentication → Users → uid → дописать его в правило (иначе первый вход выкинул бы и владельца как «чужого»):

```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    match /users/{uid}/{doc=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid && uid == '<UID владельца>';
    }
  }
}
```

- [ ] **Step 4: Живые проверки** (Expected в скобках):
  - компьютер вошёл (в консоли `users/{uid}/keys/*` и `days/*` за неделю, включая дни до 2026-12-09 со старыми точками);
  - станция подключена (`days/history:<станция>:<сегодня>` прибавляет ~5 точек раз в 5 мин; в Usage консоли — сотни записей в день, не тысячи);
  - второй профиль браузера на `localhost:5199` вошёл (настройки и история те же, одна перезагрузка);
  - Rules Playground с чужим uid (отказ).
- [ ] **Step 5:** Google Cloud Console → Credentials → ключ браузера → HTTP referrers `http://localhost:5199/*`; `https://<логин>.github.io/*` — при публикации (хвост).
- [ ] **Step 6:** CLAUDE.md; коммит после «комить».
