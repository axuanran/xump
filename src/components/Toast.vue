<template>
  <transition name="fade">
    <div
      v-show="retryCount || toast.show || trackRetry"
      class="toast"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div v-if="retryCount" class="network-retry">
        <span>网络连接失败，请检查网络</span>
        <button type="button" @click="answerRetry(true)">
          {{ retryCount > 1 ? `全部重试 (${retryCount})` : '重试' }}
        </button>
        <button type="button" aria-label="取消重试" @click="answerRetry(false)"
          >×</button
        >
      </div>
      <template v-else-if="toast.show">{{ toast.text }}</template>
      <div v-else-if="trackRetry" class="network-retry">
        <span>{{ trackRetry.message }}</span>
        <button type="button" @click="trackRetry.retry()">刷新歌曲</button>
        <button type="button" aria-label="关闭提示" @click="trackRetry = null"
          >×</button
        >
      </div>
    </div>
  </transition>
</template>

<script>
import { mapState } from 'vuex';
import { trackRetry } from '@/utils/trackRetry';
import { answerRetry, retryCount } from '@/utils/networkRetry';

export default {
  name: 'Toast',
  setup() {
    return { answerRetry, retryCount, trackRetry };
  },
  computed: {
    ...mapState(['toast']),
  },
  watch: {
    $route() {
      answerRetry(false);
    },
  },
  beforeUnmount() {
    answerRetry(false);
  },
};
</script>

<style lang="scss" scoped>
.network-retry {
  display: flex;
  align-items: center;
  gap: 8px;
  button {
    flex: none;
    min-height: 40px;
    min-width: 36px;
    color: inherit;
    font-weight: 600;
    cursor: pointer;
    &:first-of-type {
      color: var(--color-primary);
    }
  }
}
.toast {
  width: max-content;
  position: fixed;
  bottom: calc(64px + env(safe-area-inset-bottom));
  left: 50%;
  transform: translate(-50%, -50%);
  font-size: 14px;
  color: var(--color-text);
  background: rgba(255, 255, 255, 0.88);
  box-shadow: 0 6px 12px -4px rgba(0, 0, 0, 0.08);
  border: 1px solid rgba(0, 0, 0, 0.06);
  backdrop-filter: blur(12px);
  border-radius: 8px;
  box-sizing: border-box;
  padding: 6px 12px;
  max-width: min(420px, calc(100vw - 32px));
  text-align: center;
  overflow-wrap: anywhere;
  z-index: 1010;
}

[data-theme='dark'] {
  .toast {
    background: rgba(46, 46, 46, 0.68);
    backdrop-filter: blur(16px) contrast(120%);
    border: 1px solid rgba(255, 255, 255, 0.08);
  }
}

@media (max-width: 768px) {
  .toast {
    bottom: calc(144px + env(safe-area-inset-bottom));
  }
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s;
}
.fade-enter, .fade-leave-to /* .fade-leave-active below version 2.1.8 */ {
  opacity: 0;
}
</style>
