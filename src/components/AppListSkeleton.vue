<script setup>
defineProps({
  count: { type: Number, default: 4 },
  kind: { type: String, default: 'apps' },
  selecting: { type: Boolean, default: false },
});

const kinds = {
  apps: { label: '已安装的应用', actions: 3, badges: 4 },
  runtimes: { label: '运行时', actions: 1, badges: 3 },
  remotes: { label: '远程仓库', actions: 2, badges: 3 },
};
</script>

<template>
  <div class="list-skeleton" :class="`list-skeleton--${kind}`" aria-busy="true">
    <div v-for="n in count" :key="n" class="card" aria-hidden="true">
      <div class="card-body list-skeleton__body d-flex align-items-center gap-3">
        <span v-if="selecting" class="app-skeleton list-skeleton__check"></span>
        <span v-if="kind !== 'remotes'" class="app-skeleton list-skeleton__icon"></span>
        <div class="list-skeleton__text">
          <div class="list-skeleton__name">
            <span v-if="kind === 'remotes'" class="app-skeleton list-skeleton__remote-icon"></span>
            <span class="app-skeleton list-skeleton__title-bar"></span>
          </div>
          <div class="list-skeleton__id">
            <span class="app-skeleton list-skeleton__id-bar"></span>
          </div>
          <div v-if="kind === 'apps'" class="list-skeleton__summary">
            <span class="app-skeleton list-skeleton__summary-bar"></span>
          </div>
          <div class="list-skeleton__meta mt-1">
            <span v-for="badge in kinds[kind].badges" :key="badge" class="app-skeleton list-skeleton__badge"></span>
          </div>
        </div>
        <div v-if="!selecting" class="list-skeleton__actions">
          <span v-for="action in kinds[kind].actions" :key="action" class="app-skeleton list-skeleton__action"></span>
        </div>
      </div>
    </div>
    <span class="visually-hidden" role="status">正在加载{{ kinds[kind].label }}</span>
  </div>
</template>

<style scoped>
.list-skeleton__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.list-skeleton__icon {
  flex: none;
  width: 3rem;
  height: 3rem;
  border-radius: 0.75rem;
}

.list-skeleton__check {
  flex: none;
  width: 1rem;
  height: 1rem;
  margin-inline-end: 0.25rem;
  border-radius: var(--fp-control-radius);
}

.list-skeleton__name,
.list-skeleton__id,
.list-skeleton__summary,
.list-skeleton__meta,
.list-skeleton__actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.list-skeleton__name {
  min-height: 1.5rem;
}

.list-skeleton__id {
  min-height: 1.125rem;
}

.list-skeleton__summary {
  min-height: calc(0.8125rem * 1.4);
  margin-top: 0.125rem;
}

.list-skeleton__meta {
  flex-wrap: wrap;
  min-height: 1.275rem;
}

.list-skeleton__title-bar {
  width: min(64%, 11rem);
  height: 0.875rem;
}

.list-skeleton__id-bar {
  width: min(85%, 16rem);
  height: 0.625rem;
}

.list-skeleton__summary-bar {
  width: min(75%, 19rem);
  height: 0.75rem;
}

.list-skeleton__badge {
  width: 2.125rem;
  height: 0.8125rem;
  border-radius: 50rem;
}

.list-skeleton__badge:first-child {
  width: 3.25rem;
}

.list-skeleton__actions {
  flex: none;
}

.list-skeleton__action {
  width: 4.25rem;
  height: 2.25rem;
  border-radius: var(--fp-control-radius);
}

.list-skeleton--remotes .list-skeleton__text {
  gap: 0.25rem;
}

.list-skeleton--remotes .list-skeleton__id {
  min-height: 1.3125rem;
}

.list-skeleton__remote-icon {
  flex: none;
  width: 1.25rem;
  height: 1.25rem;
  border-radius: var(--fp-control-radius);
}

@media (max-width: 767.98px) {
  .list-skeleton__body {
    flex-wrap: wrap;
  }

  .list-skeleton__text {
    flex-basis: 0%;
  }

  .list-skeleton__actions {
    width: 100%;
    justify-content: center;
  }
}
</style>
