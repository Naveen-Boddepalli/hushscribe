# Launch kit

Drafts for launching Hushscribe. Nothing here has been posted. Replace `[SITE]` with the live address before posting.

- [posts.md](posts.md): a draft for each site in the plan (§9)
- [hook-video.md](hook-video.md): shot list for the "works with Wi-Fi off" video

## Before launch (your decisions and accounts)

1. **Create the Vercel project** from the GitHub repo. `vercel.json` already holds the build command and headers, and turns off Vercel's own Git deploys: CI deploys after the tests pass. Add `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` as repository secrets.
   Vercel exposes the production domain at build time, so canonical links, the sitemap and the share image use your real address automatically.
2. **Pick the address.** Check that the name and domain are free and that no trademark clashes (plan, top). With a custom domain, also set it as the `SITE_URL` repository variable so canonical links use it.
3. **Decide whether to make the repo public** (plan §11, question 1). The code is MIT-licensed (`LICENSE`), but the repo is still private, so the posts below do **not** say "open source".
   - If you open it: make the repo public, then use the optional "Source" lines in the posts. Mediabunny stays MPL 2.0.
   - **Skip r/selfhosted unless the code is public.** People there expect something they can run themselves.
4. **Smoke test the live site:**
   - Run `npm run test:e2e` against the build.
   - Then, on the real site, open `/app/`, transcribe a clip, turn Wi-Fi off, reload and transcribe again.
   - Check the share preview with a link debugger (for example the one in LinkedIn's Post Inspector) so `og.png` shows up.
5. **Test devices 2 and 3** (plan §6, M0): a Windows laptop with integrated graphics and an Android phone. Note the speed line the app shows after a transcript. Posts quote speeds only from the Mac, so this is about catching breakage, not marketing.
6. **Search Console:** add the site and submit `[SITE]/sitemap.xml`.
7. **Record the hook video** ([hook-video.md](hook-video.md)) and caption it with Hushscribe itself.
8. **Optional:** set up GitHub Sponsors or Buy Me a Coffee (plan §10) and add the link to the landing page footer.

## Order

| When | Where | Notes |
| --- | --- | --- |
| Day 1, morning US Eastern (Tue–Thu) | Show HN | Stay around for the first 3–4 hours to answer questions |
| Day 1, afternoon | r/SideProject, Indie Hackers | |
| Day 2 | r/podcasting, r/youtubers | Read each sub's self-promotion rules first; some allow it only in a weekly thread |
| Day 2 | Peerlist | |
| Day 3+ | Product Hunt | Schedule for 12:01 am Pacific; needs a gallery (use the hook video and 3–4 screenshots) |
| When the code is public | r/selfhosted | |

## Facts the posts use (all measured, keep them true)

- Speech recognition: OpenAI Whisper via Transformers.js. WebGPU when available, WASM otherwise.
- **Fast model** (Whisper base): 4:39 of clean speech transcribed in 24 s on my Mac (11× real time) on WebGPU.
- **Best model** (large-v3 turbo): the same clip in 58 s (4.8×).
- **Downloads:** about 80 MB to 1 GB depending on the model and device, stored by the browser after the first time.
- **Captioned video:** a 60-second 1080×1920 video exports in about 12 s on the same Mac.
- **Speakers:** about 3–4% speaker error on synthetic two- and three-voice interviews. Not yet measured on real recordings, so don't quote a number.
- **Offline:** an automated test (`npm run test:e2e`) stops the web server, turns the network off, reloads and transcribes again. It checks that every request is answered from the device.
- **Translation:** into English only (Whisper's translate task).
- **Known gaps:** speed on older or integrated GPUs is unmeasured. Firefox and Safari may fall back to the slower WASM path. Captioned-video export needs WebCodecs; the app checks for it and offers subtitle files instead.
