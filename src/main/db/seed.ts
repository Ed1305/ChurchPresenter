// First-run content: public-domain hymns (EN + FR), built-in themes, and the bundled
// public-domain Bibles (KJV, Darby French).
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import {
  SCRIPTURE_BACKGROUND, SCRIPTURE_CLEAN_THEME, SCRIPTURE_FOOTER_COLOR, SCRIPTURE_FOOTER_SIZE, SCRIPTURE_LINE_SPACING,
  SCRIPTURE_SHADOW_SIZE, SCRIPTURE_TEXT_SIZE, SCRIPTURE_TEXT_WEIGHT
} from '@shared/theme'
import type { SongInput } from '@shared/types'
import { safeLanPort } from '@shared/obs'
import type { BibleBundle, Repos } from './repos'

const SONGS: SongInput[] = [
  {
    title: 'Amazing Grace', alternateTitle: '', authors: ['John Newton'], copyright: 'Public domain', ccliNumber: '', comments: '', themeId: null,
    verseOrder: '',
    verses: [
      { type: 'V', number: 1, text: 'Amazing grace! How sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found;\nWas blind, but now I see.' },
      { type: 'V', number: 2, text: '’Twas grace that taught my heart to fear,\nAnd grace my fears relieved;\nHow precious did that grace appear\nThe hour I first believed.' },
      { type: 'V', number: 3, text: 'Through many dangers, toils and snares,\nI have already come;\n’Tis grace hath brought me safe thus far,\nAnd grace will lead me home.' },
      { type: 'V', number: 4, text: 'When we’ve been there ten thousand years,\nBright shining as the sun,\nWe’ve no less days to sing God’s praise\nThan when we’d first begun.' }
    ]
  },
  {
    title: 'Holy, Holy, Holy', alternateTitle: 'Lord God Almighty', authors: ['Reginald Heber'], copyright: 'Public domain', ccliNumber: '', comments: '', themeId: null,
    verseOrder: '',
    verses: [
      { type: 'V', number: 1, text: 'Holy, holy, holy! Lord God Almighty!\nEarly in the morning our song shall rise to Thee;\nHoly, holy, holy, merciful and mighty!\nGod in three Persons, blessed Trinity!' },
      { type: 'V', number: 2, text: 'Holy, holy, holy! All the saints adore Thee,\nCasting down their golden crowns around the glassy sea;\nCherubim and seraphim falling down before Thee,\nWhich wert, and art, and evermore shalt be.' }
    ]
  },
  {
    title: 'Blessed Assurance', alternateTitle: '', authors: ['Fanny Crosby'], copyright: 'Public domain', ccliNumber: '', comments: '', themeId: null,
    verseOrder: 'V1 C1 V2 C1',
    verses: [
      { type: 'V', number: 1, text: 'Blessed assurance, Jesus is mine!\nO what a foretaste of glory divine!\nHeir of salvation, purchase of God,\nBorn of His Spirit, washed in His blood.' },
      { type: 'C', number: 1, text: 'This is my story, this is my song,\nPraising my Saviour all the day long;\nThis is my story, this is my song,\nPraising my Saviour all the day long.' },
      { type: 'V', number: 2, text: 'Perfect submission, perfect delight,\nVisions of rapture now burst on my sight;\nAngels descending bring from above\nEchoes of mercy, whispers of love.' }
    ]
  },
  {
    title: 'À toi la gloire', alternateTitle: 'A toi la gloire', authors: ['Edmond Budry'], copyright: 'Domaine public', ccliNumber: '', comments: '', themeId: null,
    verseOrder: 'V1 C1 V2 C1 V3 C1',
    verses: [
      { type: 'V', number: 1, text: 'À toi la gloire, ô Ressuscité !\nÀ toi la victoire pour l’éternité !\nBrillant de lumière, l’ange est descendu,\nIl roule la pierre du tombeau vaincu.' },
      { type: 'C', number: 1, text: 'À toi la gloire, ô Ressuscité !\nÀ toi la victoire pour l’éternité !' },
      { type: 'V', number: 2, text: 'Vois-le paraître : c’est lui, c’est Jésus,\nTon Sauveur, ton Maître, oh ! ne doute plus !\nSois dans l’allégresse, peuple du Seigneur,\nEt redis sans cesse que Christ est vainqueur !' },
      { type: 'V', number: 3, text: 'Craindrais-je encore ? Il vit à jamais,\nCelui que j’adore, le Prince de paix ;\nIl est ma victoire, mon puissant soutien,\nMa vie et ma gloire : non, je ne crains rien !' }
    ]
  }
]

export function seed(repos: Repos, biblesDir: string, log: (m: string) => void = console.log): void {
  repos.themes.ensureBuiltins()
  if (repos.songs.count() === 0) SONGS.forEach((s) => repos.songs.save(s))

  // install bundled Bibles that were never installed on this computer (Louis Segond and the
  // American Standard Version first, so they are the defaults)
  if (existsSync(biblesDir)) {
    const order = ['lsg', 'asv', 'web', 'bsb', 'kjv', 'darby-fr']
    const files = readdirSync(biblesDir).filter((n) => n.endsWith('.json.gz'))
      .sort((a, b) => (order.indexOf(a.replace('.json.gz', '')) + 99) % 99 - (order.indexOf(b.replace('.json.gz', '')) + 99) % 99)
    const done = new Set(repos.settings.get().bundledInstalled)
    const installed = new Set(repos.bibles.list().map((b) => b.name.toLowerCase()))
    for (const f of files) {
      if (done.has(f)) continue
      try {
        const bundle = JSON.parse(gunzipSync(readFileSync(join(biblesDir, f))).toString('utf8')) as BibleBundle
        if (!installed.has(bundle.name.toLowerCase())) {
          const t0 = Date.now()
          repos.bibles.importBundle(bundle)
          log(`[seed] installed ${bundle.abbreviation} in ${Date.now() - t0} ms`)
        }
        done.add(f)
        repos.settings.set({ bundledInstalled: [...done] })
      } catch (e) {
        log(`[seed] could not install ${f}: ${(e as Error).message}`)
      }
    }
  }

  // defaults v2: Louis Segond for French, Berean Standard Bible for English, both shown together
  const s = repos.settings.get()
  if (s.bibleDefaultsVersion < 2) {
    const list = repos.bibles.list()
    const lsg = list.find((b) => b.abbreviation === 'LSG') ?? list.find((b) => b.language === 'fr')
    const bsb = list.find((b) => b.abbreviation === 'BSB') ?? list.find((b) => b.language === 'en')
    repos.settings.set({
      bibleDefaultsVersion: 2,
      dualLanguage: true,
      defaultBibleId: lsg?.id ?? bsb?.id ?? s.defaultBibleId,
      secondBibleId: lsg && bsb ? bsb.id : s.secondBibleId,
      detect: { ...s.detect, bibleFr: lsg?.id ?? s.detect.bibleFr, bibleEn: bsb?.id ?? s.detect.bibleEn }
    })
  }

  // defaults v3: the World English Bible for English (only where English was still the Berean
  // Standard Bible that v2 picked; a Bible the operator chose themselves is kept)
  const s3 = repos.settings.get()
  if (s3.bibleDefaultsVersion < 3) {
    const list = repos.bibles.list()
    const web = list.find((b) => b.abbreviation === 'WEB' && b.language === 'en')
    const bsb = list.find((b) => b.abbreviation === 'BSB')
    if (web && bsb) {
      const swap = (id: string | null): string | null => (id === bsb.id ? web.id : id)
      repos.settings.set({
        defaultBibleId: swap(s3.defaultBibleId),
        secondBibleId: swap(s3.secondBibleId),
        detect: { ...s3.detect, bibleEn: swap(s3.detect.bibleEn) }
      })
    }
    repos.settings.set({ bibleDefaultsVersion: 3 })
  }

  // defaults v4: the American Standard Version for English, where English was still one the app
  // picked (BSB or WEB); a Bible the operator chose themselves is kept
  const s4 = repos.settings.get()
  if (s4.bibleDefaultsVersion < 4) {
    const list = repos.bibles.list()
    const asv = list.find((b) => b.abbreviation === 'ASV' && b.language === 'en')
    const old = new Set(list.filter((b) => b.abbreviation === 'BSB' || b.abbreviation === 'WEB').map((b) => b.id))
    if (asv) {
      const swap = (id: string | null): string | null => (id && old.has(id) ? asv.id : id)
      repos.settings.set({
        defaultBibleId: swap(s4.defaultBibleId),
        secondBibleId: swap(s4.secondBibleId),
        detect: { ...s4.detect, bibleEn: swap(s4.detect.bibleEn) }
      })
    }
    repos.settings.set({ bibleDefaultsVersion: 4 })
  }

  // ChurchPresenter's own server must never sit on OBS's port (4455 by default): the OBS link
  // would reach the app itself instead of OBS. Move it to a free port (normally 4316).
  const sl = repos.settings.get()
  const lanPort = safeLanPort(sl.lan.port, sl.obs)
  if (lanPort !== sl.lan.port) repos.settings.set({ lan: { ...sl.lan, port: lanPort } })

  // theme defaults v1: a clean scripture theme in the bundled font, used for every Bible passage
  if (repos.settings.get().themeDefaultsVersion < 1) {
    const found = repos.themes.list().find((t) => t.name.toLowerCase() === SCRIPTURE_CLEAN_THEME.name.toLowerCase())
    const theme = found ?? repos.themes.save({ name: SCRIPTURE_CLEAN_THEME.name, data: SCRIPTURE_CLEAN_THEME.data })
    repos.settings.set({ themeDefaultsVersion: 1, scriptureThemeId: theme.id })
  }

  // theme defaults v2: bigger scripture text for the back of the hall (only if the sizes were never changed)
  if (repos.settings.get().themeDefaultsVersion < 2) {
    const t = repos.themes.list().find((x) => x.name.toLowerCase() === SCRIPTURE_CLEAN_THEME.name.toLowerCase())
    if (t && t.data.main.size === 64) {
      repos.themes.save({ id: t.id, name: t.name, data: { ...t.data, main: { ...t.data.main, size: SCRIPTURE_TEXT_SIZE }, footer: { ...t.data.footer, size: t.data.footer.size === 28 ? SCRIPTURE_FOOTER_SIZE : t.data.footer.size } } })
    }
    repos.settings.set({ themeDefaultsVersion: 2 })
  }

  // theme defaults v3: bold white text, more space between lines, a firmer shadow and a brighter
  // reference line, so it reads from the back of the hall. Each value changes only if it is
  // still the one the app set before; anything the operator changed is kept.
  if (repos.settings.get().themeDefaultsVersion < 3) {
    const t = repos.themes.list().find((x) => x.name.toLowerCase() === SCRIPTURE_CLEAN_THEME.name.toLowerCase())
    if (t) {
      const m = t.data.main
      const bg = t.data.background
      const oldBg = bg.type === 'gradient' && bg.from === '#10203d' && bg.to === '#03070f'
      repos.themes.save({
        id: t.id,
        name: t.name,
        data: {
          ...t.data,
          background: oldBg ? SCRIPTURE_BACKGROUND : bg,
          main: {
            ...m,
            size: m.size === 88 ? SCRIPTURE_TEXT_SIZE : m.size,
            ...(m.weight === 600 ? { weight: SCRIPTURE_TEXT_WEIGHT, bold: true } : {}),
            lineSpacing: m.lineSpacing === 6 ? SCRIPTURE_LINE_SPACING : m.lineSpacing,
            shadow: m.shadow.on && m.shadow.size === 3 ? { ...m.shadow, size: SCRIPTURE_SHADOW_SIZE } : m.shadow
          },
          footer: { ...t.data.footer, color: t.data.footer.color === '#c9d3e6' ? SCRIPTURE_FOOTER_COLOR : t.data.footer.color }
        }
      })
    }
    repos.settings.set({ themeDefaultsVersion: 3 })
  }
}
