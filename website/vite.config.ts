import { defineConfig } from 'vite-plus'
import { voidPlugin } from 'void'
import { voidReact } from '@void/react/plugin'
import { voidMarkdown } from '@void/md/plugin'
import tailwindcss from '@tailwindcss/vite'
import { siteDataPlugin, placeholders } from './scripts/site-data.mjs'

export default defineConfig({
  server: { fs: { allow: ['..'] } },
  plugins: [tailwindcss(), voidPlugin(), voidReact(), siteDataPlugin(), placeholders(), voidMarkdown()],
})
