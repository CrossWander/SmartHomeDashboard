# Smart Home (SmartHomeDashboard)

[Українська](README.md) · **English**

A home dashboard in the browser. It shows the state of **FOSSiBOT F2400** power stations: it connects to them directly over Bluetooth and **only reads data**. There can be several stations, each with its own history.

> The interface is in Ukrainian only — there is no translation. It was built in Ukraine for life with scheduled power outages.

Site: **https://crosswander.github.io/SmartHomeDashboard/** — published from the `master` branch ([`deploy.yml`](.github/workflows/deploy.yml)).

## Requirements

- A computer with Bluetooth — Chrome or Edge.
- Android — Chrome.
- iPhone — the [Bluefy](https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055) browser (Safari has no Bluetooth).
- The site opens only over https or from `localhost`.

A station keeps only one Bluetooth connection: **close the BrightEMS app**, or turn on «Не тримати станцію» ("don't hold the station") in the station's settings — the site then connects once a minute and lets the station go between reads.

## Features

**Home overview**
- Whether the power is on, how long it has been out, and how long the charge will last. With several stations it counts the whole home: the power is on if at least one station sees the grid; "lasts until" is per station; solar, consumption and charge are summed.
- "Needs attention" («Потребує уваги») — what to check right now, with the station's name.
- Station cards under "Devices" («Пристрої»): a charge ring with input and output arcs; tapping a card opens the station. "Add station" («Додати станцію») opens the Bluetooth list right away.

**DTEK outage schedule** (Dnipro only, DnEM; the queue is set in settings or right in the card)
- "Power and charge by the hour" («Світло і заряд по годинах») on the overview: today and tomorrow hour by hour — when the schedule cuts the power and how much charge there will be (up to now — as the site recorded it, after that — a forecast for each station). The first sentence says whether the charge will last through the next outage, and if not, how many watts to keep the load under.
- "For each outage" («На кожне відключення»): how much charge is needed and how much there will be at the start of each one.
- "If you put the station on charge now" («Якщо поставити станцію на зарядку зараз»): how much it will gain before the outage at different charging powers.
- "Actual" («Фактично»): when the stations really saw power, compared with the schedule — today and day by day over the week, including outages outside the schedule.
- The "Power back per schedule at …" time on the station page fills itself in.
- The schedule comes from the open aggregator [UA-power-outages-monitor](https://github.com/chaichuk/UA-power-outages-monitor); when DTEK replaces the schedule with emergency outages, the card says so.

**Station page**
- "Charge lasts until HH:MM" and a "Power back per schedule at …" field: whether the station will make it, and how many watts to keep the load under.
- "Energy flows" — where energy comes from and where it goes. The view is chosen in settings: ring, strip, arcs or plain text.
- Recent power outages.
- "Details" at the top: when on — every reading with its register number (including grid voltage and frequency), charge and power charts for 15 min, 1 h, 6 h, 24 h and 7 days.

**Energy**
- How much the station gave and took today and over the week, how long the power was out.
- "By month" («По місяцях») — the same per month: each day's totals are kept for good, although the minute-by-minute history covers only 7 days.
- "Losses over the week" («Втрати за тиждень») — charging and discharging efficiency and how much of the grid energy reaches the appliances.
- "Charging cost" («Вартість зарядки») — what the grid energy cost at your tariff, with time-of-day zones (a night rate, for example).
- Battery: cycle counter and capacity as the station itself measures it.

**Also**
- Connects to known stations by itself when the site is open, and waits for a switched-off one to appear. In Chrome and other Chromium browsers this needs `chrome://flags/#enable-web-bluetooth-new-permissions-backend` turned on.
- Light or dark theme — a button at the top; follows the system at first, "As in system" can be restored in settings.
- 7-day history in the browser (recorded while the site is open) and CSV export.
- Google sign-in (icon top right): settings and history are kept in the account, and a station connected over Bluetooth to one device is visible live on the others where you are signed in. Works only for the site owner: the cloud is the owner's Firebase project; for your own, deploy a copy with your own keys (see "Running locally").
- Nine notification scenarios: the station reported an error, low charge, power gone (and whether it is scheduled), power back, station charged, the station won't last until the scheduled power return, power goes out per schedule in N min, sockets on but drawing nothing, no connection to the station — per station, while the site is open.
- The same notifications also go to Telegram from your own bot (token from `@BotFather`; it never goes into the backup or the cloud).
- Wall screen for an old phone or tablet: clock, power on / off, charge of each station, the screen stays on.
- Charge in the tab title ("91 % · −393 W · Розумний дім") and on the installed app's badge.
- "Diagnostics": raw registers and automatic register logging once a minute with CSV export.
- "Backup" («Резервна копія») in settings: all settings and the history of every station in one JSON file; restoring replaces everything.
- "Move to another device" («Перенести на інший пристрій»): a link and a QR code with the settings (scenarios, queue, tariff, station names, view) — no account and no history.
- Installs to the home screen as an app and opens without internet.

## Not there yet

The name "Smart Home" is aspirational: the dashboard was meant for the whole home, but for now it works only with power stations.

- **Home Assistant and other home devices.** The "Rooms" and "Control" sections and part of "Energy" only say what will appear there. A Home Assistant connection is not written and has not been tested; the site does not see or control an inverter, sockets or a boiler.
- **Other stations.** Tested only on the FOSSiBOT F2400. Other FOSSiBOT models have not been tested; stations from other makers (EcoFlow, Bluetti, etc.) are not supported — each has its own protocol. The code is split so that a new brand can be added as a folder next to [`src/devices/fossibot/`](src/devices/fossibot/), but there is none yet.

## Safety

The site sends the station only two read commands (status and settings) and changes nothing in it. The guard test [`readonly.guard.test.ts`](src/devices/fossibot/readonly.guard.test.ts) fails if anything able to write to the station appears in the code.

## Running locally

```bash
npm i
npm run dev
```

Site: `http://localhost:5173/SmartHomeDashboard/`.

Google sign-in works only with Firebase keys in `.env.local` (template — [`.env.example`](.env.example)); without them the site works without an account.

Demo without a station (`npm run dev` only): `/?demo` — one station, `/?demo=2` — two.

Tests: `npm test`. Check before building: `npx vue-tsc --noEmit && npx vitest run && npm run build`.
