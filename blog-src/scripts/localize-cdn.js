// additional-js.pug 里有一个硬编码的 CDN script 标签，绕过了主题的 CDN 配置。
// 渲染后把它换成自托管路径，避免访客为首字节等 6 秒。
const LOCAL = '/pluginsSrc/qrcodejs/qrcode.min.js'
const CDN_RE = /https:\/\/cdn\.cbd\.int\/qrcodejs@[\d.]+\/qrcode\.min\.js/g

hexo.extend.filter.register('after_render:html', str => {
  if (!CDN_RE.test(str)) return str
  CDN_RE.lastIndex = 0
  return str.replace(CDN_RE, `${hexo.config.root.replace(/\/$/, '')}${LOCAL}`)
})
