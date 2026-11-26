const diagnose = require('../../utils/diagnose')

Page({
  data: {
    loading: true,
    env: {},
    steps: [],
    advice: '',
    endpoint: '',
  },

  onLoad() {
    this.runCheck()
  },

  async runCheck() {
    this.setData({ loading: true })
    const result = await diagnose.run()
    this.setData({
      loading: false,
      env: result.env,
      steps: result.steps,
      advice: result.advice,
      endpoint: result.endpoint,
    })
  },

  onRetry() {
    this.runCheck()
  },

  onCopy() {
    const { env, steps, advice, endpoint } = this.data
    const lines = [
      '家宴菜谱 · 连接自检',
      'endpoint: ' + endpoint,
      'appId: ' + env.appId + ' (' + env.envVersion + ')',
      'sdk: ' + env.sdk + ' / ' + env.platform,
    ]
    steps.forEach((s) => {
      lines.push(s.name + ': ' + (s.status || 'FAIL') + ' ' + s.ms + 'ms ' + s.detail)
    })
    lines.push('结论: ' + advice)
    wx.setClipboardData({ data: lines.join('\n') })
  },
})
