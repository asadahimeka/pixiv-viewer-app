<template>
  <van-button
    v-if="target"
    v-longpress="followPrivately"
    size="small"
    :plain="!isFollowed"
    :color="isFollowed ? 'linear-gradient(60deg, #96deda 0%, #50c9c3 100%)' : '#4E4F97'"
    :loading="reading || changing"
    :aria-pressed="isFollowed"
    @pointerdown.native="privatePress = false"
    @click="onClick"
  >
    {{ isFollowed ? $t('user.followed') : $t('user.follow') }}
  </van-button>
</template>

<script>
import { localApi } from '@/api'
import {
  addFollow,
  existsSessionId,
  FOLLOW_STATUS_CACHE_TTL,
  followStatusCacheKey,
  isUserFollowed,
  removeFollow,
} from '@/api/user'
import { Dialog } from '@/lib/vant-apis'
import { getCache, setCache } from '@/utils/storage/siteCache'

export default {
  name: 'FollowButton',
  props: {
    userId: {
      type: [Number, String],
      required: true,
    },
    followed: {
      type: Boolean,
      default: false,
    },
  },
  data() {
    return {
      status: null,
      reading: false,
      changing: false,
      privatePress: false,
    }
  },
  computed: {
    target() {
      const account = this.$store.state.user?.id
      const useAppApi = localApi.APP_CONFIG.useLocalAppApi
      if (!account || !this.userId || this.userId == account) return null
      if (!useAppApi && !existsSessionId()) return null
      return { userId: this.userId, useAppApi }
    },
    isFollowed() {
      return this.status ?? this.followed
    },
  },
  watch: {
    target: {
      immediate: true,
      handler() {
        this.status = null
        this.reading = false
        this.changing = false
        this.refreshStatus()
      },
    },
    followed(value) {
      // Bookmarking a work can also follow its author.
      if (!this.changing) this.status = value
    },
  },
  activated() {
    this.refreshStatus()
  },
  methods: {
    async readStatus({ userId, useAppApi }) {
      try {
        const key = followStatusCacheKey(userId)
        const cached = await getCache(key)
        if (typeof cached === 'boolean') return cached
        const value = await (useAppApi ? localApi.userFollowStatus(userId) : isUserFollowed(userId))
        if (typeof value === 'boolean') await setCache(key, value, FOLLOW_STATUS_CACHE_TTL)
        return typeof value === 'boolean' ? value : null
      } catch (error) {
        return null
      }
    },
    async refreshStatus() {
      const target = this.target
      if (!target || this.reading || this.changing) return
      const statusBeforeRead = this.status
      this.reading = true
      const status = await this.readStatus(target)
      if (target !== this.target) return
      this.reading = false
      if (this.status !== statusBeforeRead) return
      this.status = status
      if (status !== null) this.$emit('change', status)
    },
    onClick(event) {
      if (this.privatePress && event.detail) return
      this.toggleFollow()
    },
    async followPrivately() {
      this.privatePress = true
      if (this.reading || this.changing || this.status !== false) return
      const target = this.target
      if (!this.$store.state.appSetting.isLongpressPrivateFollow) {
        try {
          await Dialog.confirm({
            message: this.$t('U7uqf6LXov5GP4PvkrnFk'),
            lockScroll: false,
            closeOnPopstate: true,
            cancelButtonText: this.$t('common.cancel'),
            confirmButtonText: this.$t('common.confirm'),
          })
        } catch (error) {
          return
        }
      }
      if (target === this.target && this.status === false) this.toggleFollow('private')
    },
    async toggleFollow(restrict) {
      const target = this.target
      if (!target || this.reading || this.changing) return
      if (this.status === null) {
        await this.refreshStatus()
        if (target === this.target && this.status === null) this.$toast(this.$t('user.follow_fail'))
        return
      }

      const { userId, useAppApi } = target
      const follow = !this.status
      const visibility = restrict || (this.$store.state.appSetting.isDefFollowPrivate ? 'private' : 'public')
      this.changing = true
      try {
        let success
        if (useAppApi) {
          success = await (follow ? localApi.userFollowAdd(userId, visibility) : localApi.userFollowDelete(userId))
        } else {
          const res = await (follow ? addFollow(userId, visibility) : removeFollow(userId))
          success = !res.error && !res.data?.error
          if (!success) {
            // 接口报错可能只是「已关注/未关注」的重复操作，绕过缓存查询真实状态再判定
            const current = await isUserFollowed(userId)
            success = current === follow
          }
        }

        if (target !== this.target) return
        if (!success) {
          this.$toast(this.$t(follow ? 'user.follow_fail' : 'user.unfollow_fail'))
          return
        }

        this.status = follow
        this.$emit('change', follow)
        if (follow && visibility === 'private') this.$toast(this.$t('QcXruM7VMaBz-9zcw5wtD'))
        await setCache(`member_is_followed_${userId}`, follow)
        await setCache(followStatusCacheKey(userId), follow, FOLLOW_STATUS_CACHE_TTL)
        const key = `memberInfo_${userId}`
        const member = await getCache(key)
        if (member) await setCache(key, { ...member, is_followed: follow }, 60 * 60 * 6)
      } finally {
        if (target === this.target) this.changing = false
      }
    },
  },
}
</script>
