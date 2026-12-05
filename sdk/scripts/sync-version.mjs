// 把根 package.json 的版本号同步到三个 SDK，并写出一份版本映射。
//
//   node sdk/scripts/sync-version.mjs          发版前同步
//   node sdk/scripts/sync-version.mjs --check  CI 里检查有没有漂移（不改文件，有漂移就退出 1）
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..', '..')
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
const checkOnly = process.argv.includes('--check')

const touched = []
const drifted = []

function replace(file, pattern, value) {
  if (!existsSync(file)) {
    // 发版模式下允许缺文件；--check 时缺文件本身就是漂移，否则删掉文件也能"检查通过"。
    if (checkOnly) drifted.push(`${file}：文件不存在`)
    console.log(`跳过（不存在）${file}`)
    return
  }
  const before = readFileSync(file, 'utf8')
  const after = before.replace(pattern, value)
  if (after === before) {
    // 已经等于目标值；正则会话没命中也走这里，所以要单独区分
    if (before.match(pattern)) {
      console.log(`一致 ${file}`)
      return
    }
    drifted.push(`${file}：找不到要替换的内容`)
    return
  }
  if (checkOnly) {
    drifted.push(`${file}：需要更新为 ${value.trim()}`)
    console.log(`漂移 ${file}`)
    return
  }
  writeFileSync(file, after)
  touched.push(file)
  console.log(`更新 ${file}`)
}

const sdk = (...parts) => join(root, 'sdk', ...parts)

// Node：package.json + 版本常量
replace(sdk('node', 'package.json'), /"version": "[^"]+"/, `"version": "${version}"`)
replace(sdk('node', 'src', 'version.ts'), /APP_VERSION = '[^']+'/, `APP_VERSION = '${version}'`)
replace(sdk('node', 'src', 'version.ts'), /SDK_VERSION = '[^']+'/, `SDK_VERSION = '${version}'`)

// Python：pyproject + browserpilot/install.py 里的两个常量
replace(sdk('python', 'pyproject.toml'), /^version = "[^"]+"/m, `version = "${version}"`)
replace(sdk('python', 'browserpilot', 'install.py'), /^APP_VERSION = '[^']+'/m, `APP_VERSION = '${version}'`)
replace(sdk('python', 'browserpilot', 'install.py'), /^SDK_VERSION = '[^']+'/m, `SDK_VERSION = '${version}'`)

// Go：version.go 里是大写的 APPVersion / SDKVersion
replace(sdk('go', 'version.go'), /APPVersion = "[^"]+"/, `APPVersion = "${version}"`)
replace(sdk('go', 'version.go'), /SDKVersion = "[^"]+"/, `SDKVersion = "${version}"`)

// spec/tools.json 的 appVersion 同步跟进
replace(sdk('spec', 'tools.json'), /"appVersion": "[^"]+"/, `"appVersion": "${version}"`)

// spec/versions.json 同样纳入 --check 漂移校验
const versionsPath = sdk('spec', 'versions.json')
const expectedVersions = JSON.stringify({ sdk: version, app: version, note: 'SDK 与 App 同号；连上别人实例时不猜版本' }, null, 2) + '\n'
if (checkOnly) {
  const actualVersions = existsSync(versionsPath) ? readFileSync(versionsPath, 'utf8') : ''
  if (actualVersions !== expectedVersions) {
    drifted.push(`${versionsPath}：需要同步到 v${version}`)
    console.log(`漂移 ${versionsPath}`)
  }
  if (drifted.length) {
    console.error(`\n版本不一致（根 package.json 是 ${version}）：`)
    for (const line of drifted) console.error(`  ${line}`)
    process.exit(1)
  }
  console.log(`\n三个 SDK 与 versions.json 都是 v${version}`)
  process.exit(0)
}

mkdirSync(sdk('spec'), { recursive: true })
writeFileSync(versionsPath, expectedVersions)
console.log(touched.length ? `\n改了 ${touched.length} 个文件，全部对齐到 v${version}` : `\n无需改动，已经是 v${version}`)
