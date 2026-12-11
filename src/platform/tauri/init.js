import '@/lib/vant-style'
import 'swiper/css/swiper.css'
import '@/assets/style/base.styl'
import '@/assets/style/theme.styl'
import '@/assets/style/theme-bg.styl'
import '@/assets/style/sakuria.styl'
import '@/assets/style/md.styl'
import '@/assets/style/ios26.styl'
import '@/assets/style/vta.css'
import '@vant/touch-emulator'
import './polyfill'
import '@/lib/init-theme'

import { listen } from '@tauri-apps/api/event'
import { onOpenUrl } from '@tauri-apps/plugin-deep-link'

import Vue from 'vue'
import VueAwesomeSwiper from 'vue-awesome-swiper'
import { Dialog, Notify, Toast } from '@/lib/vant-apis'
import { vOnLongPress } from '@vueuse/components'

import setupVant from '@/lib/vant'
import SvgIcon from '@/icons'
import VueMasonry from '@/components/LegacyCssMasonry'
import ImageLayout from '@/components/ImageLayout.vue'
import TopBar from '@/components/TopBar.vue'
import Pximg from '@/components/DirectPximg.vue'
import App from '@/App.vue'
import router from '@/router'
import store from '@/store'
import { localApi } from '@/api'
import { i18n, initLocale } from '@/i18n'
import { getActionMap, setPximgIP } from '@/api/client/action'
import { LocalStorage } from '@/utils/storage'
import { loadCustomFont } from '@/utils/font'
import { initBookmarkCache } from '@/utils/storage/siteCache'
import { login } from '@/api/client/login'
import { checkDlEnvCompat, trackEvent } from '@/utils'
import { normalizeApiError } from '@/api/client/initError'

addTauriListener()
addErrorListener()
setupApp()

async function setupApp() {
  const isPersisted = await navigator.storage?.persisted?.().catch(() => false)
  if (!isPersisted) await navigator.storage?.persist?.().catch(() => {})
  await setPximgIP()
  await initSetting()
  await initLocale()
  await initLocalApi()

  setupVant()
  Vue.use(VueAwesomeSwiper)
  Vue.use(VueMasonry)
  Vue.use(SvgIcon)

  Vue.directive('longpress', vOnLongPress)

  Vue.component('WfCont', ImageLayout)
  Vue.component('TopBar', TopBar)
  Vue.component('Pximg', Pximg)

  Vue.config.productionTip = false

  new Vue({
    router,
    store,
    i18n,
    render: h => h(App),
  }).$mount('#app')

  // 低版本 WebView2 提醒：每次启动展示片刻自动消失，无永久关闭入口
  checkDlEnvCompat().then(env => {
    if (env.legacy) {
      Notify({
        message: i18n.t('tip.dl_legacy_notify'),
        color: '#fff',
        background: localStorage.PXV_ACT_COLOR || '#f1c25f',
        duration: 2500,
      })
    }
  })
}

async function initLocalApi() {
  const config = LocalStorage.get('PXV_CLIENT_CONFIG', {})
  localApi.APP_CONFIG = config
  if (!config.useLocalAppApi) return
  document.querySelector('#ldio-loading .ldio-content')?.insertAdjacentHTML('beforeend', `<p class="ldio-title" style="top:180px;font-size:14px">${i18n.t('hyCctySRvfcddmi6nVh9b')}</p>`)
  // 只把 getActionMap 包进try：它失败属于登录态问题，需保留 useLocalAppApi（不回退）
  // 并把原始原因挂到 localApi 上，由 http.js / handleErrMsg 展示给用户。
  // initBookmarkCache 与登录态无关，必须留在 try 外。
  try {
    localApi.actionMap = await getActionMap()
  } catch (err) {
    localApi.actionMap = {}
    localApi.initError = err
    console.log('local api init failed: ', err)
    trackEvent('local_api_init_fail', { msg: normalizeApiError(err, 300) })
  }
  await initBookmarkCache()
}

async function initSetting() {
  const { pageTransition, withBodyBg, pageFont } = store.state.appSetting
  if (pageFont) loadCustomFont(pageFont)
  if (pageTransition) document.documentElement.classList.add(pageTransition)
  if (withBodyBg) document.documentElement.classList.add('with-body-bg')
}

function addTauriListener() {
  onOpenUrl(async ([url]) => {
    console.log('deep link:', url)
    if (url.startsWith('pixiv://users')) {
      url = url.replace('pixiv:/', '')
    }
    if (url.startsWith('pixiv://illusts')) {
      url = url.replace('pixiv://illusts', '/artworks')
    }
    if (url.startsWith('pixiv://novels')) {
      url = url.replace('pixiv://novels', '/novel')
    }
    if (url.startsWith('/')) {
      router.push(url)
      return
    }

    const code = new URL(url).searchParams.get('code')
    if (!code) return

    try {
      await login(code, LocalStorage.get('PXV_LOGIN_CODEV'))
      window.umami?.track('OAuth Login Success')
      Toast.success(i18n.t('login.succ_tip'))
      setTimeout(() => {
        location.replace('/')
      }, 200)
    } catch (err) {
      alert(`Login Error: ${err?.message || JSON.stringify(err)}'`)
      Dialog.alert({ message: i18n.t('login.fail_tip') })
    }
  })

  // download_file_progress 不再在全局监听:所有下载统一走下载中心队列,
  // 由 @/platform/tauri/downloads.js 按 taskId 路由进度(旧的全局 Toast.clear 会
  // 每个进度事件清掉执行层自己的下载 toast,造成闪烁)
}

function addErrorListener() {
  Vue.config.errorHandler = function (err, vm, info) {
    const msg = `Error: ${err.toString()}\nInfo: ${info}\nDescription: ${vm.description}\nTag: ${vm.$vnode.tag}`
    if (msg.includes('Swiper')) return
    window.umami?.track('vue_error', { msg })
  }
  window.onerror = function (ev, source, lineno, colno, error) {
    const msg = `${ev} ${error}: ${source} ${lineno}:${colno}`
    if (msg.includes('ResizeObserver')) return
    window.umami?.track('global_error', { msg })
  }
  listen('error', event => {
    window.umami?.track('Got error in window', { windowLabel: event.windowLabel, payload: event.payload })
  })
}
