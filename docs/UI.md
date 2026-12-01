# UI design

Mockups: `design/landing.html` (public page) and `design/dashboard-home.html` (logged-in home). The Next.js dashboard is stage 3.

- Palette: warm neutrals with one plum accent, no blue. Dark mode first on the landing page, light mode through the circular reveal.
- Status colours: sage delivered, honey retrying, brick failed, always with an icon and a label.
- Fonts: Inter Tight (headings), Geist (text), Geist Mono (labels and code).
- Theme switch: View Transitions API with an expanding circle from the clicked icon, about 0.65 s, instant when reduced motion is requested.
- Sounds: synthesized with the Web Audio API (tick, tap, toggle, open, close), a master compressor, a mute toggle saved as `hookpost-sound`.
- Navbar: full width at the top, a floating pill after scrolling. Log in and Sign up on the right.
- Landing orbit: real logos of the tools used, each linking to its official documentation. Only the shell under the pointer pauses.
- Cards: colour glow appears from the bottom-right corner on hover, plus a pointer spotlight, with a small demonstration per card.
