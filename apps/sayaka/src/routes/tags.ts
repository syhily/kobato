import { tagsRedirectResponse } from '@/server/site-files'

export async function loader(): Promise<Response> {
  return tagsRedirectResponse()
}
