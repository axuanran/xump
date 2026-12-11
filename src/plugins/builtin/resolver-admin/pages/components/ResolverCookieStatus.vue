<template>
  <div class="item vertical">
    <div class="left">
      <div class="title">解析器登录 Cookie</div>
      <div class="description">{{ description }}</div>
      <div v-if="status && status.updatedAt" class="description">
        上次同步：{{ formatTime(status.updatedAt) }}
      </div>
      <div v-if="status && status.checkedAt" class="description">
        上次检查：{{ formatTime(status.checkedAt) }}
      </div>
    </div>
    <div class="resolver-actions">
      <button :disabled="syncing" @click="sync">
        {{ syncing ? '同步中…' : '立即同步登录 Cookie' }}
      </button>
      <button :disabled="loading" @click="refresh">刷新状态</button>
    </div>
  </div>
</template>

<script>
import { mapActions } from 'vuex';
import { getResolverCookieStatus } from '@/api/audioResolver';
import { syncCurrentCookieToResolver } from '@/utils/auth';

export default {
  name: 'ResolverCookieStatus',
  data() {
    return {
      status: null,
      loading: false,
      syncing: false,
      error: '',
    };
  },
  computed: {
    description() {
      if (this.error) return `无法读取 Cookie 状态：${this.error}`;
      if (!this.status) {
        return this.loading ? '正在读取 Cookie 状态…' : '尚未读取 Cookie 状态';
      }
      if (!this.status.hasCookie) {
        return '解析器还没有登录 Cookie，VIP 歌曲会以试听片段播放。';
      }
      const vip = Number(this.status.vipType) > 0 ? 'VIP' : '非会员';
      if (this.status.valid) {
        return `有效 · ${vip}${
          this.status.nickname ? ` · ${this.status.nickname}` : ''
        }`;
      }
      return `已失效${
        this.status.error ? `（${this.status.error}）` : ''
      }，VIP 歌曲会以试听片段播放。`;
    },
  },
  mounted() {
    this.refresh();
  },
  methods: {
    ...mapActions(['showToast']),
    formatTime(timestamp) {
      const value = Number(timestamp);
      if (!Number.isFinite(value) || value <= 0) return '';
      return new Date(value).toLocaleString();
    },
    async refresh() {
      this.loading = true;
      this.error = '';
      try {
        this.status = await getResolverCookieStatus();
      } catch (error) {
        this.status = null;
        this.error = error?.message || String(error);
      } finally {
        this.loading = false;
      }
    },
    async sync() {
      this.syncing = true;
      try {
        const synced = await syncCurrentCookieToResolver({
          timeoutMs: 15000,
        });
        this.showToast(
          synced
            ? '已同步当前登录 Cookie 到解析器'
            : '当前未登录或解析器未启用，未同步 Cookie'
        );
        await this.refresh();
      } catch (error) {
        this.showToast(`同步登录 Cookie 失败：${error?.message || error}`);
      } finally {
        this.syncing = false;
      }
    },
  },
};
</script>
