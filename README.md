# Aayam Soni — Portfolio

AI developer & agent architect from Bhopal, India. Building autonomous agentic SaaS products at $0 infra cost using Next.js, Supabase, Groq, and Gemini.

## Tech Stack

- **Framework**: Astro 7 (static output)
- **Styling**: Tailwind CSS v4
- **Animation**: GSAP v3 + ScrollTrigger + SplitText, Lenis smooth scroll
- **Interactivity**: React 19 (IdeaStorm island only, `client:load`)
- **AI**: Gemini 2.0 Flash-Lite via Google AI Studio
- **Deployment**: Vercel (static adapter)

## Project Structure

```
src/
├── layouts/
│   └── BaseLayout.astro      # Fonts, meta, JSON-LD, cursor elements, script imports
├── pages/
│   └── index.astro           # Assembles all section components
├── components/
│   ├── Nav.astro             # Sticky nav, hamburger drawer, magnetic CTA
│   ├── Hero.astro            # Typing animation (vanilla JS in <script>)
│   ├── Stats.astro           # Animated counters
│   ├── Products.astro        # AURIC PRO + 4 product cards (tilt on hover)
│   ├── Skills.astro          # 6 skill bars + 4 approach items
│   ├── IdeaStorm.tsx         # React island, Gemini API, result cards
│   └── Footer.astro
├── styles/
│   └── global.css            # CSS custom properties from design.md, resets, keyframes
└── scripts/
    ├── gsap-init.ts          # Register plugins, Lenis init, all ScrollTrigger setups
    └── cursor.ts             # Gold custom cursor + magnetic button effect
```

## Commands

| Command | Action |
|---------|--------|
| `npm install` | Install dependencies |
| `npm run dev` | Start dev server at `localhost:4321` |
| `npm run build` | Build production site to `./dist/` |
| `npm run preview` | Preview build locally |
| `npm run astro -- --help` | Astro CLI help |

## Environment Variables

Copy `.env.example` to `.env.local` and add your Gemini API key:

```bash
PUBLIC_GEMINI_API_KEY=your_gemini_api_key_here
```

Get a key from [Google AI Studio](https://aistudio.google.com/app/apikey).

## Deployment (Vercel)

1. Push to GitHub
2. Import in Vercel
3. Add `PUBLIC_GEMINI_API_KEY` in Project Settings → Environment Variables
4. Deploy — static output served from `dist/`

## Design System

All colors, typography, spacing, and component tokens defined in `design.md`. Never invent tokens not in that file.

## Key Features

- **Hero typing animation**: Cycles through 6 product types (68ms/char, 38ms delete, 2400ms pause)
- **Custom gold cursor**: Dot + ring with magnetic hover scaling
- **Magnetic buttons**: GSAP spring physics on mousemove/mouseleave
- **ScrollTrigger animations**: SplitText word/char reveals, stagger groups, counter animations, skill bar fills
- **AURIC PRO shimmer**: Infinite gradient background-position loop
- **Product card tilt**: 3D rotateX/Y on mousemove (max 8deg)
- **IdeaStorm**: Free AI startup validator — textarea + ⌘Enter → Gemini → structured JSON result with score circle, 2×3 grid, competitor/stack badges, mailto + copy CTAs
- **Full SEO**: JSON-LD Person schema, Open Graph, Twitter Card, sitemap-index.xml, canonical URLs
- **Accessibility**: prefers-reduced-motion, pointer:coarse (touch) disables cursor, focus-visible outlines, semantic HTML

## Lighthouse Targets

- Performance: 95+
- SEO: 100
- Accessibility: 100
- Best Practices: 100