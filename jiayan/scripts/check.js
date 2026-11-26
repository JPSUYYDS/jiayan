// 小程序工程静态校验：页面完整性 / JSON / JS 语法 / WXML 绑定 / 模块导出一致性
// 用法：node scripts/check.js
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const root = path.join(__dirname, '..')
process.chdir(root)

let problems = 0
const fail = (msg) => {
  problems++
  console.log('  ❌ ' + msg)
}
const pass = (msg) => console.log('  ✅ ' + msg)

// ---------- 1. 页面与 JSON ----------
console.log('\n[1] 页面结构与 JSON')
const app = JSON.parse(fs.readFileSync('app.json', 'utf8'))
for (const p of app.pages) {
  for (const ext of ['.js', '.wxml', '.json']) {
    if (!fs.existsSync(p + ext)) fail('缺文件 ' + p + ext)
  }
}
pass(`${app.pages.length} 个页面文件齐全`)

for (const t of app.tabBar.list) {
  if (!app.pages.includes(t.pagePath)) fail('tabBar 页面未注册：' + t.pagePath)
}
pass('tabBar 页面均已注册')

let jsonCount = 0
function walkJson(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (['node_modules', 'miniprogram_npm', '.workbuddy'].includes(e.name)) continue
      walkJson(f)
    } else if (e.name.endsWith('.json')) {
      jsonCount++
      try {
        JSON.parse(fs.readFileSync(f, 'utf8'))
      } catch (err) {
        fail('JSON 解析失败 ' + f + ' — ' + err.message)
      }
    }
  }
}
walkJson('.')
pass(`${jsonCount} 个 JSON 全部合法`)

// ---------- 2. JS 语法 ----------
console.log('\n[2] JS 语法')
const jsFiles = ['app.js']
function walkJs(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (['node_modules', 'miniprogram_npm'].includes(e.name)) continue
      walkJs(f)
    } else if (e.name.endsWith('.js')) jsFiles.push(f)
  }
}
walkJs('pages')
walkJs('utils')

for (const f of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' })
  } catch (err) {
    fail('语法错误 ' + f)
  }
}
pass(`${jsFiles.length} 个 JS 文件语法通过`)

// ---------- 3. WXML 表达式与事件绑定 ----------
console.log('\n[3] WXML 绑定')
for (const p of app.pages) {
  const wxml = fs.readFileSync(p + '.wxml', 'utf8')
  const js = fs.readFileSync(p + '.js', 'utf8')

  for (const tok of ['=>', '?.', '??']) {
    if (wxml.includes(tok)) fail(`WXML 不支持 ${tok}（${p}.wxml）`)
  }

  const handlers = new Set()
  for (const m of wxml.matchAll(/\b(?:bind|catch):?([a-z]+)="([A-Za-z0-9_]+)"/g)) handlers.add(m[2])
  for (const h of handlers) {
    const re = new RegExp('(^|[\\s,{])' + h + '\\s*[(:]', 'm')
    if (!re.test(js)) fail(`事件 ${h} 在 ${p}.js 中未定义`)
  }
}
pass('事件绑定与表达式均合法')

// ---------- 4. 模块导出一致性 ----------
console.log('\n[4] 模块导出')
function exportsOf(file) {
  const src = fs.readFileSync(file, 'utf8')
  const m = src.match(/module\.exports\s*=\s*\{([^}]*)\}/)
  if (!m) return []
  return m[1]
    .split(',')
    .map((s) => s.trim().split(':')[0].trim())
    .filter(Boolean)
}

const mods = {
  data: exportsOf('utils/data.js'),
  cart: exportsOf('utils/cart.js'),
  api: exportsOf('utils/api.js'),
}
for (const [name, list] of Object.entries(mods)) {
  pass(`${name}.js 导出 ${list.length} 项`)
}

// 只匹配「模块变量.成员」，排除 this.data.xxx 与 xxx.data.yyy
// 注意：模块自身文件内部的同名局部变量（如 data.js 里的 {data,error}）不算调用
function scanUsage(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name)
    if (e.isDirectory()) {
      scanUsage(f)
      continue
    }
    if (!f.endsWith('.js')) continue
    const src = fs.readFileSync(f, 'utf8')
    for (const [name, list] of Object.entries(mods)) {
      const owner = path.join('utils', name + '.js')
      if (path.normalize(f) === path.normalize(owner)) continue
      const re = new RegExp('(?<![.\\w$])' + name + '\\.([A-Za-z0-9_]+)', 'g')
      for (const m of src.matchAll(re)) {
        if (!list.includes(m[1])) fail(`${f} 调用了不存在的 ${name}.${m[1]}`)
      }
    }
  }
}
scanUsage('pages')
scanUsage('utils')
pass('页面调用的模块成员全部有对应导出')

// ---------- 5. 遗留引用 ----------
console.log('\n[5] 遗留引用')
const allJs = jsFiles.map((f) => [f, fs.readFileSync(f, 'utf8')])
for (const [f, src] of allJs) {
  if (/workbuddy-cloud-sdk|utils\/cloud|publicConfig/.test(src)) {
    fail(f + ' 仍引用旧云服务 SDK')
  }
}
pass('无旧云服务残留引用')

console.log('\n' + (problems === 0 ? '✅ 全部通过' : `❌ ${problems} 处问题`))
process.exit(problems === 0 ? 0 : 1)
