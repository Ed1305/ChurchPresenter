/** Which of this PC's IPv4 addresses to offer to other devices (OBS on another PC, stage tablets, phones). */

/** 169.254.x.x is what Windows gives an adapter that found no router (a "link-local" address).
 *  Other devices on the church network can't reach it, so it's only worth showing when nothing better exists. */
export function isLinkLocal(ip: string): boolean {
  return ip.startsWith('169.254.')
}

/** Home and church routers hand out these ranges; list them first. */
function isPrivate(ip: string): boolean {
  if (ip.startsWith('192.168.') || ip.startsWith('10.')) return true
  const m = /^172\.(\d+)\./.exec(ip)
  return !!m && Number(m[1]) >= 16 && Number(m[1]) <= 31
}

/** Drops duplicates and link-local addresses (unless that's all there is) and puts router addresses first. */
export function pickLanAddresses(ips: string[]): string[] {
  const unique = [...new Set(ips)]
  const usable = unique.filter((ip) => !isLinkLocal(ip))
  const list = usable.length ? usable : unique
  return [...list.filter(isPrivate), ...list.filter((ip) => !isPrivate(ip))]
}
