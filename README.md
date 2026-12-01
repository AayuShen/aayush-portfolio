# Aayush Shenday: portfolio

My personal portfolio: a single-page site about me, my resume, and three projects I've built.

**Live site:** [aayush-portfolio-8wu.pages.dev](https://aayush-portfolio-8wu.pages.dev/)

[![The portfolio's cover: my name over a pastel bubble, with a waving milk bear](assets/og-image.jpg)](https://aayush-portfolio-8wu.pages.dev/)

## What's on the site

| Section | What it shows |
| --- | --- |
| Cover | My name over a slow, generative pastel bubble, with a milk bear that rolls in and waves |
| About and Resume | Who I am, my hackathon win, my internship at FREED, and the tools I use |
| Projects | Three projects, each with a hero page and a detail page |
| Contact | Copy my email, or open my LinkedIn and GitHub |

**The projects**

1. **SCoPe**: trust scores for a world-model planner (DINO-WM), from my reinforcement learning course. An animated plot shows how well each score flags the planner's wrong predictions.
2. **VoicePulse**: a multilingual call-sentiment tool I built during my FREED internship, tested on about 300 calls in 9 languages. The hero is a generative light scene, and the detail page walks through the app.
3. **GearShift**: an Android showroom app for browsing Aston Martins. Its hero is a live 3D Vantage you can rotate, repaint and "drive".

## Built with

- HTML, CSS and vanilla JavaScript (no framework, no build step)
- [Lenis](https://github.com/darkroomengineering/lenis) for smooth scrolling
- [Three.js](https://threejs.org/) for the 3D showroom (glTF with Meshopt compression)
- Canvas 2D for the cover, SCoPe and VoicePulse scenes
- Fonts from Google Fonts: Montserrat and Poppins
- Hosted on Cloudflare Pages, with a strict Content Security Policy

## How it's organised

```
index.html        the whole page
css/              styles
js/               scripts, with js/showroom/ for the 3D car
assets/emotes/    the bear emotes (standalone/ has each one as a GIF or PNG)
assets/models/    the 3D Vantage
assets/projects/  project screenshots and artwork
assets/og-image.jpg  the preview shown when the link is shared
```

## Credits

- **3D model:** ["2025 Aston Martin Vantage"](https://sketchfab.com/3d-models/2025-aston-martin-vantage-3667b1c93a784cb9b55f4ea3f7ba1aec) by Ddiaz Design, licensed [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). I converted and compressed it for the web. Because of its NonCommercial and ShareAlike terms, `assets/models/vantage.glb` is **not** covered by this repository's MIT license, and it must not be used commercially.
- **Emotes:** the animated bears are Milk & Mocha stickers from Tenor. They belong to their original creators, are used here only as decoration, and are not covered by this license. If you are the creator and want one removed, please open an issue.
- **Aston Martin:** GearShift is a student demo and is not affiliated with Aston Martin.
- **Hackathon and internship names** (NitroStack, WeKan, FREED) belong to their owners.

## License

The code in this repository (HTML, CSS and JavaScript) is released under the [MIT License](LICENSE). The 3D model, the emotes, my photos, the project screenshots and the written content are not covered by it. All rights reserved unless stated above.
