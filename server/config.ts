import { env } from './env.js'

let production = env.NODE_ENV === 'production'
let development = env.NODE_ENV === 'development'

function fixEpoch() {
  // workaround of initial build twice since esbuild v0.17
  if (env.EPOCH >= 2) {
    return env.EPOCH - 1
  }
  return env.EPOCH
}

let epoch = fixEpoch()

export enum LayoutType {
  navbar = 'navbar',
  sidebar = 'sidebar',
  ionic = 'ionic',
}

export let config = {
  production,
  development,
  site_name: 'ts-liveview',
  site_description: 'Demo website of ts-liveview',
  setup_robots_txt: false,
  epoch,
  auto_open: !production && development && epoch === 1,
  client_target: 'es2020',
  layout_type: LayoutType.navbar,
  default_timezone: 'Asia/Hong_Kong',
  default_locale: 'en-US',
  remind_fragment_expression: true,
}

const titleSuffix = ' | ' + config.site_name

export function title(page: string) {
  if (typeof page !== 'string') {
    console.trace(
      'title() should take string only, for <Locale> wrapped text, use <Title t={pageTitle} /> instead',
    )
  }
  return page + titleSuffix
}

export let apiEndpointTitle = title('API Endpoint')
