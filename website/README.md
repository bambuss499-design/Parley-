# Parley website

Static landing page for Parley. No build step, no tracking, no external assets:
fonts and the icon are bundled here.

## Local preview

```bash
cd website
python3 -m http.server 8080
```

Then open <http://127.0.0.1:8080>.

## Deployment (manual step required)

`.github/workflows/pages.yml` builds and deploys this folder with GitHub Pages.
Publishing requires the repository owner to enable Pages once:

1. Open **Settings → Pages** for `bambuss499-design/Parley-`.
2. Under **Build and deployment**, choose **GitHub Actions** as the source.
3. Merge the workflow to `main` (or run **Deploy Parley website** manually from the Actions tab).

The workflow does not change repository visibility, domains, secrets, or any
other GitHub setting. A custom domain, if wanted, is configured separately under
Settings → Pages.

Download links point to:
<https://github.com/bambuss499-design/Parley-/releases> so prereleases are included.

## Deployment

Live at <https://parley-site-chi.vercel.app>. See `scripts/vercel/README.md` for the project settings and rebuild steps.
