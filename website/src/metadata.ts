import type { HeadTag } from 'fumapress'
import { origin, repo, version } from './site'

const image = origin + '/assets/og-image.png?v=globe'

export const siteMetadata: HeadTag[] = [
  { tag: 'link', attrs: { rel: 'icon', href: '/assets/logo.svg?v=globe', type: 'image/svg+xml' } },
  { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/assets/logo.png?v=globe' } },
  { tag: 'link', attrs: { rel: 'sitemap', href: '/sitemap-index.xml', type: 'application/xml' } },
  { tag: 'meta', attrs: { property: 'og:site_name', content: 'BrowserPilot' } },
  { tag: 'meta', attrs: { property: 'og:image', content: image } },
  { tag: 'meta', attrs: { property: 'og:image:width', content: '1200' } },
  { tag: 'meta', attrs: { property: 'og:image:height', content: '630' } },
  { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
  { tag: 'meta', attrs: { name: 'twitter:image', content: image } },
]

export function pageMetadata(
  path: string,
  locale: string | undefined,
  { title, description }: { title?: string; description?: string },
): HeadTag[] {
  const lang = locale === 'en' ? 'en' : 'zh-CN'
  const base = lang === 'en' ? origin + '/en' : origin + '/'
  const url = new URL(path, origin).href
  const isHome = url === base
  const product = origin + '/#browserpilot'
  const graph = isHome
    ? [
        {
          '@type': 'WebSite',
          name: 'BrowserPilot',
          url,
          inLanguage: lang,
          about: { '@id': product },
        },
        {
          '@type': ['SoftwareApplication', 'SoftwareSourceCode'],
          '@id': product,
          name: 'BrowserPilot',
          url: origin + '/',
          description,
          image,
          logo: origin + '/assets/logo.png?v=globe',
          operatingSystem: 'Windows, macOS, Linux',
          applicationCategory: 'DeveloperApplication',
          applicationSubCategory: 'Browser Automation',
          softwareVersion: version,
          codeRepository: repo,
          downloadUrl: repo + '/releases/tag/v' + version,
          isAccessibleForFree: true,
        },
      ]
    : [
        {
          '@type': 'TechArticle',
          headline: title,
          description,
          url,
          inLanguage: lang,
          image,
          about: { '@id': product, name: 'BrowserPilot' },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'BrowserPilot', item: base },
            { '@type': 'ListItem', position: 2, name: title, item: url },
          ],
        },
      ]

  return [
    ...(isHome
      ? [
          {
            tag: 'link' as const,
            attrs: { rel: 'alternate', type: 'text/markdown', href: lang === 'en' ? '/en.md' : '/index.md' },
          },
        ]
      : []),
    { tag: 'title', children: title + ' · BrowserPilot' },
    { tag: 'meta', attrs: { name: 'description', content: description || '' } },
    { tag: 'meta', attrs: { property: 'og:type', content: isHome ? 'website' : 'article' } },
    { tag: 'meta', attrs: { property: 'og:title', content: title || 'BrowserPilot' } },
    { tag: 'meta', attrs: { property: 'og:description', content: description || '' } },
    { tag: 'meta', attrs: { property: 'og:locale', content: lang === 'en' ? 'en_US' : 'zh_CN' } },
    {
      tag: 'script',
      attrs: { type: 'application/ld+json' },
      children: JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll('<', '\\u003c'),
    },
  ]
}
