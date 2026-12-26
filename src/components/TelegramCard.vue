<script setup lang="ts">
// No props: the scenarios' notifications sent on to Telegram by the user's own bot. Set up in two steps — the bot's token,
// then the chat that sent it this card's one-time code — and kept only once both are known.
import { ref } from 'vue'
import { chatCode, findChat, sendTelegram, telegram } from '../devices/core/telegram'
import { tr } from '../i18n/tr'

const token = ref('')
const said = ref('')
const busy = ref(false)
const code = chatCode()

async function find() {
  busy.value = true
  const asked = token.value.trim() // the field may change while Telegram answers: save the token that was checked
  const r = await findChat(asked, code)
  busy.value = false
  if ('error' in r) said.value = r.error
  else {
    telegram.value = { token: asked, ...r }
    token.value = ''
    said.value = tr`Чат знайдено — надішліть пробне, щоб перевірити.`
  }
}
async function test() {
  busy.value = true
  const why = await sendTelegram(tr`Пробне сповіщення — так у Telegram приходитимуть сповіщення сценаріїв`)
  busy.value = false
  said.value = why ?? tr`Надіслано — перевірте Telegram.`
}
function off() {
  telegram.value = { token: '', chat: '', name: '' }
  said.value = ''
}
</script>

<template>
  <section class="card stack" aria-labelledby="tg-h">
    <h3 id="tg-h">Telegram</h3>
    <p class="muted">
      {{ tr`Ті самі сповіщення — ще й у Telegram, від вашого бота. Сайт надсилає їх сам, поки відкритий. Через Telegram підуть назва
      станції, заряд і час відключень.` }}
    </p>
    <ol v-if="!telegram.chat" class="steps">
      <li>
        <label for="tg-token">{{ tr`У Telegram відкрийте @BotFather, надішліть /newbot і вставте сюди токен, який він дасть:` }}</label>
        <input id="tg-token" v-model="token" class="token" type="text" autocomplete="off" spellcheck="false" placeholder="123456789:AAH…" />
      </li>
      <li>
        {{ tr`Надішліть своєму боту повідомлення` }} <b class="code">/{{ code }}</b> {{ tr`(у групі — теж), потім` }}
        <button type="button" :disabled="busy || !token.trim()" @click="find">{{ tr`Знайти чат` }}</button>
      </li>
    </ol>
    <template v-else>
      <p>{{ tr`Надсилає в чат «${telegram.name}».` }}</p>
      <div class="buttons">
        <button type="button" :disabled="busy" @click="test">{{ tr`Надіслати пробне в Telegram` }}</button>
        <button type="button" class="ghost" @click="off">{{ tr`Вимкнути Telegram` }}</button>
      </div>
    </template>
    <p v-if="said" class="note" role="status">{{ said }}</p>
  </section>
</template>

<style scoped>
h3 { margin: 0; font-size: 17px; }
p { margin: 0; }
.steps { margin: 0; padding-left: 22px; display: flex; flex-direction: column; gap: 14px; font-size: 14px; color: var(--text-2); line-height: 1.45; }
.steps input, .steps button { display: block; margin-top: 8px; }
.token { width: 100%; max-width: 420px; min-height: 48px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font: 500 15px ui-monospace, monospace; }
.buttons { display: flex; flex-wrap: wrap; gap: 10px; }
.code { font: 700 16px ui-monospace, monospace; color: var(--text); user-select: all; }
</style>
