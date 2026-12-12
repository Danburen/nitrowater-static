import { copyFile } from 'node:fs/promises'
import { join } from 'node:path'

// GitHub Pages has no rewrite config: unknown paths are served 404.html.
// Copying the SPA entry keeps valid deep links booting the router, and unknown
// paths then render the in-app NotFoundView instead of GitHub's 404 page.
await copyFile(join('dist', 'index.html'), join('dist', '404.html'))
