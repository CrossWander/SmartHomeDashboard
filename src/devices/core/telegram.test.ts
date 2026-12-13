import { afterEach, expect, test, vi } from 'vitest'
import { findChat, sendTelegram } from './telegram'

const TOKEN = '123456:AAbb-CC_dd'
const answer = (body: object, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }))
afterEach(() => vi.unstubAllGlobals())

test('sent as a plain form POST to the bot: no headers of its own, so the browser asks nothing first', async () => {
  const fetch = answer({ ok: true, result: {} })
  vi.stubGlobal('fetch', fetch)
  expect(await sendTelegram('Кухня\nЗникло світло', { token: TOKEN, chat: '42', name: 'Павло' })).toBeNull()
  const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
  expect(url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`)
  expect(init.method).toBe('POST')
  expect(init.headers).toBeUndefined()
  expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({ chat_id: '42', text: 'Кухня\nЗникло світло' })
})

test('not set up, or a token that is not one: nothing is sent, and it says so (not «Надіслано»)', async () => {
  const fetch = answer({ ok: true })
  vi.stubGlobal('fetch', fetch)
  expect(await sendTelegram('x', { token: TOKEN, chat: '', name: '' })).toMatch(/^Telegram ще не налаштовано/)
  expect(await sendTelegram('x', { token: 'not-a-token', chat: '42', name: 'Я' })).toMatch(/^Telegram ще не налаштовано/)
  expect(fetch).not.toHaveBeenCalled()
})

test('why it was not sent, in words', async () => {
  const tg = { token: TOKEN, chat: '42', name: '' }
  vi.stubGlobal('fetch', answer({ ok: false, error_code: 401, description: 'Unauthorized' }, 401))
  expect(await sendTelegram('x', tg)).toMatch(/^Токен не підходить/)
  vi.stubGlobal('fetch', answer({ ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }, 403))
  expect(await sendTelegram('x', tg)).toMatch(/^Бот заблокований/)
  vi.stubGlobal('fetch', answer({ ok: false, error_code: 400, description: 'Bad Request: chat not found' }, 400))
  expect(await sendTelegram('x', tg)).toBe('Telegram: Bad Request: chat not found')
  vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
  expect(await sendTelegram('x', tg)).toMatch(/^Немає зв’язку з Telegram/)
})

// Code scanning (CWE-287): the last chat to write to the bot could be a stranger's — only the one that sent the code counts.
test('the chat: the one that sent the code the site shows, by its name or the group’s; a stranger writing last is not taken', async () => {
  vi.stubGlobal(
    'fetch',
    answer({
      ok: true,
      result: [
        { update_id: 1, message: { chat: { id: 42, type: 'private', first_name: 'Павло', last_name: 'Д' }, text: '/482193' } },
        { update_id: 2, message: { chat: { id: 7, type: 'private', first_name: 'Хтось' }, text: 'привіт' } },
      ],
    }),
  )
  expect(await findChat(TOKEN, '482193')).toEqual({ chat: '42', name: 'Павло Д' })
  vi.stubGlobal('fetch', answer({ ok: true, result: [{ update_id: 3, message: { chat: { id: -100, type: 'group', title: 'Дім' }, text: '/482193@my_bot' } }] }))
  expect(await findChat(TOKEN, '482193')).toEqual({ chat: '-100', name: 'Дім' })
})

test('no code sent yet, a wrong token, or something that is not a token at all', async () => {
  vi.stubGlobal('fetch', answer({ ok: true, result: [] }))
  expect(await findChat(TOKEN, '482193')).toEqual({ error: expect.stringMatching(/^Не бачу коду \/482193/) })
  vi.stubGlobal('fetch', answer({ ok: true, result: [{ update_id: 1, message: { chat: { id: 7, type: 'private', first_name: 'Хтось' }, text: 'привіт' } }] }))
  expect(await findChat(TOKEN, '482193')).toEqual({ error: expect.stringMatching(/^Не бачу коду/) })
  vi.stubGlobal('fetch', answer({ ok: false, error_code: 401, description: 'Unauthorized' }, 401))
  expect(await findChat(TOKEN, '482193')).toEqual({ error: expect.stringMatching(/^Токен не підходить/) })
  const fetch = answer({ ok: true, result: [] })
  vi.stubGlobal('fetch', fetch)
  for (const bad of ['', 'hello', '123/../x:y', '123456:abc?x=1']) expect(await findChat(bad, '482193'), bad).toEqual({ error: expect.stringMatching(/^Це не схоже на токен/) })
  expect(fetch).not.toHaveBeenCalled() // it goes into the address: checked first
})

test('set up in another window of the site: taken over here, where the notifications may be sent from', async () => {
  vi.resetModules()
  const saved: Record<string, string> = {}
  let onStorage: ((e: { key: string | null }) => void) | undefined
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => (saved[k] = v) })
  vi.stubGlobal('addEventListener', (type: string, cb: typeof onStorage) => type === 'storage' && (onStorage = cb))
  const { telegram } = await import('./telegram')
  expect(telegram.value.chat).toBe('')
  saved['smd-telegram'] = JSON.stringify({ token: TOKEN, chat: '42', name: 'Павло' }) // written by the other window
  onStorage?.({ key: 'smd-telegram' })
  expect(telegram.value).toEqual({ token: TOKEN, chat: '42', name: 'Павло' })
})
