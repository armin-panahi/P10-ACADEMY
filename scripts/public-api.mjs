import site from '../api/site.js'
import member from '../api/member.js'
import traffic from '../api/traffic.js'
import { readerMiddleware } from '../api/pages.js'

export function publicApi(stack, dev = false) {
  stack.use('/api/site', site)
  stack.use('/api/member', member)
  stack.use('/api/traffic', traffic)
  stack.use(readerMiddleware(dev))
}
