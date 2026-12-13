<script setup lang="ts">
// No props: «Хмара» — the Google account the site keeps its settings and history in (cloud.ts). Not shown at all when the
// site was built without the Firebase keys.
import { computed } from 'vue'
import { cloud, signIn, signOut } from '../devices/core/cloud/cloud'
import { clock } from '../devices/core/runway'

const { state, email, error, synced } = cloud
const when = computed(() => (synced.value ? clock(new Date(synced.value)) : ''))
</script>

<template>
  <section v-if="state !== 'off'" class="card stack" aria-labelledby="cloud-h">
    <h2 id="cloud-h">Хмара</h2>
    <template v-if="state === 'out'">
      <p v-if="error" class="note warn" role="status">{{ error }}</p>
      <p class="muted">
        Увійдіть через Google — налаштування, історія й підсумки за місяці збережуться у вашому акаунті: браузер їх не зітре, а
        на іншому пристрої вони з’являться після входу.
      </p>
      <div class="buttons">
        <button type="button" @click="signIn">Увійти через Google</button>
      </div>
    </template>
    <template v-else>
      <p v-if="state === 'syncing'" class="muted">Синхронізую…</p>
      <p v-else-if="state === 'error'" class="note warn" role="status">{{ error }}</p>
      <p v-else class="muted">Зберігається в акаунті {{ email }}. Остання синхронізація о {{ when }}.</p>
      <div class="buttons">
        <button type="button" class="ghost" @click="signOut">Вийти</button>
      </div>
      <p class="note">Дані на цьому пристрої лишаться.</p>
    </template>
  </section>
</template>

<style scoped>
p { margin: 0; }
.warn { color: var(--warn); }
.buttons { display: flex; flex-wrap: wrap; gap: 10px; }
</style>
