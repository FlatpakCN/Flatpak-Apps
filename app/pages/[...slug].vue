<script setup>
import { createError, useRequestEvent } from '#imports';

if (import.meta.server) {
  const event = useRequestEvent();
  if (event) event.node.res.statusCode = 404;
}
throw createError({
  statusCode: 404,
  statusMessage: '页面不存在',
  message: '页面不存在',
  fatal: true,
});
</script>

<template>
  <div />
</template>
