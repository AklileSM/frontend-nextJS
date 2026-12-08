import { Inter, Inter_Tight } from 'next/font/google';
import { LandingNav } from '@/components/landing/LandingNav';
import { Hero } from '@/components/landing/Hero';
import { Features } from '@/components/landing/Features';
import { Lab } from '@/components/landing/Lab';
import { Footer } from '@/components/landing/Footer';

// Loaded here, not in the root layout, so only the landing page changes.
// The variables override the theme's --font-inter / --font-inter-tight for this subtree.
// Landing links to other routes are plain <a> tags (full page loads), so these
// @font-face rules don't carry over to /login, /register or /demo on client navigation.
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const interTight = Inter_Tight({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-inter-tight',
  display: 'swap',
});

export const dynamic = 'force-dynamic';

export default function LandingPage() {
  return (
    <div
      className={`${inter.variable} ${interTight.variable} min-h-screen bg-base-950 font-body text-white antialiased`}
    >
      <LandingNav />
      <main>
        <Hero />
        <Features />
        <Lab />
      </main>
      <Footer />
    </div>
  );
}
