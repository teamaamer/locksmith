# Website dashboard — setup & use

The dashboard lives at **https://<your-site>/admin/** (not linked anywhere, hidden from Google).

## How it works
- Everything editable (text, photos, phone/email, pages, towns, SEO titles…) is stored in `data/content.json`.
- **Publish** makes one commit to GitHub (`data/content.json` + any uploaded images in `assets/uploads/`).
  Vercel sees the commit, runs `node tools/build.mjs` and the site goes live in about a minute.
- Fields you never touch keep their original text (`data/defaults.json`), so nothing is ever lost.
- Every publish is a Git commit → **History & Backup** can restore any earlier version.

## One-time setup (5 minutes)
1. **GitHub token** — github.com → Settings → Developer settings → Personal access tokens → *Fine-grained tokens* → Generate.
   Repository access: *Only select repositories* → `locksmith`. Permissions → Repository → **Contents: Read and write**. Copy the token.
2. **Vercel** → project → Settings → Environment Variables (Production), add:
   | Name | Value |
   |---|---|
   | `ADMIN_PASSWORD` | a long, unique password |
   | `GITHUB_TOKEN` | the token from step 1 |
3. Deployments → latest → **Redeploy**. Open `/admin/` and sign in.

Rotate access any time: change `ADMIN_PASSWORD` (signs everyone out) or revoke the token on GitHub.

## Daily use
- Edit anything in the sidebar sections. Changes stay in your browser (auto-saved as a draft) until you press **Publish**.
- Images: any “Choose / upload” button → upload; images are resized (max 1600px) and compressed automatically.
- Tokens inside text: `{phone}`, `{email}`; town templates also accept `{town}`, `{city}`, `{st}`, `{stateName}`.
- Switch a service page / town page / ad page off to remove it from the site and sitemap.

## Good to know
- Two people publishing at once: the second gets a “reload” message instead of overwriting the first.
- If you also edit code locally, run `git pull` first — the dashboard commits to `main` too.
- Lead form submissions are handled by your 255adv form, not the dashboard.
- Local preview: `node server.mjs` → http://localhost:8765/admin/ (password `admin`); Publish rebuilds the local site on disk.
