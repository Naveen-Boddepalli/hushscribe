import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { APP_PATH, LANDING, LANGS, LANGUAGE_INDEX, NOT_FOUND, PRIVACY, SEO_PAGES, languagePage, type Page } from './content.ts'
import { renderPage, renderRobots, renderSitemap } from './render.ts'

/**
 * The public address, for canonical links and the sitemap: SITE_URL if set, else the
 * production domain Vercel exposes at build time, else the default address.
 */
export const siteUrl = () => {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL
  return (process.env.SITE_URL || (vercel && `https://${vercel}`) || 'https://hushscribe.vercel.app').replace(/\/$/, '')
}

export function allPages(): Page[] {
  return [LANDING, ...SEO_PAGES, LANGUAGE_INDEX, ...LANGS.map(languagePage), PRIVACY, NOT_FOUND]
}

/** '/mp4-to-srt/' → 'mp4-to-srt/index.html'. */
const fileFor = (path: string) => (path.endsWith('.html') ? path.slice(1) : `${path.slice(1)}index.html`)

/** Files the service worker stores on install: the whole app, so it works offline after one visit. */
export function precacheList(files: string[]): string[] {
  const assets = files.filter((f) => f.startsWith('assets/') && !f.endsWith('.woff') && !f.endsWith('.map')).map((f) => `/${f}`)
  const extras = ['/', '/site.css', '/favicon.svg', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']
  return [APP_PATH, ...extras, ...assets.sort()]
}

/** sw.js with this build's file list; the version changes whenever any file does. */
function serviceWorker(files: string[]): string {
  const list = precacheList(files)
  const version = createHash('sha256').update(list.join('\n')).digest('hex').slice(0, 10)
  return readFileSync(new URL('./sw.template.js', import.meta.url), 'utf8')
    .replace("'__VERSION__'", JSON.stringify(version))
    .replace('__PRECACHE__', JSON.stringify(list, null, 2))
}

/**
 * Builds the static marketing pages (landing, search pages, one per
 * language, privacy, 404) plus sitemap.xml and robots.txt as plain HTML, so
 * they load instantly and search engines can read them. The app lives at /app/.
 */
export function sitePages(): Plugin {
  return {
    name: 'hushscribe-site-pages',
    configureServer(server) {
      // Serve the pages in dev too.
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '/').split('?')[0]
        const site = `http://${req.headers.host}`
        const page = allPages().find((p) => p.path === url || p.path === `${url}/`)
        if (page) {
          // /404.html shows the not-found page in dev, with its real status.
          if (page === NOT_FOUND) res.statusCode = 404
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          res.end(renderPage(page, site))
        } else if (url === '/sitemap.xml') {
          res.setHeader('Content-Type', 'application/xml')
          res.end(renderSitemap(allPages().filter((p) => p !== NOT_FOUND).map((p) => p.path), site))
        } else next()
      })
    },
    transformIndexHtml: {
      // Added after Vite's own asset handling, which would try to resolve the URL as a file.
      order: 'post',
      handler: () => [{ tag: 'link', attrs: { rel: 'canonical', href: `${siteUrl()}/app/` }, injectTo: 'head' }],
    },
    generateBundle(_options, bundle) {
      const site = siteUrl()
      const pages = allPages()
      for (const p of pages) this.emitFile({ type: 'asset', fileName: fileFor(p.path), source: renderPage(p, site) })
      const indexed = pages.filter((p) => p !== NOT_FOUND).map((p) => p.path)
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: renderSitemap([...indexed, '/app/'], site) })
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: renderRobots(site) })
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: serviceWorker(Object.keys(bundle)) })
    },
  }
}
