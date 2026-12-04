/**
 * Mapowanie zwalidowanej konfiguracji (`build-config.json`) na `config.json` native-template
 * (format toolkitu, `configVersion: 2`). Kolejność pól i wcięcie (4 spacje) jak w wyniku
 * Native Mobile Builder.
 */
export function toTemplateConfig(config) {
  const a = config.app;
  return {
    configVersion: 2,
    appIdentifier: a.appIdentifier,
    appName: a.appName,
    bundleName: { main: a.bundleName.main, dev: a.bundleName.dev },
    deviceTarget: { phone: a.deviceTarget.phone, tablet: a.deviceTarget.tablet },
    orientation: { portrait: a.orientation.portrait, landscape: a.orientation.landscape },
    permissions: a.permissions,
    capabilities: a.capabilities,
    appVersion: a.appVersion,
    buildNumber: a.buildNumber,
    runtimeUrl: a.runtimeUrl,
    hermesEnabled: a.hermesEnabled,
    cookieEncryptionEnabled: a.cookieEncryptionEnabled,
  };
}

/** Tekst pliku `config.json` (wcięcie 4, nowa linia na końcu). */
export function serializeTemplateConfig(config) {
  return JSON.stringify(toTemplateConfig(config), null, 4) + '\n';
}
