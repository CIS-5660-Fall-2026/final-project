# Final submission handoff

The archived [course brief](../assignment.md#final-submission-due-1130) asks for all code/files in the fork, a classroom presentation, **final results with images and a live demo if possible**, and a **post mortem** in the README.

| Requirement | Prepared material |
| --- | --- |
| Working code and assets | `src/`, `public/`, package/lock files, Windows launcher |
| Final Results | Root README; three final map PNG/SVG/JSON examples; current UI and playtest captures |
| Post Mortem | Root README: achieved goals, pivots, scope cuts and unresolved limitations |
| Classroom presentation | [Five-minute demo script](demo-script.md), [algorithm notes](algorithms.md), saved maps for reliable restoration |
| Reproduction and checks | Node 24+, `npm ci`, `npm test`, `npm run build`; portable optional browser checks |
| Optional online demo | GitHub Pages workflow prepared; publication happens after the owner pushes and configures Pages |

## Push from the project repository

Review the changes, then commit and push to your own fork's `main` branch:

```sh
git status --short
git diff --stat
git add .
git commit -m "Finalize 2D Dungeon Generator and final project report"
git push origin main
```

The repository's origin is `JingyuFu/final-project`; upstream is the course repository. No new pull request is requested by the final-submission instructions. `node_modules`, `dist`, raw CPU profiles and browser caches are ignored. The tracked development history and evaluation outputs remain available to show progress.

## Optional GitHub Pages setup

1. In the fork, open **Settings → Pages → Build and deployment → Source → GitHub Actions**. If Actions are disabled for the fork, enable them under Actions first.
2. Push to `main`. The **Verify and publish final project** workflow installs the lockfile dependencies, runs tests, checks submission files, builds the app and publishes only `dist/`.
3. After deployment succeeds, confirm the generator and `gallery/` load at the URL shown by the workflow's `github-pages` environment. The expected project URL is `https://jingyufu.github.io/final-project/`.
4. If the first push occurred before Pages was enabled, use Actions → Verify and publish final project → Run workflow after enabling it.

This is a deployment recipe, **not confirmation that the current local version is already online**. The source build uses relative asset URLs, including worker and pixel atlas paths. [GitHub's official custom-workflow instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) describe the required Pages source and deployment permissions.

## Verify locally

```sh
npm ci
npm test
npm run check:submission
npm run build
npm run preview
```

Open the URL printed by Vite (normally `http://127.0.0.1:4173/`). If another local preview is already running, use its address or select another port. On Windows, `Start-Generator.cmd` builds and opens the existing local preview after dependencies are installed.

Optional browser checks, with the preview server running:

```sh
npx playwright install chromium
npm run test:browser
npm run test:traversal
```

The scripts use installed Chrome on Windows, or Playwright Chromium elsewhere. `CHROME_BIN` overrides the browser executable; `REVIEW_URL` overrides the base URL. No personal Codex runtime path is required. The older frozen audits remain historical evidence and intentionally enforce their original source hashes; use `npm run examples:final` for current examples.
