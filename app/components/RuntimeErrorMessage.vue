<script setup>
import { RUNTIME_CREDENTIALS_ERROR, RUNTIME_CREDENTIALS_LINK_TEXT } from '../services/errorText.js';
import { RUNTIME_CREDENTIALS_ROUTE } from '../services/runtimeAuth.js';

defineProps({ message: { type: String, required: true } });
defineEmits(['navigate']);

const [beforeLink, afterLink] = RUNTIME_CREDENTIALS_ERROR.split(RUNTIME_CREDENTIALS_LINK_TEXT);
</script>

<template>
  <template v-if="message === RUNTIME_CREDENTIALS_ERROR">
    {{ beforeLink }}<RouterLink
      :to="RUNTIME_CREDENTIALS_ROUTE"
      class="alert-link fp-focus"
      @click="$emit('navigate')"
    >{{ RUNTIME_CREDENTIALS_LINK_TEXT }}</RouterLink>{{ afterLink }}
  </template>
  <template v-else>{{ message }}</template>
</template>

<style scoped>
.alert-link {
  color: var(--bs-alert-link-color, var(--fp-accent));
  white-space: nowrap;
}
</style>
