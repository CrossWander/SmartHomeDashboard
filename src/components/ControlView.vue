<script setup lang="ts">
import { tr } from '../i18n/tr'
</script>

<!-- No props. The "Керування" tab: this station is read-only on purpose, as the mockup marks it with a lock. -->
<template>
  <section class="card control" aria-labelledby="control-h">
    <h2 id="control-h">{{ tr`Керування — лише перегляд` }}</h2>
    <p>
      {{ tr`Сайт свідомо не надсилає станції жодних команд: у FOSSiBOT вони йдуть по Bluetooth без захисту, і хибна
      команда може «закирпичити» станцію.` }}
    </p>
    <p>{{ tr`Вмикати розетки й змінювати налаштування — у застосунку BrightEMS. Перед цим відключіть сайт кнопкою «Відключити станцію» в розділі «Налаштування»: станція тримає лише одне підключення.` }}</p>
    <p class="note">{{ tr`Керування з’явиться для пристроїв Home Assistant — інвертора, розеток, зарядки авто.` }}</p>
  </section>
</template>

<style scoped>
.control { display: flex; flex-direction: column; gap: 12px; max-width: 760px; }
p { margin: 0; font-size: 15px; color: var(--text-2); line-height: 1.55; }
p.note { font-size: 13px; color: var(--muted); }
</style>
