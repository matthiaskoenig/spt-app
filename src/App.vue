<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'

import { loadManifest, useAsync } from '@/lib/data'
import { setTheme, theme } from '@/lib/palette'
import { manifestRef } from '@/lib/store'

const { data: manifest, error } = useAsync(async () => {
  const value = await loadManifest()
  manifestRef.value = value
  return value
})

const links = [
  { to: '/', label: 'Overview' },
  { to: '/simulations', label: 'Simulations' },
  { to: '/cohort', label: 'Patterns & doses' },
  { to: '/convergence', label: 'Convergence' },
  { to: '/figures', label: 'Figures' },
]
</script>

<template>
  <a class="skip" href="#main">Skip to content</a>
  <header class="header">
    <div class="header__inner">
      <RouterLink to="/" class="brand" aria-label="SPT liver model, overview">
        <svg class="brand__logo" viewBox="0 0 32 32" aria-hidden="true">
          <path d="M16 2 28.1 9v14L16 30 3.9 23V9z" fill="#1b64be" />
          <circle cx="16" cy="16" r="3.2" fill="#fff" />
          <path
            d="M16 9.5 21.6 12.8v6.4L16 22.5l-5.6-3.3v-6.4z"
            fill="none"
            stroke="#9dc8f7"
            stroke-width="1.6"
          />
        </svg>
        <span class="brand__name">SPT liver model</span>
      </RouterLink>
      <nav class="nav" aria-label="Sections">
        <RouterLink
          v-for="link in links"
          :key="link.to"
          :to="link.to"
          class="nav__link"
          :exact-active-class="link.to === '/' ? 'nav__link--active' : ''"
          :active-class="link.to === '/' ? '' : 'nav__link--active'"
        >
          {{ link.label }}
        </RouterLink>
      </nav>
      <div class="header__tools">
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
    <div class="footer__inner">
      <span>
        © 2024-2026 Matthias König ·
        <a href="https://opensource.org/license/MIT">MIT</a> (code) ·
        <a href="http://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> (content)
      </span>
      <span v-if="manifest" class="muted">
        Results {{ manifest.provenance.results }} · data bundle
        {{ manifest.generated.slice(0, 10) }}
      </span>
    </div>
  </footer>
</template>

<style scoped>
.skip {
  position: absolute;
  left: -999px;
}
.skip:focus {
  left: 1rem;
  top: 0.5rem;
  z-index: 10;
  background: var(--surface);
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-small);
}
.header {
  position: sticky;
  top: 0;
  z-index: 5;
  background: color-mix(in srgb, var(--surface) 92%, transparent);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--border);
}
.header__inner {
  max-width: var(--content);
  margin: 0 auto;
  padding: 0 clamp(1rem, 3vw, 2rem);
  display: flex;
  align-items: center;
  gap: 1.5rem;
  min-height: 3.5rem;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  color: var(--text-primary);
  text-decoration: none;
  font-weight: 700;
  white-space: nowrap;
}
.brand__logo {
  width: 1.6rem;
  height: 1.6rem;
}
.nav {
  display: flex;
  gap: 0.25rem;
  overflow-x: auto;
  scrollbar-width: none;
  flex: 1;
}
.nav__link {
  padding: 0.4rem 0.7rem;
  border-radius: var(--radius-small);
  color: var(--text-secondary);
  text-decoration: none;
  font-size: 0.9375rem;
  white-space: nowrap;
}
.nav__link:hover {
  color: var(--text-primary);
  background: var(--surface-2);
}
.nav__link--active {
  color: var(--text-primary);
  background: var(--accent-soft);
  font-weight: 600;
}
.header__tools {
  display: flex;
  gap: 0.35rem;
}
.icon-button {
  display: grid;
  place-items: center;
  width: 2.1rem;
  height: 2.1rem;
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
  width: 18px;
  height: 18px;
  fill: currentColor;
}
.footer {
  border-top: 1px solid var(--border);
  font-size: 0.8125rem;
  color: var(--text-secondary);
}
.footer__inner {
  max-width: var(--content);
  margin: 0 auto;
  padding: 1rem clamp(1rem, 3vw, 2rem);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem;
}
.footer a {
  color: inherit;
}
@media (max-width: 720px) {
  .brand__name {
    display: none;
  }
  .header__inner {
    gap: 0.5rem;
  }
}
</style>
