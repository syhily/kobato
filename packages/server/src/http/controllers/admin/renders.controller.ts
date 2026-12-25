import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'

import { adminRendersContract } from '@kobato/api/rpc/admin/renders'
import { reprojectBodyHtmlBatch } from '@kobato/server/domains/publishing/reproject-body-html'
import { reindexSearchBatch } from '@kobato/server/domains/publishing/search-reindex'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { descriptorFor } from '@kobato/server/infra/http/errors'
import { KATEX_OPTIONS } from '@kobato/server/infra/lexical/katex'
import katex from 'katex'

interface RenderMathOutput {
  mathml: string
  error: ErrorMessageDescriptor | null
}

const impl = implementForAccess(adminRendersContract, 'admin')

export function createAdminRendersRouter(renderToString: typeof katex.renderToString = katex.renderToString) {
  const math = impl.math.handler(async ({ input }): Promise<RenderMathOutput> => {
    if (input.tex.trim() === '') {
      return { mathml: '', error: null }
    }
    try {
      const mathml = renderToString(input.tex, { ...KATEX_OPTIONS, displayMode: input.display ?? false })
      return { mathml, error: null }
    } catch (err) {
      return {
        mathml: '',
        error:
          err instanceof Error
            ? descriptorFor('admin.editor.math.renderFailedDetail', { message: err.message })
            : descriptorFor('admin.editor.math.renderFailed'),
      }
    }
  })

  const reindexSearch = impl.reindexSearch.handler(async ({ input, context }) => {
    const result = await reindexSearchBatch(context.db, input)
    return result
  })

  const reprojectBodies = impl.reprojectBodies.handler(async ({ input, context }) => {
    const result = await reprojectBodyHtmlBatch(context.db, context.settings, input)
    return result
  })

  return impl.router({ math, reindexSearch, reprojectBodies })
}

export const adminRendersRouter = createAdminRendersRouter()
