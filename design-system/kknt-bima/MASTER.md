# KKNT Bima — curated UI UX Pro Max design system

Generated guidance was reviewed against the actual brief. Keep Organic Biophilic style. Reject the generator's climate-tech product classification, cyberpunk fonts and sales CTAs: these are off-topic for a student community-service portal. Follow-up verified typography query `editorial warm serif` returned Calistoga + Inter, adopted below. User green/cream preference overrides generic emerald palette.

## Tokens
- Forest primary #173F35, on-primary #F7F5EB
- Cream canvas #F7F5EB, ink #233D32
- Sage panels #DCE6D7, muted text #526458
- White surfaces #FFFFFF, borders #CBD5C5
- Warm accent #E9C66B with dark text, never small pale text
- Error #A32929 on white
- Display: Calistoga serif with Georgia fallback. Body: Inter sans with system fallback. No cyberpunk or monospace body.
- Body 16px line-height 1.6; labels >=12px; hero fluid clamp 42–78px.
- Spacing 4,8,12,16,24,32,48,64,96px. Container 1200px with 20–48px inset.
- Card radius 20–28px, pills for badges, restrained natural shadows.

## Visual direction
Editorial botanical campus collective. Asymmetric large hero text and original garden SVG; small eyebrow, handwritten-feeling serif emphasis, oversized real statistics. Rounded paper panels, fine forest borders, ample whitespace, clear hierarchy. Dashboard practical and calm using same tokens, not a completely different visual app. All data truthful: 30 members, 7 programs, 4 divisions. No invented location, dates, photos, activities, finance or achievements.

## Public page
Navigation logo / Struktur / Program kerja / Kegiatan / Masuk. Hero mission and program CTA. Real stats. Program preview. Real activity list or genuine helpful empty state. Membership/community CTA and footer. No public finance or evidence.

## App
Responsive sidebar, mobile drawer <=5 primary links where possible. Clear title/eyebrow, stats, task-oriented content. Identity/role visible. Forms: persistent labels, explanation next to upload, inline errors, busy state, disabled repeated submit. Status badges include words and icons. Every actionable control real, no decoration pretending to be a button.

## Accessibility and quality
Lucide SVG icons, icon-only accessible labels, 44px targets, keyboard focus rings, escape/focus management for dialogs, accessible empty/loading/error states. Text contrast >=4.5:1. Motion 150–250ms transform/opacity only; respect prefers-reduced-motion. Responsive at 375,768,1024,1440px with no horizontal overflow. Dates explicitly WIB; positive whole IDR formatted Indonesian. Safe file preview and never unauthenticated receipt/photo links.

## Search provenance
Local upstream clone: /home/jasa-raharja/projects/kkn-design-reference
UI UX Pro Max query `community education organic green --design-system`: Organic Biophilic suitable; other outputs curated as above.
Follow-up `editorial warm serif --domain typography`: Calistoga + Inter suitable.
React `forms accessibility responsive` had no match; retry `form` returned useFormStatus/action guidance. Standard client async form pending state acceptable for this SPA.
