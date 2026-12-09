import { createRouter, createWebHashHistory } from 'vue-router'

import HomeView from './views/HomeView.vue'

// Hash history: GitHub Pages serves a single index.html without rewrites.
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'home', component: HomeView, meta: { title: 'Overview' } },
    {
      path: '/simulations/:run?',
      name: 'simulations',
      component: () => import('./views/SimulationView.vue'),
      meta: { title: 'Simulation explorer' },
    },
    {
      path: '/cohort',
      name: 'cohort',
      component: () => import('./views/CohortView.vue'),
      meta: { title: 'Patterns and doses' },
    },
    {
      path: '/convergence',
      name: 'convergence',
      component: () => import('./views/ConvergenceView.vue'),
      meta: { title: 'Mesh convergence' },
    },
    {
      path: '/sections',
      name: 'sections',
      component: () => import('./views/SectionsView.vue'),
      meta: { title: 'Liver sections' },
    },
    {
      path: '/figures/:id?',
      name: 'figures',
      component: () => import('./views/FiguresView.vue'),
      meta: { title: 'Manuscript figures' },
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior(to, from) {
    if (to.name === from.name) return false
    return { top: 0 }
  },
})

router.afterEach((to) => {
  const title = typeof to.meta.title === 'string' ? to.meta.title : ''
  document.title = title ? `${title} · SPT liver model` : 'SPT liver model'
})
