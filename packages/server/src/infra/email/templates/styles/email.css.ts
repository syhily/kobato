import { dark, light } from '@kobato/server/infra/email/templates/styles/tokens'

export const EMAIL_STYLESHEET = `[data-email-rule='body'] { margin:0;padding:0;font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;background-color:${light.bodyBg} }
[data-email-rule='container'] { max-width:540px;margin:0 auto }
[data-email-rule='section'] { width:100% }
[data-email-rule='text'] { font-size:16px;line-height:1.5;margin:16px 0 }
[data-email-rule='hr'] { border-width:0;height:0;margin-top:34px;margin-bottom:34px;border-bottom-width:1px;border-bottom-style:solid;border-bottom-color:${light.borderColor} }
[data-email-rule='frame'] { padding:30px 20px }
[data-email-rule='preview'] { display:none;max-height:0;overflow:hidden;mso-hide:all }
[data-email-rule='header'] { text-align:center;padding-top:8px;padding-bottom:28px;margin-bottom:40px;border-bottom-width:1px;border-bottom-style:solid;border-bottom-color:${light.borderColor} }
[data-email-rule='site-link'] { display:inline-block;font-size:28px;font-weight:bold;color:${light.accentColor};text-decoration:none;letter-spacing:0.04em }
[data-email-rule='greeting'] { font-size:20px;font-weight:bold;color:${light.textPrimary};line-height:1.25;margin:0 0 15px }
[data-email-rule='footer'] { padding-top:80px }
[data-email-rule='notice'] { font-size:11px;line-height:18px;color:${light.textMuted};margin:0 0 2px }
[data-email-rule='copyright'] { font-size:11px;line-height:18px;color:${light.textMuted};margin:0 }
[data-email-rule='footer-link'] { color:${light.textMuted};text-decoration:underline;font-size:11px }
[data-email-rule='title'] { font-size:26px;font-weight:bold;color:${light.textPrimary};line-height:1.25;margin:0 0 20px }
[data-email-rule='copy'] { font-size:16px;color:${light.textSecondary};line-height:1.5;margin:0 0 16px }
[data-email-rule='muted-note'] { font-size:16px;color:${light.textMuted};line-height:1.5;margin:0 0 16px }
[data-email-rule='card-copy'] { font-size:16px;color:${light.textSecondary};line-height:1.5;margin:0 }
[data-email-rule='context-link'] { color:${light.textPrimary};text-decoration:underline;font-weight:bold }
[data-email-rule='label'] { font-size:14px;color:${light.textSecondary};line-height:1.5;margin:8px 0 6px }
[data-email-rule='card'] { background-color:${light.cardBg};border-radius:8px;padding:16px 20px;margin-bottom:16px }
[data-email-rule='card-alt'] { background-color:${light.cardBgAlt};border-radius:8px;padding:16px 20px;margin-bottom:16px }
[data-email-rule='content'] { font-size:16px;color:${light.textSecondary};line-height:1.7;margin:0 }
[data-email-rule='cta-pad'] { padding-top:12px;padding-bottom:12px }
[data-email-rule='cta'] { display:inline-block;padding:9px 22px 10px;background-color:${light.ctaBg};color:${light.ctaText};text-decoration:none;border-radius:5px;font-size:16px }
[data-email-rule='history-note'] { font-size:16px;color:${light.textMuted};line-height:1.5;margin:0 0 10px }
[data-email-rule='ignore-note'] { font-size:16px;color:${light.textMuted};line-height:1.5;margin:15px 0 0 }
[data-email-rule='reset-link'] { font-size:15px;color:${light.textSecondary};text-decoration:none;word-break:break-all }
[data-email-rule='link-note'] { font-size:13px;color:${light.textMuted};line-height:1.5;margin:10px 0 0;word-break:break-all }
[data-email-rule='expire-note'] { font-size:13px;color:${light.textMuted};line-height:1.5;margin:15px 0 0 }
[data-email-rule='otp'] { font-size:32px;font-weight:bold;color:${light.accentColor};letter-spacing:4px;text-align:center;padding:16px 20px;background-color:${light.cardBg};border-radius:8px;margin:20px 0 }
[data-email-rule='admin-row-first'] { font-size:16px;color:${light.textSecondary};line-height:1.7;margin:0 0 8px }
[data-email-rule='admin-row-first-last'] { font-size:16px;color:${light.textSecondary};line-height:1.7;margin:0 }
[data-email-rule='admin-row'] { font-size:14px;color:${light.textMuted};line-height:1.5;margin:0 0 8px }
[data-email-rule='admin-row-last'] { font-size:14px;color:${light.textMuted};line-height:1.5;margin:0 }
[data-email-rule='admin-footer-note'] { font-size:12px;color:${light.textMuted};line-height:1.6;margin:8px 0 0 }
@media (prefers-color-scheme: dark) {
  [data-email-dark~='bg'] { background-color: ${dark.bodyBg} !important; }
  [data-email-dark~='text-primary'] { color: ${dark.textPrimary} !important; }
  [data-email-dark~='text-secondary'] { color: ${dark.textSecondary} !important; }
  [data-email-dark~='text-muted'] { color: ${dark.textMuted} !important; }
  [data-email-dark~='card'] { background-color: ${dark.cardBg} !important; }
  [data-email-dark~='card-alt'] { background-color: ${dark.cardBgAlt} !important; }
  [data-email-dark~='border'] { border-color: ${dark.borderColor} !important; }
  [data-email-dark~='cta'] { background-color: ${dark.ctaBg} !important; color: ${dark.ctaText} !important; }
  [data-email-dark~='cta-text'] { color: ${dark.ctaBg} !important; }
}
`
