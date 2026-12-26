<script setup lang="ts">
// No props: the Google account the site keeps its settings and history in (cloud.ts), in the header's right corner. Not
// shown when the site was built without the Firebase keys. The menu is a native popover: Esc and a click outside close it.
import { computed, ref } from 'vue'
import { cloud, signIn, signOut, warmUp } from '../devices/core/cloud/cloud'
import { clock } from '../devices/core/runway'
import { tr } from '../i18n/tr'

const { state, email, error, synced } = cloud
const when = computed(() => (synced.value ? clock(new Date(synced.value)) : ''))
const letter = computed(() => email.value.charAt(0).toUpperCase())
const TITLE = tr`Зберігати налаштування й історію в акаунті Google`
// A browser without popovers (iOS 16, old Firefox) ignores the attribute: there the button opens the menu itself.
const noPopover = typeof HTMLElement !== 'undefined' && !('showPopover' in HTMLElement.prototype)
const open = ref(false)
const toggle = () => noPopover && (open.value = !open.value)
const close = () => (open.value = false)
</script>

<template>
  <template v-if="state === 'out'">
    <button v-if="!error" type="button" class="ghost who round" :aria-label="tr`Увійти`" :title="TITLE" @pointerenter="warmUp" @pointerdown="warmUp" @focus="warmUp" @click="signIn"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg></button>
    <template v-else>
      <button type="button" class="ghost who round" :aria-label="tr`Увійти`" :title="TITLE" popovertarget="account-menu" @pointerenter="warmUp" @pointerdown="warmUp" @focus="warmUp" @click="toggle"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg><span class="dot error" /></button>
      <div id="account-menu" popover class="menu" :class="{ open }">
        <p class="warn" role="status">{{ error }}</p>
        <button type="button" popovertarget="account-menu" popovertargetaction="hide" @click="close(), signIn()">{{ tr`Увійти через Google` }}</button>
      </div>
    </template>
  </template>
  <template v-else-if="state !== 'off'">
    <button type="button" class="avatar who round" :aria-label="tr`Акаунт ${email}`" popovertarget="account-menu" @click="toggle">
      {{ letter }}<span class="dot" :class="state" />
    </button>
    <div id="account-menu" popover class="menu" :class="{ open }">
      <p class="email">{{ email }}</p>
      <p v-if="state === 'error'" class="warn" role="status">{{ error }}</p>
      <p v-else-if="state === 'syncing'" class="muted">{{ tr`Синхронізую…` }}</p>
      <p v-else class="muted">{{ tr`Синхронізовано о ${when}` }}</p>
      <button type="button" class="ghost" popovertarget="account-menu" popovertargetaction="hide" @click="close(), signOut()">{{ tr`Вийти` }}</button>
      <p class="note">{{ tr`Дані на цьому пристрої лишаться.` }}</p>
    </div>
  </template>
</template>

<style scoped>
.who { position: relative; anchor-name: --account; }
.round { display: grid; place-items: center; width: 44px; padding: 0; border-radius: 50%; }
.avatar { background: var(--raised); border: 1px solid var(--line-2); color: var(--text); font-size: 17px; }
.dot { position: absolute; right: -1px; bottom: -1px; width: 12px; height: 12px; border-radius: 50%; border: 2px solid var(--bg); background: var(--ok-fill); }
.dot.syncing { background: var(--muted); }
.dot.error { background: var(--warn-fill); }
/* Under the button where the browser can anchor it, else at the top right of the window. */
.menu { display: none; position: fixed; inset: 72px 16px auto auto; margin: 0; width: max-content; max-width: min(320px, calc(100vw - 32px)); padding: 16px; border-radius: 14px; background: var(--surface-solid); border: 1px solid var(--line); color: var(--text); box-shadow: 0 12px 32px rgb(0 0 0 / 45%); }
@supports (anchor-name: --a) {
  .menu { position-anchor: --account; inset: calc(anchor(bottom) + 8px) auto auto auto; right: anchor(right); }
}
/* Two rules: a browser that does not know :popover-open drops the whole rule it is in. */
.menu:popover-open { display: flex; flex-direction: column; gap: 10px; }
.menu.open { display: flex; flex-direction: column; gap: 10px; }
.menu p { margin: 0; }
.email { font-weight: 600; overflow-wrap: anywhere; }
.warn { color: var(--warn); }
</style>
