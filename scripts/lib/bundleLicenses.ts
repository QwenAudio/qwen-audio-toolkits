import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

export function bundleLicenses(fileName: string): Plugin {
  return {
    name: 'bundle-licenses',
    generateBundle(_, bundle) {
      const packages = new Map<string, string>()
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue
        for (const id of Object.keys(output.modules)) {
          const match = id.match(/^(.*\/node_modules\/)((?:@[^/]+\/)?[^/]+)/)
          if (match) packages.set(match[2], join(match[1], match[2]))
        }
      }
      const notices = [...packages].sort(([left], [right]) => left.localeCompare(right)).map(([name, directory]) => {
        const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'))
        const license = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENSE_MIT', 'license', 'license.md'].find(candidate => existsSync(join(directory, candidate)))
        let text = license ? readFileSync(join(directory, license), 'utf8') : ''
        if (name.startsWith('@tauri-apps/plugin-') && !text) text = `${readFileSync(join(directory, 'LICENSE.spdx'), 'utf8')}\n${readFileSync(join(directory, '..', 'api', 'LICENSE_MIT'), 'utf8')}`
        if (name === '@ant-design/icons-svg' && !text) text = readFileSync(join(directory, '..', 'icons', 'LICENSE'), 'utf8')
        if (name === 'is-mobile' && !text) text = readFileSync(join(directory, 'README.md'), 'utf8').split('## License\n')[1] ?? ''
        if (!text.trim()) this.error(`Missing bundled license for ${name}`)
        const notice = ['NOTICE', 'NOTICE.txt'].find(candidate => existsSync(join(directory, candidate)))
        return `${name}@${manifest.version}\n${text}${notice ? `\n${readFileSync(join(directory, notice), 'utf8')}` : ''}`
      })
      this.emitFile({ type: 'asset', fileName, source: notices.join('\n\n----------------------------------------\n\n').split('\n').map(line => line.trimEnd()).join('\n').trimEnd() + '\n' })
    },
  }
}
