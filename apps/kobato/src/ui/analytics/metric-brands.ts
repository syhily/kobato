import type { ComponentType, SVGProps } from 'react'

import SiAcer from '@/ui/analytics/metric-brands/acer.svg?react'
import SiAndroid from '@/ui/analytics/metric-brands/android.svg?react'
import SiApple from '@/ui/analytics/metric-brands/apple.svg?react'
import SiAppletv from '@/ui/analytics/metric-brands/appletv.svg?react'
import SiArc from '@/ui/analytics/metric-brands/arc.svg?react'
import SiArchlinux from '@/ui/analytics/metric-brands/archlinux.svg?react'
import SiAsus from '@/ui/analytics/metric-brands/asus.svg?react'
import SiBaidu from '@/ui/analytics/metric-brands/baidu.svg?react'
import SiBlackberry from '@/ui/analytics/metric-brands/blackberry.svg?react'
import SiBrave from '@/ui/analytics/metric-brands/brave.svg?react'
import SiCentos from '@/ui/analytics/metric-brands/centos.svg?react'
import SiDebian from '@/ui/analytics/metric-brands/debian.svg?react'
import SiDell from '@/ui/analytics/metric-brands/dell.svg?react'
import SiDiscord from '@/ui/analytics/metric-brands/discord.svg?react'
import SiDuckduckgo from '@/ui/analytics/metric-brands/duckduckgo.svg?react'
import SiEricsson from '@/ui/analytics/metric-brands/ericsson.svg?react'
import SiFacebook from '@/ui/analytics/metric-brands/facebook.svg?react'
import SiFedora from '@/ui/analytics/metric-brands/fedora.svg?react'
import SiFirefoxbrowser from '@/ui/analytics/metric-brands/firefoxbrowser.svg?react'
import SiFitbit from '@/ui/analytics/metric-brands/fitbit.svg?react'
import SiFreebsd from '@/ui/analytics/metric-brands/freebsd.svg?react'
import SiFujitsu from '@/ui/analytics/metric-brands/fujitsu.svg?react'
import SiGarmin from '@/ui/analytics/metric-brands/garmin.svg?react'
import SiGnu from '@/ui/analytics/metric-brands/gnu.svg?react'
import SiGoogle from '@/ui/analytics/metric-brands/google.svg?react'
import SiGooglecast from '@/ui/analytics/metric-brands/googlecast.svg?react'
import SiGooglechrome from '@/ui/analytics/metric-brands/googlechrome.svg?react'
import SiGoogletv from '@/ui/analytics/metric-brands/googletv.svg?react'
import SiHonor from '@/ui/analytics/metric-brands/honor.svg?react'
import SiHp from '@/ui/analytics/metric-brands/hp.svg?react'
import SiHtc from '@/ui/analytics/metric-brands/htc.svg?react'
import SiHuawei from '@/ui/analytics/metric-brands/huawei.svg?react'
import SiIos from '@/ui/analytics/metric-brands/ios.svg?react'
import SiLenovo from '@/ui/analytics/metric-brands/lenovo.svg?react'
import SiLg from '@/ui/analytics/metric-brands/lg.svg?react'
import SiLinux from '@/ui/analytics/metric-brands/linux.svg?react'
import SiLinuxmint from '@/ui/analytics/metric-brands/linuxmint.svg?react'
import SiMacos from '@/ui/analytics/metric-brands/macos.svg?react'
import SiMeizu from '@/ui/analytics/metric-brands/meizu.svg?react'
import SiMeta from '@/ui/analytics/metric-brands/meta.svg?react'
import SiMotorola from '@/ui/analytics/metric-brands/motorola.svg?react'
import SiNec from '@/ui/analytics/metric-brands/nec.svg?react'
import SiNokia from '@/ui/analytics/metric-brands/nokia.svg?react'
import SiNotion from '@/ui/analytics/metric-brands/notion.svg?react'
import SiNvidia from '@/ui/analytics/metric-brands/nvidia.svg?react'
import SiOculus from '@/ui/analytics/metric-brands/oculus.svg?react'
import SiOneplus from '@/ui/analytics/metric-brands/oneplus.svg?react'
import SiOpera from '@/ui/analytics/metric-brands/opera.svg?react'
import SiOperagx from '@/ui/analytics/metric-brands/operagx.svg?react'
import SiOppo from '@/ui/analytics/metric-brands/oppo.svg?react'
import SiPanasonic from '@/ui/analytics/metric-brands/panasonic.svg?react'
import SiPinterest from '@/ui/analytics/metric-brands/pinterest.svg?react'
import SiPlaystation from '@/ui/analytics/metric-brands/playstation.svg?react'
import SiQq from '@/ui/analytics/metric-brands/qq.svg?react'
import SiRazer from '@/ui/analytics/metric-brands/razer.svg?react'
import SiRedhat from '@/ui/analytics/metric-brands/redhat.svg?react'
import SiRoku from '@/ui/analytics/metric-brands/roku.svg?react'
import SiSafari from '@/ui/analytics/metric-brands/safari.svg?react'
import SiSamsung from '@/ui/analytics/metric-brands/samsung.svg?react'
import SiSharp from '@/ui/analytics/metric-brands/sharp.svg?react'
import SiSony from '@/ui/analytics/metric-brands/sony.svg?react'
import SiSteam from '@/ui/analytics/metric-brands/steam.svg?react'
import SiTelegram from '@/ui/analytics/metric-brands/telegram.svg?react'
import SiTesla from '@/ui/analytics/metric-brands/tesla.svg?react'
import SiTiktok from '@/ui/analytics/metric-brands/tiktok.svg?react'
import SiTorbrowser from '@/ui/analytics/metric-brands/torbrowser.svg?react'
import SiToshiba from '@/ui/analytics/metric-brands/toshiba.svg?react'
import SiUbuntu from '@/ui/analytics/metric-brands/ubuntu.svg?react'
import SiValve from '@/ui/analytics/metric-brands/valve.svg?react'
import SiVivaldi from '@/ui/analytics/metric-brands/vivaldi.svg?react'
import SiVivo from '@/ui/analytics/metric-brands/vivo.svg?react'
import SiWearos from '@/ui/analytics/metric-brands/wearos.svg?react'
import SiWechat from '@/ui/analytics/metric-brands/wechat.svg?react'
import SiX from '@/ui/analytics/metric-brands/x.svg?react'
import SiXiaomi from '@/ui/analytics/metric-brands/xiaomi.svg?react'
import SiYandexcloud from '@/ui/analytics/metric-brands/yandexcloud.svg?react'

export const METRIC_BRAND_ICONS: Record<string, ComponentType<SVGProps<SVGSVGElement>>> = {
  acer: SiAcer,
  android: SiAndroid,
  'android browser': SiAndroid,
  'apple tv': SiAppletv,
  applebot: SiApple,
  arc: SiArc,
  arch: SiArchlinux,
  'arch linux': SiArchlinux,
  asus: SiAsus,
  baidu: SiBaidu,
  'baidu browser': SiBaidu,
  baiduspider: SiBaidu,
  blackberry: SiBlackberry,
  brave: SiBrave,
  centos: SiCentos,
  chrome: SiGooglechrome,
  'chrome headless': SiGooglechrome,
  'chrome webview': SiGooglechrome,
  chromecast: SiGooglecast,
  chromium: SiGooglechrome,
  console: SiSteam,
  debian: SiDebian,
  dell: SiDell,
  discord: SiDiscord,
  discordbot: SiDiscord,
  duckduckbot: SiDuckduckgo,
  duckduckgo: SiDuckduckgo,
  ericsson: SiEricsson,
  facebook: SiFacebook,
  facebookexternalhit: SiFacebook,
  fedora: SiFedora,
  firefox: SiFirefoxbrowser,
  'firefox focus': SiFirefoxbrowser,
  'firefox reality': SiFirefoxbrowser,
  fitbit: SiFitbit,
  freebsd: SiFreebsd,
  fujitsu: SiFujitsu,
  garmin: SiGarmin,
  gnu: SiGnu,
  google: SiGoogle,
  'google tv': SiGoogletv,
  googlebot: SiGoogle,
  'googlebot-image': SiGoogle,
  harmonyos: SiHuawei,
  honor: SiHonor,
  hp: SiHp,
  htc: SiHtc,
  huawei: SiHuawei,
  'huawei browser': SiHuawei,
  ios: SiIos,
  ipad: SiApple,
  iphone: SiApple,
  ipod: SiApple,
  lenovo: SiLenovo,
  lg: SiLg,
  linux: SiLinux,
  'linux mint': SiLinuxmint,
  macintosh: SiApple,
  macos: SiMacos,
  meizu: SiMeizu,
  meta: SiMeta,
  mint: SiLinuxmint,
  'miui browser': SiXiaomi,
  'mobile chrome': SiGooglechrome,
  'mobile firefox': SiFirefoxbrowser,
  'mobile safari': SiSafari,
  motorola: SiMotorola,
  nec: SiNec,
  nokia: SiNokia,
  notion: SiNotion,
  nvidia: SiNvidia,
  oculus: SiOculus,
  'oculus browser': SiOculus,
  oneplus: SiOneplus,
  opera: SiOpera,
  'opera coast': SiOpera,
  'opera gx': SiOperagx,
  'opera mini': SiOpera,
  'opera mobi': SiOpera,
  'opera touch': SiOpera,
  oppo: SiOppo,
  panasonic: SiPanasonic,
  pico: SiOculus,
  'pico browser': SiOculus,
  pinterestbot: SiPinterest,
  playstation: SiPlaystation,
  qqbrowser: SiQq,
  razer: SiRazer,
  realme: SiOppo,
  'red hat': SiRedhat,
  redhat: SiRedhat,
  roku: SiRoku,
  safari: SiSafari,
  samsung: SiSamsung,
  'samsung internet': SiSamsung,
  sharp: SiSharp,
  smarttv: SiGoogletv,
  sony: SiSony,
  telegrambot: SiTelegram,
  tesla: SiTesla,
  tiktok: SiTiktok,
  'tiktok lite': SiTiktok,
  'tor browser': SiTorbrowser,
  toshiba: SiToshiba,
  twitterbot: SiX,
  ubuntu: SiUbuntu,
  valve: SiValve,
  vivaldi: SiVivaldi,
  vivo: SiVivo,
  'vivo browser': SiVivo,
  wearable: SiWearos,
  wechat: SiWechat,
  xiaomi: SiXiaomi,
  xr: SiMeta,
  yandex: SiYandexcloud,
  yandexbot: SiYandexcloud,
}
