export const issuer = 'https://id.xcenter.it';

export const destinations = {
  Home: '/dashboard', Devices: '/devices', Apps: '/apps', Files: '/files', Mail: '/mail', Settings: '/settings',
};

export function desktopNavigation(value) {
  try {
    const url = new URL(value);
    return url.origin === issuer && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function externalNavigation(value) {
  if (typeof value !== 'string' || /[\u0000-\u0020\u007f]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && url.hostname && !url.username && !url.password) return url.href;
    if (url.protocol === 'mailto:' && url.pathname && !/%0[ad]/i.test(url.pathname)
      && [...url.searchParams].every(([key, parameter])=>!/[\r\n]/.test(key)
        && (key.toLowerCase()==='body'||!/[\r\n]/.test(parameter)))) return url.href;
  } catch {
    return null;
  }
  return null;
}
