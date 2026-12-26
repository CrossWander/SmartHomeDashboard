// Scenario notifications sent on to Telegram, by the user's own bot, straight from the browser: no server of ours. A form
// POST with no headers of its own is a request the browser sends without asking first (Telegram answers the asking with
// 501), and Telegram's answer allows any site to read it. Works while the site is open, as the notifications themselves.
import { ref, watch } from 'vue'
import { tr } from '../../i18n/tr'

/** token: from @BotFather; chat: whom the bot writes to, found by findChat; name: that chat, for the page. */
export type TelegramSetup = { token: string; chat: string; name: string }

const KEY = 'smd-telegram' // in the backup with the rest of smd-*, not in the settings link: the token is the bot's key
const NONE: TelegramSetup = { token: '', chat: '', name: '' }

function read(): TelegramSetup {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null')
    if (v && typeof v.token === 'string' && typeof v.chat === 'string' && typeof v.name === 'string') return v
  } catch {
    // broken: as if not set up
  }
  return NONE
}
export const telegram = ref<TelegramSetup>(read())
watch(telegram, (v) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(v))
  } catch {
    // Storage off or full: it lasts this visit.
  }
})
// Set up in another window of the site: only one of them sends (see scenarios.ts), and it may be the other one.
globalThis.addEventListener?.('storage', (e) => {
  if (e.key === KEY) telegram.value = read()
})

// The token goes into the address: only what a token looks like ("123456:AA…").
const TOKEN = /^\d+:[\w-]+$/
const api = (token: string, method: string) => `https://api.telegram.org/bot${token}/${method}`

type Answer = { ok: boolean; result?: unknown; error_code?: number; description?: string }
const why = (a: Answer | null, status: number) =>
  status === 401
    ? tr`Токен не підходить — скопіюйте його з @BotFather ще раз.`
    : status === 403
      ? tr`Бот заблокований у чаті — розблокуйте його в Telegram.`
      : `Telegram: ${a?.description ?? tr`помилка ${status}`}`

async function call(url: string, init?: RequestInit): Promise<{ result: unknown } | { error: string }> {
  let r: Response
  try {
    r = await fetch(url, init)
  } catch {
    return { error: tr`Немає зв’язку з Telegram — перевірте інтернет.` }
  }
  const a = (await r.json().catch(() => null)) as Answer | null
  return a?.ok ? { result: a.result } : { error: why(a, r.status) }
}

/** Sends text to the chat set up; null when sent, otherwise why not (the scenarios send regardless and ignore it). */
export async function sendTelegram(text: string, tg: TelegramSetup = telegram.value): Promise<string | null> {
  if (!tg.chat || !TOKEN.test(tg.token)) return tr`Telegram ще не налаштовано — знайдіть чат вище.`
  const r = await call(api(tg.token, 'sendMessage'), { method: 'POST', body: new URLSearchParams({ chat_id: tg.chat, text }) })
  return 'error' in r ? r.error : null
}

type Chat = { id: number; title?: string; first_name?: string; last_name?: string; username?: string }
type Update = Partial<Record<'message' | 'edited_message' | 'channel_post', { chat: Chat; text?: string }>>

/** A one-time code for findChat: six digits, so flooding the bot with guesses within its last 100 updates is hopeless. */
export const chatCode = () => String(100_000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900_000))

/**
 * The chat that sent the bot the code the site shows (as «/123456», so a bot in a group with privacy on gets it too).
 * Not just the last chat to write: anyone can write to a bot, and the notifications would go to them.
 */
export async function findChat(token: string, code: string): Promise<{ chat: string; name: string } | { error: string }> {
  if (!TOKEN.test(token)) return { error: tr`Це не схоже на токен — він виглядає як 123456789:AAH…, його дає @BotFather.` }
  const r = await call(api(token, 'getUpdates'))
  if ('error' in r) return r
  const chat = (r.result as Update[])
    .map((u) => u.message ?? u.edited_message ?? u.channel_post)
    .filter((m) => !!m?.chat && typeof m.text === 'string' && m.text.includes(code))
    .at(-1)?.chat
  if (!chat) return { error: tr`Не бачу коду /${code} у повідомленнях боту — надішліть його в Telegram і натисніть ще раз.` }
  const name = chat.title ?? ([chat.first_name, chat.last_name].filter(Boolean).join(' ') || (chat.username ?? String(chat.id)))
  return { chat: String(chat.id), name }
}
