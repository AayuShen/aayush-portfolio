# Aayush Shenday: portfolio

My personal portfolio: a single-page site about me, my resume, and three projects. It is plain HTML, CSS and JavaScript, with no build step, so it can be hosted anywhere that serves static files.

## What's on the site

| Section | What it shows |
| --- | --- |
| Cover | My name over a slow, generative pastel bubble, with a waving milk bear |
| Intro and Resume | About me, achievements, the FREED internship, and tools |
| Projects | Three projects, each with a hero page and a detail page |
| Contact | Copy my email, or open LinkedIn and GitHub |

**The projects**

1. **SCoPe**: trust scores for DINO-WM planning, an RL course project. An animated plot shows how well each score flags wrong predictions.
2. **VoicePulse**: a multilingual call-sentiment tool built during my FREED internship. The hero is a generative light scene, and the detail page walks through the app.
3. **GearShift**: an Android showroom app for browsing Aston Martins. The hero is a live 3D Vantage you can rotate, repaint and "drive".

## Built with

- HTML, CSS and vanilla JavaScript (no framework, no bundler)
- [Lenis](https://github.com/darkroomengineering/lenis) for smooth scrolling
- [Three.js](https://threejs.org/) for the 3D showroom (glTF with Meshopt compression)
- Canvas 2D for the cover, SCoPe and VoicePulse scenes
- Fonts from Google Fonts: Montserrat and Poppins

Lenis and Three.js load from public CDNs (unpkg and jsDelivr), so the site needs an internet connection to run.

## Run it locally

Browsers block some features (the 3D model, for one) when a page is opened straight from disk, so serve the folder:

```bash
python -m http.server 5510
```

Then open http://localhost:5510.

## Deploy to Cloudflare Pages

This repo is ready to deploy as it is. There is nothing to build.

1. In the Cloudflare dashboard, go to **Workers & Pages → Create → Pages → Connect to Git**.
2. Pick this repository.
3. Use these build settings:

   | Setting | Value |
   | --- | --- |
   | Framework preset | None |
   | Build command | *(leave empty)* |
   | Build output directory | `/` |
   | Root directory | *(leave empty)* |

4. Click **Save and Deploy**. Every push to `main` redeploys the site automatically.

Notes:

- `index.html` must stay at the top level of the repo.
- Pages allows files up to 25 MiB each. The largest file here is about 5 MB.
- To use your own domain, open the Pages project and go to **Custom domains**.

## Project layout

```
index.html            the whole page
styles.css            all styles
main.js               scroll effects, reveals, cover bubble, bear speech bubbles
nav.js                the navbar: glow, dropdown, section tracking
contact.js            copy-email button and the bouncing background balls
scope.js              SCoPe planning animation
voicepulse-hero.js    VoicePulse generative hero
gearshift.js          GearShift screenshot carousel
showcase.js           project pages: rail, VoicePulse screen tour
showroom/             the Three.js 3D showroom (car, stage, effects, engine audio)
assets/               images, emotes, the 3D model, project screenshots
favicon.*             site icons
```

## Credits

- **3D model:** ["2025 Aston Martin Vantage"](https://sketchfab.com/3d-models/2025-aston-martin-vantage-3667b1c93a784cb9b55f4ea3f7ba1aec) by Ddiaz Design, licensed [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). I converted and compressed it for the web. Because of its NonCommercial and ShareAlike terms, `assets/models/vantage.glb` is **not** covered by this repository's MIT license, and it must not be used commercially.
- **Emotes:** the animated bears are Milk & Mocha stickers from Tenor. They belong to their original creators, are used here only as decoration, and are not covered by this license. If you are the creator and want one removed, please open an issue.
- **Aston Martin:** GearShift is a student demo and is not affiliated with Aston Martin.
- **Hackathon and internship names** (NitroStack, WeKan, FREED) belong to their owners.

## License

The code in this repository (HTML, CSS and JavaScript) is released under the [MIT License](LICENSE). The 3D model, the emotes, my photos, the project screenshots and the written content are not covered by it. All rights reserved unless stated above.
