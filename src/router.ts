import { createRouter, createWebHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'
import { demoGroups } from './play/demos'

const DEFAULT_TITLE = 'NitroWater 工具站'

/** One layout + sub-nav per demo group; demos come from the shared registry. */
const demoRoutes: RouteRecordRaw[] = demoGroups.map((group) => ({
  path: group.base,
  component: () => import('./play/LabLayout.vue'),
  meta: { title: `${group.label} · NitroWater` },
  children: [
    { path: '', redirect: group.demos[0]?.route ?? '/play' },
    ...group.demos.map((demo) => ({
      path: demo.route.slice(group.base.length).replace(/^\//, ''),
      name: `${group.key}-${demo.slug}`,
      component: demo.load,
      meta: { title: `${demo.title} · NitroWater` },
    })),
  ],
}))

export const router = createRouter({
  // History mode gives clean paths like /play/terrain-generator/voronoi.
  // The static server must fall back to index.html for unknown paths.
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('./views/HomeView.vue'),
      meta: { title: DEFAULT_TITLE },
    },
    {
      path: '/play',
      name: 'play',
      component: () => import('./views/PlayHubView.vue'),
      meta: { title: '实验室 · NitroWater' },
    },
    ...demoRoutes,
    {
      path: '/play/demo/nitro-battle',
      name: 'nitro-battle',
      component: () => import('./views/ExternalRedirectView.vue'),
      meta: { title: 'Nitro Battle · NitroWater' },
    },
    { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('./views/NotFoundView.vue'), meta: { title: '页面不存在 · NitroWater' } },
  ],
})

router.afterEach((to) => {
  document.title = typeof to.meta.title === 'string' ? to.meta.title : DEFAULT_TITLE
})
