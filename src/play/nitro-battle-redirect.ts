import { links } from '../config/links'

/**
 * Bridge for the path route on the static origin.
 *
 * The real Nitro Battle bundle is mounted by the main-domain edge at
 * `/play/demo/nitro-battle/` (see deploy/docker/docker-compose.yml). Portal
 * pages link straight there; this entry keeps the same path usable from the
 * static origin as well, without duplicating the bundle.
 */
window.location.replace(links.nitroBattle)
