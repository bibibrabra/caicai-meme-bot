# Product demo source

[index.html](index.html) is the animated page. The animated meme replies are frame sequences in [assets/](assets/): clip1 (goat on a cliff), clip2 (seal on a beach), and clip3 (wave splashing a rock), 61 frames each at 12 fps. [record.mjs](record.mjs) opens the page in headless Chrome through Playwright and renders 42 seconds at 1280x720 and 30 fps. It then speeds the recording up 1.5x to 28 seconds with setpts=PTS/1.5 and writes docs/demo-product.mp4 (H.264, no audio) and docs/demo-product.gif (960x540, 12 fps).

## Image sources and license

All three clips were generated for this demo with an AI video generation tool, then split into JPEG frames and stripped of metadata. No external footage, stock media, or third-party images are used, so there is no third-party license to track. The clips contain no people, text, logos, or characters.

## Demo page

[../index.html](../index.html) is the demo page for GitHub Pages (published from the docs folder). It embeds docs/demo-product.mp4 as a muted autoplay loop with controls, and uses [../thumbnail.png](../thumbnail.png) as the video poster.

Install Node.js, Playwright, Google Chrome, and ffmpeg. The fonts used are Inter, Noto Sans CJK TC, and JetBrains Mono. From the repository root:

    npm install playwright
    npx playwright install chrome
    node docs/demo-product/record.mjs

If Chrome is installed separately, set DEMO_CHROME_CHANNEL to the Playwright channel name. The animation is driven by window.render(time), so every frame is deterministic.
