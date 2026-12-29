// Why: the launcher's texts say this app's name from the same file as the app (src/shared/app-brand/app-brand.json, read by
// config/scripts/app-brand/app-brand.mjs). If that file is not there, the original name is used so the launcher still starts.
let brand = { APP_NAME: 'Orca', APP_BUILD_NAME: 'Orca Build' }
try {
  brand = await import('../config/scripts/app-brand/app-brand.mjs')
} catch {
  // keep the original name
}
export const APP_NAME = brand.APP_NAME
export const APP_BUILD_NAME = brand.APP_BUILD_NAME
