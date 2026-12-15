// Runs after `npm run dist`: updates the ChurchPresenter that is installed on this PC with the
// installer that was just built, so there is nothing to download or click through.
// - closes ChurchPresenter if it is open (and opens it again afterwards)
// - copies the database to %APPDATA%\ChurchPresenter\churchpresenter.before-update.db first
// - runs the installer silently; it reuses the folder and install mode of the existing install,
//   and songs, services and settings in %APPDATA%\ChurchPresenter are not touched
// Skip it with:  set CP_SKIP_INSTALL=1  (or run `npm run dist:only`)
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const EXE = 'ChurchPresenter.exe'

/** The installer for this version, or else the newest "Setup" installer in the folder. */
export function pickInstaller(distDir, productName, version, list = readdirSync, stat = statSync) {
  const exact = `${productName} Setup ${version}.exe`
  const files = list(distDir).filter((n) => /setup.*\.exe$/i.test(n) && !n.endsWith('.blockmap'))
  if (files.includes(exact)) return join(distDir, exact)
  const newest = files
    .map((n) => ({ n, t: stat(join(distDir, n)).mtimeMs }))
    .sort((a, b) => b.t - a.t)[0]
  return newest ? join(distDir, newest.n) : null
}

/** Arguments for a silent update; --force-run opens the app again when the install is done. */
export function installerArgs(reopen) {
  return ['/S', '--updated', ...(reopen ? ['--force-run'] : [])]
}

function isRunning() {
  const r = spawnSync('tasklist', ['/FI', `IMAGENAME eq ${EXE}`, '/NH'], { encoding: 'utf8' })
  return (r.stdout ?? '').toLowerCase().includes(EXE.toLowerCase())
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

function closeApp() {
  // ask nicely first, so the database is closed properly; force it after 10 seconds
  spawnSync('taskkill', ['/IM', EXE], { stdio: 'ignore' })
  for (let i = 0; i < 20 && isRunning(); i++) sleep(500)
  if (isRunning()) {
    spawnSync('taskkill', ['/IM', EXE, '/F', '/T'], { stdio: 'ignore' })
    sleep(1500)
  }
}

function backupDatabase() {
  const dir = join(process.env.APPDATA ?? '', 'ChurchPresenter')
  const db = join(dir, 'churchpresenter.db')
  if (!process.env.APPDATA || !existsSync(db)) return
  try {
    copyFileSync(db, join(dir, 'churchpresenter.before-update.db'))
    for (const ext of ['-wal', '-shm']) {
      if (existsSync(db + ext)) copyFileSync(db + ext, join(dir, `churchpresenter.before-update.db${ext}`))
    }
    console.log(`[update] database copied to ${join(dir, 'churchpresenter.before-update.db')}`)
  } catch (e) {
    console.log(`[update] could not copy the database (${e.message}); carrying on`)
  }
}

function main() {
  if (process.platform !== 'win32') { console.log('[update] not Windows: installer built, nothing installed'); return 0 }
  if (process.env.CP_SKIP_INSTALL === '1') { console.log('[update] CP_SKIP_INSTALL=1: installer built, nothing installed'); return 0 }

  const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const distDir = join(root, 'dist')
  const installer = existsSync(distDir) ? pickInstaller(distDir, pkg.productName ?? pkg.name, pkg.version) : null
  if (!installer) { console.error('[update] no installer found in dist'); return 1 }

  const wasOpen = isRunning()
  if (wasOpen) { console.log('[update] closing ChurchPresenter'); closeApp() }
  backupDatabase()

  console.log(`[update] installing ${installer}`)
  const r = spawnSync(installer, installerArgs(wasOpen), { stdio: 'inherit', windowsHide: false })
  if (r.error || r.status !== 0) {
    console.error(`[update] the installer did not finish (${r.error?.message ?? `exit code ${r.status}`}).`)
    console.error('[update] You can still run it yourself from the dist folder.')
    return 1
  }
  console.log(`[update] ChurchPresenter ${pkg.version} is installed${wasOpen ? ' and opening again' : ''}`)
  return 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main())
