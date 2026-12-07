# Vercel deployment

The site is published from the **parley-site** project in the Foxxy Labs team.

| | |
| --- | --- |
| Project | `parley-site` (`prj_VZZCHMCdZu6sKkRQ3kd7NmOuHBO4`) |
| Team | `foxxy-labs` (`team_YNi4nylaF48mOEuMYyjgh4nF`) |
| Production URL | <https://parley-site-chi.vercel.app> |
| Framework preset | Vite (the project only runs the build command below) |
| Build command | `bash build.sh` |
| Output directory | `dist` |

## Why it is not a git-linked deployment

The Vercel account has no GitHub login connection, so `create_deployment` with a
`git_source` fails with `git_info_fail`, and the project has no repository
attached. Deployments are therefore file uploads: the uploaded files are just
`build.sh` plus a placeholder README, and the build machine clones the public
repository itself (build machines do have network access).

`build.sh` is a copy of the script in this directory. It prefers `main` and
falls back to the active working branch until the site is merged there.

## Redeploying

1. Upload `scripts/vercel/build.sh` as `build.sh`.
2. Deploy with the build command `bash build.sh` and output directory `dist`.
3. The production alias `parley-site-chi.vercel.app` follows the newest
   promoted production deployment.

The `parley-site-foxxy-labs.vercel.app` alias sits behind the team's Vercel SSO
default; the canonical `*.vercel.app` production domain does not, which is the
one to share.
