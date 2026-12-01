// Hexo 的 deepMerge 会忽略空数组，所以 _config.anzhiyu.yml 里的 `QR_code: []`
// 清不掉主题默认的两张打赏码图；而 `null` 会让 console.pug 的 each 抛错。
// 只能在生成前直接改掉运行时配置。
hexo.extend.filter.register('before_generate', () => {
  const theme = hexo.theme.config
  if (theme.reward) theme.reward.QR_code = []
}, 1)
