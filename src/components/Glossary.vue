<script setup lang="ts">
import { tr } from '../i18n/tr'
</script>

<!-- No props. -->
<template>
  <details class="glossary">
    <summary>{{ tr`Що означають ці слова?` }}</summary>
    <dl>
      <dt>{{ tr`Поріг розряду` }}</dt><dd>{{ tr`рівень заряду, на якому станція сама вимикає розетки, щоб зберегти батарею.` }}</dd>
      <dt>{{ tr`Межа заряду` }}</dt><dd>{{ tr`рівень, вище якого станція не заряджає батарею.` }}</dd>
      <dt>kWh</dt><dd>{{ tr`скільки енергії в батареї; 1 kWh — це приблизно 10 год роботи ноутбука.` }}</dd>
      <dt>W</dt><dd>{{ tr`скільки беруть прилади саме зараз; що більше W, то швидше сідає батарея.` }}</dd>
      <dt>{{ tr`Лише перегляд` }}</dt><dd>{{ tr`сайт тільки читає дані станції й нічого їй не надсилає.` }}</dd>
    </dl>
  </details>
</template>

<style scoped>
.glossary { padding: 18px 22px; border-radius: 16px; background: var(--surface); border: 1px solid var(--line); font-size: 15px; }
summary { cursor: pointer; font-weight: 600; min-height: 28px; }
dl { margin: 12px 0 0; display: grid; grid-template-columns: minmax(140px, auto) 1fr; gap: 8px 16px; color: var(--text-2); line-height: 1.5; }
dt { color: var(--text); font-weight: 600; }
dd { margin: 0; }
@media (max-width: 600px) { dl { grid-template-columns: minmax(120px, auto) 1fr; } }
</style>
