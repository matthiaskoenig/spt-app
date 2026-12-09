<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'

import { loadManifest, useAsync } from '@/lib/data'
import { setTheme, theme } from '@/lib/palette'
import { manifestRef } from '@/lib/store'

const { data: manifest, error } = useAsync(async () => {
  const value = await loadManifest()
  manifestRef.value = value
  return value
})

const route = useRoute()
const pageTitle = computed(() => (typeof route.meta.title === 'string' ? route.meta.title : ''))

/** Navigation in groups; icons are 16 px stroke paths. */
const groups = [
  {
    title: 'Model',
    links: [
      {
        to: '/',
        label: 'Overview',
        icon: 'M2.5 2.5h4.5v4.5h-4.5zM9 2.5h4.5v4.5h-4.5zM2.5 9h4.5v4.5h-4.5zM9 9h4.5v4.5h-4.5z',
      },
      { to: '/simulations', label: 'Simulations', icon: 'M2 3h12v10h-12zM6.5 5.8v4.4l3.8-2.2z' },
      { to: '/cohort', label: 'Patterns & doses', icon: 'M2 13.5h12M3.5 11l3-4 3 2 3.5-5.5' },
      {
        to: '/convergence',
        label: 'Convergence',
        icon: 'M8 1.8l5.4 3.1v6.2l-5.4 3.1-5.4-3.1v-6.2zM8 1.8v12.4M2.6 4.9l10.8 6.2M13.4 4.9l-10.8 6.2',
      },
    ],
  },
  {
    title: 'Experiment',
    links: [
      {
        to: '/sections',
        label: 'Liver sections',
        icon: 'M2.5 9.5c0-4 3-7 7-7 2.6 0 4 1.6 4 3.5 0 4.5-4.5 7.5-8.5 7.5-1.6 0-2.5-1.6-2.5-4zM6 9h.01M9 6h.01M9.5 10h.01',
      },
    ],
  },
  {
    title: 'Publication',
    links: [
      {
        to: '/figures',
        label: 'Figures',
        icon: 'M2 2.5h12v11h-12zM2 11l3.5-3.5 3 3 2-2 3.5 3.5M10.5 5.5h.01',
      },
    ],
  },
]

/** External resources of the publication. */
const resources = [
  {
    href: 'https://doi.org/10.1101/2024.03.26.586870',
    label: 'Preprint (bioRxiv)',
    title: 'Manuscript preprint on bioRxiv',
    icon: 'M4 1.8h5.5l3 3v9.4h-8.5zM9.5 1.8v3h3M6 8h4.5M6 10.5h4.5',
  },
  {
    href: 'https://doi.org/10.5281/zenodo.25024162',
    label: 'Results (Zenodo)',
    title: 'Simulation results 2026-11-24 on Zenodo (doi:10.5281/zenodo.25024162)',
    icon: 'M2 4.5h12v2.5h-12zM3 7v6.5h10v-6.5M6.5 9.5h3',
  },
  {
    href: 'https://github.com/matthiaskoenig/spt-model',
    label: 'SPT model (SBML)',
    title: 'SPT model in SBML on GitHub',
    icon: 'M3.5 4.5a1.8 1.8 0 1 0 0 .01M12.5 4.5a1.8 1.8 0 1 0 0 .01M8 12a1.8 1.8 0 1 0 0 .01M5.3 4.5h5.4M4.4 6.1l2.7 4.3M11.6 6.1l-2.7 4.3',
  },
  {
    href: 'https://github.com/matthiaskoenig/porous_media',
    label: 'Code (porous_media)',
    title: 'Analysis and simulation code: porous_media on GitHub',
    icon: 'M5.5 4.5l-3.5 3.5 3.5 3.5M10.5 4.5l3.5 3.5-3.5 3.5M9 3l-2 10',
  },
]

const short = (value: string | null | undefined) => value?.slice(0, 7) ?? '-'
</script>

<template>
  <a class="skip" href="#main">Skip to content</a>
  <div class="shell">
    <aside class="sidebar">
      <RouterLink to="/" class="brand" aria-label="SPT liver model, overview">
        <svg class="brand__logo" viewBox="0 0 32 32" aria-hidden="true">
          <path d="M16 2 28.1 9v14L16 30 3.9 23V9z" fill="#257de0" />
          <circle cx="16" cy="16" r="3.2" fill="#fff" />
          <path
            d="M16 9.5 21.6 12.8v6.4L16 22.5l-5.6-3.3v-6.4z"
            fill="none"
            stroke="#b7d7fa"
            stroke-width="1.6"
          />
        </svg>
        <span class="brand__text">
          <span class="brand__name">SPT liver model</span>
          <span class="brand__sub">Results dashboard</span>
        </span>
      </RouterLink>
      <nav class="nav" aria-label="Sections">
        <div v-for="group in groups" :key="group.title" class="nav__group">
          <p class="nav__title">{{ group.title }}</p>
          <RouterLink
            v-for="link in group.links"
            :key="link.to"
            :to="link.to"
            class="nav__link"
            :exact-active-class="link.to === '/' ? 'nav__link--active' : ''"
            :active-class="link.to === '/' ? '' : 'nav__link--active'"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true"><path :d="link.icon" /></svg>
            <span>{{ link.label }}</span>
          </RouterLink>
        </div>
        <div class="nav__group">
          <p class="nav__title">Resources</p>
          <a
            v-for="link in resources"
            :key="link.href"
            :href="link.href"
            class="nav__link"
            :title="link.title"
            target="_blank"
            rel="noopener"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true"><path :d="link.icon" /></svg>
            <span>{{ link.label }}</span>
            <svg class="nav__external" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M6 3.5h-2.5v9h9v-2.5M9 3.5h3.5v3.5M12.5 3.5l-5.5 5.5" />
            </svg>
            <span class="visually-hidden">(opens in a new tab)</span>
          </a>
        </div>
      </nav>
      <dl v-if="manifest" class="provenance">
        <div>
          <dt>Results</dt>
          <dd>{{ manifest.provenance.results }}</dd>
        </div>
        <div>
          <dt>Manuscript</dt>
          <dd>{{ short(manifest.provenance.manuscript_revision) }}</dd>
        </div>
        <div>
          <dt>porous_media</dt>
          <dd>{{ short(manifest.provenance.porous_media_revision) }}</dd>
        </div>
        <div>
          <dt>Bundle</dt>
          <dd>{{ manifest.generated.slice(0, 10) }}</dd>
        </div>
      </dl>
    </aside>
    <div class="workspace">
      <header class="topbar">
        <p class="crumbs">
          <span>SPT liver model</span>
          <span aria-hidden="true">/</span>
          <span class="crumbs__page">{{ pageTitle }}</span>
        </p>
        <div class="topbar__tools">
          <span v-if="manifest" class="chip" title="Simulation results folder">
            <span class="chip__dot" aria-hidden="true"></span>
            results {{ manifest.provenance.results }}
          </span>
          <button
            type="button"
            class="icon-button"
            :aria-label="theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
            :title="theme === 'dark' ? 'Light theme' : 'Dark theme'"
            @click="setTheme(theme === 'dark' ? 'light' : 'dark')"
          >
            <svg v-if="theme === 'dark'" viewBox="0 0 20 20" aria-hidden="true">
              <circle cx="10" cy="10" r="3.6" />
              <g stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <path
                  d="M10 1.8v2M10 16.2v2M1.8 10h2M16.2 10h2M4.2 4.2l1.4 1.4M14.4 14.4l1.4 1.4M4.2 15.8l1.4-1.4M14.4 5.6l1.4-1.4"
                />
              </g>
            </svg>
            <svg v-else viewBox="0 0 20 20" aria-hidden="true">
              <path d="M16.5 12.4A7 7 0 0 1 7.6 3.5a7 7 0 1 0 8.9 8.9z" />
            </svg>
          </button>
          <a
            class="icon-button"
            href="https://github.com/matthiaskoenig/spt-app"
            aria-label="Source code on GitHub"
            title="Source code on GitHub"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path
                d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.33c-2.23.48-2.7-1.07-2.7-1.07-.36-.93-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.81.06 1.23.83 1.23.83.72 1.23 1.88.87 2.34.67.07-.52.28-.87.51-1.07-1.78-.2-3.65-.89-3.65-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.28.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0z"
              />
            </svg>
          </a>
        </div>
      </header>
      <main id="main">
        <RouterView v-if="manifest" />
        <div v-else-if="error" class="page">
          <p class="notice">The result data could not be loaded: {{ error.message }}</p>
        </div>
        <div v-else class="page loading">Loading results…</div>
      </main>
      <footer class="footer">
        <span>
          © 2024-2026 Matthias König ·
          <a href="https://opensource.org/license/MIT">MIT</a> (code) ·
          <a href="http://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> (content)
        </span>
        <span v-if="manifest" class="mono">data bundle {{ manifest.generated.slice(0, 10) }}</span>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.skip {
  position: absolute;
  left: -999px;
}
.skip:focus {
  left: 1rem;
  top: 0.5rem;
  z-index: 20;
  background: var(--surface);
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-small);
}
.shell {
  display: grid;
  grid-template-columns: var(--sidebar-width) minmax(0, 1fr);
  min-height: 100vh;
}
.sidebar {
  position: sticky;
  top: 0;
  height: 100vh;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  padding: 0.9rem 0.75rem;
  background: var(--sidebar);
  color: var(--sidebar-ink);
  border-right: 1px solid var(--sidebar-border);
  overflow-y: auto;
}
.brand {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.2rem 0.4rem;
  color: var(--sidebar-ink-strong);
  text-decoration: none;
}
.brand__logo {
  width: 1.9rem;
  height: 1.9rem;
  flex: none;
}
.brand__text {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}
.brand__name {
  font-weight: 700;
  white-space: nowrap;
}
.brand__sub {
  font-size: 0.75rem;
  color: var(--sidebar-ink-muted);
  white-space: nowrap;
}
.nav {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
  flex: 1;
}
.nav__group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.nav__title {
  margin: 0 0 0.3rem;
  padding: 0 0.6rem;
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--sidebar-ink-muted);
}
.nav__link {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.45rem 0.6rem;
  border-radius: var(--radius-small);
  color: var(--sidebar-ink);
  text-decoration: none;
  white-space: nowrap;
}
.nav__link svg {
  width: 16px;
  height: 16px;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.nav__link .nav__external {
  width: 12px;
  height: 12px;
  margin-left: auto;
  opacity: 0.6;
}
.nav__link:hover {
  color: var(--sidebar-ink-strong);
  background: var(--sidebar-hover);
}
.nav__link--active {
  color: var(--sidebar-ink-strong);
  background: var(--sidebar-active);
  font-weight: 600;
}
.nav__link--active::before {
  content: '';
  position: absolute;
  left: -0.75rem;
  top: 0.35rem;
  bottom: 0.35rem;
  width: 3px;
  border-radius: 0 2px 2px 0;
  background: var(--sidebar-accent);
}
.provenance {
  margin: 0;
  padding: 0.75rem 0.6rem 0.25rem;
  border-top: 1px solid var(--sidebar-border);
  display: grid;
  gap: 0.3rem;
  font-size: 0.75rem;
}
.provenance div {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
}
.provenance dt {
  color: var(--sidebar-ink-muted);
}
.provenance dd {
  margin: 0;
  font-family: var(--mono);
  color: var(--sidebar-ink);
}
.workspace {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.topbar {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  height: var(--topbar-height);
  padding: 0 var(--gutter);
  background: color-mix(in srgb, var(--surface) 94%, transparent);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--border);
}
.crumbs {
  margin: 0;
  display: flex;
  gap: 0.45rem;
  font-size: 0.875rem;
  color: var(--text-secondary);
  white-space: nowrap;
  overflow: hidden;
}
.crumbs__page {
  color: var(--text-primary);
  font-weight: 600;
}
.topbar__tools {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin-right: 0.5rem;
  padding: 0.15rem 0.55rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-small);
  font-family: var(--mono);
  font-size: 0.75rem;
  color: var(--text-secondary);
  white-space: nowrap;
}
.chip__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--good);
}
.icon-button {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border-radius: var(--radius-small);
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
}
.icon-button:hover {
  color: var(--text-primary);
  background: var(--surface-2);
}
.icon-button svg {
  width: 17px;
  height: 17px;
  fill: currentColor;
}
main {
  flex: 1;
}
.footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.75rem var(--gutter);
  border-top: 1px solid var(--border);
  font-size: 0.75rem;
  color: var(--text-secondary);
}
.footer a {
  color: inherit;
}
@media (max-width: 900px) {
  .shell {
    display: block;
  }
  .sidebar {
    z-index: 6;
    height: auto;
    flex-direction: row;
    align-items: center;
    gap: 0.75rem;
    padding: 0.4rem 0.75rem;
    border-right: 0;
    border-bottom: 1px solid var(--sidebar-border);
  }
  .brand {
    padding: 0;
  }
  .brand__text,
  .nav__title,
  .provenance {
    display: none;
  }
  .nav {
    flex-direction: row;
    gap: 2px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .nav__group {
    flex-direction: row;
    gap: 2px;
  }
  .nav__link--active::before {
    display: none;
  }
  .topbar {
    position: static;
  }
  .chip {
    display: none;
  }
}
</style>
