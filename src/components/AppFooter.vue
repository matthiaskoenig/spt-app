<script setup lang="ts">
// The footer of the app, as on every web app and tool of the lab: what the app is and its
// release, the code that produced the bundled results (porous_media) and the library the SPT
// model was built with (sbmlutils), where the code is and under which licenses, the date of the
// data bundle, and whose lab develops it, with a link to the website of the lab.
import { manifestRef } from '@/lib/store'

const REPOSITORY_URL = 'https://github.com/matthiaskoenig/spt-app'
const POROUS_MEDIA_URL = 'https://matthiaskoenig.github.io/porous_media/'
const SBMLUTILS_URL = 'https://matthiaskoenig.github.io/sbmlutils/'
const LAB_URL = 'https://livermetabolism.com'
const MIT_URL = 'https://opensource.org/license/MIT'
const CC_BY_SA_URL = 'https://creativecommons.org/licenses/by-sa/4.0/'

/** The release of the app, set from `package.json` by `vite.config.ts`. */
const version = __APP_VERSION__
const releaseUrl = `${REPOSITORY_URL}/releases/tag/v${version}`
</script>

<template>
  <footer class="footer" data-testid="app-footer">
    <span class="footer__part">
      spt-app <a :href="releaseUrl">{{ version }}</a> · data from
      <a :href="POROUS_MEDIA_URL">porous_media</a>, model built with
      <a :href="SBMLUTILS_URL">sbmlutils</a> ·
      <a :href="REPOSITORY_URL">GitHub</a>
      (<a :href="MIT_URL">MIT</a> code, <a :href="CC_BY_SA_URL">CC BY-SA 4.0</a> content)
      <template v-if="manifestRef">
        ·
        <span class="nowrap"
          >data bundle <span class="mono">{{ manifestRef.generated.slice(0, 10) }}</span></span
        >
      </template>
    </span>
    <span class="footer__part">
      © 2024-2026 Matthias König · <a :href="LAB_URL">livermetabolism.com</a>
    </span>
  </footer>
</template>

<style scoped>
.footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.25rem 1.5rem;
  padding: 0.75rem var(--gutter);
  border-top: 1px solid var(--border);
  font-size: 0.75rem;
  color: var(--text-secondary);
}
.footer a {
  color: inherit;
  text-decoration: underline;
  text-decoration-color: var(--border-strong);
  text-underline-offset: 2px;
}
.footer a:hover {
  color: var(--accent);
  text-decoration-color: currentColor;
}
.nowrap {
  white-space: nowrap;
}
</style>
