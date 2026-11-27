# Login Brand Panel Redesign

## Objective
Redesign the LEFT brand panel of the SI Arsip login page to be visually stunning with animations, WITHOUT any text/words. The brand panel should be purely visual - icons, shapes, particles, and animations only.

## Target Audience
Government/institutional staff accessing the archive system. The visual should convey: security, professionalism, modernity, trust.

## Aesthetic Direction
**Premium Glassmorphism + Particle Animation**
- Dark teal gradient background (existing colors: #052e25 → #0a5c46 → #00bc8c)
- Floating glass-morphism cards with blur effects
- Animated particle system (dots, lines connecting)
- Pulsing glow effects
- Smooth entrance animations
- NO TEXT - only icons, shapes, and visual effects

## Content Structure (NO TEXT)
1. **Animated Logo/Emblem** - Archive icon with pulse glow animation
2. **Floating Glass Cards** - 3-4 transparent cards floating with rotation
3. **Particle System** - Dots connected by lines, moving slowly
4. **Glow Effects** - Multiple radial gradients pulsing
5. **Geometric Shapes** - Circles, squares rotating in background

## Color Palette
- Primary: #052e25 (deep teal) → #0a5c46 → #00bc8c (bright teal)
- Accent: rgba(255,255,255,0.1-0.3) for glass effects
- Glow: rgba(0,188,140,0.3-0.5) for pulse effects

## Typography
NONE - no text on the brand panel at all.

## Animation Requirements
1. **Entrance**: Elements fade in with slide from left
2. **Floating cards**: Gentle up/down movement with rotation
3. **Particles**: Dots moving slowly, connecting lines
4. **Glow pulse**: Radial gradients expanding/contracting
5. **Emblem pulse**: Logo glow pulsing
6. **Background dots**: Subtle moving pattern

## Output Path
Update the brand panel section in: C:\laragon\www\siarsip\views\pages\login.ejs

Only modify the brand-panel section (CSS + HTML). Keep the form panel unchanged.

## Constraints
- Must work with existing glassmorphism form panel
- Must be responsive (hide on mobile)
- Must use existing color variables
- NO external images - CSS only
- NO text/words anywhere on brand panel
- Keep Font Awesome icons for the emblem
