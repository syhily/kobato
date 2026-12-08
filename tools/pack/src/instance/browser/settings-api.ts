import type { BrowserEnv } from '@kobato/pack/instance/client/browser-env'
import type { StagedPost } from '@kobato/pack/instance/client/http'

import { SuiteClient } from '@kobato/pack/instance/client/http'

export const BASELINE_GENERAL = {
  locale: 'zh-CN',
  timeZone: 'Asia/Shanghai',
  title: 'Kobato Browser Acceptance',
  description: 'Browser acceptance baseline',
} as const

const STAGED_POST = {
  title: 'Browser Acceptance Post',
  summary: 'Staged by the Playwright global setup.',
  contentLanguage: 'ar',
  commentsEnabled: true,
} as const

export class SettingsApi {
  private constructor(
    private readonly client: SuiteClient,
    private readonly csrfToken: string,
  ) {}

  static async connect(env: BrowserEnv): Promise<SettingsApi> {
    const client = new SuiteClient(env.baseUrl, { timeoutMs: null })
    const { flow } = await client.login({ email: env.adminEmail, password: env.adminPassword })
    if (flow.type !== 'redirect') {
      throw new Error(`admin sign-in answered ${flow.type} — check KOBATO_BROWSER_ADMIN_*`)
    }
    const csrfToken = await client.adminCsrf()
    return new SettingsApi(client, csrfToken)
  }

  async updateGeneral(payload: Record<string, unknown>): Promise<void> {
    const result = await this.client.rpc<{ section: unknown }>(
      '/admin/settings/update',
      { section: 'general', payload },
      { csrfToken: this.csrfToken },
    )
    if (result.status !== 200) {
      throw new Error(`settings update failed (${result.status}) for ${JSON.stringify(Object.keys(payload))}`)
    }
  }

  async resetGeneral(): Promise<void> {
    await this.updateGeneral(BASELINE_GENERAL)
    let observed: Record<string, unknown> = {}
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const result = await this.client.rpc<{ bundle: { siteIdentity: Record<string, unknown> } }>(
        '/admin/settings/bootstrap',
        undefined,
        { csrfToken: this.csrfToken },
      )
      if (result.status === 200) {
        const answer = await result.json()
        observed = answer.bundle.siteIdentity
        let matches = true
        for (const [key, value] of Object.entries(BASELINE_GENERAL)) {
          if (observed[key] !== value) {
            matches = false
            break
          }
        }
        if (matches) {
          return
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    throw new Error(`settings reset did not converge: ${JSON.stringify(observed)}`)
  }

  async updateSocials(socials: Array<Record<string, unknown>>): Promise<void> {
    const result = await this.client.rpc<{ section: unknown }>(
      '/admin/settings/update',
      { section: 'socials', payload: { socials } },
      { csrfToken: this.csrfToken },
    )
    if (result.status !== 200) {
      throw new Error(`socials settings update failed (${result.status})`)
    }
  }

  async deletePost(id: string): Promise<void> {
    const result = await this.client.rpc<unknown>('/admin/posts/delete', { id }, { csrfToken: this.csrfToken })
    if (result.status !== 200) {
      throw new Error(`post removal failed (${result.status})`)
    }
  }

  async stagePost(slug: string, prose: string): Promise<StagedPost> {
    return this.client.stagePost({
      csrfToken: this.csrfToken,
      label: 'staged post',
      meta: { ...STAGED_POST, slug, published: true },
      body: lexicalBodyOf(prose),
      publishedAt: new Date().toISOString(),
    })
  }
}

function lexicalBodyOf(prose: string): Record<string, unknown> {
  return {
    root: {
      type: 'root',
      version: 1,
      direction: 'ltr',
      format: '',
      indent: 0,
      children: [
        {
          type: 'paragraph',
          version: 1,
          direction: 'ltr',
          format: '',
          indent: 0,
          children: [
            { type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: prose },
          ],
        },
      ],
    },
  }
}
