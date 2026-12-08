import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/focus'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin', '/vet/', '/owner', '/clinic/', '/api', '/auth', '/messages', '/chat', '/home'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
